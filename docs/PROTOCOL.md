# Wire Protocol, Tauri IPC & Webhook Contract Specification

This document defines the complete single-source-of-truth contract in **`crates/deckbridge-protocol`**, the LAN pairing REST API, the WebSocket `/ws` session protocol, the loopback-only webhook API (`127.0.0.1:8766`), and the Tauri IPC bridge exported via `tauri-specta` and `specta-typescript`.

---

## 1. Protocol Versioning & Serialization Rules

* **Protocol Version:** `PROTO_VERSION = 2` (advertised in mDNS TXT `proto_v=2` and `/api/health`).
* **Encoding:** UTF-8 JSON frames over WebSocket (`/ws`) and HTTP (`application/json`).
* **Type Generation:** All types below derive `serde::Serialize`, `serde::Deserialize`, and `specta::Type`.
* **Discriminated Unions:** `ClientMessage` and `ServerMessage` use internal tagging (`#[serde(tag = "type", rename_all = "snake_case")]`) so TypeScript generates strict discriminated unions in `packages/protocol/src/generated.ts`.

---

## 2. Core Rust Contract (`crates/deckbridge-protocol`)

> [!NOTE]
> This schema extends the initial v2.0 draft to include missing layout, action parameter, slow-tier telemetry (`disks`, `top_processes`, `gpu_temp_c`), tile state sync, and session lifecycle variants required by the PRD and SRS.

```rust
use serde::{Deserialize, Serialize};
use specta::Type;

pub const PROTO_VERSION: u16 = 2;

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
        seq: u64,
    },
}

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
        timestamp_ms: u64,
        cpu_load_pct: f32,
        cpu_temp_c: Option<f32>,
        ram_used_mb: u64,
        ram_total_mb: u64,
        gpu_load_pct: Option<f32>,
        gpu_vram_used_mb: Option<u64>,
        net_rx_kbps: u64,
        net_tx_kbps: u64,
    },
    TelemetrySlowTick {
        timestamp_ms: u64,
        gpu_temp_c: Option<f32>,
        disks: Vec<DiskUsage>,
        top_processes: Vec<ProcessSummary>,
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
        seq: u64,
    },
}
```

### 2.1 Supporting Telemetry, Health & UI Enums

```rust
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum AuthErrorCode {
    InvalidToken,
    DeviceRevoked,
    UnsupportedProtocol,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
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
    pub used_gb: f32,
    pub total_gb: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ProcessSummary {
    pub pid: u32,
    pub name: String,
    pub cpu_pct: f32,
    pub ram_mb: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum HapticKind {
    Light,
    Medium,
    Success,
    Warning,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ApprovalCloseReason {
    Answered,
    TimedOut,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ToastLevel {
    Info,
    Success,
    Warning,
    Error,
}
```

### 2.2 Deck Layout & Widget Schema

```rust
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DeckLayout {
    pub version: u32,
    pub orientation: DeckOrientation,
    pub columns: u8,
    pub rows: u8,
    pub pages: Vec<DeckPage>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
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

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum WidgetKind {
    ActionButton,
    ToggleButton,
    VolumeSlider,
    MediaController,
    CpuGauge,
    RamGauge,
    GpuGauge,
    NetworkMeter,
    DiskList,
    ProcessKiller,
    PomodoroTimer,
    ClockBadge,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct TileState {
    pub tile_id: String,
    pub active: Option<bool>,
    pub badge_text: Option<String>,
    pub exit_code: Option<i32>,
}
```

### 2.3 Allowlisted Action Parameters

```rust
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ActionParams {
    VolumeSet { level_pct: u8 },
    VolumeStep { delta_pct: i8 },
    ProcessKill { pid: u32 },
    SwitchScene { scene_name: String },
    TimerCommand { op: TimerOp },
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum TimerOp {
    Start,
    Pause,
    Reset,
}
```

---

## 3. LAN HTTP & WebSocket Endpoints (Axum `0.8.x`)

Note: Axum `0.8` uses `/{param}` path parameter syntax.

### 3.1 `GET /api/health`
Unauthenticated lightweight probe used by mobile discovery and Diagnostics.
* **Response (`200 OK`):**
```json
{
  "service": "deckbridge",
  "protocol_version": 2,
  "host_name": "WORKSTATION-PRO",
  "host_fp": "8a4f2c19e0b3...",
  "requires_pairing": true
}
```

### 3.2 `POST /api/pair`
Rate-limited (**5 requests / 60 seconds per source IP**). Validates the active 120-second single-use 6-digit PIN.
* **Request (`PairRequest`):**
```json
{
  "pin": "492817",
  "device_id": "550e8400-e29b-41d4-a716-446655440000",
  "device_name": "Pixel 5 Desk"
}
```
* **Success (`200 OK`, `PairResponse`):**
```json
{
  "token": "base64url_32_byte_random_token",
  "host_name": "WORKSTATION-PRO",
  "host_fp": "8a4f2c19e0b3..."
}
```
* **Errors:**
  * `401 Unauthorized`: Invalid or expired PIN.
  * `429 Too Many Requests`: Rate limit exceeded (`Retry-After` header included).
  * `409 Conflict`: No active pairing session open on desktop.

### 3.3 `GET /ws` (WebSocket Session Lifecycle)
1. Client connects to `ws://<host>:<port>/ws`.
2. **Auth Timeout:** Server requires `ClientMessage::AuthHello` within **5 seconds** of TCP/WS upgrade; otherwise closes with code **`4002` (`AuthTimeout`)**.
3. Server verifies `device_id` exists, token matches stored salted hash in constant time, and `protocol_version == PROTO_VERSION`.
   * Invalid token → send `AuthError { code: InvalidToken }` and close **`4001` (`Unauthorized`)**.
   * Revoked device → send `AuthError { code: DeviceRevoked }` and close **`4003` (`DeviceRevoked`)**.
   * Protocol mismatch → send `AuthError { code: UnsupportedProtocol }` and close **`4004` (`UnsupportedProtocol`)**.
4. Valid auth → register session in `ConnectionHub`, emit `AuthOk`, increment active telemetry subscriber count, and start telemetry stream.
5. **Keepalive:** Mobile sends `Ping { seq }` every **15 seconds** (or WebSocket Ping frame) and marks connection stale if no `Pong` / frame arrives within **45 seconds**, triggering exponential backoff reconnect (`1s → 2s → 4s → max 15s`).

| Close Code | Meaning | Mobile Client Behavior |
| --- | --- | --- |
| `1000` | Normal server stop / shutdown | Show "Host Offline", retry slowly / via mDNS |
| `4001` | Unauthorized / bad token | Prompt user to re-pair |
| `4002` | Auth handshake timeout | Reconnect immediately with `AuthHello` |
| `4003` | Device explicitly revoked on desktop | Clear token from SecureStore, navigate to Pair screen |
| `4004` | Protocol version mismatch | Prompt user to update Desktop or Mobile app |

---

## 4. Localhost-Only Developer Webhook API (`127.0.0.1:8766`)

Bound strictly to loopback (`127.0.0.1`), disabled by default or toggleable in View 3, protected by `X-DeckBridge-Secret: <secret>`.

### 4.1 `POST /hook/notify`
* **Request:** `{ "title": "Cargo Build", "body": "Release build succeeded (12.4s)", "level": "success" }`
* **Responses:** `202 Accepted` (forwarded to connected phones), `401 Unauthorized` (bad/missing secret).

### 4.2 `POST /hook/approval`
* **Request:**
```json
{
  "source": "claude-code",
  "title": "Allow bash command?",
  "detail": "cargo test --workspace",
  "timeout_s": 60
}
```
* **Responses:**
  * `200 OK`: `{ "approved": true, "responded_by": "Pixel 5 Desk" }`
  * `401 Unauthorized`: Invalid or missing `X-DeckBridge-Secret`.
  * `503 Service Unavailable`: `{ "error": "no_connected_devices" }`
  * `504 Gateway Timeout`: `{ "approved": false, "reason": "timeout" }`

---

## 5. Tauri IPC Commands & Events (`apps/desktop/src/lib/bindings.ts`)

Generated by `tauri-specta` from `apps/desktop/src-tauri/src/commands.rs`:

| Category | IPC Commands (`#[tauri::command] #[specta::specta]`) |
| --- | --- |
| **Server & Pairing** | `get_app_snapshot()`, `start_server(port: u16)`, `stop_server()`, `begin_pairing()`, `cancel_pairing()`, `toggle_adb_tunnel(enabled: bool)` |
| **Devices** | `list_paired_devices()`, `revoke_device(device_id: String)`, `rename_device(device_id: String, name: String)` |
| **Layout / Studio** | `get_layout()`, `save_layout_draft(layout: DeckLayout)`, `publish_layout(layout: DeckLayout)` |
| **Actions** | `list_actions()`, `upsert_action(action: ActionDefinition)`, `delete_action(action_id: String)`, `test_action(action_id: String)` |
| **Settings & Diagnostics** | `get_settings()`, `update_settings(settings: AppSettings)`, `run_network_diagnostics()`, `get_webhook_secret()`, `regenerate_webhook_secret()` |

| Tauri Event | Payload | Purpose |
| --- | --- | --- |
| `server-status-changed` | `ServerStatusSnapshot` | Updates View 1 status, LAN IP, active clients |
| `device-health-updated` | `ConnectedDeviceHealth` | Live phone battery %, charging state, temp °C |
| `pairing-completed` | `PairedDeviceSummary` | Closes QR modal automatically on successful phone pair |
| `diagnostics-log` | `LogEntry` | Streams recent pairing/webhook/ADB events to View 4 |

---

## 6. Codegen Workflow (`cargo xtask codegen`)

* **Generate TS Artifacts:**
  ```bash
  cargo xtask codegen
  ```
  Exports `packages/protocol/src/generated.ts` via `specta-typescript` and triggers `tauri-specta` export into `apps/desktop/src/lib/bindings.ts`.
* **Verify No Drift (CI Gate):**
  ```bash
  cargo xtask codegen --check
  ```
  Exits non-zero if generated output differs from committed files.
