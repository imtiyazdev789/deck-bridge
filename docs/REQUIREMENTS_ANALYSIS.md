# Requirements & Feasibility Analysis (v2.0 Transition)

This document evaluates the transition specification for **DeckBridge** — moving from a standalone Node.js CLI agent to a **Tauri v2 + Pure Rust desktop application** paired with an **Expo React Native Android client** — and documents contradictions, incomplete specifications, platform caveats, and architectural resolutions established across the rest of `docs/`.

---

## 1. Executive Assessment

The architectural shift to **Tauri v2 + Pure Rust (`axum`, `sysinfo`, `mdns-sd`) + `tauri-specta`** is technically sound and solves the biggest drawbacks of a Node.js local agent:

| Dimension | Legacy Node.js CLI Agent | Proposed Tauri v2 + Rust Architecture | Assessment |
| --- | --- | --- | --- |
| **Control Surface** | Local HTTP admin web server | Tauri IPC only inside native WebView | Eliminates LAN/CSRF exposure of layout & action config |
| **Idle Memory** | ~80–150 MB (Node V8 + open browser tab) | ~15–25 MB (Tray + Rust runtime, WebView destroyed) | Achievable on Linux/macOS/Windows when WebView is dropped on close |
| **Installer Size** | ~40–80 MB (bundled runtime) | ~5–12 MB (OS-native WebView + compiled Rust) | Realistic for Tauri v2 (`nsis`/`msi`, `deb`/`AppImage`, `dmg`) |
| **Type Safety** | Duplicated Zod + manual TS types | Single source of truth in `crates/deckbridge-protocol` | Strong guarantee when enforced via `cargo xtask codegen --check` |
| **Testability** | Coupled to HTTP/runtime setup | `deckbridge-core` decoupled from `src-tauri` | Headless `cargo test` runs cleanly in CI without GTK/WebKit |

---

## 2. Contradictions & Discrepancies Identified

During verification against current toolchain baselines, five concrete specification discrepancies were identified and resolved in the companion docs.

### 2.1 Android SDK Level Contradiction (`API 24+ / target API 29+` vs `Android 10+`)

* **Draft Spec Conflict:**
  * PRD sections (1.1, 1.2, 1.4, 1.6, 3.1) consistently target **Android 10+** (which corresponds to **API level 29**).
  * SRS table (2.1) listed `"Android API 24+ / target API 29+"`.
* **Ecosystem Reality (Expo SDK 58 / React Native 0.88):**
  * Expo SDK 58 defaults to `minSdkVersion = 24` (Android 7.0), `targetSdkVersion = 36`, and `compileSdkVersion = 37`.
  * Setting `targetSdkVersion` to `29` is invalid/obsolete for modern Expo native dependencies and blocks Google Play / modern Android runtime behaviors.
* **Resolution Applied in [SRS.md](./SRS.md):**
  * Set **`targetSdkVersion = 36`** and **`compileSdkVersion = 37`** (Expo SDK 58 baseline).
  * Set **`minSdkVersion = 29`** (Android 10+) to match the PRD and guarantee `PowerManager.OnThermalStatusChangedListener` (API 29+), system Dark Theme, scoped storage, and modern `NsdManager` behavior — while documenting `minSdkVersion = 24` as an explicit optional fallback if API 29 thermal APIs are guarded at runtime.

### 2.2 TLS Fingerprint (`fp=`) vs Cleartext LAN (`network_security_config.xml`)

* **Draft Spec Conflict:**
  * FR-03 specifies the QR payload: `deckbridge://pair?host=<lan_ip>&port=<port>&pin=<pin>&fp=<fingerprint>`.
  * Section 3.1 states `apps/mobile/android/` includes a **LAN cleartext `network_security_config.xml`**.
* **Technical Reality:**
  * If communication is plain `http://` + `ws://` (requiring cleartext exceptions in `network_security_config.xml`), there is no TLS X.509 certificate whose fingerprint `fp` pins.
  * Conversely, if self-signed `https://` + `wss://` is used, React Native's Android OkHttp stack rejects untrusted self-signed certificates unless a custom native `TrustManager` / certificate pinning module is wired in Kotlin.
* **Resolution Applied in [PROTOCOL.md](./PROTOCOL.md) and [SECURITY.md](./SECURITY.md):**
  * **Android XML Limitation Note:** Android's `network_security_config.xml` `<domain-config>` accepts hostnames and exact IP literals only — it does **not** support CIDR subnet wildcards (`192.168.0.0/16`).
  * **v1.0 Baseline:** Use `http://` + `ws://` on LAN/USB (`adb reverse` uses `127.0.0.1`) with an explicit **application-layer RFC1918/link-local/loopback IP guard** in `ws-client.ts` before opening any socket (preventing accidental token leaks over public IPs), and use `fp` as a **16-byte truncated SHA-256 Ed25519 host identity fingerprint** verified during pairing and `AuthOk`.
  * **Recommended Upgrade (v1.5 / Security-Hardened):** Switch LAN connections to self-signed `wss://` + `https://` using a custom OkHttp `TrustManager` inside `modules/deckbridge-native` pinned to `fp`, allowing `<base-config cleartextTrafficPermitted="false">` across all IPs except `127.0.0.1` (ADB).

### 2.3 `tauri-plugin-stronghold` vs Unattended Tray Autostart

* **Draft Spec Conflict:**
  * View 4 requires **Launch Minimized on Startup** (unattended background boot into tray).
  * Section 2.1 proposes `tauri-plugin-stronghold` for storing paired device token hashes.
* **Technical Reality:**
  * Stronghold encrypts its vault snapshot using a user-supplied password or derived key. An app that starts silently at OS login cannot prompt the user for a Stronghold master password on every reboot.
  * Furthermore, the desktop server **only needs to verify** mobile bearer tokens (so it should store **salted cryptographic hashes** of tokens, not plaintext secrets).
* **Resolution Applied in [SECURITY.md](./SECURITY.md):**
  * Store **salted SHA-256 (or Argon2id) hashes** of issued mobile tokens and non-secret metadata in `tauri-plugin-store`.
  * Store desktop local secret keys (the localhost webhook secret, optional Smart-Plug/OBS credentials, and the desktop Ed25519 identity private key) in the **OS native credential store** via the Rust `keyring` crate (Windows Credential Manager, macOS Keychain, Linux Secret Service), with optional Stronghold vault fallback for Linux headless/no-keyring environments.

### 2.4 Incomplete `crates/deckbridge-protocol` Schema vs Stated Features

* **Draft Spec Gaps:**
  * Section 2.5 references `ActionParams`, `DeckLayout`, and `HapticKind` without defining them.
  * FR-04 requires **slow-tier (3,000 ms) telemetry** for *CPU/component temperatures, NVIDIA GPU load/VRAM/temp, disk usage, and top 5 CPU/RAM processes*, yet `TelemetryTick` in Section 2.5 omits `gpu_temp_c`, `disks`, and `top_processes`.
  * PRD 1.5/1.6 features require wire support for **live tile states** (mic mute state, active OBS scene, script running/exit-code badges, Pomodoro timer sync), **heartbeat/keepalive**, **device revocation notices**, **authentication error responses**, and **HTTP pairing/webhook DTOs**.
* **Resolution Applied in [PROTOCOL.md](./PROTOCOL.md):**
  * Defined the complete, compilable contract across `TelemetryFastTick` (1s), `TelemetrySlowTick` (3s), `TileStateUpdated`, `AuthError`, `DeviceRevoked`, `DeckLayout`/`DeckPage`/`DeckTile`/`WidgetKind`, `ActionDefinition`/`ActionParams`, `PairRequest`/`PairResponse`, and localhost webhook DTOs.

### 2.5 Version Pinning & Toolchain Constraints

* **`sysinfo` (`0.40.4`):** Requires **Rust 1.95+ MSRV**. Both `rust-toolchain.toml` and GitHub Actions workflows must explicitly pin/track Rust `>= 1.95`.
* **`specta` / `tauri-specta` (`v2` RC):** Release candidate crates (`2.0.0-rc.*`) do not follow normal SemVer auto-resolution across minor RCs; `specta` (`=2.0.0-rc.28`) and `tauri-specta` (`=2.0.0-rc.29`) **must use exact `=` pins** alongside `specta-typescript` (`0.0.15`) and `specta-serde` (`0.0.15`), and must be verified together in CI before upgrading.
* **`axum` (`0.8.9`):** Uses `matchit` 0.8 path syntax (`/{param}` instead of `/:param`).
* **`react-native-mmkv` (v4+):** Built on **Nitro Modules** (`react-native-nitro-modules`) and compiled C++. Combined with `modules/deckbridge-native`, **Expo Go is unsupported** — contributors and testers must use **Expo Development Builds** (`npx expo prebuild` / `npx expo run:android`).

---

## 3. Platform & Hardware Caveats

| Area | Caveat / Limitation | Required Mitigation |
| --- | --- | --- |
| **Windows CPU Temperature** | `sysinfo::Components` queries WMI (`root\WMI`), which frequently returns empty or requires admin rights on modern AMD/Intel motherboards. | Never fabricate or display `0°C`. Keep `cpu_temp_c: Option<f32>` nullable, show `"N/A"` in telemetry gauges when `None`, and support an optional sensor provider (e.g., LibreHardwareMonitor bridge) in v1.5+. |
| **NVIDIA GPU Telemetry** | `nvml-wrapper` (`0.13.0`) fails initialization if `nvml.dll` / `libnvidia-ml.so` is absent on AMD/Intel/Apple Silicon systems. | Load NVML gracefully as an optional runtime probe (`Option<Nvml>`). Never link hard-failing startup assertions to GPU availability. |
| **Windows COM Audio (`IAudioEndpointVolume`)** | COM state is thread-affine and audio default device handles go stale when headphones/USB DACs plug in. | Run audio actions on a dedicated STA/MTA worker or initialize COM per call cleanly, and resolve `IMMDeviceEnumerator::GetDefaultAudioEndpoint` dynamically (or subscribe to `IMMNotificationClient`). |
| **Linux Wayland + NVIDIA WebKitGTK** | WebKitGTK DMABUF rendering produces blank/frozen windows on NVIDIA + Wayland setups. | Set `WEBKIT_DISABLE_DMABUF_RENDERER=1` early in `main.rs` before Tauri initializes when Wayland + NVIDIA (`/proc/driver/nvidia`) is detected, gated by an opt-out env var `DECKBRIDGE_KEEP_DMABUF=1`. |
| **Linux Tray / Wayland / Flatpak** | `libappindicator3` / StatusNotifierItem varies across GNOME (requires AppIndicator extension) and KDE; Wayland global shortcuts/key injection differs from X11. | Document desktop environment requirements (GNOME AppIndicator extension), detect D-Bus session availability for `zbus` MPRIS, and use `wpctl`/`pactl` with graceful error messages. |
| **macOS TCC Permissions** | Media key `CGEvent` injection and `osascript` automation trigger macOS Accessibility / Automation prompts; background tray apps need Dock visibility toggling. | Toggle `ActivationPolicy::Accessory` when minimized to tray and `Regular` when main window opens; surface clear OS permission guidance in Diagnostics view. |
| **Android Multicast & Background Wake** | Android OEMs drop multicast mDNS packets unless `WifiManager.MulticastLock` is acquired; aggressive OEM battery optimizers kill background WebSockets. | Acquire `MulticastLock` strictly during active discovery scans and release immediately; treat the phone as a **foreground kiosk deck** using `FLAG_KEEP_SCREEN_ON` + WakeLock only while actively connected. |
| **Process Killer Safety** | Allowing arbitrary PID termination from a phone risks killing critical OS processes or DeckBridge itself. | Exclude DeckBridge's own PID, PID `0`/`1`/`4` (`System`), and critical OS system services; require a confirmation tap on the mobile UI (or explicit tile toggle) before firing `ProcessKill`. |

---

## 4. Underspecified Edge Cases Resolved in Companion Docs

1. **WebView Destruction vs Unsaved Studio Edits:** Destroying the WebView on window close (`FR-01`) would discard unsaved drag-and-drop Deck Studio changes unless drafts are auto-saved or persisted via IPC on edit debounce. → *Resolved in [ARCHITECTURE.md](./ARCHITECTURE.md) (auto-persisted draft/committed layout model in Rust).*
2. **Localhost Approval Webhook Behavior (`127.0.0.1:8766`):** What happens when 0 phones are connected, when 2 phones respond simultaneously, or when the user ignores a prompt? → *Resolved in [PROTOCOL.md](./PROTOCOL.md) (`503` when no device connected, configurable timeout returning `504` / deny-by-default, atomic first-response-wins resolution broadcast dismissing prompts on other phones).*
3. **ADB Availability & Lifecycle:** `adb` is an external developer tool not bundled inside the 5–12 MB installer. → *Resolved in [SRS.md](./SRS.md) (`FR-07` detects system `adb` or user-configured path, reports clear status in Diagnostics, and tears down `adb reverse` cleanly on server stop/port change).*
4. **Desktop Single-Instance Reopen:** Clicking the desktop app shortcut while it lives in the tray must recreate/focus the WebView rather than launching a second process that fails to bind port `8765`. → *Resolved in [ARCHITECTURE.md](./ARCHITECTURE.md) (`tauri-plugin-single-instance` registered first in `lib.rs`).*
