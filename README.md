<p align="center">
  <img src="./apps/desktop/public/logo.png" alt="DeckBridge Logo" width="96" />
</p>

# DeckBridge

> Turn any spare **Android 10+** smartphone into a dedicated touchscreen PC macro deck, live hardware telemetry display, and developer workflow companion — powered by a lightweight **Tauri v2 + Rust** desktop backend and an **Expo React Native** mobile app.

---

## Highlights

* **Tray-First Rust Desktop App (Windows / Linux / macOS):** Built with Tauri v2, `axum`, `sysinfo`, and `mdns-sd`. Destroys its WebView when minimized to tray for minimal idle RAM, with a full React 19 + Tailwind CSS v4 control center.
* **Single-Source-of-Truth Wire Protocol:** Typed Rust schemas in `crates/deckbridge-protocol` automatically generate TypeScript contracts for both Desktop IPC (`tauri-specta`) and Mobile WebSocket (`specta-typescript` via `cargo xtask codegen`).
* **OLED-Safe Android 10+ Client:** Pure `#000000` OLED dark + Light + System themes, wake lock, ambient light night-clock auto-dimming, battery & thermal alerts, QR / mDNS / USB & Wireless ADB pairing, and tactile action tiles.
* **Allowlisted Execution & Localhost Dev Webhooks:** Zero arbitrary shell execution; supports media/audio controls, app/URL launchers, top-process killer, local scripts, OBS WebSocket, and a `127.0.0.1:8766` approval/notification webhook for CI/AI workflows.

---

## Monorepo Structure

```text
├── crates/
│   ├── deckbridge-protocol/   # Shared wire, IPC, and layout types (Specta)
│   └── deckbridge-core/       # Axum LAN/WS server, telemetry, mDNS/ADB, OS adapters, hooks
├── xtask/                     # Rust-to-TypeScript codegen (`cargo xtask codegen`)
├── packages/
│   └── protocol/              # @deckbridge/protocol (generated TS types + WS client)
├── apps/
│   ├── desktop/               # Tauri v2 + React 19 desktop control center & Deck Studio
│   └── mobile/                # Expo SDK 58 (RN 0.88) Android 10+ client + native Kotlin module
└── docs/                      # Architecture, PRD, SRS, APIs, Screens, Security, Local Dev & CI/CD
```

---

## Quick Start

From the repository root:

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Generate shared TypeScript wire types & Tauri bindings
cargo xtask codegen
cargo run -p deckbridge-desktop --bin deckbridge-desktop -- --export-bindings

# 3. Launch Desktop App (Tauri + Vite + Axum LAN Server)
pnpm dev:desktop
```

For full **Windows / Linux / macOS / Android** setup, Wireless & USB ADB instructions, manual endpoint tests, and verification suites, see **[docs/LOCAL_DEV_AND_TESTING.md](./docs/LOCAL_DEV_AND_TESTING.md)** and the full index in **[docs/README.md](./docs/README.md)**.

---

## License

[MIT](./LICENSE)
