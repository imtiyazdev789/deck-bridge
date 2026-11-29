pub mod actions;
pub mod adapters;
pub mod ai_monitor;
pub mod auth;
pub mod diagnostics;
pub mod discovery;
pub mod docker;
pub mod error;
pub mod hooks;
pub mod obs;
pub mod server;
pub mod telemetry;

use std::{
    collections::{HashMap, VecDeque},
    net::SocketAddr,
    sync::Arc,
};

use deckbridge_protocol::{
    ActionDefinition, ActionParams, ActionTestResult, AdbTunnelStatus, AppSettings, AppSnapshot,
    DeckLayout, DeckLayoutState, DiagnosticsReport, LogEntry, LogLevel, PairedDeviceSummary,
    PairingSessionInfo, ServerMessage, ServerStateKind, ServerStatusSnapshot, WebhookConfigView,
    default_actions, default_deck_layout,
};
use tokio::sync::{Mutex, RwLock, broadcast};
use tokio_util::sync::CancellationToken;

use crate::{
    actions::ActionExecutor,
    adapters::create_platform_adapter,
    auth::{
        HostIdentity, PairingManager, StoredPairedDevice, generate_webhook_secret,
        unix_timestamp_ms,
    },
    discovery::{AdbManager, MdnsAdvertiser},
    error::{CoreError, CoreResult},
    hooks::{HookRouterState, PendingApprovals, start_hook_server},
    server::{ConnectionHub, CoreEvent, LanServerState, start_lan_server},
    telemetry::TelemetryHub,
};

const MAX_LOG_ENTRIES: usize = 200;

struct RunningServer {
    cancel: CancellationToken,
    port: u16,
    mdns: Option<MdnsAdvertiser>,
    mdns_error: Option<String>,
}

pub struct CoreEngine {
    host_name: String,
    identity: HostIdentity,
    settings: Arc<RwLock<AppSettings>>,
    pairing: Arc<Mutex<PairingManager>>,
    paired_devices: Arc<RwLock<HashMap<String, StoredPairedDevice>>>,
    committed_layout: Arc<RwLock<DeckLayout>>,
    draft_layout: Arc<RwLock<Option<DeckLayout>>>,
    tile_states: Arc<RwLock<HashMap<String, deckbridge_protocol::TileState>>>,
    actions: Arc<ActionExecutor>,
    telemetry: TelemetryHub,
    hub: Arc<ConnectionHub>,
    approvals: Arc<PendingApprovals>,
    webhook_secret: Arc<RwLock<String>>,
    running_lan: Mutex<Option<RunningServer>>,
    running_hook: Mutex<Option<CancellationToken>>,
    adb_status: Mutex<AdbTunnelStatus>,
    logs: Mutex<VecDeque<LogEntry>>,
    events_tx: broadcast::Sender<CoreEvent>,
}

impl CoreEngine {
    pub fn new(
        identity: HostIdentity,
        settings: AppSettings,
        paired: Vec<StoredPairedDevice>,
        layout: Option<DeckLayout>,
        actions: Option<Vec<ActionDefinition>>,
        webhook_secret: Option<String>,
    ) -> Self {
        let host_name =
            sysinfo::System::host_name().unwrap_or_else(|_| "DeckBridge-PC".to_string());
        let adapter = Arc::from(create_platform_adapter());
        let action_list = actions.unwrap_or_else(default_actions);
        let paired_map = paired
            .into_iter()
            .map(|d| (d.device_id.clone(), d))
            .collect();
        let (events_tx, _) = broadcast::channel(128);
        let secret = webhook_secret.unwrap_or_else(generate_webhook_secret);

        let settings_store = Arc::new(RwLock::new(settings));
        Self {
            host_name,
            identity,
            settings: Arc::clone(&settings_store),
            pairing: Arc::new(Mutex::new(PairingManager::default())),
            paired_devices: Arc::new(RwLock::new(paired_map)),
            committed_layout: Arc::new(RwLock::new(layout.unwrap_or_else(default_deck_layout))),
            draft_layout: Arc::new(RwLock::new(None)),
            tile_states: Arc::new(RwLock::new(HashMap::new())),
            actions: Arc::new(ActionExecutor::with_settings(
                Arc::clone(&adapter),
                action_list,
                Arc::clone(&settings_store),
            )),
            telemetry: TelemetryHub::with_deps(adapter, settings_store),
            hub: Arc::new(ConnectionHub::default()),
            approvals: Arc::new(PendingApprovals::default()),
            webhook_secret: Arc::new(RwLock::new(secret)),
            running_lan: Mutex::new(None),
            running_hook: Mutex::new(None),
            adb_status: Mutex::new(AdbTunnelStatus {
                enabled: false,
                adb_available: false,
                attached_devices: vec![],
                active: false,
                last_error: None,
            }),
            logs: Mutex::new(VecDeque::with_capacity(MAX_LOG_ENTRIES)),
            events_tx,
        }
    }

    pub fn subscribe_events(&self) -> broadcast::Receiver<CoreEvent> {
        self.events_tx.subscribe()
    }

    pub fn identity(&self) -> &HostIdentity {
        &self.identity
    }

    pub async fn start_server(&self, port: Option<u16>) -> CoreResult<ServerStatusSnapshot> {
        self.stop_server().await;

        let target_port = {
            let mut s = self.settings.write().await;
            if let Some(p) = port {
                s.server_port = p;
            }
            s.server_port
        };

        let cancel = CancellationToken::new();
        self.telemetry.spawn_loop(cancel.clone());

        let lan_state = LanServerState {
            host_name: self.host_name.clone(),
            identity: self.identity.clone(),
            pairing: Arc::clone(&self.pairing),
            paired_devices: Arc::clone(&self.paired_devices),
            layout: Arc::clone(&self.committed_layout),
            tile_states: Arc::clone(&self.tile_states),
            actions: Arc::clone(&self.actions),
            telemetry: self.telemetry.clone(),
            hub: Arc::clone(&self.hub),
            approvals: Arc::clone(&self.approvals),
            settings: Arc::clone(&self.settings),
            events_tx: self.events_tx.clone(),
        };

        let bind_addr = SocketAddr::from(([0, 0, 0, 0], target_port));
        start_lan_server(bind_addr, lan_state, cancel.clone()).await?;

        let (mdns, mdns_error) =
            match MdnsAdvertiser::start(&self.host_name, target_port, &self.identity.fingerprint) {
                Ok(advertiser) => (Some(advertiser), None),
                Err(err) => {
                    self.push_log(LogLevel::Warn, "mdns", err.clone()).await;
                    (None, Some(err))
                }
            };

        *self.running_lan.lock().await = Some(RunningServer {
            cancel,
            port: target_port,
            mdns,
            mdns_error,
        });

        let cfg = self.settings.read().await.clone();
        if cfg.webhook_enabled {
            let _ = self.start_webhook_listener(cfg.webhook_port).await;
        }
        if cfg.adb_tunnel_enabled {
            let _ = self.set_adb_tunnel(true).await;
        }

        self.push_log(
            LogLevel::Info,
            "server",
            format!("LAN server listening on port {target_port}"),
        )
        .await;
        let _ = self.events_tx.send(CoreEvent::ServerStateChanged);
        Ok(self.server_status().await)
    }

    pub async fn stop_server(&self) {
        let prev = self.running_lan.lock().await.take();
        if let Some(mut srv) = prev {
            srv.cancel.cancel();
            if let Some(mut mdns) = srv.mdns.take() {
                mdns.stop();
            }
            let adb_enabled = self.settings.read().await.adb_tunnel_enabled;
            if adb_enabled {
                let adb = AdbManager::new(self.settings.read().await.adb_path_override.clone());
                *self.adb_status.lock().await = adb.disable_reverse(srv.port);
            }
            self.push_log(LogLevel::Info, "server", "LAN server stopped".to_string())
                .await;
            let _ = self.events_tx.send(CoreEvent::ServerStateChanged);
        }
        self.stop_webhook_listener().await;
    }

    async fn start_webhook_listener(&self, port: u16) -> CoreResult<()> {
        self.stop_webhook_listener().await;
        let cancel = CancellationToken::new();
        let state = HookRouterState {
            secret: Arc::clone(&self.webhook_secret),
            hub: Arc::clone(&self.hub),
            approvals: Arc::clone(&self.approvals),
        };
        start_hook_server(port, state, cancel.clone()).await?;
        *self.running_hook.lock().await = Some(cancel);
        self.push_log(
            LogLevel::Info,
            "webhook",
            format!("Loopback webhook active on 127.0.0.1:{port}"),
        )
        .await;
        Ok(())
    }

    async fn stop_webhook_listener(&self) {
        if let Some(cancel) = self.running_hook.lock().await.take() {
            cancel.cancel();
        }
    }

    pub async fn server_status(&self) -> ServerStatusSnapshot {
        let lan_ips = diagnostics::enumerate_lan_ipv4();
        let connected_count = self.hub.connected_count().await;
        let adb_tunnel = self.adb_status.lock().await.clone();

        let guard = self.running_lan.lock().await;
        match &*guard {
            Some(srv) => ServerStatusSnapshot {
                state: if connected_count > 0 {
                    ServerStateKind::Connected
                } else {
                    ServerStateKind::Listening
                },
                port: srv.port,
                lan_ips,
                host_name: self.host_name.clone(),
                host_fp: self.identity.fingerprint.clone(),
                mdns_active: srv.mdns.is_some(),
                mdns_error: srv.mdns_error.clone(),
                connected_count,
                adb_tunnel,
            },
            None => ServerStatusSnapshot {
                state: ServerStateKind::Stopped,
                port: self.settings.read().await.server_port,
                lan_ips,
                host_name: self.host_name.clone(),
                host_fp: self.identity.fingerprint.clone(),
                mdns_active: false,
                mdns_error: None,
                connected_count: 0,
                adb_tunnel,
            },
        }
    }

    pub async fn begin_pairing(&self) -> PairingSessionInfo {
        let session = self.pairing.lock().await.begin_pairing();
        let lan_ips = diagnostics::enumerate_lan_ipv4();
        let host_ip = lan_ips
            .first()
            .cloned()
            .unwrap_or_else(|| "127.0.0.1".to_string());
        let port = self.settings.read().await.server_port;
        let fp = &self.identity.fingerprint;
        let qr_uri = format!(
            "deckbridge://pair?host={host_ip}&port={port}&pin={}&fp={fp}",
            session.pin
        );
        PairingSessionInfo {
            pin: session.pin,
            qr_uri,
            host_ip,
            port,
            host_fp: fp.clone(),
            expires_at_ms: session.expires_at_ms,
        }
    }

    pub async fn cancel_pairing(&self) {
        self.pairing.lock().await.cancel_pairing();
    }

    pub async fn set_adb_tunnel(&self, enabled: bool) -> CoreResult<AdbTunnelStatus> {
        let (port, adb_path) = {
            let mut s = self.settings.write().await;
            s.adb_tunnel_enabled = enabled;
            (s.server_port, s.adb_path_override.clone())
        };
        let adb = AdbManager::new(adb_path);
        let status = if enabled {
            adb.enable_reverse(port)?
        } else {
            adb.disable_reverse(port)
        };
        *self.adb_status.lock().await = status.clone();
        let _ = self.events_tx.send(CoreEvent::ServerStateChanged);
        Ok(status)
    }

    pub async fn list_paired_devices(&self) -> Vec<PairedDeviceSummary> {
        let online = self.hub.online_device_ids().await;
        let guard = self.paired_devices.read().await;
        let mut out: Vec<_> = guard
            .values()
            .map(|d| PairedDeviceSummary {
                device_id: d.device_id.clone(),
                device_name: d.device_name.clone(),
                paired_at_ms: d.paired_at_ms,
                last_seen_ms: d.last_seen_ms,
                online: online.iter().any(|id| id == &d.device_id),
            })
            .collect();
        out.sort_by_key(|d| std::cmp::Reverse(d.last_seen_ms));
        out
    }

    pub async fn export_stored_devices(&self) -> Vec<StoredPairedDevice> {
        self.paired_devices.read().await.values().cloned().collect()
    }

    pub async fn rename_device(&self, device_id: &str, name: String) -> CoreResult<()> {
        let mut guard = self.paired_devices.write().await;
        let dev = guard
            .get_mut(device_id)
            .ok_or_else(|| CoreError::Pairing("device not found".to_string()))?;
        dev.device_name = name;
        Ok(())
    }

    pub async fn revoke_device(&self, device_id: &str) -> CoreResult<()> {
        self.paired_devices.write().await.remove(device_id);
        self.hub.disconnect_device(device_id).await;
        self.push_log(
            LogLevel::Info,
            "security",
            format!("Revoked paired device {device_id}"),
        )
        .await;
        let _ = self
            .events_tx
            .send(CoreEvent::DeviceRevoked(device_id.to_string()));
        let _ = self.events_tx.send(CoreEvent::ServerStateChanged);
        Ok(())
    }

    pub async fn get_layout_state(&self) -> DeckLayoutState {
        DeckLayoutState {
            committed: self.committed_layout.read().await.clone(),
            draft: self.draft_layout.read().await.clone(),
        }
    }

    pub async fn save_layout_draft(&self, layout: DeckLayout) {
        *self.draft_layout.write().await = Some(layout);
    }

    pub async fn publish_layout(&self, layout: DeckLayout) {
        *self.committed_layout.write().await = layout.clone();
        *self.draft_layout.write().await = None;
        self.hub
            .broadcast(ServerMessage::LayoutUpdated { layout })
            .await;
    }

    pub async fn list_actions(&self) -> Vec<ActionDefinition> {
        self.actions.list().await
    }

    pub async fn upsert_action(&self, action: ActionDefinition) -> CoreResult<ActionDefinition> {
        self.actions.upsert(action).await
    }

    pub async fn delete_action(&self, action_id: &str) -> CoreResult<()> {
        self.actions.delete(action_id).await
    }

    pub async fn test_action(
        &self,
        action_id: &str,
        params: Option<ActionParams>,
    ) -> ActionTestResult {
        self.actions.test(action_id, params).await
    }

    pub async fn get_settings(&self) -> AppSettings {
        self.settings.read().await.clone()
    }

    pub async fn update_settings(&self, next: AppSettings) -> CoreResult<AppSettings> {
        let prev = self.settings.read().await.clone();
        *self.settings.write().await = next.clone();

        if prev.server_port != next.server_port && self.running_lan.lock().await.is_some() {
            self.start_server(Some(next.server_port)).await?;
        } else if prev.webhook_enabled != next.webhook_enabled
            || prev.webhook_port != next.webhook_port
        {
            if next.webhook_enabled {
                self.start_webhook_listener(next.webhook_port).await?;
            } else {
                self.stop_webhook_listener().await;
            }
        }
        Ok(next)
    }

    pub async fn webhook_config(&self) -> WebhookConfigView {
        let settings = self.settings.read().await.clone();
        let secret = self.webhook_secret.read().await.clone();
        let running = self.running_hook.lock().await.is_some();
        WebhookConfigView {
            enabled: settings.webhook_enabled,
            port: settings.webhook_port,
            secret,
            running,
        }
    }

    pub async fn regenerate_webhook_secret(&self) -> String {
        let next = generate_webhook_secret();
        *self.webhook_secret.write().await = next.clone();
        next
    }

    pub async fn run_diagnostics(&self) -> DiagnosticsReport {
        let settings = self.settings.read().await.clone();
        let srv = self.server_status().await;
        let server_running = srv.state != ServerStateKind::Stopped;
        let mdns_status = if srv.mdns_active {
            "Advertising _deckbridge._tcp.local.".to_string()
        } else if let Some(err) = srv.mdns_error {
            format!("Degraded: {err}")
        } else {
            "Stopped".to_string()
        };
        diagnostics::run_diagnostics(
            settings.server_port,
            settings.webhook_port,
            server_running,
            mdns_status,
            settings.adb_path_override,
        )
    }

    pub async fn push_log(&self, level: LogLevel, source: &str, message: String) {
        let entry = LogEntry {
            timestamp_ms: unix_timestamp_ms(),
            level,
            source: source.to_string(),
            message,
        };
        {
            let mut logs = self.logs.lock().await;
            if logs.len() >= MAX_LOG_ENTRIES {
                logs.pop_front();
            }
            logs.push_back(entry.clone());
        }
        let _ = self.events_tx.send(CoreEvent::Log(entry));
    }

    pub async fn recent_logs(&self, limit: usize) -> Vec<LogEntry> {
        let logs = self.logs.lock().await;
        logs.iter().rev().take(limit).cloned().collect()
    }

    pub async fn snapshot(&self) -> AppSnapshot {
        let active_pairing = {
            let mut mgr = self.pairing.lock().await;
            mgr.active_session().map(|s| {
                let lan_ips = diagnostics::enumerate_lan_ipv4();
                let host_ip = lan_ips
                    .first()
                    .cloned()
                    .unwrap_or_else(|| "127.0.0.1".to_string());
                let port = self
                    .running_lan
                    .try_lock()
                    .ok()
                    .and_then(|g| g.as_ref().map(|r| r.port))
                    .unwrap_or(8765);
                PairingSessionInfo {
                    qr_uri: format!(
                        "deckbridge://pair?host={host_ip}&port={port}&pin={}&fp={}",
                        s.pin, self.identity.fingerprint
                    ),
                    pin: s.pin,
                    host_ip,
                    port,
                    host_fp: self.identity.fingerprint.clone(),
                    expires_at_ms: s.expires_at_ms,
                }
            })
        };

        AppSnapshot {
            server: self.server_status().await,
            settings: self.get_settings().await,
            layout: self.get_layout_state().await,
            actions: self.list_actions().await,
            paired_devices: self.list_paired_devices().await,
            connected_health: self.hub.snapshot_health().await,
            active_pairing,
            webhook: self.webhook_config().await,
            logs: self.recent_logs(50).await,
        }
    }
}
