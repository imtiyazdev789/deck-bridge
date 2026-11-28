use std::{path::Path, process::Command};

use deckbridge_protocol::MediaKeyKind;
use url::Url;

use super::{PlatformAdapter, ScriptRunResult, run_direct_script, spawn_detached_direct};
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
            if let Ok(out) = run_cmd("wpctl", &["get-volume", "@DEFAULT_AUDIO_SINK@"]) {
                if let Some(val) = out
                    .split_whitespace()
                    .nth(1)
                    .and_then(|s| s.parse::<f32>().ok())
                {
                    return Ok((val * 100.0).round().clamp(0.0, 100.0) as u8);
                }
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
