# Product Requirements Document (PRD — v2.0)

* **Product:** DeckBridge
* **Version:** 2.0 (Tauri v2 + Rust Desktop & Expo Android Client)
* **License:** MIT (Open Source)
* **Status:** Specification Approved for Scaffolding

---

## 1. Product Vision

**DeckBridge** is a free, local-first, open-source platform that transforms any spare **Android 10+** smartphone into a dedicated touchscreen PC macro deck, live hardware telemetry screen, and developer workflow companion.

Users install a single lightweight native desktop application on **Windows, Linux, or macOS**, scan a QR code from the mobile companion app on their spare phone, and immediately get an always-on desk dashboard with **zero cloud accounts, zero subscriptions, ultra-low desktop overhead, and built-in battery and OLED hardware safety guardrails**.

---

## 2. Problem Statement & Solution

Hardware stream/macro decks are expensive, single-purpose peripherals with proprietary software. Meanwhile, millions of capable older smartphones sit unused in drawers. Existing mobile remote apps often suffer from:
* Heavy Electron/Node.js background agents consuming 100–250 MB of RAM.
* Exposed local HTTP admin interfaces on the LAN.
* Unprotected OLED screens and lithium batteries degraded by constant 100% charging at full brightness.

DeckBridge v2.0 solves these by moving the control center and grid builder into a **Tauri v2 + pure Rust desktop application** (~5–12 MB installer, <25 MB idle tray RAM) paired with an **Expo React Native Android kiosk client** featuring native thermal, brightness, and battery guardrails.

---

## 3. Target Personas

| Persona | Primary Needs | Key Workflows |
| --- | --- | --- |
| **Software Developers & Power Users** | Trigger build/test scripts, restart local services (Docker/Ollama), monitor CPU/RAM/GPU load, respond to AI coding-agent prompts without context switching | Allowlisted local scripts with exit-code badges, `127.0.0.1` webhook **Allow / Deny** approval cards, USB `adb reverse` ultra-low-latency mode |
| **Streamers & Creators** | Tactile media/audio control, OBS scene switching, mic mute toggle, live thermal monitoring while in fullscreen games or recordings | Single-tap mic mute with live state badge, OBS WebSocket scene switchers, Focus/Pomodoro timer, volume/media controls |
| **Sustainability & Budget-Conscious Users** | Safely repurpose a spare Android 10+ phone on a desk stand without destroying its battery or OLED panel | True OLED-black UI, hardware brightness auto-dimming, ambient light night-clock mode, 80% battery & 38°C thermal alerts |

---

## 4. Core Architectural Principles

1. **Tray-First, Ultra-Low Footprint:** When closed or launched minimized, the desktop app destroys its WebView window and lives silently in the system tray — holding idle RAM under **25 MB** and idle CPU under **0.5%**, with hardware telemetry paused whenever zero phones are connected.
2. **Local-First & Zero Admin Exposure:** All layout editing, action registration, and settings management happen strictly over Tauri IPC inside the native desktop window. No admin HTTP interface is exposed on the network; only authenticated mobile pairing/WebSocket traffic crosses the LAN (or USB via `adb reverse`).
3. **Single Source of Truth for Types:** All Tauri IPC commands, Tauri events, and WebSocket protocol frames are defined once in Rust (`crates/deckbridge-protocol`) and exported at compile/codegen time to TypeScript for both the desktop UI and the mobile client.
4. **Allowlisted Execution (Zero Arbitrary Shell):** Mobile devices never send raw shell commands. They invoke pre-registered `action_id`s with typed parameters validated and executed by Rust via direct process spawning (`Command::new(exe).args(args)`).
5. **Hardware-Safe Always-On Mobile Design:** Wake locks, real hardware backlight dimming, thermal alerts/throttling, ambient-light night mode, OLED pixel-shift/pure-black surfaces, and 80% battery notifications protect aging hardware.

---

## 5. Performance & Quality Targets

| Metric | Target | Measurement Condition |
| --- | --- | --- |
| **Desktop Installer Size** | **5–12 MB** | Release bundle (`.msi`/`.exe`, `.deb`/`.AppImage`, `.dmg`) |
| **Desktop Idle Footprint (Tray Only)** | **< 25 MB RAM**, **< 0.5% CPU** | Main WebView closed/destroyed, 0 phones connected, telemetry paused |
| **Desktop Active Footprint (1 Phone)** | **< 35 MB RAM**, **< 1.5% CPU** | Tray-only Rust server active, 1 phone receiving 1s/3s telemetry |
| **End-to-End Action Latency** | **< 40 ms** (Wi-Fi) / **< 15 ms** (USB ADB) | Tap on phone → Rust OS action dispatch → `ActionResult` ack |
| **Mobile App Footprint** | **< 150 MB RAM**, **60 fps**, battery **< 38°C** | Android 10+ device in foreground deck mode |
| **Time to First Pairing** | **< 60 seconds** | Fresh desktop install + mobile install → QR scan → live telemetry |

---

## 6. Desktop Application UX Scope

### 6.1 System Tray Icon & Quick Menu
* **Color-Coded Status Indicator:**
  * **Green:** Server running, ≥1 phone connected.
  * **Amber:** Server running, waiting for connections.
  * **Gray:** Server stopped.
* **Quick Context Menu:**
  * *Open DeckBridge* (recreates/focuses main window)
  * *Show Pairing QR* (opens window directly to QR pairing modal)
  * *Start / Stop Server*
  * *Toggle USB ADB Tunnel*
  * *Quit* (gracefully cancels Axum, mDNS, ADB tunnel, and exits process)

### 6.2 View 1 — Connect & Status
* Server Start / Stop toggle and active LAN IP + port display.
* Connection mode badge (**Wi-Fi LAN** vs **USB ADB Tunnel**).
* 1-click **Pair New Phone** modal displaying a scannable QR code with a **rotating 120-second single-use 6-digit PIN** and manual fallback details.
* Live cards for each connected phone showing device name, transport (Wi-Fi/USB), **battery %**, **charging state**, **battery temperature (°C)**, and thermal/charge warnings.

### 6.3 View 2 — Deck Studio (Grid Builder)
* Visual drag-and-drop grid builder matching the target phone's **landscape** or **portrait** grid dimensions (e.g., `4×2`, `5×3`, `6×3`) with multi-page tabs.
* Assign widget types, labels, Lucide/icon glyphs, accent colors, tile spans (`1×1`, `2×1`, `2×2`), and bound allowlisted actions.
* Automatic draft preservation + instant live sync to connected phones (`LayoutUpdated` over WebSocket).

### 6.4 View 3 — Actions & Integrations
* Explicit allowlist registry where users create and test actions:
  * **System Media & Audio:** Volume up/down/set, master mute, mic mute, play/pause/next/prev.
  * **Application & URL Launchers:** Executable path + fixed arguments, or `http(s)://` URLs.
  * **Process Killer Widget Binding:** Enable/configure safe top-process termination.
  * **Local Scripts (v1.5):** Executable script paths with working directory, fixed args, and output/exit-code reporting.
  * **Integrations (v1.5+):** OBS WebSocket host/port/auth, Localhost Webhook secret & AI-agent hook snippets, Smart-Plug / Home Assistant webhook URL for battery charge cutoff.

### 6.5 View 4 — Settings & Diagnostics
* Paired device management list (rename, last seen, 1-click **Revoke Token**).
* Appearance theme selector (**Dark / Light / System**), server port picker (default `8765`, webhook port `8766`), **Launch Minimized on Startup** toggle, **Minimize to Tray on Close** toggle, and battery/thermal threshold sliders (defaults: `80%`, `38°C`).
* **Auto-Update Check** powered by `tauri-plugin-updater` (`latest.json`).
* **Network Health Check:** Probes port bindability, mDNS status, ADB binary availability, and firewall reachability — displaying copyable **Windows Firewall (`New-NetFirewallRule`)** or **Linux UFW (`ufw allow`)** commands when blocked.

---

## 7. Mobile Client UX Scope (Android 10+)

1. **Pairing & Discovery Screen:** Camera QR scanner (`deckbridge://pair?...`), automatic mDNS (`_deckbridge._tcp.local.`) server list, USB `127.0.0.1` quick-connect option, and manual IP/PIN entry.
2. **Fullscreen Kiosk Deck Screen:**
   * Pure `#000000` OLED-black canvas with memoized grid tiles, live telemetry gauges (CPU %, RAM, CPU/GPU temp, Net RX/TX, Disk, Top Processes), interactive action buttons with haptic feedback, and slide-over **AI/Dev Approval Toast Modal** (**Allow / Deny**).
   * Supports landscape & portrait orientation lock, physical volume-button page switching (v1.5), and offline cached layout preview (MMKV) while reconnecting.
3. **Night-Clock / Ambient Dimmed Screen:** Automatically triggered by low ambient light (lux threshold via `LightSensor`) or scheduled hours; dims backlight via `expo-brightness`, shifts minimal clock/status elements periodically to avoid OLED burn-in, and restores on tap or rising lux.
4. **Mobile Settings & Health Screen:** Paired host info, unpair/reset token, theme selector (**OLED Dark / Light / System**), brightness guardrail floor, ambient night-mode threshold, keep-awake toggle, and live battery/thermal readout.

---

## 8. Phased Release Roadmap

### v1.0 — Core MVP
* Tauri v2 pure-Rust desktop shell (Windows, Linux, macOS) with Tray-first lifecycle, autostart, single-instance, and auto-updater.
* `crates/deckbridge-protocol` + `cargo xtask codegen` TypeScript generation for desktop & mobile.
* Expo SDK 58 Android 10+ client APK via GitHub Actions.
* mDNS discovery + QR 120s PIN pairing + persistent bearer auth.
* Lazy tiered live telemetry (CPU, RAM, NVIDIA GPU via `nvml-wrapper`, Disk, Net RX/TX, CPU/component temps where OS-supported, Top 5 CPU/RAM processes).
* System media, master volume, mic mute, process killer, app/URL launcher, and Deck Studio visual editor.
* Mobile wake lock, OLED-black theme, hardware brightness dimming, and 80% charge / 38°C thermal alerts.

### v1.5 — Developer & Creator Pack
* Custom Expo Kotlin native module enhancements: physical volume-button page switching (`KeyEvent` intercept) + Android `PowerManager` thermal status integration.
* Automated **USB ADB Tunnel** (`adb reverse tcp:<port> tcp:<port>`) detection and 1-click toggle.
* Loopback-only (`127.0.0.1:8766`) **Webhook Receiver** for developer build alerts and interactive AI coding-agent **Allow / Deny** approval prompts.
* Allowlisted **Local Script Runner** with real-time running state and exit-code badges on mobile tiles.
* **OBS WebSocket v5** integration (scene switcher, stream/record toggles, live state sync).
* **Pomodoro / Focus Timer** widget and automatic **Ambient Light Night-Clock** mode switching.

### v2.0 — Ecosystem & Multi-Host
* Shareable `.deckbridge.json` preset packs (import/export via Deck Studio, validating/re-mapping action targets cleanly on import so unsafe executables are never auto-trusted).
* External CLI/webhook plugin manifest standard for community extensions.
* Multi-PC host profiles on the mobile app (switch between workstation, laptop, or headless server).
* **Home Assistant / Smart-Plug webhook trigger** automating 30%–80% battery charge cycling.
* Optional `wss://` self-signed TLS pinning on LAN + optional iOS companion build.

---

## 9. Explicit Non-Goals (Out of Scope)

* **Cloud Relay / Remote Internet Control:** DeckBridge is strictly local (LAN or USB). Remote internet tunneling must be handled by user-managed VPNs (e.g., Tailscale/WireGuard), never a DeckBridge cloud service.
* **Arbitrary Remote Shell Execution:** No feature will accept raw shell strings from mobile clients.
* **Commercial SaaS / Telemetry Collection:** Zero analytics, telemetry home-calling, or paid tiers.
