# Bug: Windows Mic Mute `"Element not found"` & Missing Toggle State Sync

## 1. Symptoms

1. Tapping **Mic Mute** on the Android mobile app triggered an **Action Failed** toast on mobile with the Windows COM error **`Element not found` (`0x80070490` / `ERROR_NOT_FOUND`)**.
2. Attempting to count disabled/unplugged capture devices during diagnostics failed to compile in Rust (`windows` crate v0.61.3):
   ```text
   error[E0369]: no implementation for `DEVICE_STATE | DEVICE_STATE`
   ```
3. Even after toggling an action (`system.mic_mute`, `system.mute`, or script actions with exit codes), mobile tiles remained stuck displaying **`READY`** instead of switching to **`MUTED`** or **`LIVE`**.

---

## 2. Root Cause (What & Why)

1. **Single-Role Default Endpoint Assumption (`adapters/windows.rs`):**
   `WindowsAdapter` originally queried only `enumerator.GetDefaultAudioEndpoint(eCapture, eConsole)` and immediately failed if it returned `0x80070490` (`ERROR_NOT_FOUND`). On Windows 10/11, Bluetooth headsets, VoIP USB microphones, and virtual audio interfaces are often assigned as the **Communications** (`eCommunications`) or **Multimedia** (`eMultimedia`) device rather than **Console** (`eConsole`) — or have no default capture role selected at all despite having an active recording endpoint.
2. **Missing `BitOr` Trait on `windows` v0.61 `DEVICE_STATE`:**
   In `windows-rs` `0.61.3`, `pub struct DEVICE_STATE(pub u32);` is a generated newtype wrapper without a `BitOr` trait implementation, so `DEVICE_STATE_DISABLED | DEVICE_STATE_UNPLUGGED` fails typechecking.
3. **No Server Broadcast of `TileStateUpdated` (`server/mod.rs`):**
   `ActionExecutor::execute` returned `toggle_state: Some(muted)` and `exit_code: Some(code)`, but `handle_client_message` in `crates/deckbridge-core/src/server/mod.rs` only sent `ActionResult` (success + haptic + error text) and never updated `state.tile_states` or broadcast `ServerMessage::TileStateUpdated`.

---

## 3. Why We Chose This Fix

* Instead of shelling out to PowerShell or `nircmd` (which violates DeckBridge's zero-shell-execution rule and adds process-spawn latency), we extended native Win32 Core Audio (`IAudioEndpointVolume`) COM lookup directly in Rust.
* Trying standard roles in priority order (`eConsole` → `eCommunications` → `eMultimedia`) before enumerating all `DEVICE_STATE_ACTIVE` capture endpoints guarantees zero behavior change for standard setups while seamlessly supporting USB/Bluetooth/VoIP mics.
* Broadcasting `TileStateUpdated` cleanly from `server/mod.rs` updates **every** connected phone (and syncs state for `VolumeSlider` when `system.mute` is triggered) rather than maintaining fragile optimistic state on mobile alone.

---

## 4. How It Was Fixed

### A. Multi-Role Fallback & Active Endpoint Enumeration (`crates/deckbridge-core/src/adapters/windows.rs`)
* Added `with_endpoint_volume<T>(flow: EDataFlow, mut f: impl FnMut(&IAudioEndpointVolume) -> windows::core::Result<T>)`:
  1. Tries `GetDefaultAudioEndpoint(flow, role)` across `[eConsole, eCommunications, eMultimedia]` and invokes `try_device_volume`.
  2. If all default role lookups fail or lack `IAudioEndpointVolume`, enumerates all active endpoints via `enumerator.EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE)` and activates the first endpoint supporting `IAudioEndpointVolume`.
  3. On failure, `no_endpoint_message()` inspects `DEVICE_STATE(DEVICE_STATE_DISABLED.0 | DEVICE_STATE_UNPLUGGED.0)` (combining inner `.0` `u32` bitmasks cleanly) to distinguish disabled/unplugged devices from systems with zero hardware microphones or controls without `IAudioEndpointVolume`.

### B. Real-Time Toggle & Exit Code Sync (`crates/deckbridge-core/src/server/mod.rs`)
* Inside `ClientMessage::ActionInvoke` handling:
  * Whenever `res.toggle_state.is_some()` or `res.exit_code.is_some()`, iterates all tiles matching `tile.action_id == action_id` (or `VolumeSlider` tiles when `action_id == "system.mute"`).
  * Stores the updated `TileState` in `state.tile_states` and broadcasts `ServerMessage::TileStateUpdated` over `state.hub`.

---

## 5. Verification

* Compiled and verified with `cargo clippy -p deckbridge-protocol -p deckbridge-core --all-targets -- -D warnings`.
* Verified `cargo fmt --all -- --check` and `cargo test -p deckbridge-protocol -p deckbridge-core`.
* Mobile **Mic Mute** and **Volume Mute** tiles now update immediately to `MUTED` / `LIVE` via `TileStateUpdated`.
