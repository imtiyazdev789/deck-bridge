<p align="center">
  <img src="./apps/desktop/public/logo.png" alt="DeckBridge Logo" width="96" />
</p>

<h1 align="center">DeckBridge</h1>

<p align="center">
  Turn any spare <strong>Android 10+</strong> smartphone into a dedicated touchscreen PC macro deck, live hardware telemetry display, desk clock, and AI/developer approval companion — powered by a lightweight <strong>Tauri v2 + Rust</strong> desktop backend and an <strong>Expo React Native</strong> mobile app.
</p>

<p align="center">
  <a href="https://github.com/imtiyazdev789/deck-bridge/actions/workflows/ci.yml">
    <img src="https://github.com/imtiyazdev789/deck-bridge/actions/workflows/ci.yml/badge.svg" alt="CI" />
  </a>
  <a href="https://github.com/imtiyazdev789/deck-bridge/releases/latest">
    <img src="https://img.shields.io/github/v/release/imtiyazdev789/deck-bridge?label=Download%20Latest&color=0284c7" alt="Latest Release" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-22c55e" alt="License: MIT" />
  </a>
</p>

---

## Download & Install (End Users)

Grab the latest prebuilt desktop installer and standalone Android APK directly from the **[GitHub Releases](https://github.com/imtiyazdev789/deck-bridge/releases/latest)** page (`https://github.com/imtiyazdev789/deck-bridge/releases/latest`):

| Platform | Download Artifact | Install Notes |
| --- | --- | --- |
| **Windows (x64)** | `DeckBridge_<ver>_x64_en-US.msi` or `*_x64-setup.exe` | Run installer; tray icon launches automatically. Approve Windows Firewall for port `8765` if using Wi-Fi. |
| **Linux (x64)** | `deckbridge_<ver>_amd64.deb` or `.AppImage` | Supports PipeWire (`wpctl`), PulseAudio (`pactl`), and `playerctl`. |
| **macOS (Universal)** | `DeckBridge_<ver>_universal.dmg` | Drag to Applications; grant Automation/Accessibility permissions when prompted. |
| **Android 10+** | `deckbridge-android-<ver>.apk` | Standalone signed APK — sideload onto your phone and open (no Expo Go or PC dev server required). |

Verify download integrity anytime with `SHA256SUMS.txt` attached to every GitHub Release.

> [!NOTE]
> **If the Releases page only shows source archives on a fresh fork/tag:** Check **GitHub → Actions → Release**. Tagged pushes (`v*.*.*`) and manual runs (`Run workflow`) automatically attach `.msi`/`.exe`, `.deb`/`.AppImage`, `.dmg`, `deckbridge-android-<ver>.apk`, and `SHA256SUMS.txt` once all jobs finish.

---

## How to Install, Set Up Both Apps & Connect

### Step 1 — Install & Start the Desktop App (PC / Mac / Linux)
1. Download and install the latest Desktop package for your OS from **[GitHub Releases](https://github.com/imtiyazdev789/deck-bridge/releases/latest)**.
2. Launch **DeckBridge** (if using Windows Wi-Fi pairing, allow **Private network access** in the Windows Firewall prompt for TCP port **`8765`**, or run in elevated PowerShell:
   `New-NetFirewallRule -DisplayName "DeckBridge" -Direction Inbound -Protocol TCP -LocalPort 8765 -Action Allow`).
3. Verify the **System Tray icon** shows **Amber (Waiting for Phone)** and the **Connect** tab lists your PC's LAN IP (`e.g. 192.168.0.x:8765`).
4. Click **Pair New Phone** on Desktop to display a **QR code** and a single-use **6-digit PIN** (valid for 120 seconds).

### Step 2 — Install the Mobile Companion App (Android 10+)
1. Download `deckbridge-android-<ver>.apk` onto your phone and open it to install (grant your browser/file manager permission for **"Install unknown apps"** when prompted).
2. Open **DeckBridge** on your phone.

### Step 3 — Connect Mobile to PC (Choose Any of 3 Methods)
* **Method A: Scan QR Code (Fastest on same Wi-Fi)**
  1. Tap **Enable Camera Scanner** on the **QR Scan** tab.
  2. Point at the QR code shown on DeckBridge Desktop — the phone pairs, stores its encrypted key in Android Keystore, and opens your live Deck immediately.
* **Method B: Auto-Discovered Wi-Fi (mDNS) or Manual IP**
  1. Switch to the **Wi-Fi** tab and tap your PC under **Nearby PCs** (or enter your PC LAN IP + Port `8765` on **Manual / USB**).
  2. Type the **6-digit PIN** shown on Desktop and tap **Pair Wi-Fi**.
* **Method C: USB or Wireless ADB Tunnel (Zero Firewall / Strict Wi-Fi Bypass)**
  1. Enable **Developer Options → USB Debugging** (or **Wireless Debugging**) on Android and connect via `adb`:
     ```bash
     adb devices -l
     adb reverse tcp:8765 tcp:8765
     ```
     *(Or toggle **USB ADB Tunnel** directly on Desktop **Connect** / System Tray).*
  2. On Desktop click **Pair New Phone**, then on Mobile open **Manual / USB**, enter the **6-digit PIN**, and tap **Pair USB / ADB** (`127.0.0.1:8765`).

### Step 4 — Customize & Control
* Open **Deck Studio** on Desktop to drag/drop widgets from the **Widget Palette**, rename pages, change icons/colors, and click **Publish to Phone**.
* On Mobile, tap the **HUD Clock** or **BridgeBot** character for the Desk Clock showcase, slide **Volume** / **Screen Brightness** bars smoothly, or swipe between pages.

---

## Highlights

* **Tray-First Rust Desktop App (Windows / Linux / macOS):** Built with Tauri v2, `axum`, `sysinfo`, and `mdns-sd`. Destroys its WebView when minimized to tray for minimal idle RAM, with a React 19 + Tailwind CSS v4 control center (`Connect`, `Deck Studio`, `Actions`, `Settings`).
* **Visual Deck Studio & Widget Palette:** Drag-and-drop grid builder (`4×2`, `5×3`, `6×3`, Landscape/Portrait/Auto) with categorized widgets, pre-wired quick-action presets, multi-page management, icon picker, and live publishing to connected phones.
* **Interactive Touch Sliders & Widgets:**
  * **Slide-to-Control** horizontal sliders for PC Master Volume, Android Phone Screen Brightness, and Pomodoro duration (conflict-free with page swiping).
  * **Real-Time Telemetry:** CPU load & temp, RAM, NVIDIA GPU/VRAM (`nvml-wrapper`), Network DL/UL, Storage bars, all-in-one PC Overview, and Top Processes killer.
  * **Clocks & BridgeBot Character:** Live analog + digital Clock widget right in the Main HUD, dedicated Desk Clock & Night Clock OLED dimmer, precision Stopwatch, and animated **BridgeBot** companion reacting live to PC state.
* **Zero-Trust Security & Dual Discovery:** Ed25519 host fingerprint pinning, single-use 120s 6-digit pairing PINs, salted SHA-256 tokens stored in Android Keystore & OS Keyring, mDNS LAN discovery (`_deckbridge._tcp.local.`), plus USB/Wireless ADB reverse tunneling (`127.0.0.1:8765`).
* **Allowlisted OS Actions & Developer Webhook:** Strict zero-shell action execution (`IAudioEndpointVolume`, `SendInput`, `wpctl`/`pactl`, `osascript`), plus a `127.0.0.1:8766` localhost API for build notifications and interactive Allow/Deny approval gates.

---

## Monorepo Structure

```text
├── .github/workflows/         # CI validation (`ci.yml`) & multi-OS + APK public release (`release.yml`)
├── crates/
│   ├── deckbridge-protocol/   # Shared wire, IPC, and layout types (Specta)
│   └── deckbridge-core/       # Axum LAN/WS server, telemetry, mDNS/ADB, OS adapters, hooks
├── xtask/                     # Rust-to-TypeScript codegen (`cargo xtask codegen`)
├── packages/
│   └── protocol/              # @deckbridge/protocol (generated TS types + WS client)
├── apps/
│   ├── desktop/               # Tauri v2 + React 19 desktop control center & Deck Studio
│   └── mobile/                # Expo SDK 58 (RN 0.88) Android 10+ client + native Kotlin module
└── docs/
    ├── features/              # Feature architecture guides (why, how, crates & APIs used)
    ├── bugs/                  # Resolved bug postmortems & root-cause writeups
    └── ...                    # PRD, SRS, APIs, Screens, Security, Local Dev & CI/CD
```

---

## Fork & Customize Your Own Build

Anyone can **fork** this repository, modify features/UI/widgets, and generate their own downloadable installers and Android APK via GitHub Actions with **zero paid accounts or mandatory secrets**:

1. **Fork & Clone**
   ```bash
   git clone https://github.com/<your-username>/deck-bridge.git
   cd deck-bridge
   ```
2. **Optional Rebrand Identifiers** (only if publishing under your own app ID):
   * Desktop bundle ID: edit `"identifier"` and `"productName"` in `apps/desktop/src-tauri/tauri.conf.json`.
   * Android package ID: edit `"package"` and `"name"` in `apps/mobile/app.json`, then run `cd apps/mobile && npx expo prebuild --platform android --clean`.
3. **Modify & Verify Locally** (Prerequisites: Rust `1.95+`, Node `22+`, `pnpm 9.7+`):
   ```bash
   pnpm install
   cargo xtask codegen
   cargo run -p deckbridge-desktop --bin deckbridge-desktop -- --export-bindings
   pnpm dev:desktop
   ```
   *(Run `pnpm lint && pnpm test:rust && pnpm codegen:check && pnpm typecheck && pnpm --filter desktop build` before committing — see [CONTRIBUTING.md](./CONTRIBUTING.md) and [LOCAL_DEV_AND_TESTING.md](./docs/LOCAL_DEV_AND_TESTING.md).)*
4. **Publish Your Fork's Public Release (No Secrets Needed):**
   * **Option A (Git Tag):**
     ```bash
     git tag v2.0.0
     git push origin v2.0.0
     ```
   * **Option B (GitHub UI):** Go to your fork's **Actions → Release → Run workflow**, enter a version tag (e.g. `v2.0.0`), and click **Run workflow**.
   * GitHub automatically builds Windows `.msi`/`.exe`, Linux `.deb`/`.AppImage`, macOS `.dmg`, Android `.apk`, and `SHA256SUMS.txt` and publishes them under your fork's **Releases** tab.

---

## Documentation

* **[docs/README.md](./docs/README.md)** — Master documentation hub
* **[docs/LOCAL_DEV_AND_TESTING.md](./docs/LOCAL_DEV_AND_TESTING.md)** — Prerequisites, running services, local build paths, ADB setup, and tests
* **[docs/features/README.md](./docs/features/README.md)** — Feature implementation docs (how each feature works, tech stack & OS APIs)
* **[docs/bugs/README.md](./docs/bugs/README.md)** — Bug postmortems (causes, rationale, fixes)
* **[docs/CI_CD_AND_RELEASE.md](./docs/CI_CD_AND_RELEASE.md)** — CI validation, tagged releases, auto-updater keys & signing setup

---

## License

[MIT](./LICENSE)
