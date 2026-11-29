# Feature Implementation Docs (`docs/features/`)

Each document in this folder explains a core **DeckBridge v2.0** feature: **why** it is designed this way, **how** it operates end-to-end, **what libraries, crates, OS APIs, and commands** power it, and **which source files** implement it.

| Document | Feature Area | Core Technologies Used |
| --- | --- | --- |
| [pairing-and-zero-trust-security.md](./pairing-and-zero-trust-security.md) | Zero-Trust Pairing & Auth | `ed25519-dalek`, `sha2`, `subtle`, Android Keystore (`expo-secure-store`), OS `keyring`, Axum WS |
| [discovery-mdns-and-usb-adb.md](./discovery-mdns-and-usb-adb.md) | mDNS LAN & USB ADB Tunnel | `mdns-sd`, Android `NsdManager`, `WifiManager.MulticastLock`, `adb reverse` |
| [real-time-telemetry-and-health.md](./real-time-telemetry-and-health.md) | Hardware & Phone Health Telemetry | `sysinfo`, `nvml-wrapper`, Tokio `Notify` / `broadcast`, Android `BatteryManager` & `LightSensor` |
| [deck-studio-and-widget-palette.md](./deck-studio-and-widget-palette.md) | Deck Studio & Codegen Sync | React 19 + Tailwind v4, `tauri-specta`, `cargo xtask codegen`, `tauri-plugin-store` |
| [mobile-companion-widgets-sliders-and-character.md](./mobile-companion-widgets-sliders-and-character.md) | Mobile Deck, Sliders, Clocks & BridgeBot | Expo SDK 58 / RN 0.88, `PanResponder`, `react-native-svg`, `MMKV`, `expo-brightness`, `Animated` |
| [os-actions-and-process-management.md](./os-actions-and-process-management.md) | Safe OS Actions & Process Killer | Win32 Core Audio COM & `SendInput`, Linux `wpctl`/`pactl`/`playerctl`, macOS `osascript` |
| [localhost-developer-webhook-and-approvals.md](./localhost-developer-webhook-and-approvals.md) | Developer Webhook & Tray Architecture | Axum `127.0.0.1:8766`, Tokio `oneshot`, Tauri Tray-first `--minimized`, `tauri-plugin-notification` |
| [WIDGET_EXPANSION_RESEARCH.md](./WIDGET_EXPANSION_RESEARCH.md) | Future Widget Research & Phases | GSMTC (`Windows::Media::Control`), MPRIS2, Claude/Codex JSONL rolling telemetry, Audio Switcher, Dev Ports, OBS |
