# Widget Expansion Feasibility Research & Phased Roadmap

> **Purpose:** Technical feasibility study for adding **Now Playing Media Info (YouTube / Spotify / Any Player)**, **Claude Code & OpenAI Codex Usage / Session Limit Widgets**, and **Developer / Power-User Widgets** to DeckBridge without breaking cross-platform stability, security, or privacy.

---

## 1. Media Player Recognition & "Now Playing" Control (YouTube, Spotify, Chrome, VLC)

### What We Can Achieve
* Display **active track / video title**, **artist / channel name**, **source player app** (e.g., `Chrome`, `Edge`, `Spotify`, `VLC`), **playback state** (`Playing` / `Paused`), **elapsed / total timeline bar**, optional thumbnail artwork, plus **interactive scrubbing slider**, **Play/Pause**, **Next**, **Previous**, and **1-tap switch between active players**.

### How It Works Per OS (Zero Browser Extension Needed!)
1. **Windows 10/11 — WinRT GSMTC (`Windows::Media::Control`):**
   * The `windows` crate (`0.61.3`) **already present** in `Cargo.lock` includes `Windows::Media::Control` (`GlobalSystemMediaTransportControlsSessionManager`).
   * Chromium browsers (Chrome, Edge, Brave, Opera), Firefox, Spotify, VLC, Discord, and Windows Media Player all publish **YouTube / Music metadata and transport controls** automatically to Windows GSMTC via Chromium's built-in `mediaSession` API.
   * **Capabilities available in Rust (`deckbridge-core`):**
     * `GetCurrentSession()` / `GetSessions()` (list every active player, even switching targets cleanly!)
     * `SourceAppUserModelId()` → resolves app (`chrome.exe`, `msedge.exe`, `Spotify.exe`, `vlc.exe`)
     * `TryGetMediaPropertiesAsync()` → `Title`, `Artist`, `AlbumTitle`, `Thumbnail`
     * `GetPlaybackInfo()` → `PlaybackStatus` (`Playing`, `Paused`, `Stopped`)
     * `GetTimelineProperties()` → `Position`, `EndTime`
     * `TryPlayAsync()`, `TryPauseAsync()`, `TrySkipNextAsync()`, `TrySkipPreviousAsync()`, `TryChangePlaybackPositionAsync(ticks)` (**enables touch scrub-slider seeking!**)
   * **Caveat:** Needs `windows-future` / WinRT `windows::Media::Control` feature enabled in `crates/deckbridge-core/Cargo.toml` and executed cleanly inside an async-safe helper on Windows (`spawn_blocking` or MTA `.get()`).
2. **Linux — `playerctl` / MPRIS2 D-Bus:**
   * Nearly all Linux players & browsers (Chrome, Firefox, Spotify, VLC) implement MPRIS2 (`org.mpris.MediaPlayer2.*`).
   * `playerctl metadata --format ...` (`title`, `artist`, `mpris:artUrl`, `position`, `mpris:length`, `status`, `playerName`) + `playerctl position <secs>` for scrub seeking!
3. **macOS — AppleScript + Optional `nowplaying-cli` / Browser Active Tab:**
   * Native `osascript` works immediately for `Music` and `Spotify` (`name of current track`, `artist`, `player state`, `player position`), and Chromium/Safari tabs can be queried cleanly for active YouTube tab titles with macOS Automation permission.

---

## 2. Claude Code & OpenAI Codex Session / Usage / Limit Widgets

### What We Can Technically Achieve (And Honest Platform Boundaries)

Both **Claude Code** and **OpenAI Codex CLI** store **rich local JSONL telemetry** on disk, while **exact subscription quota percentages** (e.g., Pro/Max/Plus 5-hour cap %) have specific limits depending on what is exposed locally:

#### A. Claude Code Local Telemetry (`~/.claude/`)
* **Verified Local Data Sources:**
  1. **Transcript JSONL files:** `~/.claude/projects/<cwd-slug>/<session-id>.jsonl` records timestamped turns containing `input_tokens`, `output_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`, model name, and tool calls.
  2. **Rate-Limit Events in Logs:** When Claude hits its cap, logs append `isApiErrorMessage: true` and `error: "rate_limit"` along with the human-readable reset timestamp (e.g., `resets 4:10am`).
  3. **Custom Hook / `statusLine` Integration (Optional):** Users can configure Claude Code's native `statusLine` command or hooks to POST live session state / context % directly into DeckBridge's existing loopback webhook (`http://127.0.0.1:8766`)!
* **What a Claude Widget Can Display Reliably:**
  * **Rolling 5-Hour Window Activity:** Tokens burned + message count in the last 5 hours (`now - 5h`), with estimated reset progress bar since oldest active turn in window.
  * **Daily / 7-Day Token Breakdown:** Cache reads vs fresh input/output tokens + API-equivalent cost estimate.
  * **Live Session Status:** `Working` / `Awaiting Approval` / `Idle` / `Rate Limited (Resets HH:MM)`.

#### B. OpenAI Codex CLI Local Telemetry (`~/.codex/`)
* **Verified Local Data Sources:**
  1. **Rollout JSONL files:** `%USERPROFILE%\.codex\sessions\YYYY\MM\DD\rollout-*.jsonl` (`~/.codex/sessions/...` on macOS/Linux) logs timestamped JSON events (`type`, `payload`) including `token_count` events, context window usage, cached/reasoning tokens, and tool/patch executions.
  2. **`rate_limits` Payload Field (When Emitted):** Interactive CLI sessions periodically log `rate_limits` fields inside rollout events (5h / weekly utilization when available), though non-interactive `codex exec` runs or certain tiers may omit `rate_limits` (`null`).
* **What a Codex Widget Can Display Reliably:**
  * **5-Hour & Today Token Burn + Estimated Cost** parsed incrementally (tailing only modified JSONL files in the last 5h/24h for near-zero CPU).
  * **Active Context Window % Bar** (from latest `token_count` event).
  * **Native Rate-Limit Meter** (displays exact % whenever `rate_limits` is populated in latest rollout JSONL, otherwise falls back cleanly to token/turn counter + "API / Rolling Window" badge).

#### Transparent Tradeoffs & Constraints
* **No Hidden Private Web Scraping Needed:** DeckBridge should **never** steal browser cookies or inspect proprietary session tokens for `claude.ai` / `chatgpt.com`. Reading local `.jsonl` files + optional user-configured hooks/statusline preserves zero-trust security completely!
* **Subscription Quota Calibration:** Because Anthropic/OpenAI tune subscription burst weights dynamically server-side, a local rolling **5-hour token bar** paired with optional user-configurable target threshold (e.g., warn at X tokens or show explicit `rate_limit` reset countdown when hit) + Codex native `rate_limits` field (when present) provides honest, reliable visibility.

---

## 3. Additional High-Impact Developer & Desktop Widgets

| Widget Idea | Underlying Mechanism | Effort | Cross-Platform |
| --- | --- | --- | --- |
| **Audio Output Device Switcher** | Switch between Speakers / Headphones / HDMI in 1 tap (`win32` `IPolicyConfig` or `wpctl set-default`) | Medium | Win / Linux |
| **Local Dev Port & Git Watcher** | TCP localhost probe (`3000`, `5173`, `8080`, `8765`, etc.) + `git status` on pinned project folders | Low | All OSes |
| **Clipboard Quick-Paste / Snippets** | Send preset code snippets / git commands / passwords-free templates from Phone → PC clipboard (`arboard`, already in `Cargo.lock`!) | Low | All OSes |
| **PC Quick Power / Lock Actions** | Lock workstation (`LockWorkStation` / `loginctl lock-session` / `pmset displaysleepnow`), Sleep, Display Off | Low | All OSes |
| **OBS Studio WebSocket Tile** | Trigger Scene Switch, Start/Stop Stream or Record (`obs-websocket` v5 via `tokio-tungstenite`, already in `Cargo.lock`!) | Medium | All OSes |
| **Docker / Container Status** | Poll `docker ps --format json` (no shell wrapper, direct binary) + Start/Stop container presets | Low | All OSes |
| **Active Window & Screen Time** | Foreground window title (`GetForegroundWindow` / `xdotool` / `osascript`) + Focus Time tracker | Low–Med | All OSes |
| **GPU Power / Fan / Clock Widget** | `nvml-wrapper` (already in `Cargo.toml`!) — add Wattage (`power_usage`), Fan %, & VRAM % gauges | Very Low | Win / Linux |

---

## 4. Recommended Phased Implementation Plan

* **Phase 1 — Rich Media Now Playing & Seeking (`Windows GSMTC + Linux playerctl + macOS AppleScript`):**
  * Add `MediaMetadataTick` (`title`, `artist`, `app_name`, `playing`, `position_ms`, `duration_ms`, `can_seek`).
  * Upgrade **Media Controls** widget (`media_controller`) with scrolling/clean track title, app badge (`YouTube · Chrome`, `Spotify`, etc.), Play/Pause state icon sync, and a **TouchSlider scrub bar** to seek inside videos/music!
* **Phase 2 — AI Coding Companion Widgets (`Claude Code + Codex Monitor`):**
  * Add a lightweight incremental JSONL tailer module (`crates/deckbridge-core/src/ai_monitor/`) watching `~/.claude/projects/` and `~/.codex/sessions/` lazily (paused when 0 phones connected).
  * Expose new `ai_session_usage` widgets (`Claude Usage`, `Codex Usage`) showing 5-hour rolling tokens, active session state, context %, rate-limit reset countdown, plus optional hook integration on `:8766`.
* **Phase 3 — Dev Workflow & Audio Device Power Pack:**
  * **Audio Output Switcher**, **Localhost Port Monitor** (`3000`/`5173`/`8080`), **Clipboard Snippet Tiles** (using `arboard`), **PC Lock Screen** allowlisted action, and expanded **NVML GPU Watts/Fan** telemetry.
* **Phase 4 — OBS WebSocket & Docker Controls:**
  * Built-in `obs-websocket` scene switcher / record indicator + local Docker container widget.
