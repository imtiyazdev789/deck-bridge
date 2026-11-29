# Feature: Localhost Developer Webhook (`127.0.0.1:8766`) & Tray-First Desktop Lifecycle

## 1. Why This Feature Exists
Developers and local AI coding assistants (e.g., build pipelines, pre-commit scripts, agent tool approval gates) run locally on the PC and need a zero-friction way to notify the user's phone—or pause execution until the user taps **Allow** / **Deny** on their desk phone—while keeping the desktop host lightweight in the system tray.

---

## 2. How It Works

### Loopback-Only Developer Webhook (`crates/deckbridge-core/src/hooks/mod.rs`)
* **Strict Loopback Bind:** Always binds strictly to `127.0.0.1:<webhook_port>` (default `8766`), never `0.0.0.0`.
* **Shared Secret Header (`X-DeckBridge-Secret`):** Verified via `constant_time_str_eq`; secret persists securely in the OS `keyring` (`apps/desktop/src-tauri/src/storage.rs`).
* **Endpoints:**
  * `GET /hook/health` → `{ "ok": true, "connected_devices": <N> }`
  * `POST /hook/notify` → Broadcasts `ServerMessage::NotificationToast` (`title`, `body`, `level`) to all connected phones (`200 OK`).
  * `POST /hook/approval` → If 0 phones connected returns `503 Service Unavailable`. Otherwise creates a `tokio::sync::oneshot` waiter mapped by `approval_id`, broadcasts `ServerMessage::ApprovalPrompt` (showing `ApprovalModal.tsx` with countdown bar on mobile), and awaits up to `timeout_s` (default 60s):
    * User taps Allow/Deny on any phone → resolves the `oneshot`, broadcasts `ApprovalResolved` (auto-dismissing any other phones), and returns HTTP `200 OK { approved, decided_by, elapsed_ms }`.
    * Timeout expires → broadcasts `ApprovalResolved { reason: "timed_out" }` and returns HTTP `504 Gateway Timeout`.

### Tray-First Window Lifecycle (`apps/desktop/src-tauri/src/lib.rs`)
* **Single Instance (`tauri-plugin-single-instance`):** Launching a second instance focuses/reopens the main window instead of binding port `8765` twice.
* **Minimized Boot (`--minimized`) & Auto-Start:** `tauri-plugin-autostart` starts DeckBridge silently in tray; no WebView is allocated until clicked.
* **WebView Destroy-on-Close:** When **Minimize to Tray on Close** is enabled, closing the window destroys the WebView cleanly (freeing WebView2/WebKit RAM) while `CoreEngine`, Axum, mDNS, and tray icons (Gray = stopped, Amber = listening, Green = phone connected) stay alive.

---

## 3. Libraries & Crates Used

* `axum` (`0.8.9`) & `tokio` (`oneshot`, `time::timeout`) — Localhost webhook router & blocking approval gate
* `tauri` (`tray-icon`, `WebviewWindowBuilder`), `tauri-plugin-single-instance`, `tauri-plugin-autostart`, `tauri-plugin-notification` — Tray menu, single-instance lock, OS notifications
* `uuid` — Unique `approval_id` correlation

---

## 4. Key Files

* `crates/deckbridge-core/src/hooks/mod.rs` — Loopback router, secret gate & `PendingApprovals`
* `apps/desktop/src-tauri/src/lib.rs` — Tray menu (`Open`, `Show Pairing QR`, `Start/Stop`, `Toggle ADB`, `Quit`), WebView recreate, close-to-tray
* `apps/mobile/components/modals/ApprovalModal.tsx` — Countdown progress bar, scrollable detail view, Allow/Deny actions
* `crates/deckbridge-core/tests/integration.rs` — End-to-end WS + `/hook/approval` test
