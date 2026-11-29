use std::{collections::HashMap, path::Path, sync::Arc};

use deckbridge_protocol::{
    ActionDefinition, ActionKind, ActionParams, ActionTestResult, AppSettings, HapticKind,
};
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
use tokio::sync::RwLock;
use url::Url;

use crate::{
    adapters::{PlatformAdapter, copy_to_system_clipboard},
    docker::control_docker_container,
    error::{CoreError, CoreResult},
    obs::send_obs_command,
};

const CRITICAL_PROCESS_NAMES: &[&str] = &[
    "system",
    "idle",
    "csrss.exe",
    "wininit.exe",
    "winlogon.exe",
    "lsass.exe",
    "services.exe",
    "smss.exe",
    "systemd",
    "init",
    "launchd",
    "kernel_task",
];

#[derive(Debug, Clone)]
pub struct ActionExecutionOutcome {
    pub message: String,
    pub haptic: HapticKind,
    pub exit_code: Option<i32>,
    pub toggle_state: Option<bool>,
}

pub struct ActionExecutor {
    adapter: Arc<dyn PlatformAdapter>,
    actions: RwLock<HashMap<String, ActionDefinition>>,
    settings: Arc<RwLock<AppSettings>>,
}

impl ActionExecutor {
    pub fn new(adapter: Arc<dyn PlatformAdapter>, initial: Vec<ActionDefinition>) -> Self {
        Self::with_settings(
            adapter,
            initial,
            Arc::new(RwLock::new(AppSettings::default())),
        )
    }

    pub fn with_settings(
        adapter: Arc<dyn PlatformAdapter>,
        initial: Vec<ActionDefinition>,
        settings: Arc<RwLock<AppSettings>>,
    ) -> Self {
        let map = initial.into_iter().map(|a| (a.id.clone(), a)).collect();
        Self {
            adapter,
            actions: RwLock::new(map),
            settings,
        }
    }

    pub async fn list(&self) -> Vec<ActionDefinition> {
        let guard = self.actions.read().await;
        let mut items: Vec<_> = guard.values().cloned().collect();
        items.sort_by(|a, b| a.id.cmp(&b.id));
        items
    }

    pub async fn upsert(&self, action: ActionDefinition) -> CoreResult<ActionDefinition> {
        validate_action_definition(&action)?;
        let mut guard = self.actions.write().await;
        guard.insert(action.id.clone(), action.clone());
        Ok(action)
    }

    pub async fn delete(&self, action_id: &str) -> CoreResult<()> {
        let mut guard = self.actions.write().await;
        guard
            .remove(action_id)
            .ok_or_else(|| CoreError::ActionNotFound(action_id.to_string()))?;
        Ok(())
    }

    pub async fn execute(
        &self,
        action_id: &str,
        params: Option<ActionParams>,
    ) -> CoreResult<ActionExecutionOutcome> {
        let def = {
            let guard = self.actions.read().await;
            guard
                .get(action_id)
                .cloned()
                .ok_or_else(|| CoreError::ActionNotFound(action_id.to_string()))?
        };

        if matches!(def.kind, ActionKind::ObsControl) {
            let (op, scene_name) = match params {
                Some(ActionParams::ObsCommand { op, scene_name }) => (op, scene_name),
                _ => {
                    return Err(CoreError::ActionValidation(
                        "ObsControl requires ObsCommand { op, scene_name }".to_string(),
                    ));
                }
            };
            let (obs_enabled, obs_port, obs_password) = {
                let s = self.settings.read().await;
                (s.obs_enabled, s.obs_ws_port, s.obs_ws_password.clone())
            };
            if !obs_enabled {
                return Err(CoreError::Adapter(
                    "OBS Studio integration is disabled in Settings".to_string(),
                ));
            }
            let message = send_obs_command(obs_port, &obs_password, op, scene_name).await?;
            return Ok(ActionExecutionOutcome {
                message,
                haptic: HapticKind::Success,
                exit_code: None,
                toggle_state: None,
            });
        }

        if matches!(def.kind, ActionKind::DockerControl) {
            let (container_id, op) = match params {
                Some(ActionParams::DockerCommand { container_id, op }) => (container_id, op),
                _ => {
                    return Err(CoreError::ActionValidation(
                        "DockerControl requires DockerCommand { container_id, op }".to_string(),
                    ));
                }
            };
            let message =
                tokio::task::spawn_blocking(move || control_docker_container(&container_id, op))
                    .await
                    .map_err(|e| CoreError::Adapter(format!("docker worker panicked: {e}")))??;
            return Ok(ActionExecutionOutcome {
                message,
                haptic: HapticKind::Success,
                exit_code: None,
                toggle_state: None,
            });
        }

        let adapter = Arc::clone(&self.adapter);
        tokio::task::spawn_blocking(move || execute_sync(&*adapter, &def, params))
            .await
            .map_err(|e| CoreError::Adapter(format!("action worker panicked: {e}")))?
    }

    pub async fn test(&self, action_id: &str, params: Option<ActionParams>) -> ActionTestResult {
        match self.execute(action_id, params).await {
            Ok(outcome) => ActionTestResult {
                ok: true,
                message: outcome.message,
                exit_code: outcome.exit_code,
            },
            Err(err) => ActionTestResult {
                ok: false,
                message: err.to_string(),
                exit_code: None,
            },
        }
    }
}

pub fn validate_action_definition(action: &ActionDefinition) -> CoreResult<()> {
    if action.id.trim().is_empty() {
        return Err(CoreError::ActionValidation(
            "action id cannot be empty".to_string(),
        ));
    }
    match &action.kind {
        ActionKind::LaunchUrl { url } => {
            let parsed = Url::parse(url)
                .map_err(|e| CoreError::ActionValidation(format!("invalid URL: {e}")))?;
            if parsed.scheme() != "http" && parsed.scheme() != "https" {
                return Err(CoreError::ActionValidation(
                    "only http:// and https:// URLs are allowed".to_string(),
                ));
            }
        }
        ActionKind::LaunchApp { executable, .. } | ActionKind::RunScript { executable, .. }
            if executable.trim().is_empty() =>
        {
            return Err(CoreError::ActionValidation(
                "executable path cannot be empty".to_string(),
            ));
        }
        _ => {}
    }
    Ok(())
}

fn execute_sync(
    adapter: &dyn PlatformAdapter,
    def: &ActionDefinition,
    params: Option<ActionParams>,
) -> CoreResult<ActionExecutionOutcome> {
    match &def.kind {
        ActionKind::SystemVolumeStep { delta_pct } => {
            let delta = match params {
                Some(ActionParams::VolumeStep { delta_pct: d }) => d,
                _ => *delta_pct,
            };
            let new_pct = adapter.step_volume(delta)?;
            Ok(ActionExecutionOutcome {
                message: format!("Volume {new_pct}%"),
                haptic: HapticKind::Light,
                exit_code: None,
                toggle_state: None,
            })
        }
        ActionKind::SystemVolumeSet => {
            let level = match params {
                Some(ActionParams::VolumeSet { level_pct }) => level_pct.min(100),
                _ => {
                    return Err(CoreError::ActionValidation(
                        "SystemVolumeSet requires VolumeSet params".to_string(),
                    ));
                }
            };
            adapter.set_volume_pct(level)?;
            Ok(ActionExecutionOutcome {
                message: format!("Volume set to {level}%"),
                haptic: HapticKind::Light,
                exit_code: None,
                toggle_state: None,
            })
        }
        ActionKind::SystemMuteToggle => {
            let muted = adapter.toggle_mute()?;
            Ok(ActionExecutionOutcome {
                message: if muted { "Muted" } else { "Unmuted" }.to_string(),
                haptic: HapticKind::Medium,
                exit_code: None,
                toggle_state: Some(muted),
            })
        }
        ActionKind::SystemMicMuteToggle => {
            let muted = adapter.toggle_mic_mute()?;
            Ok(ActionExecutionOutcome {
                message: if muted { "Mic Muted" } else { "Mic Live" }.to_string(),
                haptic: HapticKind::Medium,
                exit_code: None,
                toggle_state: Some(muted),
            })
        }
        ActionKind::MediaKey { key } => {
            adapter.send_media_key(*key)?;
            Ok(ActionExecutionOutcome {
                message: format!("Sent media key {key:?}"),
                haptic: HapticKind::Light,
                exit_code: None,
                toggle_state: None,
            })
        }
        ActionKind::MediaSeek => {
            let position_ms = match params {
                Some(ActionParams::MediaSeek { position_ms }) => position_ms,
                _ => {
                    return Err(CoreError::ActionValidation(
                        "MediaSeek requires MediaSeek { position_ms }".to_string(),
                    ));
                }
            };
            adapter.seek_media(position_ms)?;
            Ok(ActionExecutionOutcome {
                message: "Seeked media".to_string(),
                haptic: HapticKind::Light,
                exit_code: None,
                toggle_state: None,
            })
        }
        ActionKind::AudioOutputSet => {
            let device_id = match params {
                Some(ActionParams::AudioOutputSet { device_id }) => device_id,
                _ => {
                    return Err(CoreError::ActionValidation(
                        "AudioOutputSet requires AudioOutputSet { device_id }".to_string(),
                    ));
                }
            };
            adapter.set_audio_output(&device_id)?;
            Ok(ActionExecutionOutcome {
                message: "Switched audio output".to_string(),
                haptic: HapticKind::Success,
                exit_code: None,
                toggle_state: None,
            })
        }
        ActionKind::ClipboardCopy { text } => {
            let payload = match params {
                Some(ActionParams::ClipboardCopy { text: override_txt })
                    if !override_txt.is_empty() =>
                {
                    override_txt
                }
                _ => text.clone(),
            };
            copy_to_system_clipboard(&payload)?;
            Ok(ActionExecutionOutcome {
                message: "Copied to PC clipboard".to_string(),
                haptic: HapticKind::Success,
                exit_code: None,
                toggle_state: None,
            })
        }
        ActionKind::SystemLock => {
            adapter.lock_workstation()?;
            Ok(ActionExecutionOutcome {
                message: "Locked PC".to_string(),
                haptic: HapticKind::Medium,
                exit_code: None,
                toggle_state: None,
            })
        }
        ActionKind::ObsControl | ActionKind::DockerControl => Err(CoreError::Adapter(
            "Async integration action must run through ActionExecutor::execute".to_string(),
        )),
        ActionKind::ProcessKillCapability => {
            let pid = match params {
                Some(ActionParams::ProcessKill { pid }) => pid,
                _ => {
                    return Err(CoreError::ActionValidation(
                        "ProcessKillCapability requires ProcessKill { pid }".to_string(),
                    ));
                }
            };
            kill_process_safely(pid)?;
            Ok(ActionExecutionOutcome {
                message: format!("Terminated PID {pid}"),
                haptic: HapticKind::Success,
                exit_code: None,
                toggle_state: None,
            })
        }
        ActionKind::LaunchApp {
            executable,
            args,
            working_dir,
        } => {
            adapter.launch_app(
                Path::new(executable),
                args,
                working_dir.as_deref().map(Path::new),
            )?;
            Ok(ActionExecutionOutcome {
                message: format!("Launched {}", def.label),
                haptic: HapticKind::Success,
                exit_code: None,
                toggle_state: None,
            })
        }
        ActionKind::LaunchUrl { url } => {
            let parsed = Url::parse(url)
                .map_err(|e| CoreError::ActionValidation(format!("invalid URL: {e}")))?;
            if parsed.scheme() != "http" && parsed.scheme() != "https" {
                return Err(CoreError::ActionValidation(
                    "unsupported URL scheme".to_string(),
                ));
            }
            adapter.launch_url(&parsed)?;
            Ok(ActionExecutionOutcome {
                message: format!("Opened {}", parsed.host_str().unwrap_or("URL")),
                haptic: HapticKind::Success,
                exit_code: None,
                toggle_state: None,
            })
        }
        ActionKind::RunScript {
            executable,
            args,
            working_dir,
            ..
        } => {
            let result = adapter.run_script(
                Path::new(executable),
                args,
                working_dir.as_deref().map(Path::new),
            )?;
            Ok(ActionExecutionOutcome {
                message: format!("Exited with {}", result.exit_code),
                haptic: if result.exit_code == 0 {
                    HapticKind::Success
                } else {
                    HapticKind::Error
                },
                exit_code: Some(result.exit_code),
                toggle_state: None,
            })
        }
        ActionKind::PomodoroControl { .. } => Ok(ActionExecutionOutcome {
            message: "Pomodoro command acknowledged".to_string(),
            haptic: HapticKind::Light,
            exit_code: None,
            toggle_state: None,
        }),
    }
}

pub fn is_protected_pid(pid: u32, name: Option<&str>) -> bool {
    if pid == 0 || pid == 1 || pid == 4 || pid == std::process::id() {
        return true;
    }
    if let Some(proc_name) = name {
        let lower = proc_name.to_ascii_lowercase();
        if CRITICAL_PROCESS_NAMES.iter().any(|p| lower == *p) {
            return true;
        }
    }
    false
}

fn kill_process_safely(pid: u32) -> CoreResult<()> {
    if is_protected_pid(pid, None) {
        return Err(CoreError::ActionValidation(format!(
            "PID {pid} is protected and cannot be terminated"
        )));
    }

    let mut sys = System::new().map_err(|e| CoreError::Adapter(e.to_string()))?;
    let target = Pid::from_u32(pid);
    sys.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[target]),
        true,
        ProcessRefreshKind::nothing(),
    );

    let Some(process) = sys.process(target) else {
        return Err(CoreError::ActionValidation(format!("PID {pid} not found")));
    };

    let proc_name = process.name().to_string_lossy();
    if is_protected_pid(pid, Some(&proc_name)) {
        return Err(CoreError::ActionValidation(format!(
            "process '{proc_name}' (PID {pid}) is protected"
        )));
    }

    if process.kill() {
        Ok(())
    } else {
        Err(CoreError::Adapter(format!(
            "failed to terminate process '{proc_name}' (PID {pid})"
        )))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct DummyAdapter;
    impl PlatformAdapter for DummyAdapter {
        fn set_volume_pct(&self, _: u8) -> CoreResult<()> {
            Ok(())
        }
        fn step_volume(&self, _: i8) -> CoreResult<u8> {
            Ok(55)
        }
        fn toggle_mute(&self) -> CoreResult<bool> {
            Ok(true)
        }
        fn toggle_mic_mute(&self) -> CoreResult<bool> {
            Ok(true)
        }
        fn send_media_key(&self, _: deckbridge_protocol::MediaKeyKind) -> CoreResult<()> {
            Ok(())
        }
        fn read_now_playing(&self) -> Option<deckbridge_protocol::NowPlayingState> {
            None
        }
        fn seek_media(&self, _: u64) -> CoreResult<()> {
            Ok(())
        }
        fn list_audio_outputs(&self) -> Vec<deckbridge_protocol::AudioOutputDevice> {
            vec![]
        }
        fn set_audio_output(&self, _: &str) -> CoreResult<()> {
            Ok(())
        }
        fn lock_workstation(&self) -> CoreResult<()> {
            Ok(())
        }
        fn launch_app(&self, _: &Path, _: &[String], _: Option<&Path>) -> CoreResult<()> {
            Ok(())
        }
        fn launch_url(&self, _: &Url) -> CoreResult<()> {
            Ok(())
        }
        fn run_script(
            &self,
            _: &Path,
            _: &[String],
            _: Option<&Path>,
        ) -> CoreResult<crate::adapters::ScriptRunResult> {
            Ok(crate::adapters::ScriptRunResult { exit_code: 0 })
        }
    }

    #[tokio::test]
    async fn rejects_unknown_action_id_and_protected_pids() {
        let exec = ActionExecutor::new(
            Arc::new(DummyAdapter),
            deckbridge_protocol::default_actions(),
        );
        let err = exec.execute("evil.shell", None).await.unwrap_err();
        assert!(matches!(err, CoreError::ActionNotFound(_)));

        for pid in [0, 1, 4, std::process::id()] {
            let err = exec
                .execute(
                    "system.process_kill",
                    Some(ActionParams::ProcessKill { pid }),
                )
                .await
                .unwrap_err();
            assert!(matches!(err, CoreError::ActionValidation(_)));
        }
    }

    #[tokio::test]
    async fn rejects_non_http_url_launchers() {
        let exec = ActionExecutor::new(Arc::new(DummyAdapter), vec![]);
        let err = exec
            .upsert(ActionDefinition {
                id: "bad.url".to_string(),
                label: "Bad".to_string(),
                kind: ActionKind::LaunchUrl {
                    url: "file:///etc/passwd".to_string(),
                },
            })
            .await
            .unwrap_err();
        assert!(matches!(err, CoreError::ActionValidation(_)));
    }
}
