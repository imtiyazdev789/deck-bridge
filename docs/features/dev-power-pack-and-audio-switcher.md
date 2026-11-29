# Dev Workflow & Audio Device Power Pack (Phase 3)

## Why It Exists
Beyond media controls and AI session tracking, desktop builders switch audio headsets/speakers frequently, check whether local dev servers/databases are listening, send text snippets or commands to the workstation clipboard, lock their PC, and watch GPU power draw alongside utilization.

## Features Included
1. **Audio Output Switcher (`audio_output_switcher`):**
   - **Windows (`crates/deckbridge-core/src/adapters/windows.rs`):** Enumerates active Core Audio render endpoints (`IMMDeviceEnumerator::EnumAudioEndpoints`) with friendly names (`PKEY_Device_FriendlyName`), marks the active console default, and switches all playback roles (`eConsole`, `eMultimedia`, `eCommunications`) via COM `IPolicyConfig`.
   - **Linux / macOS (`linux.rs`, `macos.rs`):** Uses `pactl list short sinks` / `pactl set-default-sink` on Linux and `SwitchAudioSource` on macOS.
   - **Mobile Tile:** Renders tappable output device chips plus a quick `CYCLE` badge.
2. **Local Dev Port Monitor (`port_monitor`):**
   - `TelemetryCollector::probe_dev_ports` performs fast (`12 ms` timeout) `127.0.0.1` TCP probes against `AppSettings::watched_ports` (default `[3000, 5173, 8080, 8000, 8765, 5432, 6379]`, editable in Desktop **Settings**), only running when phones are subscribed.
3. **Clipboard Quick-Paste & Snippets (`clipboard_snippet`):**
   - Uses `arboard::Clipboard` via `copy_to_system_clipboard` (`adapters/mod.rs`) across Windows, Linux, and macOS.
   - Supports saving reusable 1-tap `clipboard_copy` snippets in Desktop **Actions**, plus tapping/holding on mobile to type or send text via `QuickClipboardModal.tsx`.
4. **Workstation Lock (`system.lock_screen`):**
   - Allowlisted `ActionKind::SystemLock` calling `LockWorkStation` (Windows), `loginctl lock-session` (Linux), and `pmset displaysleepnow` (macOS).
5. **Expanded GPU Telemetry (`TelemetryFastTick`):**
   - Extends `nvml-wrapper` sampling with total VRAM (`gpu_vram_total_mb`), power draw (`gpu_power_watts`), and fan speed (`gpu_fan_pct`), surfaced in `GpuGaugeBody`.

## Source Files
- Protocol & Bindings: `crates/deckbridge-protocol/src/lib.rs`, `packages/protocol/src/generated.ts`, `apps/desktop/src/lib/bindings.ts`
- Core & OS Adapters: `crates/deckbridge-core/src/adapters/{mod,windows,linux,macos}.rs`, `crates/deckbridge-core/src/actions/mod.rs`, `crates/deckbridge-core/src/telemetry/mod.rs`
- Desktop UI: `apps/desktop/src/views/{StudioView,ActionsView,SettingsView}.tsx`
- Mobile UI: `apps/mobile/store/useDeckStore.ts`, `apps/mobile/components/widgets/TileRenderer.tsx`, `apps/mobile/components/modals/QuickClipboardModal.tsx`, `apps/mobile/app/deck.tsx`
