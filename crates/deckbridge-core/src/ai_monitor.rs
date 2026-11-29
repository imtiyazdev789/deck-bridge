use std::{
    collections::HashMap,
    fs::{self, File},
    io::{BufRead, BufReader, Seek, SeekFrom},
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use deckbridge_protocol::{AiSessionStatus, AiToolKind, AiUsageSummary};
use serde_json::Value;

const FIVE_HOURS_MS: u64 = 5 * 60 * 60 * 1000;
const DAY_MS: u64 = 24 * 60 * 60 * 1000;
const SCAN_WINDOW_SECS: u64 = 36 * 60 * 60;
const ACTIVE_WINDOW_MS: u64 = 120 * 1000;
const MAX_EVENTS_PER_FILE: usize = 2048;

#[derive(Debug, Clone)]
struct TokenEvent {
    ts_ms: u64,
    tokens: u64,
}

#[derive(Debug, Clone, Default)]
struct FileStats {
    events: Vec<TokenEvent>,
    latest_ts_ms: Option<u64>,
    latest_model: Option<String>,
    // Codex cumulative baseline for deduping duplicate token_count events.
    last_codex_total: u64,
    context_pct: Option<f32>,
    rate_limit_pct: Option<f32>,
    rate_limit_reset_ms: Option<u64>,
    rate_limit_hint: Option<String>,
    rate_limited_at_ms: Option<u64>,
}

#[derive(Debug, Clone)]
struct CachedSessionFile {
    modified: SystemTime,
    len: u64,
    offset: u64,
    stats: FileStats,
}

/// Incremental monitor reading local Claude Code and OpenAI Codex CLI session logs.
///
/// Only runs when subscribed telemetry consumers exist (`receiver_count() > 0`).
pub struct AiUsageMonitor {
    claude_root: Option<PathBuf>,
    codex_root: Option<PathBuf>,
    claude_cache: HashMap<PathBuf, CachedSessionFile>,
    codex_cache: HashMap<PathBuf, CachedSessionFile>,
}

impl Default for AiUsageMonitor {
    fn default() -> Self {
        let home = user_home_dir();
        Self {
            claude_root: home.as_ref().map(|h| h.join(".claude").join("projects")),
            codex_root: home.as_ref().map(|h| h.join(".codex").join("sessions")),
            claude_cache: HashMap::new(),
            codex_cache: HashMap::new(),
        }
    }
}

impl AiUsageMonitor {
    pub fn with_roots(claude_root: Option<PathBuf>, codex_root: Option<PathBuf>) -> Self {
        Self {
            claude_root,
            codex_root,
            claude_cache: HashMap::new(),
            codex_cache: HashMap::new(),
        }
    }

    pub fn sample(&mut self) -> Vec<AiUsageSummary> {
        let now_ms = unix_now_ms();
        vec![self.sample_claude(now_ms), self.sample_codex(now_ms)]
    }

    fn sample_claude(&mut self, now_ms: u64) -> AiUsageSummary {
        let Some(root) = self.claude_root.clone() else {
            return unavailable_summary(AiToolKind::ClaudeCode);
        };
        if !root.is_dir() {
            return unavailable_summary(AiToolKind::ClaudeCode);
        }

        let files = collect_recent_jsonl_files(&root, 4, SCAN_WINDOW_SECS);
        for path in &files {
            update_cached_file(path, &mut self.claude_cache, parse_claude_line);
        }
        retain_active_cache(&mut self.claude_cache, &files);

        aggregate_tool(AiToolKind::ClaudeCode, &self.claude_cache, now_ms)
    }

    fn sample_codex(&mut self, now_ms: u64) -> AiUsageSummary {
        let Some(root) = self.codex_root.clone() else {
            return unavailable_summary(AiToolKind::Codex);
        };
        if !root.is_dir() {
            return unavailable_summary(AiToolKind::Codex);
        }

        let files = collect_recent_jsonl_files(&root, 5, SCAN_WINDOW_SECS);
        for path in &files {
            update_cached_file(path, &mut self.codex_cache, parse_codex_line);
        }
        retain_active_cache(&mut self.codex_cache, &files);

        aggregate_tool(AiToolKind::Codex, &self.codex_cache, now_ms)
    }
}

fn unavailable_summary(tool: AiToolKind) -> AiUsageSummary {
    AiUsageSummary {
        tool,
        status: AiSessionStatus::Unavailable,
        active_model: None,
        tokens_5h: 0,
        tokens_today: 0,
        turns_5h: 0,
        context_pct: None,
        rate_limit_pct: None,
        reset_hint: None,
        last_activity_ms: None,
    }
}

fn user_home_dir() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
}

fn unix_now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(u64::MAX as u128) as u64
}

fn collect_recent_jsonl_files(root: &Path, max_depth: usize, max_age_secs: u64) -> Vec<PathBuf> {
    let mut results = Vec::new();
    let cutoff = SystemTime::now().checked_sub(Duration::from_secs(max_age_secs));
    walk_dir_jsonl(root, 0, max_depth, cutoff, &mut results);
    results
}

fn walk_dir_jsonl(
    dir: &Path,
    depth: usize,
    max_depth: usize,
    cutoff: Option<SystemTime>,
    out: &mut Vec<PathBuf>,
) {
    if depth > max_depth {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.is_dir() {
            walk_dir_jsonl(&path, depth + 1, max_depth, cutoff, out);
        } else if meta.is_file()
            && path
                .extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("jsonl"))
        {
            if let (Some(limit), Ok(modified)) = (cutoff, meta.modified())
                && modified < limit
            {
                continue;
            }
            out.push(path);
        }
    }
}

fn retain_active_cache(cache: &mut HashMap<PathBuf, CachedSessionFile>, active_files: &[PathBuf]) {
    if cache.len() > active_files.len().saturating_add(16) {
        cache.retain(|path, _| active_files.iter().any(|p| p == path));
    }
}

fn update_cached_file(
    path: &Path,
    cache: &mut HashMap<PathBuf, CachedSessionFile>,
    line_parser: fn(&Value, u64, &mut FileStats),
) {
    let Ok(meta) = fs::metadata(path) else {
        return;
    };
    let len = meta.len();
    let modified = meta.modified().unwrap_or(UNIX_EPOCH);
    let fallback_ts = modified
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    if let Some(existing) = cache.get(path)
        && existing.modified == modified
        && existing.len == len
    {
        return;
    }

    let mut entry = cache.remove(path).unwrap_or_else(|| CachedSessionFile {
        modified,
        len: 0,
        offset: 0,
        stats: FileStats::default(),
    });

    // If file shrank/rotated, reset state and parse cleanly from start.
    if len < entry.offset {
        entry.offset = 0;
        entry.stats = FileStats::default();
    }

    if let Ok(mut file) = File::open(path)
        && file.seek(SeekFrom::Start(entry.offset)).is_ok()
    {
        let mut reader = BufReader::new(file);
        let mut buf = String::new();
        while let Ok(read_bytes) = reader.read_line(&mut buf) {
            if read_bytes == 0 {
                break;
            }
            if !buf.ends_with('\n') && entry.offset + (read_bytes as u64) < len {
                break;
            }
            let trimmed = buf.trim();
            if !trimmed.is_empty()
                && let Ok(val) = serde_json::from_str::<Value>(trimmed)
            {
                line_parser(&val, fallback_ts, &mut entry.stats);
            }
            entry.offset = entry.offset.saturating_add(read_bytes as u64);
            buf.clear();
        }
    }

    entry.modified = modified;
    entry.len = len;
    cache.insert(path.to_path_buf(), entry);
}

fn push_token_event(stats: &mut FileStats, ts_ms: u64, tokens: u64) {
    if tokens == 0 {
        return;
    }
    stats.events.push(TokenEvent { ts_ms, tokens });
    if stats.events.len() > MAX_EVENTS_PER_FILE {
        let excess = stats.events.len() - MAX_EVENTS_PER_FILE;
        stats.events.drain(0..excess);
    }
}

fn parse_claude_line(val: &Value, fallback_ts: u64, stats: &mut FileStats) {
    let ts_ms = val
        .get("timestamp")
        .and_then(|v| v.as_str())
        .and_then(parse_rfc3339_millis)
        .unwrap_or(fallback_ts);

    if stats.latest_ts_ms.is_none_or(|prev| ts_ms >= prev) {
        stats.latest_ts_ms = Some(ts_ms);
    }

    let is_rate_limit = val
        .get("isApiErrorMessage")
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
        && val.get("error").and_then(|v| v.as_str()) == Some("rate_limit");

    if is_rate_limit {
        stats.rate_limited_at_ms = Some(ts_ms);
        stats.rate_limit_hint = extract_claude_reset_hint(val);
        stats.rate_limit_pct = Some(100.0);
        return;
    }

    if let Some(model) = val.pointer("/message/model").and_then(|v| v.as_str()) {
        stats.latest_model = Some(clean_model_name(model));
        // Successful assistant reply clears a prior rate limit flag if newer.
        if stats.rate_limited_at_ms.is_some_and(|rl| ts_ms > rl) {
            stats.rate_limited_at_ms = None;
            stats.rate_limit_hint = None;
            stats.rate_limit_pct = None;
        }
    }

    if let Some(usage) = val.pointer("/message/usage") {
        let input = usage
            .get("input_tokens")
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
        let output = usage
            .get("output_tokens")
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
        let cache_create = usage
            .get("cache_creation_input_tokens")
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
        let cache_read = usage
            .get("cache_read_input_tokens")
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
        let total = input
            .saturating_add(output)
            .saturating_add(cache_create)
            .saturating_add(cache_read);
        push_token_event(stats, ts_ms, total);
    }
}

fn extract_claude_reset_hint(val: &Value) -> Option<String> {
    let text = val
        .pointer("/message/content")
        .and_then(|c| c.as_array())
        .and_then(|arr| {
            arr.iter()
                .find_map(|item| item.get("text").and_then(|t| t.as_str()))
        })
        .or_else(|| val.pointer("/message/content").and_then(|c| c.as_str()))?;
    if let Some(idx) = text.to_ascii_lowercase().find("resets") {
        let snippet = text[idx..].trim();
        return Some(snippet.chars().take(40).collect());
    }
    Some("Session limit reached".to_string())
}

fn parse_codex_line(val: &Value, fallback_ts: u64, stats: &mut FileStats) {
    let ts_ms = val
        .get("timestamp")
        .and_then(|v| v.as_str())
        .and_then(parse_rfc3339_millis)
        .unwrap_or(fallback_ts);

    if stats.latest_ts_ms.is_none_or(|prev| ts_ms >= prev) {
        stats.latest_ts_ms = Some(ts_ms);
    }

    if let Some(model) = val
        .pointer("/payload/model")
        .and_then(|v| v.as_str())
        .or_else(|| val.get("model").and_then(|v| v.as_str()))
    {
        stats.latest_model = Some(clean_model_name(model));
    }

    let is_token_count = val.get("type").and_then(|v| v.as_str()) == Some("event_msg")
        && val.pointer("/payload/type").and_then(|v| v.as_str()) == Some("token_count");

    if !is_token_count {
        return;
    }

    if let Some(info) = val.pointer("/payload/info") {
        if let Some(total) = info
            .pointer("/total_token_usage/total_tokens")
            .and_then(|v| v.as_u64())
        {
            if total > stats.last_codex_total {
                let delta = total.saturating_sub(stats.last_codex_total);
                stats.last_codex_total = total;
                push_token_event(stats, ts_ms, delta);
            }
        } else if let Some(last) = info.get("last_token_usage") {
            let delta = sum_codex_usage(last);
            push_token_event(stats, ts_ms, delta);
        }

        if let Some(window) = info.get("model_context_window").and_then(|v| v.as_u64())
            && window > 0
            && let Some(last) = info.get("last_token_usage")
        {
            let ctx_used = last
                .get("input_tokens")
                .and_then(|v| v.as_u64())
                .unwrap_or(0)
                .saturating_add(
                    last.get("cached_input_tokens")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0),
                );
            if ctx_used > 0 {
                stats.context_pct =
                    Some(((ctx_used as f32 / window as f32) * 100.0).clamp(0.0, 100.0));
            }
        }
    }

    if let Some(primary) = val.pointer("/payload/rate_limits/primary") {
        if let Some(used_pct) = primary.get("used_percent").and_then(|v| v.as_f64()) {
            let pct = (used_pct as f32).clamp(0.0, 100.0);
            stats.rate_limit_pct = Some(pct);
            if pct >= 99.5 {
                stats.rate_limited_at_ms = Some(ts_ms);
            } else {
                stats.rate_limited_at_ms = None;
            }
        }
        if let Some(resets_at) = primary.get("resets_at") {
            let reset_ms = resets_at
                .as_u64()
                .map(|secs| secs.saturating_mul(1000))
                .or_else(|| resets_at.as_str().and_then(parse_rfc3339_millis));
            stats.rate_limit_reset_ms = reset_ms;
        }
    }
}

fn sum_codex_usage(usage: &Value) -> u64 {
    if let Some(total) = usage.get("total_tokens").and_then(|v| v.as_u64()) {
        return total;
    }
    let input = usage
        .get("input_tokens")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);
    let output = usage
        .get("output_tokens")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);
    let cached = usage
        .get("cached_input_tokens")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);
    input.saturating_add(output).saturating_add(cached)
}

fn aggregate_tool(
    tool: AiToolKind,
    cache: &HashMap<PathBuf, CachedSessionFile>,
    now_ms: u64,
) -> AiUsageSummary {
    let window_5h_start = now_ms.saturating_sub(FIVE_HOURS_MS);
    let today_start = now_ms.saturating_sub(now_ms % DAY_MS);

    let mut tokens_5h = 0u64;
    let mut tokens_today = 0u64;
    let mut turns_5h = 0u32;
    let mut latest_ts: Option<u64> = None;
    let mut latest_stats: Option<&FileStats> = None;

    for cached in cache.values() {
        let stats = &cached.stats;
        for ev in &stats.events {
            if ev.ts_ms >= window_5h_start {
                tokens_5h = tokens_5h.saturating_add(ev.tokens);
                turns_5h = turns_5h.saturating_add(1);
            }
            if ev.ts_ms >= today_start {
                tokens_today = tokens_today.saturating_add(ev.tokens);
            }
        }
        if let Some(ts) = stats.latest_ts_ms
            && latest_ts.is_none_or(|prev| ts >= prev)
        {
            latest_ts = Some(ts);
            latest_stats = Some(stats);
        }
    }

    let Some(latest) = latest_stats else {
        return AiUsageSummary {
            tool,
            status: AiSessionStatus::Idle,
            active_model: None,
            tokens_5h: 0,
            tokens_today: 0,
            turns_5h: 0,
            context_pct: None,
            rate_limit_pct: None,
            reset_hint: None,
            last_activity_ms: None,
        };
    };

    let mut rate_limit_pct = latest.rate_limit_pct;
    let mut reset_hint = latest.rate_limit_hint.clone();
    let mut is_rate_limited = false;

    if let Some(rl_ts) = latest.rate_limited_at_ms
        && now_ms.saturating_sub(rl_ts) < FIVE_HOURS_MS
    {
        let reset_future = latest
            .rate_limit_reset_ms
            .map(|r| r > now_ms)
            .unwrap_or(true);
        if reset_future {
            is_rate_limited = true;
            if reset_hint.is_none()
                && let Some(reset_ms) = latest.rate_limit_reset_ms
            {
                reset_hint = Some(format_reset_countdown(reset_ms.saturating_sub(now_ms)));
            }
        } else {
            rate_limit_pct = None;
            reset_hint = None;
        }
    }

    let status = if is_rate_limited {
        AiSessionStatus::RateLimited
    } else if latest_ts.is_some_and(|ts| now_ms.saturating_sub(ts) <= ACTIVE_WINDOW_MS) {
        AiSessionStatus::Active
    } else {
        AiSessionStatus::Idle
    };

    AiUsageSummary {
        tool,
        status,
        active_model: latest.latest_model.clone(),
        tokens_5h,
        tokens_today,
        turns_5h,
        context_pct: latest.context_pct,
        rate_limit_pct,
        reset_hint,
        last_activity_ms: latest_ts.map(|ts| ts as f64),
    }
}

fn format_reset_countdown(remaining_ms: u64) -> String {
    let total_mins = (remaining_ms / 60_000).max(1);
    let hours = total_mins / 60;
    let mins = total_mins % 60;
    if hours > 0 {
        format!("Resets in {hours}h {mins}m")
    } else {
        format!("Resets in {mins}m")
    }
}

fn clean_model_name(raw: &str) -> String {
    let trimmed = raw.trim();
    // Trim date suffixes like -20250514 for compact tile pills while keeping major version.
    if let Some((prefix, tail)) = trimmed.rsplit_once('-')
        && tail.len() == 8
        && tail.chars().all(|c| c.is_ascii_digit())
    {
        return prefix.to_string();
    }
    trimmed.to_string()
}

/// Parses RFC3339 timestamps (`2026-11-29T07:45:12.345Z` or `±HH:MM`) into Unix milliseconds.
pub(crate) fn parse_rfc3339_millis(input: &str) -> Option<u64> {
    let s = input.trim();
    let t_pos = s.find(['T', 't'])?;
    let date_part = &s[..t_pos];
    let time_and_tz = &s[t_pos + 1..];

    let mut date_iter = date_part.split('-');
    let year: i64 = date_iter.next()?.parse().ok()?;
    let month: u32 = date_iter.next()?.parse().ok()?;
    let day: u32 = date_iter.next()?.parse().ok()?;
    if date_iter.next().is_some() || !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }

    let (time_part, tz_offset_ms): (&str, i64) = if let Some(stripped) = time_and_tz
        .strip_suffix('Z')
        .or_else(|| time_and_tz.strip_suffix('z'))
    {
        (stripped, 0)
    } else if let Some(pos) = time_and_tz.rfind(['+', '-']) {
        let tz = &time_and_tz[pos + 1..];
        let sign = if time_and_tz.as_bytes()[pos] == b'+' {
            1i64
        } else {
            -1i64
        };
        let (hh, mm) = tz.split_once(':')?;
        let tz_h: i64 = hh.parse().ok()?;
        let tz_m: i64 = mm.parse().ok()?;
        let offset = sign * ((tz_h * 60) + tz_m) * 60_000;
        (&time_and_tz[..pos], offset)
    } else {
        (time_and_tz, 0)
    };

    let (hms, frac) = time_part
        .split_once('.')
        .map(|(a, b)| (a, Some(b)))
        .unwrap_or((time_part, None));
    let mut hms_iter = hms.split(':');
    let hour: u64 = hms_iter.next()?.parse().ok()?;
    let min: u64 = hms_iter.next()?.parse().ok()?;
    let sec: u64 = hms_iter.next()?.parse().ok()?;
    if hms_iter.next().is_some() || hour > 23 || min > 59 || sec > 60 {
        return None;
    }

    let ms: u64 = match frac {
        Some(f) if !f.is_empty() => {
            let digits: String = f.chars().take(3).collect();
            let parsed: u64 = digits.parse().ok()?;
            match digits.len() {
                1 => parsed * 100,
                2 => parsed * 10,
                _ => parsed,
            }
        }
        _ => 0,
    };

    // Howard Hinnant's civil-to-days algorithm anchored at 1970-01-01.
    let y = year - i64::from(month <= 2);
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let m = i64::from(month);
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + i64::from(day) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days_since_epoch = era * 146_097 + doe - 719_468;

    let utc_ms = days_since_epoch
        .saturating_mul(86_400_000)
        .saturating_add(((hour * 3600 + min * 60 + sec) * 1000 + ms) as i64)
        .saturating_sub(tz_offset_ms);
    u64::try_from(utc_ms).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_test_dir(prefix: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("{prefix}-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn parses_rfc3339_timestamps_accurately() {
        assert_eq!(parse_rfc3339_millis("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(
            parse_rfc3339_millis("2026-11-29T07:45:12.345Z"),
            parse_rfc3339_millis("2026-11-29T13:15:12.345+05:30")
        );
    }

    #[test]
    fn summarizes_claude_and_codex_logs_incrementally() {
        let root = temp_test_dir("deckbridge-ai-monitor");
        let claude_proj = root.join("claude").join("proj-a");
        let codex_day = root.join("codex").join("2026").join("11").join("29");
        fs::create_dir_all(&claude_proj).unwrap();
        fs::create_dir_all(&codex_day).unwrap();

        let now_ms = unix_now_ms();
        // Use file mtime fallback by omitting timestamp on active lines or using valid timestamps.
        let claude_file = claude_proj.join("session.jsonl");
        fs::write(
            &claude_file,
            concat!(
                r#"{"message":{"model":"claude-sonnet-4-20250514","usage":{"input_tokens":1200,"output_tokens":300,"cache_read_input_tokens":500}}}"#,
                "\n",
                r#"{"isApiErrorMessage":true,"error":"rate_limit","message":{"content":[{"type":"text","text":"You hit your 5-hour limit · resets 2:30 PM"}]}}"#,
                "\n"
            ),
        )
        .unwrap();

        let codex_file = codex_day.join("rollout-test.jsonl");
        fs::write(
            &codex_file,
            concat!(
                r#"{"type":"session_meta","payload":{"model":"gpt-5-codex"}}"#,
                "\n",
                r#"{"type":"event_msg","payload":{"type":"token_count","info":{"total_token_usage":{"total_tokens":4500},"last_token_usage":{"input_tokens":2000,"cached_input_tokens":500,"output_tokens":200},"model_context_window":10000},"rate_limits":{"primary":{"used_percent":42.5}}}}"#,
                "\n"
            ),
        )
        .unwrap();

        let mut monitor =
            AiUsageMonitor::with_roots(Some(root.join("claude")), Some(root.join("codex")));
        let summaries = monitor.sample();
        assert_eq!(summaries.len(), 2);

        let claude = &summaries[0];
        assert_eq!(claude.tool, AiToolKind::ClaudeCode);
        assert_eq!(claude.status, AiSessionStatus::RateLimited);
        assert_eq!(claude.tokens_5h, 2000);
        assert_eq!(claude.turns_5h, 1);
        assert_eq!(claude.active_model.as_deref(), Some("claude-sonnet-4"));
        assert!(
            claude
                .reset_hint
                .as_deref()
                .is_some_and(|h| h.contains("resets"))
        );

        let codex = &summaries[1];
        assert_eq!(codex.tool, AiToolKind::Codex);
        assert_eq!(codex.status, AiSessionStatus::Active);
        assert_eq!(codex.tokens_5h, 4500);
        assert_eq!(codex.turns_5h, 1);
        assert_eq!(codex.active_model.as_deref(), Some("gpt-5-codex"));
        assert!((codex.context_pct.unwrap() - 25.0).abs() < 0.1);
        assert!((codex.rate_limit_pct.unwrap() - 42.5).abs() < 0.1);
        assert!(codex.last_activity_ms.unwrap() <= (now_ms + 5000) as f64);

        let _ = fs::remove_dir_all(&root);
    }
}
