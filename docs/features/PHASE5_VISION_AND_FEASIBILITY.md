# Phase 5+ Vision, Feasibility Analysis & Expansion Plan (Design Proposal — Not Yet Implemented)

> **Purpose:** Evaluate every capability described in the target product vision against what DeckBridge v2.0 (Phases 1–4) already delivers, assess technical feasibility and constraints, and define a clean blueprint for **Phase 5** and **Phase 6** before implementation begins.

---

## 1. Gap Analysis: Vision vs. Current DeckBridge (Phases 1–4)

| Vision Capability | Current Status | Notes & Next Step |
| --- | --- | --- |
| Turn spare phone into customizable control deck | **Shipped** | Landscape/Portrait adaptive grid, offline MMKV layout cache, keep-awake, Android APK. |
| CPU, GPU (load/VRAM/Watts/Fan), RAM, Network, Disks, Processes | **Shipped** | Real-time `TelemetryFastTick` / `TelemetrySlowTick`, Process Killer sheet. |
| AI coding sessions & quotas (Claude Code & Codex) | **Shipped (Phase 2)** | Incremental local JSONL reader (`5h` tokens/turns, today total, context %, reset hints). |
| Music/Media Now Playing, seek scrubbing & Audio Output Switcher | **Shipped (Phases 1 & 3)** | WinRT GSMTC / `playerctl` / `osascript` + `MediaControlModal` + Core Audio/`pactl` output switch. |
| Launch shortcuts, URLs, scripts, clipboard snippets, OBS & Docker | **Shipped (Phases 3 & 4)** | Allowlisted action registry, `arboard` snippets, `obs-websocket` v5, Docker CLI control. |
| Focus timers & clocks (`Pomodoro`, `Stopwatch`, `Analog`, `NightClock`) | **Shipped** | Main top-bar clock + Desk Clock modal + OLED Night Clock. |
| **Calendar / Agenda integration** | **Missing -> Phase 5** | Need upcoming events tile + "Join Meeting" 1-tap launch without requiring cloud servers. |
| **Multi-Computer Pairing & Switcher from Phone** | **Missing -> Phase 5** | Phone currently stores one active host credential (`StoredCredentials`); needs `hosts[]` switcher. |
| **115 Widgets / 30 Templates / Drag-Move Visual Editor** | **Partial -> Phase 5 & 6** | Currently ~25 widget presets, 2 default pages, drag-from-palette onto grid. Needs parameterized tile configs, 30 curated templates, and drag-move/resize on canvas. |
| USB or Wi-Fi across Windows, Linux, macOS; MIT open source; no cloud bridge | **Shipped** | mDNS + QR + PIN + USB ADB reverse tunnel; zero cloud bridge. |

---

## 2. Feasibility Assessment of Remaining Features

### A. Calendar & Agenda Management (`calendar_agenda` + `meeting_countdown`)
* **How to Achieve Without a Cloud Bridge:**
  1. **Local `.ics` / Secret iCal URL Sync (`ical` parser in `deckbridge-core`):** Users paste any read-only `.ics` calendar URL (Google Calendar secret iCal address, Nextcloud, Proton, iCloud, Outlook) OR point to a local `.ics` file in Desktop Settings. `deckbridge-core` fetches/parses recurring `VEVENT`s locally on a slow 5-minute interval and pushes today's upcoming 4 events (`title`, `start_ms`, `end_ms`, `meeting_url` extracted from `LOCATION` / `DESCRIPTION`) inside `TelemetrySlowTick`.
  2. **OS Native Fallback:** Optional `EventKit` helper on macOS / `osascript` Calendar query on macOS & WinRT Appointments on Windows.
* **Feasibility:** **High** (100% private, zero OAuth server or third-party cloud relay required, works for Google/Apple/Outlook/Nextcloud uniformly via standard RFC 5545 `.ics`).

### B. Multi-Computer Pairing & Instant Switcher (`SavedHosts` on Mobile)
* **How It Works:**
  1. Refactor `apps/mobile/storage/auth.ts` from a single encrypted credential slot to a keyring array (`SavedHostCredentials[]` keyed by `host_fp` + `activeHostFp`).
  2. Keep existing QR/PIN pairing flow so scanning a 2nd PC (work laptop, home desktop, Mac mini, Linux box) appends it instead of overwriting the 1st host.
  3. Add a **Host Switcher Pill** (`Workstation ▾`) on the Deck top bar opening a bottom sheet showing saved PCs + mDNS live availability dots + transport selector (`Wi-Fi` vs `USB`), switching WebSocket targets in 1 tap.
* **Feasibility:** **High** (zero protocol breaking changes; purely mobile credential store + connection switcher UI).

### C. Scaling to "115 Widgets & 30 Templates" Cleanly (Without Enum Bloat)
Adding 115 separate Rust `WidgetKind` enum variants would bloat generated bindings and duplicate renderer code. Instead, **parameterized widget engines + preset library** achieve 115+ distinct tiles cleanly:
1. **Optional `DeckTile::config: Option<HashMap<String, String>>` (or typed `TileConfig`):**
   Allows one widget renderer to instantiate dozens of distinct tiles via configuration:
   * **8 New Core Engines** -> ~100+ configurable presets:
     1. `world_clock`: configured timezone (`UTC`, `America/New_York`, `Europe/London`, `Asia/Tokyo`, etc.) -> 15+ preset clocks.
     2. `weather_card`: Open-Meteo (free, keyless, no API key) city coordinates polled gently every 15m -> current temp, high/low, condition, wind, AQI presets.
     3. `calendar_agenda` / `next_meeting`: today's agenda or live countdown + 1-tap `Join` link.
     4. `soundboard_pad`: trigger local `.wav`/`.mp3` SFX playback on PC via `rodio` (10+ streamer/reaction presets).
     5. `hotkey_combo`: trigger allowlisted multi-key desktop shortcuts (`Ctrl+Shift+M`, `Win+Shift+S`, `Ctrl+C`, etc.) configured on Desktop -> 35+ app shortcut presets (VS Code, Figma, Premiere, Blender, Discord, Browser, Terminal).
     6. `macro_chain`: run an ordered sequence of existing allowlisted `action_id`s with delays (e.g. "Start Work Mode" = open IDE + start dev port + set volume 40%).
     7. `system_sparkline`: mini scrolling history graph for CPU / RAM / GPU / Net throughput.
     8. `countdown_timer`: named event/sprint/tea countdown (`5m`, `15m`, `45m`, deadline date).
2. **30 Built-In Layout Templates (`apps/desktop/src/data/templates.ts`):**
   * Categorized starter decks applied with 1 click (or merged as a new page) inside a **Template Gallery Modal**:
     * *Focus & Clocks (5):* Minimal Analog Desk, OLED Companion, Pomodoro Study, World Clocks Wall, Meeting & Calendar Hub.
     * *Music & Media (5):* Spotify Studio, YouTube Sofa Remote, Audiophile Output Rack, Podcast Player, Soundboard Pad.
     * *Developers & AI (8):* Claude & Codex Cockpit, Full-Stack Dev Ports + Docker, Git & Clipboard Power Deck, SysAdmin Telemetry Wall, Terminal Shortcuts, Code Review & Approvals, Dual-Host Switcher, Local Webhook Lab.
     * *Creators & Streaming (6):* OBS Streamer Main, OBS Multi-Scene Switchboard, Video Editor Shortcuts, Capture & Mic Safety, Audio Mixer + Media, Presentation Clicker.
     * *All-In-One Starters (6):* Balanced 4x2 Default, Compact Portrait Phone, Wide Tablet 6x3, Ultra-Minimal 2x2, Gamer GPU & FPS, Dark Ops Station.
   * Include JSON **Export / Import Deck** buttons for community sharing.

### D. Visual Editor Upgrades (`StudioView.tsx`)
* **Drag-to-Move Existing Tiles** on the grid canvas (instead of only drag-from-palette).
* **Corner Resize Handles** to grow/shrink `col_span` and `row_span` visually with collision detection.
* **Live Template Preview** & **Widget Search Bar** across categories (essential once presets scale to 100+).

---

## 3. Recommended Implementation Phases (For Future Approval)

* **Phase 5 — Multi-Computer Switching, Calendar Agenda & Visual Canvas Upgrades:**
  * Multi-host saved credential list + top-bar switcher on Mobile.
  * Local `.ics` Calendar reader + `calendar_agenda` & `next_meeting` tiles.
  * `DeckTile.config` extension + Drag-to-move/resize tiles & Preset search in Desktop Studio.
* **Phase 6 — Parameterized Widget Pack (115+ Presets) & 30-Template Gallery:**
  * Add `world_clock`, `weather_card`, `system_sparkline`, `countdown_timer`, `hotkey_combo`, `macro_chain`, and `soundboard_pad` widgets + `Hotkey` adapter support.
  * Ship curated **30-Template Gallery** + JSON import/export in Desktop Studio.
