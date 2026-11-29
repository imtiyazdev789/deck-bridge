# Bug Fix Log (`docs/bugs/`)

This folder documents significant bugs and platform issues discovered during **DeckBridge v2.0** development, detailing **symptoms**, **root causes**, **implemented fixes**, **architectural rationale**, and **verification steps**.

| Document | Area | Root Summary |
| --- | --- | --- |
| [windows-mic-mute-element-not-found.md](./windows-mic-mute-element-not-found.md) | Windows Audio / Rust Core | Capture endpoint missing under `eConsole` (`0x80070490`), `DEVICE_STATE` missing `BitOr`, and missing `TileStateUpdated` toggle sync |
| [desktop-react-whitescreen-and-updater-panic.md](./desktop-react-whitescreen-and-updater-panic.md) | Tauri Desktop / Vite React | Missing updater config plugin panic at startup (`lib.rs`) and blank white WebView from React dependency resolution |
| [android-windows-build-and-maxpath-errors.md](./android-windows-build-and-maxpath-errors.md) | Android / Gradle / CMake | Windows 260-char `MAX_PATH` failures in Nitro/Reanimated C++, package rename to `com.deckbridge.app`, and Wireless ADB conflicts |
| [ci-clippy-fmt-and-rn088-typecheck.md](./ci-clippy-fmt-and-rn088-typecheck.md) | GitHub CI / Clippy / RN 0.88 | Linux Clippy `collapsible-if`, `rustfmt` closure formatting, and React Native `0.88.1` TypeScript ref & `StyleSheet` changes |
| [release-android-sdk-and-desktop-icon.md](./release-android-sdk-and-desktop-icon.md) | GitHub Release / Desktop Icons | `setup-android@v3` deprecated `tools` failure, release cleartext LAN traffic, and small/padded Desktop titlebar & tray icons |
| [release-gradle-foojay-and-ci-mirror.md](./release-gradle-foojay-and-ci-mirror.md) | GitHub Release / Android Gradle | Cold CI `foojay-resolver-convention:1.0.0` lookup failure, `setup-gradle` caching, IPv4 & mirror init script, `cmake;3.22.1`, and re-run checksum guard |
| [release-publish-gh-repo.md](./release-publish-gh-repo.md) | GitHub Release / `publish-release` | `gh release` failing with `not a git repository: .git` due to missing `actions/checkout@v4` and `GH_REPO` |
| [night-clock-duplicate-push-trap.md](./night-clock-duplicate-push-trap.md) | Mobile / Night Clock & Lux Sensor | `LightSensor` firing `router.push("/night-clock")` repeatedly while hidden on stack, stacking modals and breaking tap-to-exit |
