# Live "Now Playing" Media Metadata & Seek Controls

## Why It Exists
Standard hardware media keys (`Play/Pause`, `Next`, `Previous`) act blindly without telling the user *what* is playing or allowing timeline scrubbing. DeckBridge exposes active track title, artist/channel, player source (`Chrome`, `Edge`, `Spotify`, `VLC`, etc.), playback status, elapsed/total duration, and interactive scrubbing directly inside both `media_controller` and `now_playing` widgets.

## How It Works End-to-End
1. **Desktop OS Media Adapter (`PlatformAdapter::read_now_playing` / `seek_media`):**
   - **Windows (`crates/deckbridge-core/src/adapters/windows.rs`):** Queries Windows Global System Media Transport Controls (`GlobalSystemMediaTransportControlsSessionManager::RequestAsync()`), reads title/artist/playback state/timeline bounds, and interpolates live elapsed milliseconds while playing using `LastUpdatedTime().UniversalTime` against `SystemTime::now()`. Scrubbing invokes `TryChangePlaybackPositionAsync` (converted to 100-nanosecond ticks).
   - **Linux (`crates/deckbridge-core/src/adapters/linux.rs`):** Queries MPRIS2 via `playerctl metadata` (`{{status}}`, `{{playerName}}`, `{{title}}`, `{{artist}}`, `{{position}}`, `{{mpris:length}}`) and seeks via `playerctl position <seconds>`.
   - **macOS (`crates/deckbridge-core/src/adapters/macos.rs`):** Queries Spotify and Music via `osascript` and seeks by updating `player position`.
   - `friendly_media_source` (`crates/deckbridge-core/src/adapters/mod.rs`) normalizes raw executable/AUMID identifiers (`chrome.exe`, `msedge.exe`, UWP package IDs, `vlc.exe`) into concise display labels.
2. **Telemetry Stream (`TelemetryFastTick`):**
   - `TelemetryCollector::sample_fast` populates `media: Option<NowPlayingState>` every 1 second only while at least one mobile client is connected (`receiver_count() > 0`).
3. **Interactive Scrub Action (`system.media_seek`):**
   - Defined in `deckbridge_protocol` (`ActionKind::MediaSeek`, `ActionParams::MediaSeek { position_ms }`) and executed via `ActionExecutor`.
4. **Mobile Widgets (`apps/mobile/components/widgets/TileRenderer.tsx`) & Expanded Sheet (`apps/mobile/components/modals/MediaControlModal.tsx`):**
   - `MediaInteractiveCard` powers both `media_controller` (compact single-line track progress strip + slim bar + Prev / Play-Pause / Next controls designed never to overflow 1-row grid cells) and `now_playing` (track title, artist, inline Play/Pause, and direct timeline scrub bar).
   - Tapping the track strip or the expand icon (`Maximize2`) on either media tile opens `MediaControlModal`, giving full-width timeline scrubbing, `-10s` / `+10s` jumps, transport controls, and a quick PC Volume slider + Mute button.
   - Dragging throttles seek commands (~160 ms interval) and holds optimistic drag state until commit release to avoid slider snap-back.

## Core Technologies & Source Files
- **OS APIs:** WinRT `Windows::Media::Control` (`windows` crate features `Foundation`, `Media_Control`), Linux `playerctl`, macOS `osascript`
- **Protocol & Bindings:** `crates/deckbridge-protocol/src/lib.rs`, `packages/protocol/src/generated.ts`
- **Core Backend:** `crates/deckbridge-core/src/adapters/{mod,windows,linux,macos}.rs`, `crates/deckbridge-core/src/actions/mod.rs`, `crates/deckbridge-core/src/telemetry/mod.rs`
- **Frontend & Mobile UI:** `apps/desktop/src/views/StudioView.tsx`, `apps/mobile/store/useDeckStore.ts`, `apps/mobile/components/widgets/TileRenderer.tsx`
