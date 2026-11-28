use std::path::Path;

use deckbridge_protocol::MediaKeyKind;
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
