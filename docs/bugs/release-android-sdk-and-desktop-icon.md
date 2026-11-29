# Bug: GitHub Release Android `sdkmanager tools` Failure & Desktop Icon Sizing

## 1. Symptoms

1. Creating GitHub Release `v2.0.0` built Desktop bundles (`windows-latest`, `ubuntu-24.04`, `macos-latest`) cleanly, but `build-android-apk` failed inside `android-actions/setup-android@v3`:
   ```text
   Warning: Failed to find package 'tools'
   Error: The process '/usr/local/lib/android/sdk/cmdline-tools/16.0/bin/sdkmanager' failed with exit code 1
   ```
   Because `publish-release` awaited `build-android-apk`, the release remained an unpublished draft and GitHub Releases displayed only source archives.
2. Desktop app icons looked small / incomplete inside Windows titlebar (`16×16`) and taskbar (`32×32`) slots, and tray icons were low-resolution plain dots.

---

## 2. Root Cause (What & Why)

1. **`android-actions/setup-android@v3` Legacy `tools` Package Lookup:**
   Google removed the deprecated `tools` SDK package id. When called without `packages:`, `setup-android@v3` invokes `sdkmanager tools` and fails immediately on `ubuntu-24.04` runners even though Android SDK cmdline-tools are already pre-installed under `/usr/local/lib/android/sdk`.
2. **Release Cleartext LAN Traffic (`usesCleartextTraffic`):**
   Debug Android builds enabled `android:usesCleartextTraffic="true"` via `src/debug/AndroidManifest.xml`, while release APKs lacked it in `src/main/AndroidManifest.xml` / `app.json`.
3. **Excessive Icon Padding & Dark Square Margin:**
   `icon.png` / `32x32.png` previously filled the entire frame with `#0C101B` around a ~46% center emblem, making `16×16` titlebar icons look like tiny cropped squares blending into dark titlebars.

---

## 3. How It Was Fixed

1. **`.github/workflows/release.yml`:** Replaced `android-actions/setup-android@v3` with direct `$ANDROID_HOME` `sdkmanager` license acceptance and explicit SDK installation (`platform-tools`, `platforms;android-36`, `platforms;android-37.0`, `build-tools;37.0.0`, `ndk;27.1.12297006` — using Google's exact `android-37.0` package path because `platforms;android-37` does not exist in `sdkmanager`).
2. **Main-Only CI & Release Triggers (`.github/workflows/ci.yml`, `release.yml`):** Removed `pull_request` triggers from `ci.yml` and added a `main` ancestry check in `release.yml` so CI/CD only runs on commits/merges or releases from `main`.
3. **Mobile Release Cleartext Support (`apps/mobile/app.json` & `AndroidManifest.xml`):** Enabled `usesCleartextTraffic: true` via `expo-build-properties`.
4. **Full-Bleed Desktop & Tray Icons (`apps/desktop/src-tauri/icons/*`, `apps/desktop/public/{logo,favicon}.png`):** Regenerated a transparent-background rounded squircle 1024×1024 master emblem with cyan rim contrast, rebuilt all desktop `.ico`/`.icns`/`.png` sets via `pnpm --filter desktop tauri icon`, and added crisp `64×64` tray icons with clear green/amber/gray connection orbs.
