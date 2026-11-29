# Local Development, Running Services & Testing Guide (Windows, Linux, macOS & Android)

This guide documents how to install prerequisites, start every **DeckBridge** service, exercise each API locally, and run the automated test suites across **Windows**, **Linux**, **macOS**, and **Android 10+**.

> [!IMPORTANT]
> **Working Directory Convention**
> Every code block in this document is prefixed with a comment indicating where to run it:
> - `# 📁 Repo root` → `e:\Imtiyaz\Client Projects\My Internal Projects\Deck Bridge`
> - `# 📁 apps/mobile` → `e:\Imtiyaz\Client Projects\My Internal Projects\Deck Bridge\apps\mobile`
> - `# 📁 apps/mobile/android` → `...apps\mobile\android`
> - `# 📁 Any terminal` → directory doesn't matter (global CLI tools on `PATH`)
>
> Open a terminal at the repo root by default; `cd` only when noted.

---

## 1. Prerequisites by Operating System

### Common Prerequisites (All Desktop OSes)
* **Rust:** `1.95+` (required by `sysinfo 0.40.x`; `rust-toolchain.toml` selects `stable`).
* **Node.js & pnpm:** Node `22+` and `pnpm 9.7+` (`corepack enable` or `npm i -g pnpm@9.7.0`).
* **Android Debug Bridge (`adb`)** *(optional, required only for USB ADB tunnel mode and Android dev builds)*.

### Windows 10 / 11
* **MSVC Build Tools:** Visual Studio 2022 Build Tools with *Desktop development with C++* + Windows 10/11 SDK.
* **WebView2 Runtime:** Pre-installed on Windows 10/11; install Evergreen Bootstrapper if missing.
* **NVIDIA GPU Telemetry (Optional):** Works automatically when NVIDIA drivers (`nvml.dll`) are installed; skipped gracefully on AMD/Intel GPUs.
* **Firewall Rule (if Wi-Fi phone cannot reach PC):** Run in elevated PowerShell:
  ```powershell
  # 📁 Any terminal (elevated PowerShell)
  New-NetFirewallRule -DisplayName "DeckBridge" -Direction Inbound -Protocol TCP -LocalPort 8765 -Action Allow
  ```

### Linux (Ubuntu 24.04 / Debian / Arch / Fedora)
* **Tauri v2 System Packages (Ubuntu/Debian):**
  ```bash
  # 📁 Any terminal
  sudo apt-get update
  sudo apt-get install -y build-essential pkg-config libssl-dev libwebkit2gtk-4.1-dev \
    libappindicator3-dev librsvg2-dev patchelf xdg-utils
  ```
* **Audio & Media Adapter Tools (`PlatformAdapter`):**
  * PipeWire: `wpctl` (`wireplumber`) — or PulseAudio fallback: `pactl` (`pulseaudio-utils`)
  * Media keys: `playerctl`
* **GNOME System Tray:** Enable the *AppIndicator and KStatusNotifierItem Support* GNOME Shell extension so the status tray icon renders.
* **Wayland + NVIDIA WebKitGTK Note:** `apps/desktop/src-tauri/src/main.rs` automatically sets `WEBKIT_DISABLE_DMABUF_RENDERER=1` when Wayland + `/proc/driver/nvidia/version` are detected. Set `DECKBRIDGE_KEEP_DMABUF=1` to opt out.
* **Firewall (UFW):**
  ```bash
  # 📁 Any terminal
  sudo ufw allow 8765/tcp comment 'DeckBridge'
  ```

### macOS (Apple Silicon & Intel)
* **Xcode Command Line Tools:**
  ```bash
  # 📁 Any terminal
  xcode-select --install
  ```
* **Rust Targets (for universal builds):**
  ```bash
  # 📁 Any terminal
  rustup target add aarch64-apple-darwin x86_64-apple-darwin
  ```
* **Permissions (TCC):** Grant **Automation** (`System Events` / `Music`) and **Accessibility** if prompted when triggering media keys or `osascript` volume controls.
* **Firewall:** Approve incoming connections under *System Settings → Network → Firewall → Options* if enabled.

### Android 10+ Mobile Client (`apps/mobile`)
* **JDK:** OpenJDK `17` (`JAVA_HOME` configured).
* **Android SDK:** Compile SDK `37`, Target SDK `36`, Min SDK `29` (Android 10+).
* **Important:** Expo Go is **not supported** because `react-native-mmkv` v4 (Nitro Modules) and `modules/deckbridge-native` require native compilation. Always use an **Expo Development Build**.

---

## 2. Initial Workspace Setup

> [!NOTE]
> Run all three steps from the **repo root** in order. Steps 2 and 3 write generated files that TypeScript compilation depends on.

```bash
# 📁 Repo root

# 1. Install all JS/TS workspace packages (root, @deckbridge/protocol, desktop, mobile)
pnpm install

# 2. Generate TypeScript wire types from crates/deckbridge-protocol
#    → writes packages/protocol/src/generated.ts
cargo xtask codegen

# 3. Export Tauri IPC bindings
#    → writes apps/desktop/src/lib/bindings.ts
cargo run -p deckbridge-desktop --bin deckbridge-desktop -- --export-bindings
```

---

## 3. Starting Every Service Locally

### 3.1 Desktop Application (Tauri v2 + Axum LAN Server + mDNS + Vite UI)

Starts the React 19 UI on `http://localhost:1420`, compiles `apps/desktop/src-tauri`, exports `bindings.ts`, launches the tray icon, and auto-starts the embedded Axum LAN server on `0.0.0.0:8765`:

```bash
# 📁 Repo root
pnpm dev:desktop
```

**Test tray-only minimized boot** (after building a debug/release binary):

```bash
# 📁 Repo root

# Windows
.\target\debug\deckbridge-desktop.exe --minimized

# Linux / macOS
./target/debug/deckbridge-desktop --minimized
```

Verify the system tray icon appears (Amber = listening, Green = phone connected) with no main window until clicked.

---

### 3.2 Mobile Client (`apps/mobile` — Expo Development Build + Metro)

1. Connect an Android 10+ phone over **USB** (USB Debugging enabled) or **Wireless ADB** (`adb pair <ip>:<pair-port>` then `adb connect <ip>:<port>`), or start an Android 10+ emulator (`API 29+`).
2. **First run** — or whenever `modules/deckbridge-native`, `app.json`, or native packages change:

   ```bash
   # 📁 apps/mobile
   cd apps/mobile
   npx expo prebuild --platform android --clean
   npx expo run:android
   ```

   > [!TIP]
   > On Windows, `.npmrc` sets `node-linker=hoisted` and `plugins/withWindowsShortBuildDir.js` automatically shortens Gradle CMake staging paths (`~/.dbx/`) so C++/Ninja builds (`react-native-reanimated`, `react-native-worklets`, `react-native-nitro-modules`) stay under the 260-character Windows `MAX_PATH` limit.

3. **Subsequent JS/TS-only edits** — start Metro from the repo root:

   ```bash
   # 📁 Repo root
   pnpm dev:mobile
   ```

   *(Runs `expo start --dev-client`.)*

---

### 3.3 USB / Wireless ADB Tunnel Mode (Zero Wi-Fi / Firewall Bypass)

With the desktop server running on `:8765` and an Android device connected via USB or Wireless ADB (`adb pair` + `adb connect`):

```bash
# 📁 Any terminal  (adb must be on PATH)

# For Wireless ADB (Android 11+, Developer Options -> Wireless debugging):
adb pair <PHONE_IP>:<PAIR_PORT>
adb connect <PHONE_IP>:<CONNECT_PORT>

# Check single authorized device
adb devices -l

# Forward phone localhost:8765 → PC localhost:8765
# (or toggle "USB ADB" in Desktop UI / Tray)
adb reverse tcp:8765 tcp:8765

# Verify active reverse rules
adb reverse --list

# Remove tunnel manually when done
adb reverse --remove tcp:8765
```

> [!NOTE]
> If `adb devices` lists two entries for the same phone (e.g. an older `IP:PORT` plus an `._adb-tls-connect._tcp` mDNS entry), run `adb disconnect <IP>:<PORT>` so `adb reverse` and `expo run:android` target only one device.

On the mobile app (`com.deckbridge.app`), tap **Pair USB ADB** on the Pair screen, or enable **Use USB ADB Mode (127.0.0.1)** in Mobile Settings.

---

### 3.4 Localhost Developer & AI Approval Webhook (`127.0.0.1:8766`)

1. Open **DeckBridge Desktop → Actions**.
2. Toggle **Loopback Developer & AI Approval Webhook** to **Enabled**.
3. Copy the **`X-DeckBridge-Secret`** header shown on screen.

The webhook server binds automatically alongside the LAN server when enabled — no extra command needed.

---

## 4. Exercising & Verifying Individual Services Manually

### 4.1 Verify LAN Health & Pairing REST Endpoints (`:8765`)

```bash
# 📁 Any terminal  (curl / PowerShell, requires desktop server running)

# Linux / macOS / Git Bash
curl -s http://127.0.0.1:8765/api/health

# Windows PowerShell
Invoke-RestMethod -Uri http://127.0.0.1:8765/api/health
```

Expected response:
```json
{
  "service": "deckbridge",
  "protocol_version": 2,
  "host_name": "...",
  "host_fp": "...",
  "pairing_active": false,
  "app_version": "2.0.0"
}
```

To test pairing manually:
1. Click **Pair New Phone** on Desktop to generate a 6-digit PIN.
2. Exchange the PIN for a bearer token:

```bash
# 📁 Any terminal
curl -X POST http://127.0.0.1:8765/api/pair \
  -H "Content-Type: application/json" \
  -d '{"pin":"123456","device_id":"curl-test-1","device_name":"CLI Tester"}'
```

---

### 4.2 Verify Loopback Developer Webhook (`127.0.0.1:8766`)

**Send a non-blocking notification toast to connected phones:**
```bash
# 📁 Any terminal
curl -i -X POST http://127.0.0.1:8766/hook/notify \
  -H "Content-Type: application/json" \
  -H "X-DeckBridge-Secret: YOUR_SECRET" \
  -d '{"title":"Cargo Build","body":"Release build succeeded","level":"success"}'
```

**Send a synchronous Allow/Deny approval prompt (blocks until tapped or timeout):**
```bash
# 📁 Any terminal
curl -i -X POST http://127.0.0.1:8766/hook/approval \
  -H "Content-Type: application/json" \
  -H "X-DeckBridge-Secret: YOUR_SECRET" \
  -d '{"source":"claude-code","title":"Run tests?","detail":"cargo test --workspace","timeout_s":30}'
```

**Windows PowerShell equivalent:**
```powershell
# 📁 Any terminal (PowerShell)
Invoke-RestMethod -Method Post `
  -Uri http://127.0.0.1:8766/hook/approval `
  -Headers @{ "X-DeckBridge-Secret" = "YOUR_SECRET" } `
  -ContentType "application/json" `
  -Body '{"source":"cli","title":"Run tests?","detail":"cargo test --workspace","timeout_s":30}'
```

---

### 4.3 Verify mDNS Discovery (`_deckbridge._tcp.local.`)

```bash
# 📁 Any terminal  (requires desktop server running)

# Linux (Avahi)
avahi-browse -rt _deckbridge._tcp

# macOS
dns-sd -B _deckbridge._tcp local.

# Windows (requires Apple Bonjour / iTunes print services)
dns-sd -B _deckbridge._tcp local.
```

*(On Windows, inspect **Desktop Settings → Run Health Check** for exact firewall fix commands if mDNS is not advertising.)*

---

## 5. Running Automated Tests & Checks

> [!TIP]
> Run all checks from the **repo root** in one shot before opening a PR:
> ```bash
> # 📁 Repo root
> pnpm lint && pnpm test:rust && pnpm codegen:check && pnpm typecheck && pnpm --filter desktop build
> ```

---

### 5.1 Headless Rust Unit & Integration Tests

Runs pairing PIN TTL & rate-limiter tests, salted token hashing, allowlist/PID safety checks, WebSocket close codes (`4001`/`4003`), and `127.0.0.1` approval webhook integration tests (no GUI/WebKit required):

```bash
# 📁 Repo root
pnpm test:rust

# Equivalent long form:
cargo test -p deckbridge-protocol -p deckbridge-core
```

---

### 5.2 Tauri Desktop Bindings Export & Compilation Check

> [!NOTE]
> `cargo test -p deckbridge-desktop` fails on Windows with `STATUS_ENTRYPOINT_NOT_FOUND` because the test runner cannot locate WebView2 DLL entrypoints. Use `cargo check` + `--export-bindings` instead.

```bash
# 📁 Repo root

# Compile-only check (no WebView2 needed)
cargo check -p deckbridge-desktop --all-targets

# Export Tauri IPC bindings (writes apps/desktop/src/lib/bindings.ts)
cargo run -p deckbridge-desktop --bin deckbridge-desktop -- --export-bindings
```

*On Linux, requires `libwebkit2gtk-4.1-dev` and `libappindicator3-dev` installed first.*

---

### 5.3 Codegen Drift Check

Fails if Rust protocol structs were changed without regenerating `packages/protocol/src/generated.ts`:

```bash
# 📁 Repo root
pnpm codegen:check

# Equivalent long form:
cargo xtask codegen --check
```

---

### 5.4 Rust Formatting & Clippy Lints

```bash
# 📁 Repo root
pnpm lint

# Equivalent long form:
cargo fmt --all -- --check && cargo clippy --workspace --all-targets -- -D warnings
```

---

### 5.5 TypeScript Typechecks & Desktop Production Frontend Build

```bash
# 📁 Repo root
pnpm typecheck
pnpm --filter desktop build
```

---

## 6. Building Desktop Bundles & Android APKs (Local & Expo EAS)

### Exact Built Output Locations

Once built locally, installable binaries and APKs live at these paths (relative to repo root):

| App & Artifact Type | Relative Path from Repo Root | Absolute Windows Workspace Path |
| --- | --- | --- |
| **Desktop Standalone Binary (Windows)** | `target/release/deckbridge-desktop.exe` | `e:\Imtiyaz\Client Projects\My Internal Projects\Deck Bridge\target\release\deckbridge-desktop.exe` |
| **Desktop Installer (Windows MSI)** | `target/release/bundle/msi/DeckBridge_2.0.0_x64_en-US.msi` | `e:\Imtiyaz\Client Projects\My Internal Projects\Deck Bridge\target\release\bundle\msi\DeckBridge_2.0.0_x64_en-US.msi` |
| **Desktop Installer (Windows NSIS)** | `target/release/bundle/nsis/DeckBridge_2.0.0_x64-setup.exe` | `e:\Imtiyaz\Client Projects\My Internal Projects\Deck Bridge\target\release\bundle\nsis\DeckBridge_2.0.0_x64-setup.exe` |
| **Desktop Bundles (Linux / macOS)** | `target/release/bundle/` (`.deb`, `.AppImage`, `.dmg`, `.app`) | — |
| **Android Release APK (Standalone)** | `apps/mobile/android/app/build/outputs/apk/release/app-release.apk` | `e:\Imtiyaz\Client Projects\My Internal Projects\Deck Bridge\apps\mobile\android\app\build\outputs\apk\release\app-release.apk` |
| **Android Debug APK (Dev Client)** | `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk` | `e:\Imtiyaz\Client Projects\My Internal Projects\Deck Bridge\apps\mobile\android\app\build\outputs\apk\debug\app-debug.apk` |

---

### 6.1 Desktop Installer Bundle (`.msi`/`.exe`, `.deb`/`.AppImage`, `.dmg`)

Builds both the frontend (`vite build`), the release binary (`target/release/deckbridge-desktop.exe`), and the OS installer bundles (`target/release/bundle/`):

```bash
# 📁 Repo root
pnpm build:desktop
```

To compile only the standalone desktop binary without packaging installers (`target/release/deckbridge-desktop.exe`):

```bash
# 📁 apps/desktop/src-tauri
cargo build --release
```

Outputs are placed at:
* **Windows standalone binary:** `target/release/deckbridge-desktop.exe`
* **Windows MSI installer:** `target/release/bundle/msi/DeckBridge_2.0.0_x64_en-US.msi`
* **Windows NSIS installer:** `target/release/bundle/nsis/DeckBridge_2.0.0_x64-setup.exe`
* **Linux:** `target/release/bundle/deb/*.deb` and `target/release/bundle/appimage/*.AppImage`
* **macOS:** `target/release/bundle/dmg/*.dmg` and `target/release/bundle/macos/DeckBridge.app`

---

### 6.2 Android Debug APK (Fast Local Test with Metro)

Use this to build a debug APK for a connected `arm64-v8a` Android phone (such as OnePlus / modern phones) without waiting for 4-ABI compilation:

```bash
# 📁 apps/mobile
cd apps/mobile
npx expo prebuild --platform android --clean

# 📁 apps/mobile/android
cd android
# Windows PowerShell / Git Bash:
./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a
```

**Where to find the Debug APK:**
* `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`

**Install directly onto a connected phone (`adb`):**
```bash
# 📁 Repo root
adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```
*(Remember to run `pnpm dev:mobile` from the repo root and `adb reverse tcp:8081 tcp:8081` if loading Metro over ADB.)*

---

### 6.3 Android Standalone Release APK (No Metro Required — Ready to Install & Test)

Builds a self-contained APK with the JS/TS bundle & Hermes bytecode embedded inside the app (uses the repo debug signing keystore for direct sideloading/testing on your phone):

```bash
# 📁 apps/mobile
cd apps/mobile
npx expo prebuild --platform android --clean

# 📁 apps/mobile/android
cd android
# All ABIs (universal APK):
./gradlew assembleRelease

# Or single arm64-v8a ABI (much faster & smaller for modern phones):
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

**Where to find the Release APK:**
* `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`

**Install Release APK on phone:**
```bash
# 📁 Repo root
adb install -r apps/mobile/android/app/build/outputs/apk/release/app-release.apk
```

---

### 6.4 Expo EAS Build (Cloud or Local)

`apps/mobile/eas.json` is preconfigured with `development`, `preview` (APK), and `production` (APK) profiles for `com.deckbridge.app`.

1. **Install EAS CLI & sign in:**
   ```bash
   # 📁 Any terminal
   npm install -g eas-cli
   eas login
   ```

2. **Build a standalone APK in Expo Cloud (no local Android SDK/NDK needed):**
   ```bash
   # 📁 apps/mobile
   cd apps/mobile

   # First time only (links EAS project ID in app.json):
   eas init

   # Build standalone installable APK (shareable link + QR code to download):
   eas build --platform android --profile preview
   ```

3. **Build an Expo Dev Client APK in Expo Cloud:**
   ```bash
   # 📁 apps/mobile
   cd apps/mobile
   eas build --platform android --profile development
   ```

4. **Check build status or download finished APKs:**
   ```bash
   # 📁 apps/mobile
   cd apps/mobile
   eas build:list --platform android --limit 5
   ```

*(On Linux/macOS machines with Android SDK installed, you can also append `--local` to `eas build` to execute the EAS pipeline locally and save the `.apk` in `apps/mobile/`.)*
