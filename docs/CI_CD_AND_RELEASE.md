# CI/CD, Testing & Release Pipeline Guide

This document specifies the automated verification gates, build prerequisites, desktop/mobile release matrix, updater signing, and distribution workflows for **DeckBridge**.

---

## 1. Main Branch Validation (`.github/workflows/ci.yml`)

Every commit pushed or merged into `main` runs headless validation across Rust, TypeScript, and Expo configurations without triggering builds on feature branches or open PRs.

### 1.1 Rust Quality & Headless Core Tests
* **Toolchain:** Rust `>= 1.95` (per `rust-toolchain.toml`, required by `sysinfo 0.40.x`).
* **Checks:**
  1. `cargo fmt --all -- --check`
  2. `cargo clippy --workspace --all-targets -- -D warnings`
  3. `cargo test -p deckbridge-protocol -p deckbridge-core`
  *(Tests pairing PIN TTL, rate limiting, constant-time verification, WebSocket auth/close codes, allowlist validation, and localhost webhook sync without needing WebView/GTK.)*

### 1.2 Rust-to-TypeScript Codegen Drift Gate
Prevents modifying `crates/deckbridge-protocol` or `src-tauri/src/commands.rs` without updating generated TypeScript bindings:
```bash
cargo xtask codegen --check
```
*(Or regenerate and assert `git diff --exit-code packages/protocol/src/generated.ts apps/desktop/src/lib/bindings.ts`.)*

### 1.3 TypeScript & Workspace Checks
Using `pnpm` workspace filters:
```bash
pnpm install --frozen-lockfile
pnpm --filter @deckbridge/protocol typecheck
pnpm --filter desktop typecheck
pnpm --filter mobile typecheck
pnpm --filter desktop build
```

### 1.4 Optional Tauri Shell Compile Check
On `ubuntu-24.04` (with `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`), run:
```bash
cargo check -p deckbridge-desktop
```

---

## 2. Tagged & Manual Release Pipeline (`.github/workflows/release.yml`)

Triggered either on semantic version tag push (`git tag v2.0.0 && git push origin v2.0.0`) or manually via **Actions → Release → Run workflow** (`workflow_dispatch`). Uses only `GITHUB_TOKEN` by default so forks can publish releases with zero external secret setup.

1. **`create-release`:** Creates the initial draft GitHub Release (`DeckBridge vX.Y.Z`) cleanly before parallel matrix runners start (preventing parallel release-creation races).
2. **`publish-desktop`:** Builds `.msi`/`.exe`, `.deb`/`.AppImage`, and `.dmg` across OS runners and attaches them to the release.
3. **`build-android-apk`:** Builds the standalone signed `deckbridge-android-vX.Y.Z.apk` (`expo prebuild --clean` + `assembleRelease`), attaches it directly to the GitHub Release, and keeps a backup job artifact.
4. **`publish-release`:** Downloads all release assets, computes `SHA256SUMS.txt`, uploads checksums, and flips `--draft=false --latest` so the release becomes publicly downloadable at `releases/latest`.

### 2.1 Desktop Build Matrix (`tauri-apps/tauri-action`)

| Matrix Runner | Target / Output Artifacts | Notes |
| --- | --- | --- |
| `windows-latest` | `.msi`, `.exe` (NSIS) | Apply for **SignPath.io** free open-source Windows Authenticode signing once repository is public |
| `ubuntu-24.04` | `.deb`, `.AppImage` | Install `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`, `xdg-utils` |
| `macos-latest` | `.dmg`, `.app.tar.gz` (`universal-apple-darwin` or `aarch64` + `x86_64`) | Ad-hoc or Apple Developer ID notarized when certificate secrets are configured |

### 2.2 Tauri Auto-Updater Signing (`latest.json`)
* Generate Ed25519 updater keys once via:
  ```bash
  cargo tauri signer generate -w ~/.tauri/deckbridge-updater.key
  ```
* Store public key in `apps/desktop/src-tauri/tauri.conf.json` under `plugins.updater.pubkey`, pointing `endpoints` to:
  ```text
  https://github.com/imtiyazdev789/deck-bridge/releases/latest/download/latest.json
  ```
* Store private key in GitHub Secrets:
  * `TAURI_SIGNING_PRIVATE_KEY`
  * `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
* `tauri-apps/tauri-action@v1` signs each bundle (`.sig`) and atomically merges all OS entries into `latest.json` on the GitHub Release.

### 2.3 Mobile Android APK Build (`ubuntu-latest`)
Because DeckBridge mobile uses `react-native-mmkv` (v4 Nitro Modules) and `modules/deckbridge-native`, releases build a full standalone signed APK via Expo Prebuild + Gradle:

1. Setup Java 17/21 (`actions/setup-java`) and Android SDK (`android-actions/setup-android`).
2. Install JS dependencies (`pnpm install --frozen-lockfile`).
3. Run prebuild inside `apps/mobile`:
   ```bash
   npx expo prebuild --platform android --clean
   ```
4. Build release APK:
   ```bash
   cd apps/mobile/android && ./gradlew assembleRelease
   ```
5. Sign APK with repository release keystore secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `ANDROID_STORE_PASSWORD`) and rename output to:
   ```text
   deckbridge-android-vX.Y.Z.apk
   ```

### 2.4 Checksum Verification (`SHA256SUMS.txt`)
A final release job waits for all desktop + Android artifacts, downloads them, computes SHA-256 digests (`sha256sum * > SHA256SUMS.txt`), and attaches `SHA256SUMS.txt` to the GitHub Release.

---

## 3. Local Development Quick-Start Reference (Post-Scaffolding)

| Task | Command |
| --- | --- |
| **Regenerate TS types** | `cargo xtask codegen` |
| **Run headless Rust tests** | `cargo test -p deckbridge-protocol -p deckbridge-core` |
| **Launch Tauri Desktop Dev** | `pnpm dev:desktop` (`cargo tauri dev`) |
| **Build Android Dev Client** | `cd apps/mobile && npx expo prebuild --platform android && npx expo run:android` |
| **Start Metro for Dev Client** | `cd apps/mobile && npx expo start --dev-client` |
