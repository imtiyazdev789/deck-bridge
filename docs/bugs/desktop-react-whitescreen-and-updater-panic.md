# Bug: Desktop White Screen & Tauri Updater Startup Panic

## 1. Symptoms

1. Running `pnpm dev:desktop` panicked immediately on desktop startup:
   ```text
   thread 'main' panicked at apps\desktop\src-tauri\src\lib.rs:337:10:
   error building DeckBridge...
   ```
2. After fixing the updater startup panic, the **DeckBridge** desktop window launched cleanly with native chrome, but the WebView body rendered solid **blank white** with zero UI controls.

---

## 2. Root Cause (What & Why)

1. **Unconditional `tauri_plugin_updater` Initialization (`apps/desktop/src-tauri/src/lib.rs`):**
   `tauri_plugin_updater::Builder::new().build()` was registered unconditionally on `tauri::Builder`. When running local dev builds or configurations where `"plugins": { "updater": ... }` is intentionally absent or `null` in `tauri.conf.json`, `tauri-plugin-updater` errors during app setup because no updater endpoints/pubkey are configured.
2. **React Version Drift / Blank WebView Mount (`apps/desktop/package.json`):**
   A mismatch between resolved React (`19.x`) and `@types/react` / ReactDOM peer resolution inside the pnpm hoisted workspace caused a runtime mount exception before React's root tree rendered inside WebView2.

---

## 3. Why We Chose This Fix

* Guarding updater initialization inside `.setup()` with `app.config().plugins.0.get("updater").is_some_and(|cfg| !cfg.is_null())` ensures **dev/source builds never panic**, while signed release builds that populate `plugins.updater` in `tauri.conf.json` keep full auto-update functionality automatically.
* Pinning `react` and `react-dom` explicitly to `"19.3.0"` across both `apps/desktop/package.json` and `apps/mobile/package.json` keeps a single consistent React version across the hoisted monorepo.

---

## 4. How It Was Fixed

1. **`apps/desktop/src-tauri/src/lib.rs` (lines 231–240):**
   Moved `tauri_plugin_updater::Builder::new().build()` inside `.setup(|app| ...)` behind an explicit check:
   ```rust
   if app
       .config()
       .plugins
       .0
       .get("updater")
       .is_some_and(|cfg| !cfg.is_null())
   {
       app.handle()
           .plugin(tauri_plugin_updater::Builder::new().build())?;
   }
   ```
2. **`apps/desktop/package.json` & `apps/mobile/package.json`:**
   Locked `"react": "19.3.0"` and `"react-dom": "19.3.0"` (desktop) so `vite` and `WebView2` bundle a matching React + ReactDOM runtime.

---

## 5. Verification

* Verified `pnpm dev:desktop` starts cleanly with no panic in `lib.rs`.
* Verified `pnpm --filter desktop build` bundles cleanly (`dist/index.html`, `dist/assets/*.js`).
* Verified Desktop UI mounts Connect, Deck Studio, Actions, and Settings views inside WebView2 without blank white screen.
