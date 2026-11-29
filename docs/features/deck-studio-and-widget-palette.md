# Feature: Deck Studio, Widget Palette & Single-Source Codegen

## 1. Why This Feature Exists
Every user customizes their macro deck differently (gaming telemetry, audio engineering, coding, bedside desk clock). **Deck Studio** provides a visual desktop canvas to compose multi-page grids without editing JSON manually, backed by single-source-of-truth Rust-to-TypeScript schema codegen so Desktop UI, Rust core, and Android Mobile never drift.

---

## 2. How It Works

### Visual Deck Studio (`apps/desktop/src/views/StudioView.tsx`)
1. **Categorized Widget Palette (`WIDGET_PALETTE`):**
   * Organized under filterable tabs: **All**, **Controls**, **System**, **Clocks**, and **Buddy**.
   * Includes both widget primitives and **pre-wired ready-to-use presets** (e.g., `Mic Mute Toggle` pre-bound to `system.mic_mute`, `Master Mute Toggle` to `system.mute`, `Volume Slider` to `system.volume_set`, `Play / Pause Key`, `Next Track Key`, `Screen Brightness`, `PC Health Overview`, `Analog Desk Clock`, `Pomodoro Timer`, `Stopwatch`, `Phone Battery & Lux`, `BridgeBot Companion`).
   * Drag-and-drop onto any empty cell or click to place on the next available slot; wide presets (`defaultColSpan: 2`) auto-expand to 2 columns when space allows.
2. **Grid, Multi-Page & Tile Inspector:**
   * Switch grid dimensions (`4×2`, `5×3`, `6×3`) and orientation (`Landscape`, `Portrait`, `Auto`).
   * Add, rename, or remove pages directly in the Studio toolbar.
   * Inspector lets users edit **Label**, **Icon** (28 Lucide icon presets), **Col/Row Span**, **Accent Color**, and **Allowlisted Action**.
3. **Draft Persistence & Live Publish (`CoreEngine`):**
   * Edits auto-save via debounced `saveLayoutDraft` (`350ms`) so closing/destroying the WebView to tray never discards unsaved work.
   * Clicking **Publish to Phone** increments `layout.version`, commits state, clears draft, persists via `tauri-plugin-store`, and broadcasts `ServerMessage::LayoutUpdated` over WebSocket to update the phone immediately.

### Single-Source Protocol & Codegen
* `crates/deckbridge-protocol/src/lib.rs` defines every enum and struct (`WidgetKind`, `DeckLayout`, `DeckTile`, `ActionKind`, `ServerMessage`, `ClientMessage`) using `#[derive(specta::Type)]`.
* `cargo xtask codegen` regenerates `packages/protocol/src/generated.ts` (consumed by both Desktop and Mobile).
* `cargo run -p deckbridge-desktop -- --export-bindings` (and debug startup `export_bindings()`) regenerates `apps/desktop/src/lib/bindings.ts` via `tauri-specta`.

---

## 3. Libraries & Tools Used

| Component | Tool / Crate / Package | Role |
| --- | --- | --- |
| Desktop UI | `react` 19, `tailwindcss` v4, `lucide-react` | Drag-and-drop canvas & categorized palette |
| Wire Codegen | `specta`, `specta-typescript`, `specta-serde`, `xtask` | Rust → `@deckbridge/protocol` TS types |
| Tauri IPC Codegen | `tauri-specta` | Strongly-typed commands & events (`bindings.ts`) |
| Persistence | `tauri-plugin-store` | Atomic desktop persistence for committed/draft layouts |

---

## 4. Key Files

* `crates/deckbridge-protocol/src/lib.rs` — `WidgetKind`, `DeckLayout`, `default_deck_layout()`
* `xtask/src/main.rs` — `cargo xtask codegen [--check]`
* `packages/protocol/src/generated.ts` & `apps/desktop/src/lib/bindings.ts` — generated TypeScript contracts
* `apps/desktop/src/views/StudioView.tsx` — Palette, canvas & tile inspector
* `crates/deckbridge-core/src/lib.rs` — `save_layout_draft` & `publish_layout`
