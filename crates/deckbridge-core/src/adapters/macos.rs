use std::{path::Path, process::Command};

use deckbridge_protocol::MediaKeyKind;
use url::Url;

use super::{PlatformAdapter, ScriptRunResult, run_direct_script, spawn_detached_direct};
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
