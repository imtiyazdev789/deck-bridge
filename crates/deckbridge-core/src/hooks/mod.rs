use std::{collections::HashMap, net::SocketAddr, sync::Arc, time::Duration};

use axum::{
    Json, Router,
    body::Bytes,
    extract::State,
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{get, post},
};
use deckbridge_protocol::{
    ApiErrorResponse, ApprovalCloseReason, ServerMessage, WebhookApprovalRequest,
    WebhookApprovalResponse, WebhookNotifyRequest,
};
use tokio::{
    net::TcpListener,
    sync::{Mutex, RwLock, oneshot},
};
use tokio_util::sync::CancellationToken;
use tracing::info;
use uuid::Uuid;

use crate::{
    auth::{constant_time_str_eq, unix_timestamp_ms},
    error::{CoreError, CoreResult},
    server::ConnectionHub,
};

#[derive(Default)]
pub struct PendingApprovals {
    waiters: Mutex<HashMap<String, oneshot::Sender<(bool, String)>>>,
}

impl PendingApprovals {
    pub async fn register(&self, approval_id: String) -> oneshot::Receiver<(bool, String)> {
        let (tx, rx) = oneshot::channel();
        self.waiters.lock().await.insert(approval_id, tx);
        rx
    }

    pub async fn resolve(&self, approval_id: &str, approved: bool, device_name: String) -> bool {
        if let Some(tx) = self.waiters.lock().await.remove(approval_id) {
            let _ = tx.send((approved, device_name));
            return true;
        }
        false
    }

    pub async fn remove(&self, approval_id: &str) {
        self.waiters.lock().await.remove(approval_id);
    }
}

#[derive(Clone)]
pub struct HookRouterState {
    pub secret: Arc<RwLock<String>>,
    pub hub: Arc<ConnectionHub>,
    pub approvals: Arc<PendingApprovals>,
}

pub fn build_hook_router(state: HookRouterState) -> Router {
    Router::new()
        .route("/hook/health", get(hook_health))
        .route("/hook/notify", post(hook_notify))
        .route("/hook/approval", post(hook_approval))
        .with_state(state)
}

pub async fn start_hook_server(
    port: u16,
    state: HookRouterState,
    cancel: CancellationToken,
) -> CoreResult<SocketAddr> {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let listener = TcpListener::bind(addr)
        .await
        .map_err(|source| CoreError::BindFailed {
            addr: addr.to_string(),
            source,
        })?;
    let bound = listener.local_addr()?;
    let app = build_hook_router(state);

    tokio::spawn(async move {
        info!("loopback webhook server listening on http://{bound}");
        let _ = axum::serve(listener, app)
            .with_graceful_shutdown(async move {
                cancel.cancelled().await;
            })
            .await;
    });

    Ok(bound)
}

async fn verify_secret(headers: &HeaderMap, expected: &RwLock<String>) -> bool {
    let Some(val) = headers
        .get("x-deckbridge-secret")
        .and_then(|v| v.to_str().ok())
    else {
        return false;
    };
    let guard = expected.read().await;
    !guard.is_empty() && constant_time_str_eq(val, &guard)
}

async fn hook_health(State(state): State<HookRouterState>) -> impl IntoResponse {
    let count = state.hub.connected_count().await;
    Json(serde_json::json!({
        "ok": true,
        "connected_devices": count
    }))
}

async fn hook_notify(
    State(state): State<HookRouterState>,
    headers: HeaderMap,
    body: Bytes,
) -> impl IntoResponse {
    if !verify_secret(&headers, &state.secret).await {
        return (
            StatusCode::UNAUTHORIZED,
            Json(ApiErrorResponse {
                code: "unauthorized".to_string(),
                message: "invalid or missing X-DeckBridge-Secret".to_string(),
            }),
        )
            .into_response();
    }

    let req: WebhookNotifyRequest = match serde_json::from_slice(&body) {
        Ok(v) => v,
        Err(e) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(ApiErrorResponse {
                    code: "invalid_payload".to_string(),
                    message: e.to_string(),
                }),
            )
                .into_response();
        }
    };

    let delivered = state
        .hub
        .broadcast(ServerMessage::NotificationToast {
            title: req.title,
            body: req.body,
            level: req.level,
        })
        .await;

    (
        StatusCode::ACCEPTED,
        Json(serde_json::json!({ "delivered_to": delivered })),
    )
        .into_response()
}

async fn hook_approval(
    State(state): State<HookRouterState>,
    headers: HeaderMap,
    body: Bytes,
) -> impl IntoResponse {
    if !verify_secret(&headers, &state.secret).await {
        return (
            StatusCode::UNAUTHORIZED,
            Json(ApiErrorResponse {
                code: "unauthorized".to_string(),
                message: "invalid or missing X-DeckBridge-Secret".to_string(),
            }),
        )
            .into_response();
    }

    let req: WebhookApprovalRequest = match serde_json::from_slice(&body) {
        Ok(v) => v,
        Err(e) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(ApiErrorResponse {
                    code: "invalid_payload".to_string(),
                    message: e.to_string(),
                }),
            )
                .into_response();
        }
    };

    if state.hub.connected_count().await == 0 {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(ApiErrorResponse {
                code: "no_connected_devices".to_string(),
                message: "no DeckBridge mobile devices are currently connected".to_string(),
            }),
        )
            .into_response();
    }

    let approval_id = Uuid::new_v4().to_string();
    let timeout_s = u64::from(req.timeout_s.unwrap_or(60).clamp(5, 300));
    let expires_at_ms = unix_timestamp_ms() + timeout_s * 1000;
    let rx = state.approvals.register(approval_id.clone()).await;

    state
        .hub
        .broadcast(ServerMessage::ApprovalPrompt {
            approval_id: approval_id.clone(),
            source: req.source,
            title: req.title,
            detail: req.detail,
            expires_at_ms,
        })
        .await;

    match tokio::time::timeout(Duration::from_secs(timeout_s), rx).await {
        Ok(Ok((approved, device_name))) => {
            state
                .hub
                .broadcast(ServerMessage::ApprovalResolved {
                    approval_id,
                    reason: ApprovalCloseReason::Answered,
                })
                .await;
            (
                StatusCode::OK,
                Json(WebhookApprovalResponse {
                    approved,
                    responded_by: Some(device_name),
                    reason: ApprovalCloseReason::Answered,
                }),
            )
                .into_response()
        }
        _ => {
            state.approvals.remove(&approval_id).await;
            state
                .hub
                .broadcast(ServerMessage::ApprovalResolved {
                    approval_id,
                    reason: ApprovalCloseReason::TimedOut,
                })
                .await;
            (
                StatusCode::GATEWAY_TIMEOUT,
                Json(WebhookApprovalResponse {
                    approved: false,
                    responded_by: None,
                    reason: ApprovalCloseReason::TimedOut,
                }),
            )
                .into_response()
        }
    }
}
