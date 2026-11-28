use std::sync::Arc;

use deckbridge_core::CoreEngine;
use deckbridge_protocol::{
    ActionDefinition, ActionParams, ActionTestResult, AdbTunnelStatus, AppSettings, AppSnapshot,
    ConnectedDeviceHealth, DeckLayout, DeckLayoutState, DiagnosticsReport, LogEntry,
    PairedDeviceSummary, PairingSessionInfo, ServerStatusSnapshot, WebhookConfigView,
};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};
use tauri_plugin_autostart::ManagerExt;
use tauri_specta::Event;

use crate::storage::{load_persisted_state, persist_webhook_secret, save_persisted_state};

pub struct AppState {
    pub core: Arc<CoreEngine>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct ServerStatusChangedEvent(pub ServerStatusSnapshot);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct DeviceHealthUpdatedEvent(pub ConnectedDeviceHealth);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct PairingCompletedEvent(pub PairedDeviceSummary);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct DiagnosticsLogEvent(pub LogEntry);

async fn sync_store(app: &AppHandle, core: &CoreEngine) {
    let mut persisted = load_persisted_state(app);
    persisted.settings = core.get_settings().await;
    persisted.paired_devices = core.export_stored_devices().await;
    persisted.layout = Some(core.get_layout_state().await.committed);
    persisted.actions = Some(core.list_actions().await);
    save_persisted_state(app, &persisted);
}

#[tauri::command]
#[specta::specta]
pub async fn get_app_snapshot(state: State<'_, AppState>) -> Result<AppSnapshot, String> {
    Ok(state.core.snapshot().await)
}

#[tauri::command]
#[specta::specta]
pub async fn start_server(
    app: AppHandle,
    state: State<'_, AppState>,
    port: u16,
) -> Result<ServerStatusSnapshot, String> {
    let status = state
        .core
        .start_server(Some(port))
        .await
        .map_err(|e| e.to_string())?;
    sync_store(&app, &state.core).await;
    Ok(status)
}

#[tauri::command]
#[specta::specta]
pub async fn stop_server(state: State<'_, AppState>) -> Result<ServerStatusSnapshot, String> {
    state.core.stop_server().await;
    Ok(state.core.server_status().await)
}

#[tauri::command]
#[specta::specta]
pub async fn begin_pairing(state: State<'_, AppState>) -> Result<PairingSessionInfo, String> {
    Ok(state.core.begin_pairing().await)
}

#[tauri::command]
#[specta::specta]
pub async fn cancel_pairing(state: State<'_, AppState>) -> Result<(), String> {
    state.core.cancel_pairing().await;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub async fn toggle_adb_tunnel(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<AdbTunnelStatus, String> {
    let res = state
        .core
        .set_adb_tunnel(enabled)
        .await
        .map_err(|e| e.to_string())?;
    sync_store(&app, &state.core).await;
    Ok(res)
}

#[tauri::command]
#[specta::specta]
pub async fn list_paired_devices(
    state: State<'_, AppState>,
) -> Result<Vec<PairedDeviceSummary>, String> {
    Ok(state.core.list_paired_devices().await)
}

#[tauri::command]
#[specta::specta]
pub async fn rename_device(
    app: AppHandle,
    state: State<'_, AppState>,
    device_id: String,
    name: String,
) -> Result<(), String> {
    state
        .core
        .rename_device(&device_id, name)
        .await
        .map_err(|e| e.to_string())?;
    sync_store(&app, &state.core).await;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub async fn revoke_device(
    app: AppHandle,
    state: State<'_, AppState>,
    device_id: String,
) -> Result<(), String> {
    state
        .core
        .revoke_device(&device_id)
        .await
        .map_err(|e| e.to_string())?;
    sync_store(&app, &state.core).await;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub async fn get_layout(state: State<'_, AppState>) -> Result<DeckLayoutState, String> {
    Ok(state.core.get_layout_state().await)
}

#[tauri::command]
#[specta::specta]
pub async fn save_layout_draft(
    state: State<'_, AppState>,
    layout: DeckLayout,
) -> Result<(), String> {
    state.core.save_layout_draft(layout).await;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub async fn publish_layout(
    app: AppHandle,
    state: State<'_, AppState>,
    layout: DeckLayout,
) -> Result<(), String> {
    state.core.publish_layout(layout).await;
    sync_store(&app, &state.core).await;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub async fn list_actions(state: State<'_, AppState>) -> Result<Vec<ActionDefinition>, String> {
    Ok(state.core.list_actions().await)
}

#[tauri::command]
#[specta::specta]
pub async fn upsert_action(
    app: AppHandle,
    state: State<'_, AppState>,
    action: ActionDefinition,
) -> Result<ActionDefinition, String> {
    let saved = state
        .core
        .upsert_action(action)
        .await
        .map_err(|e| e.to_string())?;
    sync_store(&app, &state.core).await;
    Ok(saved)
}

#[tauri::command]
#[specta::specta]
pub async fn delete_action(
    app: AppHandle,
    state: State<'_, AppState>,
    action_id: String,
) -> Result<(), String> {
    state
        .core
        .delete_action(&action_id)
        .await
        .map_err(|e| e.to_string())?;
    sync_store(&app, &state.core).await;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub async fn test_action(
    state: State<'_, AppState>,
    action_id: String,
    params: Option<ActionParams>,
) -> Result<ActionTestResult, String> {
    Ok(state.core.test_action(&action_id, params).await)
}

#[tauri::command]
#[specta::specta]
pub async fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    Ok(state.core.get_settings().await)
}

#[tauri::command]
#[specta::specta]
pub async fn update_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    let autostart = app.autolaunch();
    if settings.launch_minimized_on_startup {
        let _ = autostart.enable();
    } else {
        let _ = autostart.disable();
    }
    let updated = state
        .core
        .update_settings(settings)
        .await
        .map_err(|e| e.to_string())?;
    sync_store(&app, &state.core).await;
    Ok(updated)
}

#[tauri::command]
#[specta::specta]
pub async fn get_webhook_config(state: State<'_, AppState>) -> Result<WebhookConfigView, String> {
    Ok(state.core.webhook_config().await)
}

#[tauri::command]
#[specta::specta]
pub async fn regenerate_webhook_secret(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let next = state.core.regenerate_webhook_secret().await;
    persist_webhook_secret(&app, &next);
    Ok(next)
}

#[tauri::command]
#[specta::specta]
pub async fn run_network_diagnostics(
    state: State<'_, AppState>,
) -> Result<DiagnosticsReport, String> {
    Ok(state.core.run_diagnostics().await)
}

#[tauri::command]
#[specta::specta]
pub async fn get_recent_logs(
    state: State<'_, AppState>,
    limit: u32,
) -> Result<Vec<LogEntry>, String> {
    Ok(state.core.recent_logs(limit as usize).await)
}
