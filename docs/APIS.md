# Complete API Reference Catalog (Desktop, Mobile & Wire Protocols)

This document enumerates **every API surface** across **DeckBridge v2.0**:
1. **LAN Pairing & Discovery REST API** (`0.0.0.0:8765`, Axum `0.8.x`)
2. **WebSocket Real-Time Session Protocol** (`ws://<host>:<port>/ws`, `crates/deckbridge-protocol`)
3. **Localhost Developer & AI Webhook API** (`127.0.0.1:8766`, Axum `0.8.x`)
4. **Desktop Tauri v2 IPC Commands & Events** (`tauri-specta` → `apps/desktop/src/lib/bindings.ts`)
5. **Core Rust Service & OS Adapter Traits** (`crates/deckbridge-core`)
6. **Mobile Native Kotlin Module & Client Store APIs** (`apps/mobile/modules/deckbridge-native` & `packages/protocol`)

> For canonical Rust struct definitions and TypeScript codegen rules, see [PROTOCOL.md](./PROTOCOL.md).

---

## 1. LAN Pairing & Discovery REST API (`0.0.0.0:8765`)

CORS is strictly disabled on this listener to prevent cross-origin browser requests from accessing local endpoints.

| Method & Path | Auth | Rate Limit | Purpose |
| --- | --- | --- | --- |
| `GET /api/health` | Public (LAN) | None | Lightweight server probe returning host identity, protocol version, and pairing availability |
| `POST /api/pair` | Single-use 6-digit PIN (120s TTL) | 5 req / 60s per IP | Exchanges short-lived pairing PIN for a 32-byte persistent bearer token |
| `GET /ws` | Bearer token in `AuthHello` (5s timeout) | 10 failed auths / min per IP | Upgrades connection to bi-directional JSON WebSocket session |

### 1.1 QR Code URI Payload & mDNS Advertisement

* **QR Deep Link Format:**
  ```text
  deckbridge://pair?host=<lan_ip>&port=<port>&pin=<6_digit_pin>&fp=<host_fp>
  ```
* **mDNS Service Type:** `_deckbridge._tcp.local.`
  * **TXT Records:**
    * `host`: Hostname string (e.g., `WORKSTATION-PRO`)
    * `port`: Listening TCP port (e.g., `8765`)
    * `fp`: 16-byte lowercase hex SHA-256 fingerprint of desktop Ed25519 public key
    * `proto_v`: `2`

### 1.2 REST Endpoint Payloads & Status Codes

#### `GET /api/health`
* **`200 OK` (`HealthResponse`):**
  ```json
  {
    "service": "deckbridge",
    "protocol_version": 2,
    "host_name": "WORKSTATION-PRO",
    "host_fp": "8a4f2c19e0b37d11a2c4f6e89012bc34",
    "pairing_active": true,
    "app_version": "2.0.0"
  }
  ```

#### `POST /api/pair`
* **Request (`PairRequest`):**
  ```json
  {
    "pin": "492817",
    "device_id": "550e8400-e29b-41d4-a716-446655440000",
    "device_name": "Pixel 5 Desk",
    "platform": "android",
    "os_version": "13"
  }
  ```
* **`200 OK` (`PairResponse`):**
  ```json
  {
    "token": "7xK9mP2v...base64url_32_bytes",
    "host_name": "WORKSTATION-PRO",
    "host_fp": "8a4f2c19e0b37d11a2c4f6e89012bc34",
    "protocol_version": 2
  }
  ```
* **Error Responses (`ApiError`):**
  * `400 Bad Request`: Malformed `device_id` or missing fields (`{ "code": "invalid_request", "message": "..." }`)
  * `401 Unauthorized`: Incorrect or expired PIN (`{ "code": "invalid_or_expired_pin", "message": "..." }`)
  * `409 Conflict`: Pairing mode is not currently open on desktop (`{ "code": "pairing_not_active", "message": "..." }`)
  * `429 Too Many Requests`: Per-IP rate limit exceeded (`Retry-After: <seconds>`)

---

## 2. WebSocket Real-Time Protocol (`ws://<host>:<port>/ws`)

All frames are UTF-8 JSON objects tagged by `"type"` (snake_case).

### 2.1 Client → Server (`ClientMessage`)

| Message `type` | Fields | When Sent | Server Side Effect |
| --- | --- | --- | --- |
| `auth_hello` | `device_id`, `token`, `app_version`, `protocol_version` | Immediately upon WS open (must arrive within 5s) | Verifies device + salted token hash; sends `auth_ok` or `auth_error` + close |
| `action_invoke` | `request_id`, `action_id`, `params?` | User taps tile, slider, media key, or kill process | Validates `action_id` allowlist, executes via `PlatformAdapter`, replies `action_result` |
| `device_health` | `battery_pct`, `is_charging`, `temp_celsius?`, `thermal_status?` | Every 30s + immediately on charging/thermal change | Updates Desktop View 1 card; triggers OS notification if ≥ cap (default 80% / 38°C) |
| `approval_response` | `approval_id`, `approved` | User taps **Allow** / **Deny** on approval modal | Completes pending `POST /hook/approval` request; broadcasts `approval_resolved` |
| `ping` | `seq` | Every 15s keepalive | Replies immediately with `pong { seq }` |

### 2.2 Server → Client (`ServerMessage`)

| Message `type` | Fields | Trigger / Cadence | Mobile Side Effect |
| --- | --- | --- | --- |
| `auth_ok` | `host_name`, `host_fp`, `active_layout`, `tile_states` | Successful `auth_hello` | Verifies `host_fp`, caches layout to MMKV, enters live Deck screen |
| `auth_error` | `code` (`invalid_token` / `device_revoked` / `unsupported_protocol`), `message` | Failed `auth_hello` | Clears stored token if `device_revoked`, shows error / redirects to Pair |
| `telemetry_fast_tick` | `timestamp_ms`, `cpu_load_pct`, `cpu_temp_c?`, `ram_used_mb`, `ram_total_mb`, `gpu_load_pct?`, `gpu_vram_used_mb?`, `net_rx_kbps`, `net_tx_kbps` | Every **1,000 ms** (only when ≥1 phone connected) | Updates `useTelemetryStore` fast gauges |
| `telemetry_slow_tick` | `timestamp_ms`, `gpu_temp_c?`, `disks[]`, `top_processes[]` | Every **3,000 ms** (only when ≥1 phone connected) | Updates disk & process killer widgets |
| `action_result` | `request_id`, `ok`, `error?`, `haptic?` | After `action_invoke` completes | Triggers `expo-haptics` feedback or displays toast on error |
| `layout_updated` | `layout` | User edits/publishes in Desktop Deck Studio | Overwrites MMKV layout cache and re-renders grid immediately |
| `tile_state_updated` | `state` (`tile_id`, `active?`, `badge_text?`, `exit_code?`) | Mic mute changed, OBS scene switched, script exited, Pomodoro tick | Updates matching tile state badge |
| `approval_prompt` | `approval_id`, `source`, `title`, `detail`, `expires_at_ms` | `POST /hook/approval` received on `127.0.0.1:8766` | Displays fullscreen/slide-over Allow/Deny modal + haptic pulse |
| `approval_resolved` | `approval_id`, `reason` (`answered` / `timed_out` / `cancelled`) | First phone answered or timeout expired | Dismisses modal on all connected phones |
| `notification_toast` | `title`, `body`, `level` (`info` / `success` / `warning` / `error`) | `POST /hook/notify` or system event | Renders transient banner toast on phone |
| `pong` | `seq` | Upon receiving `ping` | Computes RTT latency ms for Diagnostics |

### 2.3 WebSocket Close Codes

| Code | Name | Meaning |
| --- | --- | --- |
| `1000` | `NormalClosure` | Server stopped cleanly or client disconnected |
| `4001` | `Unauthorized` | Invalid token or invalid `device_id` |
| `4002` | `AuthTimeout` | No `auth_hello` received within 5 seconds |
| `4003` | `DeviceRevoked` | Device token revoked in Desktop Settings |
| `4004` | `UnsupportedProtocol` | Client/server `protocol_version` mismatch |

---

## 3. Localhost-Only Developer & AI Webhook API (`127.0.0.1:8766`)

Disabled or enabled in **View 3 (Actions & Integrations)**. Never exposed on `0.0.0.0`. Every request except `/hook/health` requires `X-DeckBridge-Secret: <secret>` (verified in constant time).

| Method & Path | Headers | Request Body | Response Codes & Bodies |
| --- | --- | --- | --- |
| `GET /hook/health` | None | None | `200 OK`: `{ "ok": true, "connected_devices": 1 }` |
| `POST /hook/notify` | `X-DeckBridge-Secret` | `{ "title": string, "body": string, "level"?: "info"\|"success"\|"warning"\|"error" }` | `202 Accepted` (`{ "delivered_to": 1 }`), `401 Unauthorized` |
| `POST /hook/approval` | `X-DeckBridge-Secret` | `{ "source": string, "title": string, "detail": string, "timeout_s"?: number }` | `200 OK` (`{ "approved": bool, "responded_by": string }`), `401`, `503 No Devices`, `504 Timeout` |

---

## 4. Desktop Tauri v2 IPC API (`apps/desktop/src/lib/bindings.ts`)

Generated automatically via `tauri-specta` from `apps/desktop/src-tauri/src/commands.rs`.

### 4.1 Tauri IPC Commands

#### Server, Pairing & USB Tunnel
| Command Signature | Returns | Description |
| --- | --- | --- |
| `get_app_snapshot()` | `Result<AppSnapshot, IpcError>` | Hydrates full desktop UI state on window open/recreation |
| `start_server(port: u16)` | `Result<ServerStatusSnapshot, IpcError>` | Starts Axum LAN server + mDNS + optional loopback webhook |
| `stop_server()` | `Result<ServerStatusSnapshot, IpcError>` | Cancels tokens, closes WS sessions, stops mDNS, cleans ADB reverse |
| `begin_pairing()` | `Result<PairingSessionInfo, IpcError>` | Generates 120s 6-digit PIN + QR URI (`deckbridge://pair?...`) |
| `cancel_pairing()` | `Result<(), IpcError>` | Invalidates active PIN immediately |
| `toggle_adb_tunnel(enabled: bool)` | `Result<AdbTunnelStatus, IpcError>` | Runs `adb reverse tcp:<port> tcp:<port>` or `--remove` |

#### Paired & Connected Devices
| Command Signature | Returns | Description |
| --- | --- | --- |
| `list_paired_devices()` | `Result<Vec<PairedDeviceSummary>, IpcError>` | Lists all paired devices (id, name, paired_at, last_seen, online) |
| `rename_device(device_id: String, name: String)` | `Result<(), IpcError>` | Updates human-readable label for a paired phone |
| `revoke_device(device_id: String)` | `Result<(), IpcError>` | Deletes token hash and disconnects live WS with code `4003` |

#### Deck Studio Layouts & Presets
| Command Signature | Returns | Description |
| --- | --- | --- |
| `get_layout()` | `Result<DeckLayoutState, IpcError>` | Returns active committed layout + any unsaved draft |
| `save_layout_draft(layout: DeckLayout)` | `Result<(), IpcError>` | Debounced draft persistence so WebView destroy never loses edits |
| `publish_layout(layout: DeckLayout)` | `Result<(), IpcError>` | Commits layout to `tauri-plugin-store` and broadcasts `LayoutUpdated` |
| `export_preset_pack()` | `Result<String, IpcError>` | Exports `.deckbridge.json` preset string (v2.0 prep; sanitizes local secrets) |
| `import_preset_pack(json: String)` | `Result<PresetImportPreview, IpcError>` | Parses preset pack and flags action bindings requiring user review |

#### Actions & Integrations Registry
| Command Signature | Returns | Description |
| --- | --- | --- |
| `list_actions()` | `Result<Vec<ActionDefinition>, IpcError>` | Lists all allowlisted actions |
| `upsert_action(action: ActionDefinition)` | `Result<ActionDefinition, IpcError>` | Validates executable/URL/script schema and saves to allowlist |
| `delete_action(action_id: String)` | `Result<(), IpcError>` | Removes action from registry and clears orphaned tile bindings |
| `test_action(action_id: String, params: Option<ActionParams>)` | `Result<ActionTestResult, IpcError>` | Executes allowlisted action locally for verification |
| `get_webhook_config()` | `Result<WebhookConfigView, IpcError>` | Returns hook enabled state, port, and secret from OS `keyring` |
| `update_webhook_config(enabled: bool, port: u16)` | `Result<WebhookConfigView, IpcError>` | Updates and restarts loopback hook listener if running |
| `regenerate_webhook_secret()` | `Result<String, IpcError>` | Rotates secret in OS `keyring` |
| `test_webhook_approval()` | `Result<(), IpcError>` | Fires a synthetic local approval prompt to connected phones |

#### Settings, Diagnostics & Updates
| Command Signature | Returns | Description |
| --- | --- | --- |
| `get_settings()` | `Result<AppSettings, IpcError>` | Reads theme (`dark`/`light`/`system`), tray, autostart, port, battery/thermal threshold settings |
| `update_settings(settings: AppSettings)` | `Result<AppSettings, IpcError>` | Applies and persists settings (including `tauri-plugin-autostart`) |
| `run_network_diagnostics()` | `Result<DiagnosticsReport, IpcError>` | Checks ports, LAN interfaces, mDNS, ADB binary/devices, OS firewall snippets |
| `get_recent_logs(limit: u32)` | `Result<Vec<LogEntry>, IpcError>` | Fetches ring-buffered server/pairing/action logs |
| `trigger_update_check()` | `Result<UpdateCheckResult, IpcError>` | Wraps/triggers `tauri-plugin-updater` check with UI status |

### 4.2 Tauri IPC Events (`tauri_specta::Event`)

| Event Name | Payload Type | Emitted When |
| --- | --- | --- |
| `server-status-changed` | `ServerStatusSnapshot` | Server starts, stops, binds new port, or client count changes |
| `device-health-updated` | `ConnectedDeviceHealth` | Connected phone sends `DeviceHealth` or connects/disconnects |
| `pairing-completed` | `PairedDeviceSummary` | `POST /api/pair` succeeds (auto-closes Desktop QR modal) |
| `pairing-expired` | `{}` | 120-second QR PIN TTL expires |
| `adb-status-changed` | `AdbTunnelStatus` | USB Android device attaches/detaches or tunnel toggles |
| `diagnostics-log` | `LogEntry` | Structured log entry emitted while main window is open |

---

## 5. Core Rust Library & OS Adapter API (`crates/deckbridge-core`)

`deckbridge-core` exposes pure-Rust async services with zero Tauri coupling:

* **`PlatformAdapter` Trait (`adapters/mod.rs`):**
  * `async fn set_volume_pct(&self, pct: u8) -> CoreResult<()>`
  * `async fn step_volume(&self, delta_pct: i8) -> CoreResult<u8>`
  * `async fn toggle_mute(&self) -> CoreResult<bool>`
  * `async fn toggle_mic_mute(&self) -> CoreResult<bool>`
  * `async fn send_media_key(&self, key: MediaKey) -> CoreResult<()>`
  * `async fn launch_app(&self, exe: &Path, args: &[String], cwd: Option<&Path>) -> CoreResult<()>`
  * `async fn launch_url(&self, url: &Url) -> CoreResult<()>`
  * `async fn run_script(&self, exe: &Path, args: &[String], cwd: Option<&Path>) -> CoreResult<ScriptOutput>` *(v1.5)*
  * `async fn kill_process(&self, pid: u32) -> CoreResult<()>`
* **`CoreEngine` Orchestrator:**
  * `start_lan_server(config, cancel_token) -> CoreResult<ServerHandle>`
  * `start_webhook_server(config, cancel_token) -> CoreResult<()>`
  * `subscribe_events() -> broadcast::Receiver<CoreEvent>` *(bridged by `src-tauri` to Tauri events & tray icon)*

---

## 6. Mobile Client APIs (`apps/mobile` & `@deckbridge/protocol`)

### 6.1 Native Expo Kotlin Module (`modules/deckbridge-native`)

| API Method / Event | Platform | Return / Payload | Purpose |
| --- | --- | --- | --- |
| `getBatteryHealthAsync()` | Android 10+ | `{ levelPct: number, isCharging: boolean, tempCelsius: number \| null, thermalStatus: AndroidThermalStatus }` | Reads `BatteryManager` extras + `PowerManager.getCurrentThermalStatus()` |
| `onThermalStatusChanged` (Event) | Android 10+ (API 29+) | `{ thermalStatus: AndroidThermalStatus }` | Fires immediately when OS thermal throttling tier shifts |
| `startNsdDiscovery(serviceType: string)` | Android 10+ | `Promise<void>` | Acquires `WifiManager.MulticastLock` and starts `NsdManager` scan for `_deckbridge._tcp.` |
| `stopNsdDiscovery()` | Android 10+ | `Promise<void>` | Stops `NsdManager` scan and releases `MulticastLock` |
| `onServiceDiscovered` (Event) | Android 10+ | `{ hostName: string, hostIp: string, port: number, fp: string }` | Emits resolved LAN DeckBridge servers |
| `setVolumeKeyPagingEnabled(enabled: boolean)` | Android 10+ | `Promise<void>` *(v1.5)* | Enables/disables Activity `dispatchKeyEvent` interception of `KEYCODE_VOLUME_UP/DOWN` |
| `onVolumePageKey` (Event) | Android 10+ | `{ direction: "next" \| "prev" }` *(v1.5)* | Triggers deck page switching without altering phone media volume |

### 6.2 Shared TypeScript WebSocket Client (`@deckbridge/protocol`)

* **`DeckBridgeWsClient` (`packages/protocol/src/ws-client.ts`):**
  * `connect(url: string, auth: { deviceId: string; token: string; expectedFp: string })` *(validates RFC1918/loopback IP before opening cleartext `ws://`)*
  * `disconnect()`
  * `invokeAction(actionId: string, params?: ActionParams): Promise<ActionResult>` *(matches `request_id`)*
  * `sendDeviceHealth(health: DeviceHealthPayload)`
  * `respondApproval(approvalId: string, approved: boolean)`
  * `onMessage(handler: (msg: ServerMessage) => void)`
  * `onConnectionState(handler: (state: ConnectionState) => void)`

### 6.3 Mobile Secure Storage & State APIs
* **`authStorage` (`expo-secure-store`):** `saveCredentials(hostUrl, deviceId, token, hostFp)`, `loadCredentials()`, `clearCredentials()`.
* **`layoutCache` (`react-native-mmkv` v4):** `saveCachedLayout(layout)`, `getCachedLayout()`, `savePreferences(prefs)`, `getPreferences()`.
* **Zustand Stores:** `useConnectionStore`, `useDeckStore`, `useTelemetryStore` (isolated high-frequency slice), `useHealthStore`.
