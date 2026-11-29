use std::path::Path;

use deckbridge_protocol::MediaKeyKind;
use url::Url;
use windows::Win32::{
    Media::Audio::{
        DEVICE_STATE, DEVICE_STATE_ACTIVE, DEVICE_STATE_DISABLED, DEVICE_STATE_UNPLUGGED,
        EDataFlow, ERole, Endpoints::IAudioEndpointVolume, IMMDevice, IMMDeviceEnumerator,
        MMDeviceEnumerator, eCapture, eCommunications, eConsole, eMultimedia, eRender,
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

const E_NOTFOUND_HRESULT: i32 = -2147023728; // 0x80070490 (ERROR_NOT_FOUND)
const E_NOINTERFACE_HRESULT: i32 = -2147467262; // 0x80004002 (E_NOINTERFACE)

fn is_missing_endpoint_or_control(err: &windows::core::Error) -> bool {
    let code = err.code().0;
    code == E_NOTFOUND_HRESULT || code == E_NOINTERFACE_HRESULT
}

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

fn try_device_volume<T>(
    device: &IMMDevice,
    f: &mut impl FnMut(&IAudioEndpointVolume) -> windows::core::Result<T>,
) -> windows::core::Result<T> {
    let endpoint: IAudioEndpointVolume = unsafe { device.Activate(CLSCTX_ALL, None) }?;
    f(&endpoint)
}

fn no_endpoint_message(
    enumerator: &IMMDeviceEnumerator,
    flow: EDataFlow,
    active_count: u32,
) -> String {
    if active_count > 0 {
        return match flow {
            f if f == eCapture => {
                "Active Windows microphone does not expose a mute/volume control".to_string()
            }
            _ => "Active Windows audio output does not expose a volume/mute control".to_string(),
        };
    }

    let inactive_mask = DEVICE_STATE(DEVICE_STATE_DISABLED.0 | DEVICE_STATE_UNPLUGGED.0);
    let inactive_count = unsafe { enumerator.EnumAudioEndpoints(flow, inactive_mask) }
        .and_then(|c| unsafe { c.GetCount() })
        .unwrap_or(0);

    match (flow, inactive_count > 0) {
        (f, true) if f == eCapture => {
            "No active microphone found on Windows (recording device is disabled or unplugged in Windows Sound Settings)"
                .to_string()
        }
        (f, false) if f == eCapture => {
            "No microphone capture device detected on this PC (connect or enable a microphone in Windows Sound Settings)"
                .to_string()
        }
        (_, true) => {
            "No active audio output device found on Windows (playback device is disabled or unplugged in Windows Sound Settings)"
                .to_string()
        }
        _ => "No active audio output device detected on this PC".to_string(),
    }
}

fn with_endpoint_volume<T>(
    flow: EDataFlow,
    mut f: impl FnMut(&IAudioEndpointVolume) -> windows::core::Result<T>,
) -> CoreResult<T> {
    let _com = ComScope::enter()?;
    let enumerator: IMMDeviceEnumerator =
        unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) }
            .map_err(|e| CoreError::Adapter(format!("MMDeviceEnumerator failed: {e}")))?;

    let mut last_err: Option<windows::core::Error> = None;

    // Try standard Windows endpoint roles first (Console -> Communications -> Multimedia).
    // Headsets and VoIP mics frequently register only under eCommunications, where eConsole fails with 0x80070490.
    let roles: [ERole; 3] = [eConsole, eCommunications, eMultimedia];
    for role in roles {
        match unsafe { enumerator.GetDefaultAudioEndpoint(flow, role) } {
            Ok(device) => match try_device_volume(&device, &mut f) {
                Ok(val) => return Ok(val),
                Err(err) => last_err = Some(err),
            },
            Err(err) => last_err = Some(err),
        }
    }

    // Fall back to enumerating all active audio endpoints of this data flow in case no default role is assigned
    // or the default device lacks an IAudioEndpointVolume mute control.
    let mut active_count = 0_u32;
    if let Ok(collection) = unsafe { enumerator.EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE) }
        && let Ok(count) = unsafe { collection.GetCount() }
    {
        active_count = count;
        for idx in 0..count {
            if let Ok(device) = unsafe { collection.Item(idx) } {
                match try_device_volume(&device, &mut f) {
                    Ok(val) => return Ok(val),
                    Err(err) => last_err = Some(err),
                }
            }
        }
    }

    if let Some(err) = last_err
        && !is_missing_endpoint_or_control(&err)
    {
        return Err(CoreError::Adapter(format!("Audio endpoint error: {err}")));
    }

    Err(CoreError::Adapter(no_endpoint_message(
        &enumerator,
        flow,
        active_count,
    )))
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
        })
    }

    fn step_volume(&self, delta_pct: i8) -> CoreResult<u8> {
        with_endpoint_volume(eRender, |vol| {
            let current = unsafe { vol.GetMasterVolumeLevelScalar() }?;
            let next_pct =
                ((current * 100.0).round() as i16 + delta_pct as i16).clamp(0, 100) as u8;
            let next_scalar = (next_pct as f32) / 100.0;
            unsafe { vol.SetMasterVolumeLevelScalar(next_scalar, std::ptr::null()) }?;
            Ok(next_pct)
        })
    }

    fn toggle_mute(&self) -> CoreResult<bool> {
        with_endpoint_volume(eRender, |vol| {
            let muted = unsafe { vol.GetMute() }?.as_bool();
            let next = !muted;
            unsafe { vol.SetMute(next, std::ptr::null()) }?;
            Ok(next)
        })
    }

    fn toggle_mic_mute(&self) -> CoreResult<bool> {
        with_endpoint_volume(eCapture, |vol| {
            let muted = unsafe { vol.GetMute() }?.as_bool();
            let next = !muted;
            unsafe { vol.SetMute(next, std::ptr::null()) }?;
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
