# Bug: Windows Android Native Build `MAX_PATH`, Package ID & ADB Issues

## 1. Symptoms

1. Running `npx expo run:android` on Windows failed during Ninja / CMake native C++ compilation for `react-native-reanimated`, `react-native-worklets`, and `react-native-nitro-modules` with deep-path truncation / file-not-found errors exceeding the Windows **260-character `MAX_PATH` limit**.
2. Project workspace folder names containing spaces (`Deck Bridge`) combined with deep `.pnpm` symlink stores broke Android CMake / Prefab `.so` paths.
3. Original placeholder bundle identifier (`dev.deckbridge.mobile`) needed standardization to `com.deckbridge.app`, alongside generated launcher/adaptive/splash icon assets.
4. Wireless ADB pairing sometimes registered duplicate transports (`192.168.0.242:PORT` alongside `adb-..._adb-tls-connect._tcp`), breaking `adb reverse` and `expo run:android` when targeting a default device without `-s`.
5. Running `./gradlew` inside sandboxed Windows terminals failed with `java.io.FileNotFoundException: ...gradle-9.4.1-bin.zip.lck (Access is denied)` because the Gradle wrapper could not lock inside `%USERPROFILE%\.gradle`.

---

## 2. Root Cause (What & Why)

1. **Windows 260-Character Path Limit + Deep Repo Root:**
   React Native's New Architecture / Prefab generates nested CMake intermediate directories inside `<project>/node_modules/<pkg>/android/.cxx/Debug/<hash>/arm64-v8a/...` whose object file paths exceed 260 chars on Windows, even when NTFS long paths are disabled or tools like Ninja use Win32 APIs without `\\?\`.
2. **pnpm Isolated Symlinks vs Gradle Autolinking:**
   Default pnpm isolated `node_modules/.pnpm` paths add extra depth and break Android Gradle relative path resolution in some RN/Expo autolinking tasks.
3. **Gradle Wrapper Lock Outside Workspace:**
   Running `./gradlew` inside restricted terminals prevents acquiring the user-home lock file in `~/.gradle/wrapper/dists/`.

---

## 3. Why We Chose This Fix

* Instead of requiring every Windows contributor to edit registry keys or relocate the entire repository to `C:\db`, we wrote an **automatic Expo Config Plugin** (`withWindowsShortBuildDir.js`) that only runs on Windows and isolates CMake staging under `~/.dbx/<hash>`.
* Enabling `node-linker=hoisted` in root `.npmrc` keeps Android autolinking compatible with Expo SDK 58 / RN 0.88 without switching away from pnpm workspaces.

---

## 4. How It Was Fixed

1. **Hoisted Node Modules (`.npmrc`):**
   Set `node-linker=hoisted` in workspace root `.npmrc`.
2. **Windows Short CMake Plugin (`apps/mobile/plugins/withWindowsShortBuildDir.js`):**
   Hooked `withSettingsGradle` to inject a Windows-only block:
   * Sets `android.externalNativeBuild.cmake.buildStagingDirectory = new File(user.home + '/.dbx', slug)` for every subproject.
   * Forces `CMAKE_OBJECT_PATH_MAX 240` via `~/.dbx/obj-max.cmake`.
3. **Standardized App Identity & Assets (`apps/mobile/app.json`):**
   * Changed `expo.android.package` to **`com.deckbridge.app`** and added modern launcher, adaptive, and splash assets (`icon.png`, `adaptive-icon.png`, `splash-icon.png`, `splash.png`).
   * Documented single-ABI builds (`./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a` / `assembleRelease`) and multi-device ADB disconnect steps in `docs/LOCAL_DEV_AND_TESTING.md`.
4. **Excluded Generated Native Build Caches (`apps/mobile/.gitignore`):**
   Excluded `modules/deckbridge-native/android/build/` so local builds keep `git status` clean.

---

## 5. Verification

* `npx expo prebuild --platform android` generates clean `com.deckbridge.app` manifests and injects `// deckbridge-windows-short-builddir` into `apps/mobile/android/settings.gradle`.
* `./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a` compiles all native modules (`reanimated`, `worklets`, `mmkv`, `nitro-modules`, `svg`, `deckbridge-native`) cleanly on Windows.
* Installed directly via `adb -s <device> install -r ...`.
