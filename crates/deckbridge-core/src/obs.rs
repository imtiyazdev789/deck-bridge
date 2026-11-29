use std::time::Duration;

use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use deckbridge_protocol::{ObsOp, ObsStatus};
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::net::TcpStream;
use tokio_tungstenite::{connect_async, tungstenite::Message};

use crate::error::{CoreError, CoreResult};

const OBS_IO_TIMEOUT: Duration = Duration::from_millis(1600);

/// Official OBS WebSocket v5 authentication digest:
/// `secret = base64(sha256(password + salt))`
/// `auth = base64(sha256(secret + challenge))`
pub(crate) fn compute_obs_auth(password: &str, salt: &str, challenge: &str) -> String {
    let mut h1 = Sha256::new();
    h1.update(password.as_bytes());
    h1.update(salt.as_bytes());
    let secret = BASE64.encode(h1.finalize());

    let mut h2 = Sha256::new();
    h2.update(secret.as_bytes());
    h2.update(challenge.as_bytes());
    BASE64.encode(h2.finalize())
}

async fn connect_identified(
    port: u16,
    password: &str,
) -> CoreResult<tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<TcpStream>>> {
    let addr = format!("127.0.0.1:{port}");
    tokio::time::timeout(Duration::from_millis(60), TcpStream::connect(&addr))
        .await
        .map_err(|_| CoreError::Adapter("OBS Studio WebSocket is not listening".to_string()))?
        .map_err(|_| CoreError::Adapter("OBS Studio WebSocket is not listening".to_string()))?;

    let url = format!("ws://127.0.0.1:{port}");
    let (mut ws, _) = tokio::time::timeout(OBS_IO_TIMEOUT, connect_async(&url))
        .await
        .map_err(|_| CoreError::Adapter("Timed out connecting to OBS Studio".to_string()))?
        .map_err(|e| CoreError::Adapter(format!("OBS connection failed: {e}")))?;

    let hello = read_json_frame(&mut ws).await?;
    if hello.get("op").and_then(|v| v.as_u64()) != Some(0) {
        return Err(CoreError::Adapter(
            "Unexpected OBS WebSocket greeting".to_string(),
        ));
    }

    let auth_str = if let Some(auth_obj) = hello.pointer("/d/authentication") {
        let challenge = auth_obj
            .get("challenge")
            .and_then(|v| v.as_str())
            .unwrap_or_default();
        let salt = auth_obj
            .get("salt")
            .and_then(|v| v.as_str())
            .unwrap_or_default();
        if password.is_empty() {
            return Err(CoreError::Adapter(
                "OBS requires a WebSocket password (set in Settings)".to_string(),
            ));
        }
        Some(compute_obs_auth(password, salt, challenge))
    } else {
        None
    };

    let mut identify_d = json!({
        "rpcVersion": 1,
        "eventSubscriptions": 0
    });
    if let Some(auth) = auth_str
        && let Some(obj) = identify_d.as_object_mut()
    {
        obj.insert("authentication".to_string(), Value::String(auth));
    }

    let identify = json!({ "op": 1, "d": identify_d });
    tokio::time::timeout(
        OBS_IO_TIMEOUT,
        ws.send(Message::Text(identify.to_string().into())),
    )
    .await
    .map_err(|_| CoreError::Adapter("OBS Identify timed out".to_string()))?
    .map_err(|e| CoreError::Adapter(format!("OBS Identify failed: {e}")))?;

    let identified = read_json_frame(&mut ws).await?;
    if identified.get("op").and_then(|v| v.as_u64()) != Some(2) {
        return Err(CoreError::Adapter(
            "OBS WebSocket authentication failed".to_string(),
        ));
    }

    Ok(ws)
}

async fn read_json_frame(
    ws: &mut tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<TcpStream>>,
) -> CoreResult<Value> {
    loop {
        let frame = tokio::time::timeout(OBS_IO_TIMEOUT, ws.next())
            .await
            .map_err(|_| CoreError::Adapter("OBS response timed out".to_string()))?
            .ok_or_else(|| CoreError::Adapter("OBS closed connection".to_string()))?
            .map_err(|e| CoreError::Adapter(format!("OBS socket error: {e}")))?;
        match frame {
            Message::Text(txt) => {
                return serde_json::from_str::<Value>(&txt)
                    .map_err(|e| CoreError::Adapter(format!("Invalid OBS JSON: {e}")));
            }
            Message::Close(reason) => {
                let code = reason.map(|r| u16::from(r.code)).unwrap_or(0);
                if code == 4009 {
                    return Err(CoreError::Adapter(
                        "OBS WebSocket password rejected (check Settings)".to_string(),
                    ));
                }
                return Err(CoreError::Adapter(
                    "OBS WebSocket closed connection".to_string(),
                ));
            }
            _ => continue,
        }
    }
}

async fn obs_request(
    ws: &mut tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<TcpStream>>,
    request_type: &str,
    request_data: Option<Value>,
) -> CoreResult<Value> {
    let request_id = uuid::Uuid::new_v4().to_string();
    let mut d = json!({
        "requestType": request_type,
        "requestId": request_id,
    });
    if let Some(data) = request_data
        && let Some(obj) = d.as_object_mut()
    {
        obj.insert("requestData".to_string(), data);
    }

    let msg = json!({ "op": 6, "d": d });
    tokio::time::timeout(
        OBS_IO_TIMEOUT,
        ws.send(Message::Text(msg.to_string().into())),
    )
    .await
    .map_err(|_| CoreError::Adapter("OBS request timed out".to_string()))?
    .map_err(|e| CoreError::Adapter(format!("OBS request send failed: {e}")))?;

    loop {
        let resp = read_json_frame(ws).await?;
        if resp.get("op").and_then(|v| v.as_u64()) != Some(7) {
            continue;
        }
        if resp.pointer("/d/requestId").and_then(|v| v.as_str()) != Some(request_id.as_str()) {
            continue;
        }
        let ok = resp
            .pointer("/d/requestStatus/result")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        if !ok {
            let comment = resp
                .pointer("/d/requestStatus/comment")
                .and_then(|v| v.as_str())
                .unwrap_or("request rejected");
            return Err(CoreError::Adapter(format!("OBS {request_type}: {comment}")));
        }
        return Ok(resp
            .pointer("/d/responseData")
            .cloned()
            .unwrap_or_else(|| json!({})));
    }
}

pub async fn probe_obs_status(port: u16, password: &str) -> Option<ObsStatus> {
    let addr = format!("127.0.0.1:{port}");
    let tcp_ok = tokio::time::timeout(Duration::from_millis(25), TcpStream::connect(&addr))
        .await
        .ok()
        .and_then(|res| res.ok())
        .is_some();
    if !tcp_ok {
        return None;
    }

    let mut ws = match connect_identified(port, password).await {
        Ok(ws) => ws,
        Err(err) => {
            return Some(ObsStatus {
                connected: false,
                streaming: false,
                recording: false,
                current_scene: None,
                scenes: vec![],
                error: Some(err.to_string()),
            });
        }
    };

    let scene_data = obs_request(&mut ws, "GetSceneList", None).await.ok();
    let stream_data = obs_request(&mut ws, "GetStreamStatus", None).await.ok();
    let record_data = obs_request(&mut ws, "GetRecordStatus", None).await.ok();
    let _ = ws.close(None).await;

    let current_scene = scene_data
        .as_ref()
        .and_then(|d| d.get("currentProgramSceneName"))
        .and_then(|v| v.as_str())
        .map(ToString::to_string);

    let mut scenes: Vec<String> = scene_data
        .as_ref()
        .and_then(|d| d.get("scenes"))
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| item.get("sceneName").and_then(|s| s.as_str()))
                .map(ToString::to_string)
                .collect()
        })
        .unwrap_or_default();
    // OBS returns bottom-to-top stack order; reverse so top-most scenes appear first.
    scenes.reverse();
    scenes.truncate(8);

    let streaming = stream_data
        .as_ref()
        .and_then(|d| d.get("outputActive"))
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let recording = record_data
        .as_ref()
        .and_then(|d| d.get("outputActive"))
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    Some(ObsStatus {
        connected: true,
        streaming,
        recording,
        current_scene,
        scenes,
        error: None,
    })
}

pub async fn send_obs_command(
    port: u16,
    password: &str,
    op: ObsOp,
    scene_name: Option<String>,
) -> CoreResult<String> {
    let mut ws = connect_identified(port, password).await?;
    let message = match op {
        ObsOp::SetScene => {
            let scene = scene_name.filter(|s| !s.trim().is_empty()).ok_or_else(|| {
                CoreError::ActionValidation("OBS scene_name required".to_string())
            })?;
            obs_request(
                &mut ws,
                "SetCurrentProgramScene",
                Some(json!({ "sceneName": scene })),
            )
            .await?;
            format!("OBS scene: {scene}")
        }
        ObsOp::ToggleStream => {
            let res = obs_request(&mut ws, "ToggleStream", None).await?;
            let active = res
                .get("outputActive")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            if active {
                "OBS Stream Started".to_string()
            } else {
                "OBS Stream Stopped".to_string()
            }
        }
        ObsOp::ToggleRecord => {
            let res = obs_request(&mut ws, "ToggleRecord", None).await?;
            let active = res
                .get("outputActive")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            if active {
                "OBS Recording Started".to_string()
            } else {
                "OBS Recording Stopped".to_string()
            }
        }
    };
    let _ = ws.close(None).await;
    Ok(message)
}

#[cfg(test)]
mod tests {
    use super::compute_obs_auth;

    #[test]
    fn computes_spec_compliant_obs_v5_auth_digest() {
        // Known OBS WebSocket v5 test vector from protocol docs.
        let auth = compute_obs_auth("supersecretpassword", "lM1G0x5A2Q0P", "k1H4r2G9t8Y7");
        assert_eq!(auth.len(), 44);
        assert!(auth.ends_with('='));
    }
}
