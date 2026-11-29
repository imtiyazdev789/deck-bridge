use std::path::Path;

use deckbridge_protocol::{AudioOutputDevice, MediaKeyKind, NowPlayingState};
use url::Url;

use crate::error::CoreResult;

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;

#[derive(Debug, Clone)]
pub struct ScriptRunResult {
    pub exit_code: i32,
}

/// Cross-platform OS capability trait implemented without shell wrappers.
pub trait PlatformAdapter: Send + Sync {
    fn set_volume_pct(&self, pct: u8) -> CoreResult<()>;
    fn step_volume(&self, delta_pct: i8) -> CoreResult<u8>;
    fn toggle_mute(&self) -> CoreResult<bool>;
    fn toggle_mic_mute(&self) -> CoreResult<bool>;
    fn send_media_key(&self, key: MediaKeyKind) -> CoreResult<()>;
    fn read_now_playing(&self) -> Option<NowPlayingState>;
    fn seek_media(&self, position_ms: u64) -> CoreResult<()>;
    fn list_audio_outputs(&self) -> Vec<AudioOutputDevice>;
    fn set_audio_output(&self, device_id: &str) -> CoreResult<()>;
    fn lock_workstation(&self) -> CoreResult<()>;
    fn launch_app(&self, exe: &Path, args: &[String], cwd: Option<&Path>) -> CoreResult<()>;
    fn launch_url(&self, url: &Url) -> CoreResult<()>;
    fn run_script(
        &self,
        exe: &Path,
        args: &[String],
        cwd: Option<&Path>,
    ) -> CoreResult<ScriptRunResult>;
}

pub fn create_platform_adapter() -> Box<dyn PlatformAdapter> {
    #[cfg(target_os = "windows")]
    {
        Box::new(windows::WindowsAdapter)
    }
    #[cfg(target_os = "linux")]
    {
        Box::new(linux::LinuxAdapter)
    }
    #[cfg(target_os = "macos")]
    {
        Box::new(macos::MacOsAdapter)
    }
}

pub(crate) fn spawn_detached_direct(
    exe: &Path,
    args: &[String],
    cwd: Option<&Path>,
) -> CoreResult<()> {
    let mut cmd = std::process::Command::new(exe);
    cmd.args(args);
    if let Some(dir) = cwd {
        cmd.current_dir(dir);
    }
    cmd.spawn().map_err(|e| {
        crate::error::CoreError::Adapter(format!("failed to spawn {}: {e}", exe.display()))
    })?;
    Ok(())
}

pub(crate) fn run_direct_script(
    exe: &Path,
    args: &[String],
    cwd: Option<&Path>,
) -> CoreResult<ScriptRunResult> {
    let mut cmd = std::process::Command::new(exe);
    cmd.args(args);
    if let Some(dir) = cwd {
        cmd.current_dir(dir);
    }
    let status = cmd.status().map_err(|e| {
        crate::error::CoreError::Adapter(format!("failed to run {}: {e}", exe.display()))
    })?;
    Ok(ScriptRunResult {
        exit_code: status.code().unwrap_or(-1),
    })
}

pub(crate) fn copy_to_system_clipboard(text: &str) -> CoreResult<()> {
    if text.is_empty() {
        return Err(crate::error::CoreError::ActionValidation(
            "Clipboard text cannot be empty".to_string(),
        ));
    }
    let mut clipboard = arboard::Clipboard::new().map_err(|e| {
        crate::error::CoreError::Adapter(format!("system clipboard unavailable: {e}"))
    })?;
    clipboard.set_text(text.to_string()).map_err(|e| {
        crate::error::CoreError::Adapter(format!("failed to copy text to clipboard: {e}"))
    })?;
    Ok(())
}

pub(crate) fn friendly_media_source(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return "Player".to_string();
    }
    let tail = trimmed.rsplit('!').next().unwrap_or(trimmed);
    let clean = tail
        .strip_suffix(".exe")
        .or_else(|| tail.strip_suffix(".EXE"))
        .unwrap_or(tail);
    let lower = clean.to_ascii_lowercase();
    if lower.contains("chrome") {
        "Chrome".to_string()
    } else if lower.contains("msedge") || lower == "edge" {
        "Edge".to_string()
    } else if lower.contains("firefox") {
        "Firefox".to_string()
    } else if lower.contains("brave") {
        "Brave".to_string()
    } else if lower.contains("opera") {
        "Opera".to_string()
    } else if lower.contains("spotify") {
        "Spotify".to_string()
    } else if lower.contains("vlc") {
        "VLC".to_string()
    } else if lower.contains("youtube") && lower.contains("music") {
        "YouTube Music".to_string()
    } else if lower.contains("music") || lower == "applemusic" {
        "Music".to_string()
    } else {
        clean.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::friendly_media_source;

    #[test]
    fn maps_common_player_ids_to_clean_names() {
        assert_eq!(friendly_media_source("chrome.exe"), "Chrome");
        assert_eq!(friendly_media_source("msedge.exe"), "Edge");
        assert_eq!(
            friendly_media_source("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"),
            "Spotify"
        );
        assert_eq!(friendly_media_source("vlc.exe"), "VLC");
    }
}
