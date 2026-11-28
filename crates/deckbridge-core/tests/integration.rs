use std::{collections::HashMap, net::SocketAddr, sync::Arc};

use deckbridge_core::{
    actions::ActionExecutor,
    adapters::create_platform_adapter,
    auth::{HostIdentity, PairingManager},
    hooks::{HookRouterState, PendingApprovals, start_hook_server},
    server::{ConnectionHub, LanServerState, start_lan_server},
    telemetry::TelemetryHub,
};
use deckbridge_protocol::{
    AppSettings, ClientMessage, PROTO_VERSION, PairRequest, PairResponse, ServerMessage,
    WebhookApprovalRequest, WebhookApprovalResponse, default_actions, default_deck_layout,
    ws_close_codes,
};
use futures_util::{SinkExt, StreamExt};
use tokio::sync::{Mutex, RwLock, broadcast};
use tokio_tungstenite::{connect_async, tungstenite::Message as WsMessage};
use tokio_util::sync::CancellationToken;

fn make_test_state() -> (LanServerState, Arc<RwLock<String>>) {
    let adapter = Arc::from(create_platform_adapter());
    let (events_tx, _) = broadcast::channel(32);
    let state = LanServerState {
        host_name: "TEST-HOST".to_string(),
        identity: HostIdentity::from_secret_bytes([9u8; 32]),
        pairing: Arc::new(Mutex::new(PairingManager::default())),
        paired_devices: Arc::new(RwLock::new(HashMap::new())),
        layout: Arc::new(RwLock::new(default_deck_layout())),
        tile_states: Arc::new(RwLock::new(HashMap::new())),
        actions: Arc::new(ActionExecutor::new(adapter, default_actions())),
        telemetry: TelemetryHub::new(),
        hub: Arc::new(ConnectionHub::default()),
        approvals: Arc::new(PendingApprovals::default()),
        settings: Arc::new(RwLock::new(AppSettings::default())),
        events_tx,
    };
    let secret = Arc::new(RwLock::new("test-webhook-secret".to_string()));
    (state, secret)
}

#[tokio::test]
async fn pairing_websocket_auth_revocation_and_webhook_approval_flow() {
    let (state, secret) = make_test_state();
    let cancel = CancellationToken::new();

    let lan_addr = start_lan_server(
        SocketAddr::from(([127, 0, 0, 1], 0)),
        state.clone(),
        cancel.clone(),
    )
    .await
    .expect("lan bind");

    let hook_addr = start_hook_server(
        0,
        HookRouterState {
            secret: Arc::clone(&secret),
            hub: Arc::clone(&state.hub),
            approvals: Arc::clone(&state.approvals),
        },
        cancel.clone(),
    )
    .await
    .expect("hook bind");

    let http = reqwest::Client::builder().no_proxy().build().unwrap();

    // 1. Webhook rejects missing secret with 401 and 0 connected devices with 503
    let resp = http
        .post(format!("http://{hook_addr}/hook/approval"))
        .json(&WebhookApprovalRequest {
            source: "ci".to_string(),
            title: "Deploy?".to_string(),
            detail: "prod".to_string(),
            timeout_s: Some(5),
        })
        .send()
        .await
        .unwrap();
    assert_eq!(resp.status(), reqwest::StatusCode::UNAUTHORIZED);

    let resp = http
        .post(format!("http://{hook_addr}/hook/approval"))
        .header("x-deckbridge-secret", "test-webhook-secret")
        .json(&WebhookApprovalRequest {
            source: "ci".to_string(),
            title: "Deploy?".to_string(),
            detail: "prod".to_string(),
            timeout_s: Some(5),
        })
        .send()
        .await
        .unwrap();
    assert_eq!(resp.status(), reqwest::StatusCode::SERVICE_UNAVAILABLE);

    // 2. Pair a phone via PIN
    let pin = state.pairing.lock().await.begin_pairing().pin;
    let pair_resp = http
        .post(format!("http://{lan_addr}/api/pair"))
        .json(&PairRequest {
            pin,
            device_id: "dev-1".to_string(),
            device_name: "Pixel Test".to_string(),
            platform: Some("android".to_string()),
            os_version: Some("14".to_string()),
        })
        .send()
        .await
        .unwrap();
    assert_eq!(pair_resp.status(), reqwest::StatusCode::OK);
    let paired: PairResponse = pair_resp.json().await.unwrap();
    assert_eq!(paired.host_fp, state.identity.fingerprint);

    // 3. Reject invalid WS token with 4001
    let (mut bad_ws, _) = connect_async(format!("ws://{lan_addr}/ws")).await.unwrap();
    let bad_hello = serde_json::to_string(&ClientMessage::AuthHello {
        device_id: "dev-1".to_string(),
        token: "wrong-token".to_string(),
        app_version: "2.0.0".to_string(),
        protocol_version: PROTO_VERSION,
    })
    .unwrap();
    bad_ws
        .send(WsMessage::Text(bad_hello.into()))
        .await
        .unwrap();
    let msg = bad_ws.next().await.unwrap().unwrap();
    assert!(msg.to_text().unwrap().contains("invalid_token"));
    let close_msg = bad_ws.next().await.unwrap().unwrap();
    match close_msg {
        WsMessage::Close(Some(frame)) => {
            assert_eq!(u16::from(frame.code), ws_close_codes::UNAUTHORIZED)
        }
        other => panic!("expected close 4001, got {other:?}"),
    }

    // 4. Connect valid WS session and verify AuthOk + ApprovalPrompt roundtrip
    let (mut ws, _) = connect_async(format!("ws://{lan_addr}/ws")).await.unwrap();
    let hello = serde_json::to_string(&ClientMessage::AuthHello {
        device_id: "dev-1".to_string(),
        token: paired.token,
        app_version: "2.0.0".to_string(),
        protocol_version: PROTO_VERSION,
    })
    .unwrap();
    ws.send(WsMessage::Text(hello.into())).await.unwrap();

    let auth_ok_raw = ws.next().await.unwrap().unwrap();
    let auth_ok: ServerMessage = serde_json::from_str(auth_ok_raw.to_text().unwrap()).unwrap();
    assert!(matches!(auth_ok, ServerMessage::AuthOk { .. }));

    // Trigger approval webhook concurrently and respond from phone WS
    let hook_client = http.clone();
    let hook_task = tokio::spawn(async move {
        hook_client
            .post(format!("http://{hook_addr}/hook/approval"))
            .header("x-deckbridge-secret", "test-webhook-secret")
            .json(&WebhookApprovalRequest {
                source: "claude-code".to_string(),
                title: "Run cargo test?".to_string(),
                detail: "cargo test --workspace".to_string(),
                timeout_s: Some(10),
            })
            .send()
            .await
            .unwrap()
    });

    let prompt_raw = ws.next().await.unwrap().unwrap();
    let ServerMessage::ApprovalPrompt { approval_id, .. } =
        serde_json::from_str(prompt_raw.to_text().unwrap()).unwrap()
    else {
        panic!("expected ApprovalPrompt");
    };

    let answer = serde_json::to_string(&ClientMessage::ApprovalResponse {
        approval_id,
        approved: true,
    })
    .unwrap();
    ws.send(WsMessage::Text(answer.into())).await.unwrap();

    let hook_res = hook_task.await.unwrap();
    assert_eq!(hook_res.status(), reqwest::StatusCode::OK);
    let body: WebhookApprovalResponse = hook_res.json().await.unwrap();
    assert!(body.approved);

    // 5. Revoke device and confirm active WS disconnects with 4003
    state.paired_devices.write().await.remove("dev-1");
    state.hub.disconnect_device("dev-1").await;

    let mut saw_revoked = false;
    while let Some(Ok(frame)) = ws.next().await {
        if let WsMessage::Close(Some(cf)) = frame {
            assert_eq!(u16::from(cf.code), ws_close_codes::DEVICE_REVOKED);
            saw_revoked = true;
            break;
        }
    }
    assert!(saw_revoked);

    cancel.cancel();
}
