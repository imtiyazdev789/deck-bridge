# Software Requirements Specification (SRS — v2.0)

This document defines the technical specifications, verified technology stack, functional requirements, non-functional requirements, cross-platform OS adapter contracts, and verification criteria for **DeckBridge v2.0**.

---

## 1. Verified Technology Stack & Toolchain Baselines

| Layer | Technology / Crate / Package | Version Baseline | Responsibility & Constraints |
| --- | --- | --- | --- |
| **Rust Toolchain** | Rust (`rust-toolchain.toml`) | **1.95+ MSRV** | Required by `sysinfo 0.40.x` |
| **Desktop Shell** | `tauri` | `2.x` | Native window, system tray, OS installers, least-privilege capabilities, IPC |
| **Tauri Plugins** | `autostart`, `single-instance`, `store`, `updater`, `clipboard-manager`, `notification` | `2.x` | Boot autostart (`--minimized`), port/instance uniqueness, JSON store, GitHub auto-updates, OS alerts, clipboard copy |
| **Desktop Secrets** | `keyring` (+ optional `tauri-plugin-stronghold` fallback) | `3.x` | OS credential store (Windows Credential Manager, macOS Keychain, Linux Secret Service) for unattended startup |
| **Embedded Server** | `axum` (`ws` feature) + `tokio` + `tokio-util` + `tower-http` | `axum 0.8.x` (`0.8.9`) | Async LAN pairing HTTP + authenticated `/ws` hub + loopback webhook listener (`/{param}` route syntax) |
| **System Telemetry** | `sysinfo` + optional `nvml-wrapper` | `sysinfo 0.40.x` (`0.40.4`), `nvml-wrapper 0.13.x` | Persistent `System` polling + optional runtime NVIDIA GPU metrics |
| **LAN Discovery** | `mdns-sd` | `0.21.x` / `0.22.0` | Zero-config `_deckbridge._tcp.local.` mDNS advertisement |
| **Type Sharing** | `specta` + `tauri-specta` + `specta-typescript` | Exact pins: `specta = "=2.0.0-rc.28"`, `tauri-specta = "=2.0.0-rc.29"`, `specta-typescript 0.0.15` | Compile-time/xtask generation of `bindings.ts` and `@deckbridge/protocol` TS types |
| **Desktop UI** | React 19 + Vite + TypeScript + Tailwind CSS | React `19.x`, Vite `6.x`+ | Connect/Status, Deck Studio builder, Actions registry, Settings & Diagnostics |
| **Mobile Client** | Expo SDK 58 (React Native `0.88`) | **minSdk `29`** (Android 10+), **targetSdk `36`**, **compileSdk `37`** | Development Builds (`expo prebuild`); Expo Go unsupported due to Nitro/custom Kotlin modules |
| **Mobile Modules & State** | Zustand, `expo-secure-store`, `react-native-mmkv` (v4+ Nitro), `expo-brightness`, `expo-sensors`, `expo-haptics`, `expo-keep-awake`, `expo-camera` | Expo SDK 58 compatible | Keystore token storage, instant MMKV layout cache, backlight/lux/haptics/QR scan + `modules/deckbridge-native` |

> [!NOTE]
> **Exact Pinning Rule for `specta`:** Because `specta` and `tauri-specta` v2 use release-candidate builds, `Cargo.toml` across workspace crates **must** use matching exact `=` pins (`specta = "=2.0.0-rc.28"` paired with `tauri-specta = "=2.0.0-rc.29"`) to prevent macro/type resolution mismatches.

---

## 2. Single-Source-of-Truth Type Sharing

All data structures shared across Rust, the Tauri WebView, and the React Native mobile client live exclusively in **`crates/deckbridge-protocol`**:

1. **Rust Contract:** WebSocket envelopes (`ClientMessage`, `ServerMessage`), HTTP DTOs (`PairRequest`, `PairResponse`, `HealthResponse`), telemetry structs (`TelemetryFastTick`, `TelemetrySlowTick`), layout schemas (`DeckLayout`, `DeckPage`, `DeckTile`), and action models (`ActionDefinition`, `ActionParams`) derive `serde::Serialize`, `serde::Deserialize`, and `specta::Type`.
2. **Desktop IPC Generation (`tauri-specta`):** `apps/desktop/src-tauri` uses `tauri_specta::Builder` to generate `apps/desktop/src/lib/bindings.ts` covering all `#[tauri::command]` handlers and typed Tauri `Event` streams.
3. **Wire Protocol Generation (`specta-typescript`):** `cargo xtask codegen` exports `crates/deckbridge-protocol` into `packages/protocol/src/generated.ts` as strict TypeScript discriminated unions consumed by both `apps/desktop` and `apps/mobile` (`@deckbridge/protocol`).
4. **CI Drift Gate:** `cargo xtask codegen --check` (or `cargo xtask codegen && git diff --exit-code`) fails any PR where Rust structs changed without regenerating TypeScript artifacts.

---

## 3. Functional Requirements

### FR-01: Tray-First Window Lifecycle & Single Instance
* Register `tauri-plugin-single-instance` as the first plugin in `lib.rs`. Launching a second instance passes args/focus events to the existing process, recreating and focusing the main window if minimized.
* Intercept `tauri::WindowEvent::CloseRequested` on the main window. When **Minimize to Tray on Close** is enabled (default `true`), call `event.prevent_close()` and `window.destroy()` (or `close()` with `ExitRequested` prevented in `RunEvent::ExitRequested` when `code.is_none()`) so the WebView process is torn down while the Tokio runtime, Axum server, and System Tray remain alive.
* On macOS, switch `AppHandle::set_activation_policy(ActivationPolicy::Accessory)` when the window closes to tray and `ActivationPolicy::Regular` when reopened.
* Clicking *Open DeckBridge* or *Show Pairing QR* in the tray menu recreates the main `WebviewWindow` and hydrates live state via Tauri IPC.
* Support `--minimized` CLI flag (used by `tauri-plugin-autostart`) to boot directly into the tray without creating an initial WebView.

### FR-02: Graceful Embedded Axum Lifecycle
* Store a `tokio_util::sync::CancellationToken` (and server handle) inside `tauri::State<AppState>`.
* Starting, stopping, or changing the LAN listening port via Desktop UI or Tray Menu cancels the active token, drains active WebSocket connections cleanly, shuts down mDNS advertisement, and (if configured) removes active `adb reverse` tunnels without restarting the Tauri process.
* Tray icon status updates immediately on server state transitions (`Stopped` → Gray, `Listening (0 clients)` → Amber, `Connected (>=1 client)` → Green).

### FR-03: mDNS Discovery & QR Pairing
* Starting the LAN server initializes `mdns_sd::ServiceDaemon::new()` and registers `_deckbridge._tcp.local.` with TXT records (`host`, `port`, `fp`, `proto_v=2`). If multicast socket binding fails (e.g., corporate VPN or restricted interface), log a warning and degrade gracefully to QR + manual IP without failing server startup.
* **Pair New Phone** generates a cryptographically random 6-digit PIN (valid for **120 seconds**, single-use) and renders a QR payload:
  ```text
  deckbridge://pair?host=<lan_ip>&port=<port>&pin=<pin>&fp=<host_fingerprint>
  ```
* `POST /api/pair` validates the PIN in constant time (`subtle::ConstantTimeEq`), checks per-IP rate limits (max 5 failed/total attempts per 60s), verifies payload fields, issues a 32-byte random bearer token (base64url), persists only the **salted SHA-256 hash** + device metadata to `tauri-plugin-store`, invalidates the PIN immediately, and returns the raw token + host fingerprint once.
* Mobile stores the raw token in Android Keystore via `expo-secure-store` and verifies `fp` during pairing and WebSocket `AuthOk` handshake.

### FR-04: Lazy Tiered Telemetry Engine
* Maintain a **single persistent `sysinfo::System`** and **`sysinfo::Networks` / `sysinfo::Disks` / `sysinfo::Components`** inside a dedicated Tokio telemetry task, using `refresh_specifics(...)` rather than `refresh_all()`.
* Broadcast frames through `tokio::sync::broadcast::Sender<ServerMessage>`. When `sender.receiver_count() == 0`, pause polling completely (zero background CPU polling).
* **Fast Tier (`1,000 ms`):** CPU load %, RAM used/total MB, primary CPU temperature (if available, else `None`), NVIDIA GPU load % and VRAM used MB (via optional `nvml-wrapper`), and network RX/TX KB/s deltas.
* **Slow Tier (`3,000 ms`):** Component temperatures, NVIDIA GPU temp °C, disk volumes (mount, used/total GB), and Top 5 processes sorted by CPU and/or RAM.

### FR-05: Allowlisted Action Execution Engine
* Mobile clients transmit `ClientMessage::ActionInvoke { request_id, action_id, params }` — never raw shell command strings or unvalidated file paths.
* `deckbridge-core` looks up `action_id` in the local user-configured allowlist and validates typed `ActionParams`.
* External executables and scripts execute strictly via `std::process::Command::new(exe).args(fixed_args)` with **no `cmd /C` or `sh -c` shell wrapper**.
* Process termination (`ProcessKill`) validates that the target PID is active, is not PID `0`/`1`/`4`, is not DeckBridge's own PID, and corresponds to an enabled Process Killer capability.
* Execution completes by sending `ServerMessage::ActionResult { request_id, ok, error, haptic }` back to the requesting phone.

### FR-06: Localhost-Only Developer & AI Webhook Receiver
* When enabled, bind a second Axum listener strictly to `127.0.0.1:<webhook_port>` (default `8766`, configurable, unreachable from LAN).
* Require a matching `X-DeckBridge-Secret` header stored in the OS `keyring` (displayed in View 3 for copying into local hooks).
* Support:
  1. `POST /hook/notify`: Pushes a non-blocking notification toast / tile badge update to connected phones (`202 Accepted`).
  2. `POST /hook/approval`: Broadcasts an interactive `ApprovalPrompt` (**Allow / Deny**) to all connected phones and holds the local HTTP connection open up to `timeout_s` (default `60s`, max `300s`).
* Returns `503 Service Unavailable` immediately if zero phones are connected, `200 OK` with `{ "approved": true|false, "device_id": "..." }` on the first phone response (broadcasting `ApprovalResolved` to dismiss prompts on other phones), or `504 Gateway Timeout` on expiration.

### FR-07: USB ADB Tunnel Automation
* Optional setting + tray toggle invokes the host `adb` binary (`adb reverse tcp:<port> tcp:<port>`).
* Diagnostics view verifies `adb` availability on `$PATH` (or custom path setting) and reports connected authorized USB devices (`adb devices`).
* When enabled and an authorized device is detected, maintain the `adb reverse` mapping so the mobile client can connect directly to `ws://127.0.0.1:<port>/ws` without Wi-Fi or LAN firewall rules.
* Cleanly run `adb reverse --remove tcp:<port>` on tunnel disable, port change, or server shutdown.

### FR-08: Bi-Directional Mobile Health Guardrails
* Mobile app reports `ClientMessage::DeviceHealth { battery_pct, is_charging, temp_celsius, thermal_status }` every **30 seconds** (and immediately on state change).
* Desktop updates live device health cards in View 1.
* If `is_charging && battery_pct >= battery_cap_pct` (default **80%**) or `temp_celsius >= thermal_cap_c` (default **38.0°C**), desktop fires a rate-limited native OS notification via `tauri-plugin-notification` (and in v2.0 triggers an optional Home Assistant / smart-plug webhook).
* Mobile enforces thermal throttling locally (dimming backlight via `expo-brightness`, pausing non-essential animations) when temperature crosses the threshold or Android `PowerManager` reports `THERMAL_STATUS_MODERATE`+.

### FR-09: Deck Studio & Live Layout Synchronization
* Desktop View 2 provides a drag-and-drop grid editor supporting multi-page layouts, configurable grid dimensions, tile spans (`1×1`, `2×1`, `2×2`), icon/color styling, and action/telemetry binding.
* Layout edits auto-save locally via Tauri IPC (preventing loss when WebView closes) and immediately push `ServerMessage::LayoutUpdated` to all connected phones.
* Mobile caches the latest `DeckLayout` synchronously in `react-native-mmkv` so cold starts render the deck frame immediately while WebSocket reconnects.

### FR-10: Network Diagnostics & Firewall Guidance
* View 4 (**Settings & Diagnostics**) executes non-privileged local self-checks:
  * Port bind availability test (LAN port & localhost webhook port).
  * Active LAN IPv4 interfaces & mDNS daemon status.
  * ADB binary & attached device status.
  * OS-specific firewall helper commands (e.g., Windows PowerShell `New-NetFirewallRule -DisplayName "DeckBridge" -Direction Inbound -Protocol TCP -LocalPort 8765 -Action Allow` or Linux `sudo ufw allow 8765/tcp`) with 1-click clipboard copy.

### FR-11: Mobile Native Hardware Features (`modules/deckbridge-native`)
* Implement an Expo local Kotlin module providing:
  * **Battery & Thermal Telemetry:** `BatteryManager.EXTRA_TEMPERATURE` (converted from tenths of °C) and Android 10+ `PowerManager.getCurrentThermalStatus()` listener.
  * **NSD + MulticastLock Wrapper:** Reliable `_deckbridge._tcp.` discovery managing `WifiManager.MulticastLock` lifetime strictly around active scan windows.
  * **Hardware Volume Key Interceptor (v1.5):** Optional Activity `dispatchKeyEvent` hook mapping physical Volume Up/Down presses to next/previous deck page when DeckBridge is foregrounded.

### FR-12: Auto-Updates & Paired Device Management
* Desktop checks GitHub Releases `latest.json` via `tauri-plugin-updater` with Ed25519 signature verification (`pubkey` embedded in `tauri.conf.json`).
* View 4 lists all paired phones (`device_id`, `device_name`, paired timestamp, last seen). Revoking a device deletes its hashed token immediately, terminates any live WebSocket for that `device_id` with close code `4003` (`DeviceRevoked`), and blocks future reconnects until re-paired.

---

## 4. Non-Functional Requirements

| Category | Requirement | Target / Enforcement |
| --- | --- | --- |
| **NFR-01 Memory & CPU** | Tray idle RAM `< 25 MB`, CPU `< 0.5%`; 1-client active RAM `< 35 MB`, CPU `< 1.5%` | Destroy WebView on close; pause `sysinfo` loop when `receiver_count() == 0` |
| **NFR-02 Latency** | Action round-trip `< 40 ms` LAN Wi-Fi, `< 15 ms` USB ADB | Persistent `sysinfo` struct, async Axum WS, zero shell spawning overhead |
| **NFR-03 Bundle Size** | Desktop installer `5–12 MB` | Pure Rust + system WebView (`tauri`), LTO + `strip = true` in release profile |
| **NFR-04 Mobile Render** | Steady `60 fps`, `< 150 MB` RAM, pure `#000000` OLED surface | React `memo()` on tiles, Zustand selective selectors, MMKV sync cache |
| **NFR-05 Security** | Zero LAN admin exposure; zero shell injection; constant-time PIN/token compare | Tauri IPC only for admin; `Command::new`; per-IP `/api/pair` rate limit (5/min) |
| **NFR-06 Resilience** | Graceful degradation when mDNS, NVML, WMI temps, or ADB are unavailable | All optional hardware probes return `Option<_>` / structured status, never panic |
| **NFR-07 Linux Compatibility** | Prevent blank WebKitGTK windows on Wayland + NVIDIA | Detect Wayland + NVIDIA in `main.rs` and set `WEBKIT_DISABLE_DMABUF_RENDERER=1` (opt-out via `DECKBRIDGE_KEEP_DMABUF=1`) |

---

## 5. Cross-Platform OS Adapter Matrix (`crates/deckbridge-core/src/adapters/`)

All OS actions implement a shared `PlatformAdapter` trait in `deckbridge-core` with compile-time `#[cfg(target_os = ...)]` modules:

| Capability | Windows (`windows.rs`) | Linux (`linux.rs`) | macOS (`macos.rs`) |
| --- | --- | --- | --- |
| **Master Volume & Mic Mute** | `windows` crate (`IMMDeviceEnumerator` + `IAudioEndpointVolume` COM; thread-safe COM init per worker/call) | `wpctl` (PipeWire) with fallback to `pactl` (PulseAudio) | CoreAudio (`coreaudio-sys`) / `osascript` fallback |
| **Media Controls** | WinRT `GlobalSystemMediaTransportControls` or `SendInput` (`VK_MEDIA_*`) | `zbus` MPRIS2 D-Bus (`org.mpris.MediaPlayer2.Player`), `playerctl` fallback | `CGEvent` media key events / `osascript` |
| **Process Termination** | `sysinfo::Process::kill()` (`TerminateProcess`) after safety checks | `sysinfo::Process::kill_with(Signal::Term)` after safety checks | `sysinfo::Process::kill_with(Signal::Term)` after safety checks |
| **App / URL Launch** | `Command::new(exe)` / `open::that(url)` (`http`/`https` validated) | `Command::new(bin)` / `open::that(url)` | `Command::new("open").args(["-a", app])` / `open::that(url)` |
| **GPU Telemetry** | Optional `nvml-wrapper` (NVIDIA); AMD/Intel best-effort in v1.5+ | Optional `nvml-wrapper` (NVIDIA); `/sys/class/drm` sysfs in v1.5+ | `sysinfo` / `IOKit` best-effort |
| **CPU Temperature** | `sysinfo::Components` (returns `None` → `"N/A"` when WMI sensors are unavailable) | `sysinfo::Components` (`/sys/class/hwmon`) | `sysinfo::Components` (SMC/IOKit) |

### Known OS Runtime Prerequisites & Fallbacks
* **Windows:** CPU thermal sensors via WMI often report empty on consumer motherboards without vendor/ring0 drivers; UI displays `"N/A"` gracefully.
* **Linux:** GNOME requires an AppIndicator extension for tray icons; Wayland + NVIDIA auto-applies `WEBKIT_DISABLE_DMABUF_RENDERER=1`.
* **macOS:** Controlling media keys or external apps may prompt macOS **Accessibility** / **Automation** TCC consent; Diagnostics view detects permission denials and guides the user.

---

## 6. Verification & Acceptance Criteria

| Requirement | Verification Method |
| --- | --- |
| **Type Parity** | `cargo xtask codegen --check` passes in CI with zero diff against `packages/protocol/src/generated.ts` and `bindings.ts` |
| **Tray Memory** | Automated/manual profiling after closing main window confirms RSS `< 25 MB` (Win/Linux/macOS) and zero active telemetry polling |
| **Pairing Security** | Integration test in `deckbridge-core` verifies wrong PIN increments rate limiter, 6th request returns `429`, expired (>120s) PIN returns `401`, and valid PIN burns token single-use |
| **WebSocket Auth** | Integration test verifies unauthenticated `/ws` or invalid token closes with `4001`, and revoked device closes with `4003` |
| **Command Safety** | Unit test verifies `ActionInvoke` rejects unknown `action_id`, rejects PID `0`/`1`/`self`, and never invokes shell binaries |
| **Webhook Blocking** | Integration test verifies `POST /hook/approval` on `127.0.0.1:8766` returns `503` with 0 phones, `200` on phone tap, and `504` on timeout |
