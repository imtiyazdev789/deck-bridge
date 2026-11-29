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
> **If the Releases page is empty on a newly created repository or fork:** CI checks run on every push to `main`, while downloadable installers + APKs are built by the **[Release workflow](./.github/workflows/release.yml)**. Push a version tag (`git tag v2.0.0 && git push origin v2.0.0`) or click **Actions → Release → Run workflow** on GitHub to publish a public release.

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
