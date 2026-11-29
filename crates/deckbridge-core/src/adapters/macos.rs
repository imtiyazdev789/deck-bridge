use std::{path::Path, process::Command};

use deckbridge_protocol::{AudioOutputDevice, MediaKeyKind, NowPlayingState};
use url::Url;

use super::{
    PlatformAdapter, ScriptRunResult, friendly_media_source, run_direct_script,
    spawn_detached_direct,
};
use crate::error::{CoreError, CoreResult};

pub struct MacOsAdapter;

fn run_osascript(script: &str) -> CoreResult<String> {
    let out = Command::new("osascript")
        .args(["-e", script])
        .output()
        .map_err(|e| CoreError::Adapter(format!("osascript failed: {e}")))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(CoreError::Adapter(format!("osascript error: {err}")));
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

impl PlatformAdapter for MacOsAdapter {
    fn set_volume_pct(&self, pct: u8) -> CoreResult<()> {
        let clamped = pct.min(100);
        run_osascript(&format!("set volume output volume {clamped}"))?;
        Ok(())
    }

    fn step_volume(&self, delta_pct: i8) -> CoreResult<u8> {
        let current_str = run_osascript("output volume of (get volume settings)")?;
        let current: i16 = current_str.parse().unwrap_or(50);
        let next = (current + delta_pct as i16).clamp(0, 100) as u8;
        self.set_volume_pct(next)?;
        Ok(next)
    }

    fn toggle_mute(&self) -> CoreResult<bool> {
        let muted_str = run_osascript("output muted of (get volume settings)")?;
        let next = muted_str != "true";
        run_osascript(&format!("set volume output muted {next}"))?;
        Ok(next)
    }

    fn toggle_mic_mute(&self) -> CoreResult<bool> {
        let current_str = run_osascript("input volume of (get volume settings)")?;
        let current: i16 = current_str.parse().unwrap_or(50);
        let next_muted = current > 0;
        let next_val = if next_muted { 0 } else { 75 };
        run_osascript(&format!("set volume input volume {next_val}"))?;
        Ok(next_muted)
    }

    fn send_media_key(&self, key: MediaKeyKind) -> CoreResult<()> {
        let action = match key {
            MediaKeyKind::PlayPause => "playpause",
            MediaKeyKind::Next => "next track",
            MediaKeyKind::Previous => "previous track",
            MediaKeyKind::Stop => "stop",
        };
        run_osascript(&format!("tell application \"Music\" to {action}"))?;
        Ok(())
    }

    fn read_now_playing(&self) -> Option<NowPlayingState> {
        let script = r#"
if application "Spotify" is running then
  tell application "Spotify"
    set st to player state as string
    if st is "playing" or st is "paused" then
      return "Spotify" & tab & st & tab & (name of current track) & tab & (artist of current track) & tab & ((player position) * 1000) & tab & (duration of current track)
    end if
  end tell
end if
if application "Music" is running then
  tell application "Music"
    set st to player state as string
    if st is "playing" or st is "paused" then
      return "Music" & tab & st & tab & (name of current track) & tab & (artist of current track) & tab & ((player position) * 1000) & tab & ((duration of current track) * 1000)
    end if
  end tell
end if
return ""
"#;
        let out = run_osascript(script).ok()?;
        let line = out.trim();
        if line.is_empty() {
            return None;
        }
        let parts: Vec<&str> = line.split('\t').collect();
        if parts.len() < 6 {
            return None;
        }
        let title = parts[2].trim();
        if title.is_empty() {
            return None;
        }
        let artist_raw = parts[3].trim();
        let pos_ms = parts[4].trim().parse::<f64>().unwrap_or(0.0).max(0.0) as u64;
        let duration_ms = parts[5].trim().parse::<f64>().unwrap_or(0.0).max(0.0) as u64;
        Some(NowPlayingState {
            title: title.to_string(),
            artist: if artist_raw.is_empty() {
                None
            } else {
                Some(artist_raw.to_string())
            },
            source_app: friendly_media_source(parts[0]),
            playing: parts[1].trim().eq_ignore_ascii_case("playing"),
            position_ms: if duration_ms > 0 {
                pos_ms.min(duration_ms)
            } else {
                pos_ms
            },
            duration_ms,
            can_seek: duration_ms > 0,
        })
    }

    fn seek_media(&self, position_ms: u64) -> CoreResult<()> {
        let secs = position_ms as f64 / 1000.0;
        let script = format!(
            r#"
if application "Spotify" is running then
  tell application "Spotify"
    if (player state as string) is not "stopped" then
      set player position to {secs:.3}
      return "ok"
    end if
  end tell
end if
if application "Music" is running then
  tell application "Music"
    if (player state as string) is not "stopped" then
      set player position to {secs:.3}
      return "ok"
    end if
  end tell
end if
error "no active media session"
"#
        );
        run_osascript(&script)?;
        Ok(())
    }

    fn list_audio_outputs(&self) -> Vec<AudioOutputDevice> {
        let Ok(current) = std::process::Command::new("SwitchAudioSource")
            .args(["-c", "-t", "output"])
            .output()
        else {
            return vec![];
        };
        let default_name = String::from_utf8_lossy(&current.stdout).trim().to_string();
        let Ok(list_out) = std::process::Command::new("SwitchAudioSource")
            .args(["-a", "-t", "output"])
            .output()
        else {
            return vec![];
        };
        String::from_utf8_lossy(&list_out.stdout)
            .lines()
            .map(str::trim)
            .filter(|line| !line.is_empty())
            .map(|name| AudioOutputDevice {
                id: name.to_string(),
                name: name.to_string(),
                is_default: name == default_name,
            })
            .collect()
    }

    fn set_audio_output(&self, device_id: &str) -> CoreResult<()> {
        if device_id.trim().is_empty() {
            return Err(CoreError::ActionValidation(
                "Audio output device_id cannot be empty".to_string(),
            ));
        }
        let out = std::process::Command::new("SwitchAudioSource")
            .args(["-t", "output", "-s", device_id])
            .output()
            .map_err(|e| {
                CoreError::Adapter(format!(
                    "SwitchAudioSource required on macOS to switch output: {e}"
                ))
            })?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            return Err(CoreError::Adapter(format!(
                "SwitchAudioSource failed: {err}"
            )));
        }
        Ok(())
    }

    fn lock_workstation(&self) -> CoreResult<()> {
        let out = std::process::Command::new("pmset")
            .args(["displaysleepnow"])
            .output()
            .map_err(|e| CoreError::Adapter(format!("pmset displaysleepnow failed: {e}")))?;
        if !out.status.success() {
            return Err(CoreError::Adapter("pmset lock failed".to_string()));
        }
        Ok(())
    }

    fn launch_app(&self, exe: &Path, args: &[String], cwd: Option<&Path>) -> CoreResult<()> {
        if exe.extension().is_some_and(|ext| ext == "app") {
            let mut cmd = Command::new("open");
            cmd.arg("-a").arg(exe);
            if !args.is_empty() {
                cmd.arg("--args").args(args);
            }
            if let Some(dir) = cwd {
                cmd.current_dir(dir);
            }
            cmd.spawn()
                .map_err(|e| CoreError::Adapter(format!("open -a failed: {e}")))?;
            return Ok(());
        }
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
