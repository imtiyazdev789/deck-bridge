use std::path::Path;

use deckbridge_protocol::MediaKeyKind;
use url::Url;
use windows::Win32::{
    Media::Audio::{
        DEVICE_STATE, EDataFlow, Endpoints::IAudioEndpointVolume, IMMDeviceEnumerator,
        MMDeviceEnumerator, eCapture, eConsole, eRender,
    },
    System::Com::{
        CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize,
    },
    UI::Input::KeyboardAndMouse::{
        INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, SendInput, VIRTUAL_KEY,
        VK_MEDIA_NEXT_TRACK, VK_MEDIA_PLAY_PAUSE, VK_MEDIA_PREV_TRACK, VK_MEDIA_STOP,
    },
};

use super::{PlatformAdapter, ScriptRunResult, run_direct_script, spawn_detached_direct};
use crate::error::{CoreError, CoreResult};

pub struct WindowsAdapter;

struct ComScope {
    initialized: bool,
}

impl ComScope {
    fn enter() -> CoreResult<Self> {
        let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        if hr.is_err() {
            // RPC_E_CHANGED_MODE (0x80010106) means thread already initialized COM as STA; safe to use without uninit.
            if hr.0 == -2147417850 {
                return Ok(Self { initialized: false });
            }
            return Err(CoreError::Adapter(format!("CoInitializeEx failed: {hr:?}")));
        }
        Ok(Self { initialized: true })
    }
}

impl Drop for ComScope {
    fn drop(&mut self) {
        if self.initialized {
            unsafe { CoUninitialize() };
        }
    }
}

fn with_endpoint_volume<T>(
    flow: EDataFlow,
    f: impl FnOnce(&IAudioEndpointVolume) -> CoreResult<T>,
) -> CoreResult<T> {
    let _com = ComScope::enter()?;
    let enumerator: IMMDeviceEnumerator =
        unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) }
            .map_err(|e| CoreError::Adapter(format!("MMDeviceEnumerator failed: {e}")))?;

    let device = unsafe { enumerator.GetDefaultAudioEndpoint(flow, eConsole) }
        .map_err(|e| CoreError::Adapter(format!("GetDefaultAudioEndpoint failed: {e}")))?;

    let _ = DEVICE_STATE::default();
    let endpoint: IAudioEndpointVolume = unsafe { device.Activate(CLSCTX_ALL, None) }
        .map_err(|e| CoreError::Adapter(format!("Activate IAudioEndpointVolume failed: {e}")))?;

    f(&endpoint)
}

fn send_vk(vk: VIRTUAL_KEY) -> CoreResult<()> {
    let inputs = [
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    ..Default::default()
                },
            },
        },
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    dwFlags: KEYEVENTF_KEYUP,
                    ..Default::default()
                },
            },
        },
    ];
    let sent = unsafe { SendInput(&inputs, std::mem::size_of::<INPUT>() as i32) };
    if sent != inputs.len() as u32 {
        return Err(CoreError::Adapter(
            "SendInput failed to inject media key".to_string(),
        ));
    }
    Ok(())
}

impl PlatformAdapter for WindowsAdapter {
    fn set_volume_pct(&self, pct: u8) -> CoreResult<()> {
        let scalar = (pct.min(100) as f32) / 100.0;
        with_endpoint_volume(eRender, |vol| {
            unsafe { vol.SetMasterVolumeLevelScalar(scalar, std::ptr::null()) }
                .map_err(|e| CoreError::Adapter(format!("SetMasterVolumeLevelScalar: {e}")))
        })
    }

    fn step_volume(&self, delta_pct: i8) -> CoreResult<u8> {
        with_endpoint_volume(eRender, |vol| {
            let current = unsafe { vol.GetMasterVolumeLevelScalar() }
                .map_err(|e| CoreError::Adapter(format!("GetMasterVolumeLevelScalar: {e}")))?;
            let next_pct =
                ((current * 100.0).round() as i16 + delta_pct as i16).clamp(0, 100) as u8;
            let next_scalar = (next_pct as f32) / 100.0;
            unsafe { vol.SetMasterVolumeLevelScalar(next_scalar, std::ptr::null()) }
                .map_err(|e| CoreError::Adapter(format!("SetMasterVolumeLevelScalar: {e}")))?;
            Ok(next_pct)
        })
    }

    fn toggle_mute(&self) -> CoreResult<bool> {
        with_endpoint_volume(eRender, |vol| {
            let muted = unsafe { vol.GetMute() }
                .map_err(|e| CoreError::Adapter(format!("GetMute: {e}")))?
                .as_bool();
            let next = !muted;
            unsafe { vol.SetMute(next, std::ptr::null()) }
                .map_err(|e| CoreError::Adapter(format!("SetMute: {e}")))?;
            Ok(next)
        })
    }

    fn toggle_mic_mute(&self) -> CoreResult<bool> {
        with_endpoint_volume(eCapture, |vol| {
            let muted = unsafe { vol.GetMute() }
                .map_err(|e| CoreError::Adapter(format!("GetMute mic: {e}")))?
                .as_bool();
            let next = !muted;
            unsafe { vol.SetMute(next, std::ptr::null()) }
                .map_err(|e| CoreError::Adapter(format!("SetMute mic: {e}")))?;
            Ok(next)
        })
    }

    fn send_media_key(&self, key: MediaKeyKind) -> CoreResult<()> {
        let vk = match key {
            MediaKeyKind::PlayPause => VK_MEDIA_PLAY_PAUSE,
            MediaKeyKind::Next => VK_MEDIA_NEXT_TRACK,
            MediaKeyKind::Previous => VK_MEDIA_PREV_TRACK,
            MediaKeyKind::Stop => VK_MEDIA_STOP,
        };
        send_vk(vk)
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
