# Claude Code & OpenAI Codex Local Session Widgets

## Why It Exists
Developers running **Claude Code** or **OpenAI Codex CLI** on their workstation often want to glance at live token usage, 5-hour session turns, active model, context window fullness, and rate-limit reset hints on their desk phone without switching terminal tabs.

## How It Works End-to-End
1. **Lazy, Subscriber-Gated Reader (`crates/deckbridge-core/src/ai_monitor.rs`):**
   - `AiUsageMonitor` is owned by `TelemetryCollector` and only executes during `sample_slow()` (every 3 seconds) when `TelemetryHub::subscriber_count() > 0`. Zero phones connected means zero filesystem scans.
   - Scans only recently modified session logs within a bounded 36-hour lookback window under:
     - `~/.claude/projects/**/*.jsonl` (Claude Code session logs)
     - `~/.codex/sessions/**/*.jsonl` (Codex CLI rollout logs)
2. **Incremental Offset Caching (`CachedSessionFile`):**
   - Tracks `(modified, len, byte_offset, FileStats)` per path in memory. Unchanged files incur zero reads; growing logs seek directly to `byte_offset` and parse only newly appended lines.
   - Uses a zero-dependency civil-calendar parser (`parse_rfc3339_millis`) to map ISO-8601 timestamps into Unix milliseconds for accurate **5-hour rolling** (`tokens_5h`, `turns_5h`) and **today** (`tokens_today`) windows.
   - Detects rate-limit events (`isApiErrorMessage` + `error: "rate_limit"` in Claude Code, `rate_limits.primary` in Codex CLI), extracting `rate_limit_pct`, `context_pct`, and compact `reset_hint` countdown strings.
   - Maps session recency (`<= 120s` -> `active`, older -> `idle`, active rate limit -> `rate_limited`, missing tool folder -> `unavailable`).
3. **Mobile & Studio Presentation:**
   - Added `claude_usage` and `codex_usage` widget kinds under a dedicated **AI & Coding** category in `apps/desktop/src/views/StudioView.tsx`.
   - `AiUsageTileBody` & `AiHeaderStatusPill` (`apps/mobile/components/widgets/TileRenderer.tsx`) render 5h token/turn totals, today's total, model/context or quota bars, and highlighted reset alerts cleanly with zero developer-jargon copy.

## Core Technologies & Source Files
- **Core Monitor:** `crates/deckbridge-core/src/ai_monitor.rs`
- **Telemetry Integration:** `crates/deckbridge-core/src/telemetry/mod.rs`, `crates/deckbridge-core/src/lib.rs`
- **Protocol Types:** `AiUsageSummary`, `AiToolKind`, `AiSessionStatus` in `crates/deckbridge-protocol/src/lib.rs`
- **UI & Store:** `apps/desktop/src/views/StudioView.tsx`, `apps/mobile/store/useDeckStore.ts`, `apps/mobile/components/widgets/TileRenderer.tsx`
