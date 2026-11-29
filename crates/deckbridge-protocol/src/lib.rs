use serde::{Deserialize, Serialize};
use specta::{Type, Types};

/// Current wire protocol version shared between desktop Rust backend and mobile clients.
pub const PROTO_VERSION: u16 = 2;

/// Standard WebSocket close codes used by DeckBridge `/ws`.
pub mod ws_close_codes {
    pub const NORMAL_CLOSURE: u16 = 1000;
    pub const UNAUTHORIZED: u16 = 4001;
    pub const AUTH_TIMEOUT: u16 = 4002;
    pub const DEVICE_REVOKED: u16 = 4003;
    pub const UNSUPPORTED_PROTOCOL: u16 = 4004;
}

/// Messages sent from the mobile client to the desktop server over `/ws`.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ClientMessage {
    AuthHello {
        device_id: String,
        token: String,
        app_version: String,
        protocol_version: u16,
    },
    ActionInvoke {
        request_id: String,
        action_id: String,
        #[serde(default)]
        params: Option<ActionParams>,
    },
    DeviceHealth {
        battery_pct: u8,
        is_charging: bool,
        temp_celsius: Option<f32>,
        thermal_status: Option<AndroidThermalStatus>,
    },
    ApprovalResponse {
        approval_id: String,
        approved: bool,
    },
    Ping {
        seq: u32,
    },
}

/// Messages sent from the desktop server to connected mobile clients over `/ws`.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ServerMessage {
    AuthOk {
        host_name: String,
        host_fp: String,
        active_layout: DeckLayout,
        tile_states: Vec<TileState>,
    },
    AuthError {
        code: AuthErrorCode,
        message: String,
    },
    TelemetryFastTick {
        #[specta(type = specta_typescript::Number)]
        timestamp_ms: u64,
        #[specta(type = specta_typescript::Number)]
        cpu_load_pct: f32,
        cpu_temp_c: Option<f32>,
        ram_used_mb: u32,
        ram_total_mb: u32,
        gpu_load_pct: Option<f32>,
        gpu_vram_used_mb: Option<u32>,
        gpu_vram_total_mb: Option<u32>,
        gpu_power_watts: Option<f32>,
        gpu_fan_pct: Option<u32>,
        net_rx_kbps: u32,
        net_tx_kbps: u32,
        media: Option<NowPlayingState>,
    },
    TelemetrySlowTick {
        #[specta(type = specta_typescript::Number)]
        timestamp_ms: u64,
        gpu_temp_c: Option<f32>,
        disks: Vec<DiskUsage>,
        top_processes: Vec<ProcessSummary>,
        ai_usage: Vec<AiUsageSummary>,
        audio_outputs: Vec<AudioOutputDevice>,
        dev_ports: Vec<PortStatus>,
        obs: Option<ObsStatus>,
        docker_containers: Vec<DockerContainerInfo>,
    },
    ActionResult {
        request_id: String,
        ok: bool,
        error: Option<String>,
        haptic: Option<HapticKind>,
    },
    LayoutUpdated {
        layout: DeckLayout,
    },
    TileStateUpdated {
        state: TileState,
    },
    ApprovalPrompt {
        approval_id: String,
        source: String,
        title: String,
        detail: String,
        #[specta(type = specta_typescript::Number)]
        expires_at_ms: u64,
    },
    ApprovalResolved {
        approval_id: String,
        reason: ApprovalCloseReason,
    },
    NotificationToast {
        title: String,
        body: String,
        level: ToastLevel,
    },
    Pong {
        seq: u32,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum AuthErrorCode {
    InvalidToken,
    DeviceRevoked,
    UnsupportedProtocol,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum AndroidThermalStatus {
    None,
    Light,
    Moderate,
    Severe,
    Critical,
    Emergency,
    Shutdown,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DiskUsage {
    pub mount_point: String,
    #[specta(type = specta_typescript::Number)]
    pub used_gb: f32,
    #[specta(type = specta_typescript::Number)]
    pub total_gb: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ProcessSummary {
    pub pid: u32,
    pub name: String,
    #[specta(type = specta_typescript::Number)]
    pub cpu_pct: f32,
    pub ram_mb: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct NowPlayingState {
    pub title: String,
    pub artist: Option<String>,
    pub source_app: String,
    pub playing: bool,
    #[specta(type = specta_typescript::Number)]
    pub position_ms: u64,
    #[specta(type = specta_typescript::Number)]
    pub duration_ms: u64,
    pub can_seek: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum AiToolKind {
    ClaudeCode,
    Codex,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum AiSessionStatus {
    Unavailable,
    Idle,
    Active,
    RateLimited,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct AiUsageSummary {
    pub tool: AiToolKind,
    pub status: AiSessionStatus,
    pub active_model: Option<String>,
    #[specta(type = specta_typescript::Number)]
    pub tokens_5h: u64,
    #[specta(type = specta_typescript::Number)]
    pub tokens_today: u64,
    pub turns_5h: u32,
    pub context_pct: Option<f32>,
    pub rate_limit_pct: Option<f32>,
    pub reset_hint: Option<String>,
    pub last_activity_ms: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct AudioOutputDevice {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PortStatus {
    pub port: u16,
    pub label: String,
    pub open: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ObsStatus {
    pub connected: bool,
    pub streaming: bool,
    pub recording: bool,
    pub current_scene: Option<String>,
    pub scenes: Vec<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DockerContainerInfo {
    pub id: String,
    pub name: String,
    pub image: String,
    pub state: String,
    pub status: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ObsOp {
    SetScene,
    ToggleStream,
    ToggleRecord,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum DockerOp {
    Start,
    Stop,
    Restart,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum HapticKind {
    Light,
    Medium,
    Success,
    Warning,
    Error,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ApprovalCloseReason {
    Answered,
    TimedOut,
    Cancelled,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ToastLevel {
    Info,
    Success,
    Warning,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DeckLayout {
    pub version: u32,
    pub orientation: DeckOrientation,
    pub columns: u8,
    pub rows: u8,
    pub pages: Vec<DeckPage>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum DeckOrientation {
    Landscape,
    Portrait,
    Auto,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DeckPage {
    pub id: String,
    pub name: String,
    pub tiles: Vec<DeckTile>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DeckTile {
    pub id: String,
    pub col: u8,
    pub row: u8,
    pub col_span: u8,
    pub row_span: u8,
    pub label: String,
    pub icon: String,
    pub accent_hex: String,
    pub widget: WidgetKind,
    pub action_id: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum WidgetKind {
    ActionButton,
    ToggleButton,
    VolumeSlider,
    BrightnessSlider,
    MediaController,
    NowPlaying,
    CpuGauge,
    RamGauge,
    GpuGauge,
    NetworkMeter,
    DiskList,
    ProcessKiller,
    PomodoroTimer,
    ClockBadge,
    AnalogClock,
    StopwatchTimer,
    CompanionBot,
    SystemOverview,
    BatteryHealth,
    ClaudeUsage,
    CodexUsage,
    AudioOutputSwitcher,
    PortMonitor,
    ClipboardSnippet,
    ObsController,
    DockerMonitor,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct TileState {
    pub tile_id: String,
    pub active: Option<bool>,
    pub badge_text: Option<String>,
    pub exit_code: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ActionParams {
    VolumeSet {
        level_pct: u8,
    },
    VolumeStep {
        delta_pct: i8,
    },
    MediaSeek {
        #[specta(type = specta_typescript::Number)]
        position_ms: u64,
    },
    AudioOutputSet {
        device_id: String,
    },
    ClipboardCopy {
        text: String,
    },
    ObsCommand {
        op: ObsOp,
        scene_name: Option<String>,
    },
    DockerCommand {
        container_id: String,
        op: DockerOp,
    },
    ProcessKill {
        pid: u32,
    },
    SwitchScene {
        scene_name: String,
    },
    TimerCommand {
        op: TimerOp,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum TimerOp {
    Start,
    Pause,
    Reset,
}

/// Allowlisted action definition managed on the desktop and executed by `action_id`.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ActionDefinition {
    pub id: String,
    pub label: String,
    pub kind: ActionKind,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ActionKind {
    SystemVolumeStep {
        delta_pct: i8,
    },
    SystemVolumeSet,
    SystemMuteToggle,
    SystemMicMuteToggle,
    MediaKey {
        key: MediaKeyKind,
    },
    MediaSeek,
    AudioOutputSet,
    ClipboardCopy {
        text: String,
    },
    SystemLock,
    ObsControl,
    DockerControl,
    ProcessKillCapability,
    LaunchApp {
        executable: String,
        args: Vec<String>,
        working_dir: Option<String>,
    },
    LaunchUrl {
        url: String,
    },
    RunScript {
        executable: String,
        args: Vec<String>,
        working_dir: Option<String>,
        report_exit_code: bool,
    },
    PomodoroControl {
        focus_minutes: u16,
        break_minutes: u16,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum MediaKeyKind {
    PlayPause,
    Next,
    Previous,
    Stop,
}

/// HTTP `GET /api/health` payload.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct HealthResponse {
    pub service: String,
    pub protocol_version: u16,
    pub host_name: String,
    pub host_fp: String,
    pub pairing_active: bool,
    pub app_version: String,
}

/// HTTP `POST /api/pair` request payload.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PairRequest {
    pub pin: String,
    pub device_id: String,
    pub device_name: String,
    pub platform: Option<String>,
    pub os_version: Option<String>,
}

/// HTTP `POST /api/pair` success payload.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PairResponse {
    pub token: String,
    pub host_name: String,
    pub host_fp: String,
    pub protocol_version: u16,
}

/// HTTP error envelope returned by LAN/webhook endpoints.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ApiErrorResponse {
    pub code: String,
    pub message: String,
}

/// Localhost `POST /hook/notify` request payload.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct WebhookNotifyRequest {
    pub title: String,
    pub body: String,
    #[serde(default = "default_toast_level")]
    pub level: ToastLevel,
}

fn default_toast_level() -> ToastLevel {
    ToastLevel::Info
}

/// Localhost `POST /hook/approval` request payload.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct WebhookApprovalRequest {
    pub source: String,
    pub title: String,
    pub detail: String,
    pub timeout_s: Option<u32>,
}

/// Localhost `POST /hook/approval` response payload.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct WebhookApprovalResponse {
    pub approved: bool,
    pub responded_by: Option<String>,
    pub reason: ApprovalCloseReason,
}

// ---------------------------------------------------------------------------
// Desktop Tauri IPC & Management DTOs (shared with `apps/desktop`)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ServerStateKind {
    Stopped,
    Listening,
    Connected,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ServerStatusSnapshot {
    pub state: ServerStateKind,
    pub port: u16,
    pub lan_ips: Vec<String>,
    pub host_name: String,
    pub host_fp: String,
    pub mdns_active: bool,
    pub mdns_error: Option<String>,
    pub connected_count: u32,
    pub adb_tunnel: AdbTunnelStatus,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct AdbTunnelStatus {
    pub enabled: bool,
    pub adb_available: bool,
    pub attached_devices: Vec<String>,
    pub active: bool,
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PairingSessionInfo {
    pub pin: String,
    pub qr_uri: String,
    pub host_ip: String,
    pub port: u16,
    pub host_fp: String,
    #[specta(type = specta_typescript::Number)]
    pub expires_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PairedDeviceSummary {
    pub device_id: String,
    pub device_name: String,
    #[specta(type = specta_typescript::Number)]
    pub paired_at_ms: u64,
    #[specta(type = specta_typescript::Number)]
    pub last_seen_ms: u64,
    pub online: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum TransportKind {
    WifiLan,
    UsbAdb,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ConnectedDeviceHealth {
    pub device_id: String,
    pub device_name: String,
    pub transport: TransportKind,
    pub battery_pct: u8,
    pub is_charging: bool,
    pub temp_celsius: Option<f32>,
    pub thermal_status: Option<AndroidThermalStatus>,
    pub rtt_ms: Option<u32>,
    pub battery_alert: bool,
    pub thermal_alert: bool,
    #[specta(type = specta_typescript::Number)]
    pub last_updated_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DeckLayoutState {
    pub committed: DeckLayout,
    pub draft: Option<DeckLayout>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type, Default)]
#[serde(rename_all = "snake_case")]
pub enum ThemeMode {
    System,
    #[default]
    Dark,
    Light,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct AppSettings {
    pub server_port: u16,
    pub auto_start_server: bool,
    pub minimize_to_tray_on_close: bool,
    pub launch_minimized_on_startup: bool,
    pub adb_tunnel_enabled: bool,
    pub adb_path_override: Option<String>,
    pub battery_cap_pct: u8,
    #[specta(type = specta_typescript::Number)]
    pub thermal_cap_c: f32,
    pub health_notifications_enabled: bool,
    pub webhook_enabled: bool,
    pub webhook_port: u16,
    #[serde(default)]
    pub theme: ThemeMode,
    #[serde(default = "default_watched_ports")]
    pub watched_ports: Vec<u16>,
    #[serde(default = "default_true")]
    pub obs_enabled: bool,
    #[serde(default = "default_obs_port")]
    pub obs_ws_port: u16,
    #[serde(default)]
    pub obs_ws_password: String,
    #[serde(default = "default_true")]
    pub docker_enabled: bool,
}

fn default_true() -> bool {
    true
}

fn default_obs_port() -> u16 {
    4455
}

pub fn default_watched_ports() -> Vec<u16> {
    vec![3000, 5173, 8080, 8000, 8765, 5432, 6379]
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            server_port: 8765,
            auto_start_server: true,
            minimize_to_tray_on_close: true,
            launch_minimized_on_startup: false,
            adb_tunnel_enabled: false,
            adb_path_override: None,
            battery_cap_pct: 80,
            thermal_cap_c: 38.0,
            health_notifications_enabled: true,
            webhook_enabled: false,
            webhook_port: 8766,
            theme: ThemeMode::Dark,
            watched_ports: default_watched_ports(),
            obs_enabled: true,
            obs_ws_port: default_obs_port(),
            obs_ws_password: String::new(),
            docker_enabled: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct WebhookConfigView {
    pub enabled: bool,
    pub port: u16,
    pub secret: String,
    pub running: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ActionTestResult {
    pub ok: bool,
    pub message: String,
    pub exit_code: Option<i32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum LogLevel {
    Info,
    Warn,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct LogEntry {
    #[specta(type = specta_typescript::Number)]
    pub timestamp_ms: u64,
    pub level: LogLevel,
    pub source: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct FirewallHint {
    pub os: String,
    pub command: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DiagnosticsReport {
    pub lan_port_available: bool,
    pub webhook_port_available: bool,
    pub lan_ips: Vec<String>,
    pub mdns_status: String,
    pub adb_available: bool,
    pub adb_devices: Vec<String>,
    pub nvml_available: bool,
    pub cpu_temp_available: bool,
    pub firewall_hints: Vec<FirewallHint>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct AppSnapshot {
    pub server: ServerStatusSnapshot,
    pub settings: AppSettings,
    pub layout: DeckLayoutState,
    pub actions: Vec<ActionDefinition>,
    pub paired_devices: Vec<PairedDeviceSummary>,
    pub connected_health: Vec<ConnectedDeviceHealth>,
    pub active_pairing: Option<PairingSessionInfo>,
    pub webhook: WebhookConfigView,
    pub logs: Vec<LogEntry>,
}

/// Default initial layout shipped on first launch.
pub fn default_deck_layout() -> DeckLayout {
    DeckLayout {
        version: 1,
        orientation: DeckOrientation::Landscape,
        columns: 4,
        rows: 2,
        pages: vec![
            DeckPage {
                id: "main".to_string(),
                name: "Main".to_string(),
                tiles: vec![
                    DeckTile {
                        id: "tile-cpu".to_string(),
                        col: 0,
                        row: 0,
                        col_span: 1,
                        row_span: 1,
                        label: "CPU".to_string(),
                        icon: "cpu".to_string(),
                        accent_hex: "#38BDF8".to_string(),
                        widget: WidgetKind::CpuGauge,
                        action_id: None,
                    },
                    DeckTile {
                        id: "tile-ram".to_string(),
                        col: 1,
                        row: 0,
                        col_span: 1,
                        row_span: 1,
                        label: "Memory".to_string(),
                        icon: "memory-stick".to_string(),
                        accent_hex: "#A855F7".to_string(),
                        widget: WidgetKind::RamGauge,
                        action_id: None,
                    },
                    DeckTile {
                        id: "tile-gpu".to_string(),
                        col: 2,
                        row: 0,
                        col_span: 1,
                        row_span: 1,
                        label: "GPU".to_string(),
                        icon: "gauge".to_string(),
                        accent_hex: "#22C55E".to_string(),
                        widget: WidgetKind::GpuGauge,
                        action_id: None,
                    },
                    DeckTile {
                        id: "tile-net".to_string(),
                        col: 3,
                        row: 0,
                        col_span: 1,
                        row_span: 1,
                        label: "Network".to_string(),
                        icon: "activity".to_string(),
                        accent_hex: "#F59E0B".to_string(),
                        widget: WidgetKind::NetworkMeter,
                        action_id: None,
                    },
                    DeckTile {
                        id: "tile-media".to_string(),
                        col: 0,
                        row: 1,
                        col_span: 2,
                        row_span: 1,
                        label: "Media".to_string(),
                        icon: "music".to_string(),
                        accent_hex: "#EC4899".to_string(),
                        widget: WidgetKind::MediaController,
                        action_id: Some("system.media_play_pause".to_string()),
                    },
                    DeckTile {
                        id: "tile-vol".to_string(),
                        col: 2,
                        row: 1,
                        col_span: 1,
                        row_span: 1,
                        label: "Volume".to_string(),
                        icon: "volume-2".to_string(),
                        accent_hex: "#14B8A6".to_string(),
                        widget: WidgetKind::VolumeSlider,
                        action_id: Some("system.volume_set".to_string()),
                    },
                    DeckTile {
                        id: "tile-mic".to_string(),
                        col: 3,
                        row: 1,
                        col_span: 1,
                        row_span: 1,
                        label: "Mic Mute".to_string(),
                        icon: "mic-off".to_string(),
                        accent_hex: "#EF4444".to_string(),
                        widget: WidgetKind::ToggleButton,
                        action_id: Some("system.mic_mute".to_string()),
                    },
                ],
            },
            DeckPage {
                id: "system".to_string(),
                name: "System".to_string(),
                tiles: vec![
                    DeckTile {
                        id: "tile-disks".to_string(),
                        col: 0,
                        row: 0,
                        col_span: 2,
                        row_span: 2,
                        label: "Storage".to_string(),
                        icon: "hard-drive".to_string(),
                        accent_hex: "#60A5FA".to_string(),
                        widget: WidgetKind::DiskList,
                        action_id: None,
                    },
                    DeckTile {
                        id: "tile-procs".to_string(),
                        col: 2,
                        row: 0,
                        col_span: 2,
                        row_span: 2,
                        label: "Top Processes".to_string(),
                        icon: "skull".to_string(),
                        accent_hex: "#F87171".to_string(),
                        widget: WidgetKind::ProcessKiller,
                        action_id: Some("system.process_kill".to_string()),
                    },
                ],
            },
        ],
    }
}

/// Default built-in safe action allowlist shipped on first launch.
pub fn default_actions() -> Vec<ActionDefinition> {
    vec![
        ActionDefinition {
            id: "system.volume_up".to_string(),
            label: "Volume +5%".to_string(),
            kind: ActionKind::SystemVolumeStep { delta_pct: 5 },
        },
        ActionDefinition {
            id: "system.volume_down".to_string(),
            label: "Volume -5%".to_string(),
            kind: ActionKind::SystemVolumeStep { delta_pct: -5 },
        },
        ActionDefinition {
            id: "system.volume_set".to_string(),
            label: "Set Master Volume".to_string(),
            kind: ActionKind::SystemVolumeSet,
        },
        ActionDefinition {
            id: "system.mute".to_string(),
            label: "Toggle Master Mute".to_string(),
            kind: ActionKind::SystemMuteToggle,
        },
        ActionDefinition {
            id: "system.mic_mute".to_string(),
            label: "Toggle Mic Mute".to_string(),
            kind: ActionKind::SystemMicMuteToggle,
        },
        ActionDefinition {
            id: "system.media_play_pause".to_string(),
            label: "Play / Pause".to_string(),
            kind: ActionKind::MediaKey {
                key: MediaKeyKind::PlayPause,
            },
        },
        ActionDefinition {
            id: "system.media_next".to_string(),
            label: "Next Track".to_string(),
            kind: ActionKind::MediaKey {
                key: MediaKeyKind::Next,
            },
        },
        ActionDefinition {
            id: "system.media_prev".to_string(),
            label: "Previous Track".to_string(),
            kind: ActionKind::MediaKey {
                key: MediaKeyKind::Previous,
            },
        },
        ActionDefinition {
            id: "system.media_seek".to_string(),
            label: "Seek Media Position".to_string(),
            kind: ActionKind::MediaSeek,
        },
        ActionDefinition {
            id: "system.audio_output_set".to_string(),
            label: "Switch Audio Output".to_string(),
            kind: ActionKind::AudioOutputSet,
        },
        ActionDefinition {
            id: "system.clipboard_copy".to_string(),
            label: "Copy to PC Clipboard".to_string(),
            kind: ActionKind::ClipboardCopy {
                text: String::new(),
            },
        },
        ActionDefinition {
            id: "system.lock_screen".to_string(),
            label: "Lock Workstation".to_string(),
            kind: ActionKind::SystemLock,
        },
        ActionDefinition {
            id: "system.obs_control".to_string(),
            label: "OBS Studio Control".to_string(),
            kind: ActionKind::ObsControl,
        },
        ActionDefinition {
            id: "system.docker_control".to_string(),
            label: "Docker Container Control".to_string(),
            kind: ActionKind::DockerControl,
        },
        ActionDefinition {
            id: "system.process_kill".to_string(),
            label: "Terminate Process".to_string(),
            kind: ActionKind::ProcessKillCapability,
        },
    ]
}

/// Registers every protocol and shared DTO type for `specta-typescript` export.
pub fn register_protocol_types(types: Types) -> Types {
    types
        .register::<ClientMessage>()
        .register::<ServerMessage>()
        .register::<HealthResponse>()
        .register::<PairRequest>()
        .register::<PairResponse>()
        .register::<ApiErrorResponse>()
        .register::<WebhookNotifyRequest>()
        .register::<WebhookApprovalRequest>()
        .register::<WebhookApprovalResponse>()
        .register::<ActionDefinition>()
        .register::<ServerStatusSnapshot>()
        .register::<AdbTunnelStatus>()
        .register::<PairingSessionInfo>()
        .register::<PairedDeviceSummary>()
        .register::<ConnectedDeviceHealth>()
        .register::<DeckLayoutState>()
        .register::<AppSettings>()
        .register::<WebhookConfigView>()
        .register::<ActionTestResult>()
        .register::<LogEntry>()
        .register::<DiagnosticsReport>()
        .register::<AppSnapshot>()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn client_message_serializes_as_snake_case_tagged_union() {
        let msg = ClientMessage::ActionInvoke {
            request_id: "req-1".to_string(),
            action_id: "system.mic_mute".to_string(),
            params: None,
        };
        let json = serde_json::to_string(&msg).expect("serialize");
        assert!(json.contains(r#""type":"action_invoke""#));
    }

    #[test]
    fn default_layout_and_actions_are_consistent() {
        let layout = default_deck_layout();
        let actions = default_actions();
        assert!(!layout.pages.is_empty());
        assert!(actions.iter().any(|a| a.id == "system.process_kill"));
    }
}
