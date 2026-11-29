# Feature: Safe Allowlisted OS Actions & Process Management

## 1. Why This Feature Exists
Remote PC decks often become a remote code execution risk if a phone is allowed to send arbitrary CLI commands or shell strings. DeckBridge enforces a strict **zero-shell allowlist model**: mobile clients only invoke opaque `action_id` identifiers (with structured `ActionParams`) registered on desktop.

---

## 2. How It Works

### Allowlist Validation & Direct Spawning (`crates/deckbridge-core/src/actions/mod.rs`)
* **Never invokes `cmd.exe`, `powershell`, or `/bin/sh`:** Apps (`launch_app`) and scripts (`run_script`) spawn directly via `std::process::Command::new(executable).args(args)` without shell interpolation.
* **URL Validation (`validate_action_definition`):** Parses URLs with `url::Url` and strictly allows only `http://` and `https://` schemes.
* **Tile State Sync:** Running toggle actions (`system.mic_mute`, `system.mute`) or script actions with `report_exit_code` broadcasts `ServerMessage::TileStateUpdated` back to connected phones.

### Cross-Platform Native `PlatformAdapter` Trait
| OS | Audio / Mute / Mic Mute | Media Keys | File |
| --- | --- | --- | --- |
| **Windows** | COM `IMMDeviceEnumerator` → role fallback (`eConsole`, `eCommunications`, `eMultimedia`) + active endpoint enumeration → `IAudioEndpointVolume` (`SetMasterVolumeLevelScalar`, `SetMute`) | Win32 `SendInput` (`VK_MEDIA_PLAY_PAUSE`, `VK_MEDIA_NEXT_TRACK`, `VK_MEDIA_PREV_TRACK`, `VK_MEDIA_STOP`) | `crates/deckbridge-core/src/adapters/windows.rs` |
| **Linux** | PipeWire `wpctl` (`@DEFAULT_AUDIO_SINK@` / `@DEFAULT_AUDIO_SOURCE@`) with automatic PulseAudio `pactl` fallback | `playerctl` | `crates/deckbridge-core/src/adapters/linux.rs` |
| **macOS** | `osascript` output/input volume & mute settings | `osascript` `Music` app controls | `crates/deckbridge-core/src/adapters/macos.rs` |

### Safe Process Killer (`kill_process_safely` + `ProcessKillerModal.tsx`)
* **Critical Process Guard (`is_protected_pid`):** Blocks PIDs `0`, `1`, `4`, `std::process::id()`, and OS-critical names (`system`, `idle`, `csrss.exe`, `wininit.exe`, `winlogon.exe`, `lsass.exe`, `services.exe`, `smss.exe`, `systemd`, `init`, `launchd`, `kernel_task`).
* **2-Step Confirmation on Mobile:** `ProcessKillerModal` requires tapping once (`Kill` → `Confirm?`) before sending `system.process_kill` (configurable in Mobile Settings).

---

## 3. Libraries & Crates Used

* `windows` (`0.61.3`) — Win32 Core Audio (`Win32_Media_Audio`, `Win32_System_Com`) & keyboard input injection (`Win32_UI_Input_KeyboardAndMouse`)
* `sysinfo` (`0.40.4`) — Process inspection & termination
* `open` (`5.3`) — Detached cross-platform HTTP/HTTPS URL launching
* `url` (`2.5`) — Strict URL parsing & scheme allowlisting

---

## 4. Verification

* Unit tests in `crates/deckbridge-core/src/actions/mod.rs`:
  * `rejects_non_http_url_launchers`
  * `rejects_unknown_action_id_and_protected_pids`
