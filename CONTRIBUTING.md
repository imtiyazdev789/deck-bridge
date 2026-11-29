# Contributing to DeckBridge

Thank you for contributing to DeckBridge!

## Prerequisites

* **Rust:** `1.95+` (required by `sysinfo 0.40+`; managed via `rust-toolchain.toml`)
* **Node.js & pnpm:** Node `22+` and `pnpm 9+`
* **Tauri v2 OS deps (Linux):** `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`
* **Android Dev Builds:** Android SDK + JDK 17 (Expo Go is unsupported due to Nitro `react-native-mmkv` and `modules/deckbridge-native`)

## Workflow

1. Install workspace dependencies:
   ```bash
   pnpm install
   ```
2. If you modify Rust structs or enums in `crates/deckbridge-protocol`, regenerate TypeScript types:
   ```bash
   cargo xtask codegen
   ```
3. Run headless tests & checks before opening a PR:
   ```bash
   cargo fmt --all -- --check
   cargo clippy --workspace --all-targets -- -D warnings
   cargo test -p deckbridge-protocol -p deckbridge-core
   cargo xtask codegen --check
   pnpm typecheck
   ```

## Forking & Publishing Your Own Builds

1. **Fork** this repository on GitHub (`imtiyazdev789/deck-bridge`).
2. Customize Desktop (`apps/desktop/`), Mobile (`apps/mobile/`), or Rust core (`crates/`).
3. If changing app identifiers for your own distribution:
   * Desktop bundle ID / name: edit `apps/desktop/src-tauri/tauri.conf.json`.
   * Android package ID: edit `expo.android.package` in `apps/mobile/app.json`, then run `cd apps/mobile && npx expo prebuild --platform android --clean`.
4. Trigger your fork's public release with **Actions → Release → Run workflow** (or push a tag: `git tag v2.0.0 && git push origin v2.0.0`). GitHub builds all OS bundles and the standalone `.apk` automatically using `GITHUB_TOKEN`.

## Adding OS Adapters or Widgets

* OS-specific capabilities live in `crates/deckbridge-core/src/adapters/` behind the `PlatformAdapter` trait.
* Never introduce shell wrappers (`sh -c`, `cmd /C`) when executing allowlisted actions.
* Mobile widgets live in `apps/mobile/components/widgets/` and should use `React.memo` with selective Zustand subscriptions to maintain 60 fps and pure `#000000` OLED surfaces.
