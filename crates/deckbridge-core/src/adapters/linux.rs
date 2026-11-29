use std::{path::Path, process::Command};

use deckbridge_protocol::{AudioOutputDevice, MediaKeyKind, NowPlayingState};
use url::Url;

use super::{
    PlatformAdapter, ScriptRunResult, friendly_media_source, run_direct_script,
    spawn_detached_direct,
};
use crate::error::{CoreError, CoreResult};

pub struct LinuxAdapter;

fn run_cmd(bin: &str, args: &[&str]) -> CoreResult<String> {
    let out = Command::new(bin)
        .args(args)
        .output()
        .map_err(|e| CoreError::Adapter(format!("{bin} failed: {e}")))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(CoreError::Adapter(format!(
            "{bin} exited {}: {err}",
            out.status
        )));
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

impl PlatformAdapter for LinuxAdapter {
    fn set_volume_pct(&self, pct: u8) -> CoreResult<()> {
        let clamped = pct.min(100);
        let wpctl_val = format!("{:.2}", clamped as f32 / 100.0);
        if run_cmd("wpctl", &["set-volume", "@DEFAULT_AUDIO_SINK@", &wpctl_val]).is_ok() {
            return Ok(());
        }
        let pactl_val = format!("{clamped}%");
        run_cmd("pactl", &["set-sink-volume", "@DEFAULT_SINK@", &pactl_val])?;
        Ok(())
    }

    fn step_volume(&self, delta_pct: i8) -> CoreResult<u8> {
        let abs = delta_pct.unsigned_abs();
        let op = if delta_pct >= 0 {
            format!("{abs}%+")
        } else {
            format!("{abs}%-")
        };
        if run_cmd("wpctl", &["set-volume", "@DEFAULT_AUDIO_SINK@", &op]).is_ok() {
            if let Ok(out) = run_cmd("wpctl", &["get-volume", "@DEFAULT_AUDIO_SINK@"])
                && let Some(val) = out
                    .split_whitespace()
                    .nth(1)
                    .and_then(|s| s.parse::<f32>().ok())
            {
                return Ok((val * 100.0).round().clamp(0.0, 100.0) as u8);
            }
            return Ok(50);
        }
        let pactl_delta = if delta_pct >= 0 {
            format!("+{abs}%")
        } else {
            format!("-{abs}%")
        };
        run_cmd(
            "pactl",
            &["set-sink-volume", "@DEFAULT_SINK@", &pactl_delta],
        )?;
        Ok(50)
    }

    fn toggle_mute(&self) -> CoreResult<bool> {
        if run_cmd("wpctl", &["set-mute", "@DEFAULT_AUDIO_SINK@", "toggle"]).is_ok() {
            if let Ok(out) = run_cmd("wpctl", &["get-volume", "@DEFAULT_AUDIO_SINK@"]) {
                return Ok(out.contains("[MUTED]"));
            }
            return Ok(false);
        }
        run_cmd("pactl", &["set-sink-mute", "@DEFAULT_SINK@", "toggle"])?;
        Ok(false)
    }

    fn toggle_mic_mute(&self) -> CoreResult<bool> {
        if run_cmd("wpctl", &["set-mute", "@DEFAULT_AUDIO_SOURCE@", "toggle"]).is_ok() {
            if let Ok(out) = run_cmd("wpctl", &["get-volume", "@DEFAULT_AUDIO_SOURCE@"]) {
                return Ok(out.contains("[MUTED]"));
            }
            return Ok(false);
        }
        run_cmd("pactl", &["set-source-mute", "@DEFAULT_SOURCE@", "toggle"])?;
        Ok(false)
    }

    fn send_media_key(&self, key: MediaKeyKind) -> CoreResult<()> {
        let arg = match key {
            MediaKeyKind::PlayPause => "play-pause",
            MediaKeyKind::Next => "next",
            MediaKeyKind::Previous => "previous",
            MediaKeyKind::Stop => "stop",
        };
        run_cmd("playerctl", &[arg])?;
        Ok(())
    }

    fn read_now_playing(&self) -> Option<NowPlayingState> {
        let out = run_cmd(
            "playerctl",
            &[
                "metadata",
                "--format",
                "{{status}}\t{{playerName}}\t{{title}}\t{{artist}}\t{{position}}\t{{mpris:length}}",
            ],
        )
        .ok()?;
        let line = out.lines().next()?.trim_end();
        let parts: Vec<&str> = line.split('\t').collect();
        if parts.len() < 6 {
            return None;
        }
        let status = parts[0].trim();
        let title = parts[2].trim();
        if status.eq_ignore_ascii_case("Stopped") || title.is_empty() {
            return None;
        }
        let source_app = friendly_media_source(parts[1]);
        let artist_raw = parts[3].trim();
        let artist = if artist_raw.is_empty() {
            None
        } else {
            Some(artist_raw.to_string())
        };
        let pos_us = parts[4].trim().parse::<u64>().unwrap_or(0);
        let len_us = parts[5].trim().parse::<u64>().unwrap_or(0);
        let duration_ms = len_us / 1000;
        let position_ms = if duration_ms > 0 {
            (pos_us / 1000).min(duration_ms)
        } else {
            pos_us / 1000
        };
        Some(NowPlayingState {
            title: title.to_string(),
            artist,
            source_app,
            playing: status.eq_ignore_ascii_case("Playing"),
            position_ms,
            duration_ms,
            can_seek: duration_ms > 0,
        })
    }

    fn seek_media(&self, position_ms: u64) -> CoreResult<()> {
        let secs = format!("{:.3}", position_ms as f64 / 1000.0);
        run_cmd("playerctl", &["position", &secs])?;
        Ok(())
    }

    fn list_audio_outputs(&self) -> Vec<AudioOutputDevice> {
        let default_sink = run_cmd("pactl", &["get-default-sink"])
            .map(|s| s.trim().to_string())
            .unwrap_or_default();
        let Ok(out) = run_cmd("pactl", &["list", "short", "sinks"]) else {
            return vec![];
        };
        out.lines()
            .filter_map(|line| {
                let mut cols = line.split_whitespace();
                let _idx = cols.next()?;
                let id = cols.next()?.trim();
                if id.is_empty() {
                    return None;
                }
                let friendly = id
                    .strip_prefix("alsa_output.")
                    .unwrap_or(id)
                    .replace(['.', '_'], " ");
                Some(AudioOutputDevice {
                    id: id.to_string(),
                    name: friendly,
                    is_default: id == default_sink,
                })
            })
            .collect()
    }

    fn set_audio_output(&self, device_id: &str) -> CoreResult<()> {
        if device_id.trim().is_empty() {
            return Err(CoreError::ActionValidation(
                "Audio output device_id cannot be empty".to_string(),
            ));
        }
        run_cmd("pactl", &["set-default-sink", device_id])?;
        Ok(())
    }

    fn lock_workstation(&self) -> CoreResult<()> {
        run_cmd("loginctl", &["lock-session"])?;
        Ok(())
    }

    fn launch_app(&self, exe: &Path, args: &[String], cwd: Option<&Path>) -> CoreResult<()> {
        spawn_detached_direct(exe, args, cwd)
    }

    fn launch_url(&self, url: &Url) -> CoreResult<()> {
        open::that_detached(url.as_str())
            .map_err(|e| CoreError::Adapter(format!("open url failed: {e}")))
    }

    fn run_script(
        &self,
        exe: &Path,
        args: &[String],
        cwd: Option<&Path>,
    ) -> CoreResult<ScriptRunResult> {
        run_direct_script(exe, args, cwd)
    }
}
