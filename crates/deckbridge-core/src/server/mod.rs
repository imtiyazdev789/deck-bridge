use std::{collections::HashMap, net::SocketAddr, sync::Arc, time::Duration};

use axum::{
    Json, Router,
    extract::{
        ConnectInfo, State, WebSocketUpgrade,
        ws::{CloseFrame, Message, WebSocket},
    },
    http::{HeaderValue, StatusCode, header},
    response::IntoResponse,
    routing::{get, post},
};
use deckbridge_protocol::{
    ApiErrorResponse, AppSettings, AuthErrorCode, ClientMessage, ConnectedDeviceHealth, DeckLayout,
    HealthResponse, PROTO_VERSION, PairRequest, PairResponse, PairedDeviceSummary, ServerMessage,
    TileState, TransportKind, ws_close_codes,
};
use futures_util::{SinkExt, StreamExt};
use tokio::{
    net::TcpListener,
    sync::{Mutex, RwLock, mpsc},
};
use tokio_util::sync::CancellationToken;
use tracing::{info, warn};

use crate::{
    actions::ActionExecutor,
    auth::{
        HostIdentity, PairingManager, StoredPairedDevice, generate_bearer_token, hash_token_salted,
        unix_timestamp_ms, verify_token_salted,
    },
    error::{CoreError, CoreResult},
    hooks::PendingApprovals,
    telemetry::TelemetryHub,
};

#[derive(Debug, Clone)]
pub enum CoreEvent {
    ServerStateChanged,
    DeviceHealthUpdated(ConnectedDeviceHealth),
    PairingCompleted(PairedDeviceSummary),
    DeviceRevoked(String),
    HealthAlert {
        device_name: String,
        title: String,
        body: String,
    },
    Log(deckbridge_protocol::LogEntry),
}

struct SessionHandle {
    device_id: String,
    tx: mpsc::Sender<ServerMessage>,
    cancel: CancellationToken,
}

#[derive(Default)]
pub struct ConnectionHub {
    sessions: Mutex<HashMap<u64, SessionHandle>>,
    health: Mutex<HashMap<String, ConnectedDeviceHealth>>,
    next_session_id: Mutex<u64>,
}

impl ConnectionHub {
    pub async fn connected_count(&self) -> u32 {
        self.sessions.lock().await.len() as u32
    }

    pub async fn online_device_ids(&self) -> Vec<String> {
        self.sessions
            .lock()
            .await
            .values()
            .map(|s| s.device_id.clone())
            .collect()
    }

    pub async fn snapshot_health(&self) -> Vec<ConnectedDeviceHealth> {
        self.health.lock().await.values().cloned().collect()
    }

    pub async fn broadcast(&self, msg: ServerMessage) -> usize {
        let senders: Vec<_> = {
            let guard = self.sessions.lock().await;
            guard.values().map(|s| s.tx.clone()).collect()
        };
        let mut sent = 0;
        for tx in senders {
            if tx.send(msg.clone()).await.is_ok() {
                sent += 1;
            }
        }
        sent
    }

    pub async fn disconnect_device(&self, device_id: &str) {
        let cancels: Vec<_> = {
            let guard = self.sessions.lock().await;
            guard
                .values()
                .filter(|s| s.device_id == device_id)
                .map(|s| (s.tx.clone(), s.cancel.clone()))
                .collect()
        };
        for (tx, cancel) in cancels {
            let _ = tx
                .send(ServerMessage::AuthError {
                    code: AuthErrorCode::DeviceRevoked,
                    message: "Device revoked by desktop user".to_string(),
                })
                .await;
            cancel.cancel();
        }
        self.health.lock().await.remove(device_id);
    }

    async fn register(
        &self,
        device_id: String,
        device_name: String,
        transport: TransportKind,
        tx: mpsc::Sender<ServerMessage>,
        cancel: CancellationToken,
    ) -> u64 {
        let mut seq = self.next_session_id.lock().await;
        *seq += 1;
        let id = *seq;
        self.sessions.lock().await.insert(
            id,
            SessionHandle {
                device_id: device_id.clone(),
                tx,
                cancel,
            },
        );
        self.health
            .lock()
            .await
            .entry(device_id.clone())
            .or_insert_with(|| ConnectedDeviceHealth {
                device_id,
                device_name,
                transport,
                battery_pct: 100,
                is_charging: false,
                temp_celsius: None,
                thermal_status: None,
                rtt_ms: None,
                battery_alert: false,
                thermal_alert: false,
                last_updated_ms: unix_timestamp_ms(),
            });
        id
    }

    async fn unregister(&self, session_id: u64) {
        let removed = self.sessions.lock().await.remove(&session_id);
        if let Some(session) = removed {
            let still_online = self
                .sessions
                .lock()
                .await
                .values()
                .any(|s| s.device_id == session.device_id);
            if !still_online {
                self.health.lock().await.remove(&session.device_id);
            }
        }
    }

    async fn update_health(&self, entry: ConnectedDeviceHealth) {
        self.health
            .lock()
            .await
            .insert(entry.device_id.clone(), entry);
    }
}

#[derive(Clone)]
pub struct LanServerState {
    pub host_name: String,
    pub identity: HostIdentity,
    pub pairing: Arc<Mutex<PairingManager>>,
    pub paired_devices: Arc<RwLock<HashMap<String, StoredPairedDevice>>>,
    pub layout: Arc<RwLock<DeckLayout>>,
    pub tile_states: Arc<RwLock<HashMap<String, TileState>>>,
    pub actions: Arc<ActionExecutor>,
    pub telemetry: TelemetryHub,
    pub hub: Arc<ConnectionHub>,
    pub approvals: Arc<PendingApprovals>,
    pub settings: Arc<RwLock<AppSettings>>,
    pub events_tx: tokio::sync::broadcast::Sender<CoreEvent>,
}

pub fn build_lan_router(state: LanServerState) -> Router {
    Router::new()
        .route("/api/health", get(handle_health))
        .route("/api/pair", post(handle_pair))
        .route("/ws", get(handle_ws_upgrade))
        .with_state(state)
}

pub async fn start_lan_server(
    bind_addr: SocketAddr,
    state: LanServerState,
    cancel: CancellationToken,
) -> CoreResult<SocketAddr> {
    let listener = TcpListener::bind(bind_addr)
        .await
        .map_err(|source| CoreError::BindFailed {
            addr: bind_addr.to_string(),
            source,
        })?;
    let local_addr = listener.local_addr()?;
    let app = build_lan_router(state).into_make_service_with_connect_info::<SocketAddr>();

    tokio::spawn(async move {
        info!("LAN server listening on http://{local_addr}");
        let _ = axum::serve(listener, app)
            .with_graceful_shutdown(async move {
                cancel.cancelled().await;
            })
            .await;
    });

    Ok(local_addr)
}

async fn handle_health(State(state): State<LanServerState>) -> impl IntoResponse {
    let pairing_active = state.pairing.lock().await.is_pairing_active();
    Json(HealthResponse {
        service: "deckbridge".to_string(),
        protocol_version: PROTO_VERSION,
        host_name: state.host_name.clone(),
        host_fp: state.identity.fingerprint.clone(),
        pairing_active,
        app_version: env!("CARGO_PKG_VERSION").to_string(),
    })
}

async fn handle_pair(
    State(state): State<LanServerState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    Json(req): Json<PairRequest>,
) -> impl IntoResponse {
    if req.device_id.trim().is_empty() || req.device_name.trim().is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(ApiErrorResponse {
                code: "invalid_request".to_string(),
                message: "device_id and device_name are required".to_string(),
            }),
        )
            .into_response();
    }

    let verify_result = {
        let mut pairing = state.pairing.lock().await;
        pairing.verify_pin_and_consume(peer.ip(), &req.pin)
    };

    match verify_result {
        Ok(()) => {}
        Err(CoreError::RateLimited { retry_after_s }) => {
            let mut resp = (
                StatusCode::TOO_MANY_REQUESTS,
                Json(ApiErrorResponse {
                    code: "rate_limited".to_string(),
                    message: format!("Too many pairing attempts; retry in {retry_after_s}s"),
                }),
            )
                .into_response();
            if let Ok(val) = HeaderValue::from_str(&retry_after_s.to_string()) {
                resp.headers_mut().insert(header::RETRY_AFTER, val);
            }
            return resp;
        }
        Err(CoreError::Pairing(code)) if code == "pairing_not_active" => {
            return (
                StatusCode::CONFLICT,
                Json(ApiErrorResponse {
                    code,
                    message: "No active pairing session on desktop".to_string(),
                }),
            )
                .into_response();
        }
        Err(err) => {
            return (
                StatusCode::UNAUTHORIZED,
                Json(ApiErrorResponse {
                    code: "invalid_or_expired_pin".to_string(),
                    message: err.to_string(),
                }),
            )
                .into_response();
        }
    }

    let raw_token = generate_bearer_token();
    let (salt_hex, hash_hex) = hash_token_salted(&raw_token);
    let now_ms = unix_timestamp_ms();

    let stored = StoredPairedDevice {
        device_id: req.device_id.clone(),
        device_name: req.device_name.clone(),
        token_salt_hex: salt_hex,
        token_hash_hex: hash_hex,
        paired_at_ms: now_ms,
        last_seen_ms: now_ms,
    };
    state
        .paired_devices
        .write()
        .await
        .insert(req.device_id.clone(), stored);

    let _ = state
        .events_tx
        .send(CoreEvent::PairingCompleted(PairedDeviceSummary {
            device_id: req.device_id,
            device_name: req.device_name,
            paired_at_ms: now_ms,
            last_seen_ms: now_ms,
            online: false,
        }));

    (
        StatusCode::OK,
        Json(PairResponse {
            token: raw_token,
            host_name: state.host_name.clone(),
            host_fp: state.identity.fingerprint.clone(),
            protocol_version: PROTO_VERSION,
        }),
    )
        .into_response()
}

async fn handle_ws_upgrade(
    ws: WebSocketUpgrade,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    State(state): State<LanServerState>,
) -> impl IntoResponse {
    ws.on_upgrade(move |socket| run_ws_session(socket, peer, state))
}

async fn run_ws_session(mut socket: WebSocket, peer: SocketAddr, state: LanServerState) {
    let auth_frame = tokio::time::timeout(Duration::from_secs(5), socket.recv()).await;
    let first_msg = match auth_frame {
        Ok(Some(Ok(Message::Text(text)))) => serde_json::from_str::<ClientMessage>(&text),
        Ok(_) | Err(_) => {
            let _ = socket
                .send(Message::Close(Some(CloseFrame {
                    code: ws_close_codes::AUTH_TIMEOUT,
                    reason: "auth_hello timeout".into(),
                })))
                .await;
            return;
        }
    };

    let (device_id, token, protocol_version) = match first_msg {
        Ok(ClientMessage::AuthHello {
            device_id,
            token,
            protocol_version,
            ..
        }) => (device_id, token, protocol_version),
        _ => {
            let _ = socket
                .send(Message::Close(Some(CloseFrame {
                    code: ws_close_codes::UNAUTHORIZED,
                    reason: "expected auth_hello".into(),
                })))
                .await;
            return;
        }
    };

    if protocol_version != PROTO_VERSION {
        let err_msg = ServerMessage::AuthError {
            code: AuthErrorCode::UnsupportedProtocol,
            message: format!("Expected protocol v{PROTO_VERSION}, got v{protocol_version}"),
        };
        if let Ok(json) = serde_json::to_string(&err_msg) {
            let _ = socket.send(Message::Text(json.into())).await;
        }
        let _ = socket
            .send(Message::Close(Some(CloseFrame {
                code: ws_close_codes::UNSUPPORTED_PROTOCOL,
                reason: "unsupported protocol".into(),
            })))
            .await;
        return;
    }

    let device_name = {
        let mut devices = state.paired_devices.write().await;
        match devices.get_mut(&device_id) {
            Some(entry)
                if verify_token_salted(&token, &entry.token_salt_hex, &entry.token_hash_hex) =>
            {
                entry.last_seen_ms = unix_timestamp_ms();
                entry.device_name.clone()
            }
            Some(_) => {
                let err_msg = ServerMessage::AuthError {
                    code: AuthErrorCode::InvalidToken,
                    message: "Invalid bearer token".to_string(),
                };
                if let Ok(json) = serde_json::to_string(&err_msg) {
                    let _ = socket.send(Message::Text(json.into())).await;
                }
                let _ = socket
                    .send(Message::Close(Some(CloseFrame {
                        code: ws_close_codes::UNAUTHORIZED,
                        reason: "unauthorized".into(),
                    })))
                    .await;
                return;
            }
            None => {
                let err_msg = ServerMessage::AuthError {
                    code: AuthErrorCode::DeviceRevoked,
                    message: "Device not paired or revoked".to_string(),
                };
                if let Ok(json) = serde_json::to_string(&err_msg) {
                    let _ = socket.send(Message::Text(json.into())).await;
                }
                let _ = socket
                    .send(Message::Close(Some(CloseFrame {
                        code: ws_close_codes::DEVICE_REVOKED,
                        reason: "device revoked".into(),
                    })))
                    .await;
                return;
            }
        }
    };

    let transport = if peer.ip().is_loopback() {
        TransportKind::UsbAdb
    } else {
        TransportKind::WifiLan
    };

    let (out_tx, mut out_rx) = mpsc::channel::<ServerMessage>(64);
    let session_cancel = CancellationToken::new();
    let session_id = state
        .hub
        .register(
            device_id.clone(),
            device_name.clone(),
            transport,
            out_tx.clone(),
            session_cancel.clone(),
        )
        .await;

    let active_layout = state.layout.read().await.clone();
    let tile_states: Vec<TileState> = state.tile_states.read().await.values().cloned().collect();
    let _ = out_tx
        .send(ServerMessage::AuthOk {
            host_name: state.host_name.clone(),
            host_fp: state.identity.fingerprint.clone(),
            active_layout,
            tile_states,
        })
        .await;

    let _ = state.events_tx.send(CoreEvent::ServerStateChanged);
    let mut telemetry_rx = state.telemetry.subscribe();

    let (mut ws_sink, mut ws_stream) = socket.split();

    let writer_cancel = session_cancel.clone();
    let writer = tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = writer_cancel.cancelled() => {
                    let _ = ws_sink.send(Message::Close(Some(CloseFrame {
                        code: ws_close_codes::DEVICE_REVOKED,
                        reason: "session terminated".into(),
                    }))).await;
                    break;
                }
                Some(msg) = out_rx.recv() => {
                    if let Ok(json) = serde_json::to_string(&msg)
                        && ws_sink.send(Message::Text(json.into())).await.is_err()
                    {
                        break;
                    }
                }
                Ok(tmsg) = telemetry_rx.recv() => {
                    if let Ok(json) = serde_json::to_string(&tmsg)
                        && ws_sink.send(Message::Text(json.into())).await.is_err()
                    {
                        break;
                    }
                }
            }
        }
    });

    while let Some(frame_res) = tokio::select! {
        _ = session_cancel.cancelled() => None,
        next = ws_stream.next() => next,
    } {
        match frame_res {
            Ok(Message::Text(text)) => {
                if let Ok(msg) = serde_json::from_str::<ClientMessage>(&text) {
                    handle_client_message(
                        &state,
                        &device_id,
                        &device_name,
                        transport,
                        &out_tx,
                        msg,
                    )
                    .await;
                }
            }
            Ok(Message::Close(_)) | Err(_) => break,
            _ => {}
        }
    }

    session_cancel.cancel();
    let _ = writer.await;
    state.hub.unregister(session_id).await;
    let _ = state.events_tx.send(CoreEvent::ServerStateChanged);
}

async fn handle_client_message(
    state: &LanServerState,
    device_id: &str,
    device_name: &str,
    transport: TransportKind,
    out_tx: &mpsc::Sender<ServerMessage>,
    msg: ClientMessage,
) {
    match msg {
        ClientMessage::Ping { seq } => {
            let _ = out_tx.send(ServerMessage::Pong { seq }).await;
        }
        ClientMessage::ActionInvoke {
            request_id,
            action_id,
            params,
        } => {
            let outcome = state.actions.execute(&action_id, params).await;
            let resp = match outcome {
                Ok(res) => {
                    if res.toggle_state.is_some() || res.exit_code.is_some() {
                        let matching_tiles: Vec<String> = {
                            let layout = state.layout.read().await;
                            layout
                                .pages
                                .iter()
                                .flat_map(|p| p.tiles.iter())
                                .filter(|t| {
                                    t.action_id.as_deref() == Some(action_id.as_str())
                                        || (action_id == "system.mute"
                                            && matches!(
                                                t.widget,
                                                deckbridge_protocol::WidgetKind::VolumeSlider
                                            ))
                                })
                                .map(|t| t.id.clone())
                                .collect()
                        };
                        for tile_id in matching_tiles {
                            let tile_state = TileState {
                                tile_id: tile_id.clone(),
                                active: res.toggle_state,
                                badge_text: Some(res.message.clone()),
                                exit_code: res.exit_code,
                            };
                            state
                                .tile_states
                                .write()
                                .await
                                .insert(tile_id, tile_state.clone());
                            state
                                .hub
                                .broadcast(ServerMessage::TileStateUpdated { state: tile_state })
                                .await;
                        }
                    }
                    ServerMessage::ActionResult {
                        request_id,
                        ok: true,
                        error: None,
                        haptic: Some(res.haptic),
                    }
                }
                Err(err) => {
                    warn!("action '{action_id}' failed: {err}");
                    ServerMessage::ActionResult {
                        request_id,
                        ok: false,
                        error: Some(err.to_string()),
                        haptic: Some(deckbridge_protocol::HapticKind::Error),
                    }
                }
            };
            let _ = out_tx.send(resp).await;
        }
        ClientMessage::DeviceHealth {
            battery_pct,
            is_charging,
            temp_celsius,
            thermal_status,
        } => {
            let cfg = state.settings.read().await.clone();
            let battery_alert = is_charging && battery_pct >= cfg.battery_cap_pct;
            let thermal_alert = temp_celsius.is_some_and(|t| t >= cfg.thermal_cap_c);

            let health = ConnectedDeviceHealth {
                device_id: device_id.to_string(),
                device_name: device_name.to_string(),
                transport,
                battery_pct,
                is_charging,
                temp_celsius,
                thermal_status,
                rtt_ms: None,
                battery_alert,
                thermal_alert,
                last_updated_ms: unix_timestamp_ms(),
            };
            state.hub.update_health(health.clone()).await;
            let _ = state.events_tx.send(CoreEvent::DeviceHealthUpdated(health));

            if cfg.health_notifications_enabled {
                if thermal_alert {
                    let _ = state.events_tx.send(CoreEvent::HealthAlert {
                        device_name: device_name.to_string(),
                        title: format!("{device_name} Thermal Warning"),
                        body: format!(
                            "Battery temperature reached {:.1}°C (threshold {:.1}°C)",
                            temp_celsius.unwrap_or_default(),
                            cfg.thermal_cap_c
                        ),
                    });
                } else if battery_alert {
                    let _ = state.events_tx.send(CoreEvent::HealthAlert {
                        device_name: device_name.to_string(),
                        title: format!("{device_name} Charge Limit Reached"),
                        body: format!(
                            "Battery at {battery_pct}% while charging (cap {}%). Unplug to extend battery life.",
                            cfg.battery_cap_pct
                        ),
                    });
                }
            }
        }
        ClientMessage::ApprovalResponse {
            approval_id,
            approved,
        } => {
            state
                .approvals
                .resolve(&approval_id, approved, device_name.to_string())
                .await;
        }
        ClientMessage::AuthHello { .. } => {}
    }
}
