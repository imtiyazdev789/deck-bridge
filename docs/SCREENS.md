# Complete Screen & UI Specification (Desktop & Mobile)

This document lists **every screen, modal, system-tray menu, navigation flow, widget tile, and UI state** for both the **Tauri v2 Desktop App** (`apps/desktop`) and the **Expo React Native Mobile Client** (`apps/mobile`).

---

## Part A: Desktop Application (`apps/desktop` — Tauri v2 + React 19)

### Desktop Navigation & Shell Architecture

```mermaid
flowchart LR
    Tray["System Tray Icon (Green / Amber / Gray)"]
    Tray -->|"Open DeckBridge"| Shell["Main Window Shell (Sidebar + Content)"]
    Tray -->|"Show Pairing QR"| PairModal["Pair New Phone Modal"]
    Tray -->|"Start / Stop Server"| ServerToggle["Server State Toggle"]
    Tray -->|"Toggle USB ADB Tunnel"| AdbToggle["ADB Reverse Toggle"]
    Tray -->|"Quit"| Exit["Graceful Shutdown"]

    Shell --> S1["1. Connect & Status (/connect)"]
    Shell --> S2["2. Deck Studio (/studio)"]
    Shell --> S3["3. Actions & Integrations (/actions)"]
    Shell --> S4["4. Settings & Diagnostics (/settings)"]
    S1 --> PairModal
```

#### Global Desktop Shell Elements
* **System Tray Icon & Menu:**
  * Icon states: **Green** (≥1 phone connected), **Amber** (server running, 0 phones), **Gray** (server stopped).
  * Menu items: *Open DeckBridge*, *Show Pairing QR*, *Start/Stop Server*, *Toggle USB ADB Tunnel*, *Quit*.
* **Left Sidebar Navigation:** Compact icon + label rail (`Connect`, `Deck Studio`, `Actions`, `Settings`), footer pill showing server state (`Running :8765` / `Stopped`) + connected phone count.
* **Window Lifecycle Behavior:** Clicking window `X` destroys the WebView (holding RAM < 25 MB) when *Minimize to Tray on Close* is enabled; reopening hydrates state cleanly via `commands.getAppSnapshot()`.

---

### Desktop Screen 1: Connect & Status (`/connect`)

* **Purpose:** Primary operational dashboard for server status, connection transport, phone pairing, and connected phone hardware health.
* **Layout & Components:**
  1. **Server Control Header Card:**
     * Start / Stop Server button + active listening port badge (`8765`).
     * Detected LAN IPv4 address(es) with 1-click copy.
     * Transport mode badges: **Wi-Fi LAN (mDNS active/degraded)** and **USB ADB Tunnel (Connected / Off)**.
     * Primary CTA: **Pair New Phone** button.
  2. **Connected Phones Grid (Live Cards):**
     * Empty state: Illustrative prompt *"No phones connected — click Pair New Phone or plug in USB with ADB Tunnel enabled"*.
     * Per-device card (updated live via `device-health-updated` event):
       * Device Name (`Pixel 5 Desk`), Transport Badge (`Wi-Fi` or `USB ADB`), RTT latency badge (`12 ms`).
       * **Battery %** progress bar + **Charging / Discharging** indicator.
       * **Battery Temperature (°C)** readout + warning pill if `>= thermal_cap_c` (default `38°C`) or `battery_pct >= battery_cap_pct` (default `80%`).
       * Quick actions: *Ping Test*, *Disconnect / Revoke*.
  3. **Recent Activity Strip:** Last 5 events (paired, disconnected, ADB attached, thermal warning).

---

### Desktop Modal 1A: Pair New Phone Modal

* **Trigger:** *Pair New Phone* button in `/connect` or *Show Pairing QR* from System Tray.
* **Components:**
  * Large high-contrast SVG QR code encoding `deckbridge://pair?host=<ip>&port=<port>&pin=<pin>&fp=<fp>`.
  * **120-second rotating countdown ring** + **Refresh PIN** button.
  * Large readable **6-digit PIN** (`492 817`).
  * Collapsible **Manual Fallback Details** (`LAN IP`, `Port`, `Host Fingerprint`) with 1-click copy buttons.
  * Auto-closes with a confirmation toast when `pairing-completed` event fires.

---

### Desktop Screen 2: Deck Studio — Visual Grid Builder (`/studio`)

* **Purpose:** WYSIWYG drag-and-drop builder matching the phone's screen grid, with automatic draft persistence and instant live push.
* **Layout (3-Pane Studio):**
  1. **Top Studio Toolbar:**
     * **Page Tabs:** Switch between pages (`Main`, `Dev Tools`, `Media`, `+ Add Page`, rename/reorder/delete page).
     * **Orientation & Grid Size Selector:** `Landscape` / `Portrait`, preset dimensions (`4×2`, `5×3`, `6×3`, custom rows/cols).
     * **Draft / Sync Indicator:** *"Draft saved locally"* vs *"Synced to N phones"* + primary **Publish to Phone** button (also supports live auto-publish toggle).
     * **Preset Import / Export** *(v2.0)*: Import/Export `.deckbridge.json` button.
  2. **Left Pane — Widget Palette:**
     * Draggable catalog of all **12 Widget Types**:
       * Controls: `ActionButton`, `ToggleButton`, `VolumeSlider`, `MediaController`
       * Telemetry: `CpuGauge`, `RamGauge`, `GpuGauge`, `NetworkMeter`, `DiskList`, `ProcessKiller`
       * Utility: `PomodoroTimer`, `ClockBadge`
  3. **Center Pane — Live Aspect-Ratio Grid Canvas:**
     * OLED-black preview frame matching phone orientation (`16:9` / `20:9` approximate aspect).
     * Drag-and-drop cell placement, collision detection, and resize handles (`1×1`, `2×1`, `2×2` spans).
     * Empty grid cells show `+ Drop widget` dashed outlines.
  4. **Right Pane — Tile Inspector:**
     * Label text input, Icon picker (Lucide icon grid), Accent color swatches, Span selector (`col_span`, `row_span`).
     * **Action Binding Dropdown:** Assign an allowlisted action from View 3 (with quick *Create New Action* shortcut), plus Delete Tile button.

---

### Desktop Screen 3: Actions & Integrations (`/actions`)

* **Purpose:** Safe allowlist manager where users explicitly define what the phone is allowed to trigger—no arbitrary shell strings.
* **Sub-Tabs / Sections:**
  1. **System & Media Built-ins:**
     * Pre-configured safe presets: *Volume Up/Down*, *Master Mute*, *Mic Mute*, *Play/Pause*, *Next Track*, *Previous Track*, *Enable Process Killer* (with safety rules note).
  2. **App & URL Launchers:**
     * List of user launchers + **Add Launcher** drawer: Display Name, Type (`Desktop App` file picker or `HTTPS URL`), Fixed Arguments array, Optional Working Directory, **Test Locally** button.
  3. **Local Scripts** *(v1.5)*:
     * Executable script path, Fixed Args, Working Directory, Timeout, and *Report Exit Code Badge* toggle.
  4. **Dev & AI Coding-Agent Webhook (`127.0.0.1:8766`):**
     * Enable/Disable toggle + Loopback Port input (`8766`).
     * Masked **`X-DeckBridge-Secret`** field with Copy & Rotate buttons.
     * **Test Approval Prompt** button (sends sample Allow/Deny modal to connected phone and displays response).
     * Ready-to-copy integration snippets (`curl` command, Git hook example, AI agent permission hook script).
  5. **Creator & Smart-Home Integrations** *(v1.5 / v2.0)*:
     * **OBS WebSocket v5** connection card (`ws://127.0.0.1:4455`, password stored in OS `keyring`, Test Connection).
     * **Smart-Plug / Home Assistant Webhook** *(v2.0)* URL & trigger rule for 30%–80% battery charging cutoff.

---

### Desktop Screen 4: Settings & Diagnostics (`/settings`)

* **Purpose:** App preferences, device trust revocation, auto-updates, and network troubleshooting.
* **Sections:**
  1. **General & System Tray:**
     * *Appearance Theme* selector (`Dark` / `Light` / `System`, plus quick toggle button in the sidebar header).
     * *Minimize to Tray on Close* toggle (default `ON`).
     * *Launch Minimized on Startup* toggle (`tauri-plugin-autostart`).
     * Server Listening Port (`8765`), Auto-Start Server on App Launch toggle.
  2. **Battery & Thermal Guardrails:**
     * Battery Charge Alert Cap slider (`60%–95%`, default `80%`).
     * Phone Thermal Alert Cap slider (`34°C–44°C`, default `38°C`).
     * Enable Native Desktop Alert Notifications toggle.
  3. **Paired Devices Management:**
     * Table of paired phones: Device Name (inline editable), Device ID, Paired Date, Last Seen, Status (`Online` / `Offline`), **Revoke Access** button (disconnects with `4003` and wipes token hash).
  4. **Network Health Check & Diagnostics:**
     * **Run Health Check** button checking:
       * LAN port `8765` bind status
       * Loopback webhook port `8766` bind status
       * Active LAN IPv4 interfaces
       * mDNS (`_deckbridge._tcp.local.`) advertiser status
       * `adb` binary availability & attached USB devices
       * Optional NVML GPU driver detection & OS sensor status (noting Windows WMI CPU temp limitations cleanly)
     * **OS Firewall Fix Snippets:** Copyable `New-NetFirewallRule` (Windows PowerShell) and `sudo ufw allow` (Linux) commands.
     * Scrollable **Live Diagnostics Log** filterable by level (`Info`, `Warn`, `Error`).
  5. **Updates & About:**
     * Current app version, **Check for Updates** (`tauri-plugin-updater`), release notes preview, **Download & Restart**, License (`MIT`).

---

## Part B: Mobile Companion App (`apps/mobile` — Expo SDK 58 / Android 10+)

### Mobile Navigation & Orientation Flow

```mermaid
flowchart TD
    Launch["App Launch (Load MMKV + SecureStore)"]
    Launch -->|"Has Saved Token"| Deck["Screen 2: Fullscreen Kiosk Deck (/deck)"]
    Launch -->|"No Saved Token"| Pair["Screen 1: Onboarding & Pairing (/pair)"]
    Pair -->|"QR / Manual Pair Success"| Deck
    Deck -->|"Lux < Threshold OR Tap Night Mode"| Night["Screen 3: Night-Clock (/night-clock)"]
    Night -->|"Tap Screen OR Lux Rises"| Deck
    Deck -->|"Gear Icon"| Settings["Screen 4: Mobile Settings & Health (/settings)"]
    Settings -->|"Unpair"| Pair
    Deck -->|"Tap ProcessKiller Tile"| ProcModal["Overlay 2A: Process Killer Confirm"]
    Deck -->|"WS ApprovalPrompt Received"| ApprovalModal["Overlay 2B: Allow / Deny Modal"]
```

---

### Mobile Screen 1: Onboarding & Pairing (`/pair`)

* **Purpose:** Fast (< 60s) zero-config pairing over QR, mDNS, or USB ADB.
* **Orientation:** Unlocked / Portrait friendly.
* **Components:**
  1. **QR Scanner Viewfinder (`expo-camera`):** Full-width rounded camera preview with alignment frame; auto-parses `deckbridge://pair?host=...&port=...&pin=...&fp=...`, validates RFC1918/loopback IP, calls `POST /api/pair`, and saves credentials to Android Keystore.
  2. **Discovered PCs List (mDNS `NsdManager`):** Live list of nearby `_deckbridge._tcp.local.` hosts showing host name, IP:port, and fingerprint suffix; tapping opens PIN entry sheet.
  3. **USB ADB Direct Card:** One-tap **Connect via USB (`127.0.0.1:8765`)** button with brief setup tip (*Enable USB Debugging & Desktop USB Tunnel*).
  4. **Manual IP & PIN Sheet:** Expandable fallback inputs (`Host IP`, `Port`, `6-digit PIN`).
  5. **Error Banner:** Actionable errors (`Invalid/Expired PIN`, `Rate Limited — Wait 60s`, `Host unreachable on LAN — check PC Firewall`, `Non-private IP blocked`).

---

### Mobile Screen 2: Fullscreen Kiosk Deck (`/deck`)

* **Purpose:** Always-on `#000000` OLED-black touchscreen deck operating at 60 fps.
* **Orientation:** Locked to `DeckLayout.orientation` (`Landscape` or `Portrait`) via `expo-screen-orientation`, immersive full-screen (status bar hidden).
* **Components:**
  1. **Minimal Top / Side Status Edge Bar (Auto-subtle):**
     * Connection dot: **Green** (Live), **Amber** (Reconnecting — showing cached MMKV layout), **Red** (Auth/Revoked error).
     * Transport badge (`Wi-Fi` / `USB`) + RTT (`12ms`).
     * Page selector dots + Page Name (`Main`, `Dev Tools`, `Media`).
     * Quick icons: **Night-Clock Mode** moon icon, **Settings** gear icon.
  2. **Paged Swipeable Grid Canvas:**
     * Horizontal pager supporting swipe gestures AND **physical Volume Up / Down page switching** *(v1.5, via `modules/deckbridge-native`)*.
     * Renders memoized widgets strictly honoring `col`, `row`, `col_span`, `row_span` from `DeckLayout`:
       * `ActionButton`: Icon, label, accent border glow, tap haptic (`expo-haptics`), inline spinner/flash on ack.
       * `ToggleButton`: Active/inactive state highlight (e.g., Mic Muted red state, Script Running/Exit-Code badge `0`/`1`).
       * `VolumeSlider`: Touch scrub bar + mute tap with debounced `VolumeSet` calls.
       * `MediaController`: Track control cluster (`Prev`, `Play/Pause`, `Next`).
       * `CpuGauge` / `RamGauge` / `GpuGauge`: Arc/bar percentage, temp °C (or `N/A` if unavailable on Windows), VRAM MB.
       * `NetworkMeter`: Live Down/Up KB/s or MB/s sparkline/numbers.
       * `DiskList`: Mounted volume bars (used / total GB).
       * `ProcessKiller`: Top 5 CPU/RAM processes preview; tapping opens **Overlay 2A**.
       * `PomodoroTimer`: Focus/Break countdown synced with desktop state *(v1.5)*.
       * `ClockBadge`: Minimal digital clock tile.
  3. **Transient Notification Toast:** Non-blocking top banner for `NotificationToast` messages (`Build Succeeded`, etc.) and local thermal/battery warnings.

---

### Mobile Overlay 2A: Process Killer Modal

* **Trigger:** Tapping a `ProcessKiller` widget tile or row.
* **Components:**
  * Scrollable list of Top 5 CPU/RAM processes (`Name`, `PID`, `CPU %`, `RAM MB`).
  * System-protected PIDs (`0`, `1`, `4`, `DeckBridge`) visually badged as protected / disabled.
  * Two-step safety tap (**Kill** → **Confirm Terminate `<process_name>`?**) emitting `ActionInvoke { action_id: "system.process_kill", params: { kind: "process_kill", pid } }`.

---

### Mobile Overlay 2B: Interactive Dev / AI Approval Modal

* **Trigger:** Incoming `ServerMessage::ApprovalPrompt` from desktop loopback webhook (`127.0.0.1:8766`).
* **Components:**
  * High-contrast OLED border + strong haptic pulse (`HapticKind::Warning`).
  * Source pill (`claude-code`, `git-hook`, `ci-runner`), Title (`Allow bash command?`), and monospace scrollable Detail box (`cargo test --workspace`).
  * Countdown progress bar tied to `expires_at_ms`.
  * Two large, thumb-friendly buttons: **Deny** (red outline) and **Allow** (emerald fill).
  * Automatically closes if answered on another phone or when `ApprovalResolved` arrives.

---

### Mobile Screen 3: Night-Clock / Ambient Dimmed Mode (`/night-clock`)

* **Purpose:** Protect OLED pixels and eliminate desk glare in dark rooms while maintaining standby status.
* **Triggers:** Ambient light `< lux_threshold` (via `expo-sensors` `LightSensor`), scheduled hours, or manual moon-icon tap.
* **Components:**
  * Pure `#000000` background; dims hardware screen brightness to configured floor (e.g., `2%–5%`) via `expo-brightness`.
  * Ultra-low-contrast dim typography showing **HH:MM**, date, battery %, and tiny connection status dot.
  * **OLED Burn-In Shift:** Subtle random `(x, y)` pixel drift every 60 seconds.
  * Single tap anywhere wakes brightness and returns immediately to `/deck`.
  * Still wakes briefly on high-priority `ApprovalPrompt` if user preference allows.

---

### Mobile Screen 4: Mobile Settings & Device Health (`/settings`)

* **Purpose:** Manage host pairing, display/battery guardrails, sensors, and connection diagnostics.
* **Sections:**
  1. **Paired Host Card:**
     * Host Name, Host IP/Mode (`Wi-Fi` vs `USB 127.0.0.1`), Pinned `host_fp`, Live RTT latency.
     * **Switch to USB / LAN** quick toggle, **Reconnect**, and **Unpair Device** (clears `expo-secure-store` token + MMKV layout cache, returns to `/pair`).
  2. **Appearance, OLED & Guardrails:**
     * *Theme Mode* selector (`OLED Dark` `#000000` / `Light` / `System`, while Night-Clock always remains pure `#000000` for dark-room OLED safety).
     * *Keep Screen Awake While Connected* (`expo-keep-awake`) toggle.
     * *Auto-Dim Brightness Floor* slider.
     * *Auto Night-Clock on Dark Room* (`LightSensor`) toggle + Lux threshold slider.
     * *Thermal Throttle Protection* toggle (auto-dims brightness when device ≥ 38°C or Android `MODERATE` thermal status).
  3. **Controls & Hardware:**
     * *Physical Volume Buttons Switch Pages* toggle *(v1.5)*.
     * *Haptic Feedback* toggle.
     * *Confirm Before Killing Process* toggle.
  4. **Live Phone Telemetry & Diagnostics:**
     * Real-time readout of Battery %, Charging state, Battery Temp (°C), Android Thermal Status, Ambient Light (lux), Protocol Version (`v2`), and recent WebSocket disconnect/error log.
