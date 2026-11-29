use std::{
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

use deckbridge_protocol::{AudioOutputDevice, MediaKeyKind, NowPlayingState};
use url::Url;
use windows::{
    Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    },
    Win32::{
        Devices::FunctionDiscovery::PKEY_Device_FriendlyName,
        Media::Audio::{
            DEVICE_STATE, DEVICE_STATE_ACTIVE, DEVICE_STATE_DISABLED, DEVICE_STATE_UNPLUGGED,
            EDataFlow, ERole, Endpoints::IAudioEndpointVolume, IMMDevice, IMMDeviceEnumerator,
            MMDeviceEnumerator, eCapture, eCommunications, eConsole, eMultimedia, eRender,
        },
        System::{
            Com::{
                CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree,
                CoUninitialize, STGM_READ, StructuredStorage::PropVariantToBSTR,
            },
            Shutdown::LockWorkStation,
        },
        UI::Input::KeyboardAndMouse::{
            INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, SendInput, VIRTUAL_KEY,
            VK_MEDIA_NEXT_TRACK, VK_MEDIA_PLAY_PAUSE, VK_MEDIA_PREV_TRACK, VK_MEDIA_STOP,
        },
    },
    core::{GUID, HRESULT, HSTRING, IUnknown, IUnknown_Vtbl, Interface, PCWSTR},
};

use super::{
    PlatformAdapter, ScriptRunResult, friendly_media_source, run_direct_script,
    spawn_detached_direct,
};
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
        with_endpoint_volume(eRender, |vol| unsafe {
            vol.SetMasterVolumeLevelScalar(scalar, std::ptr::null())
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

    fn read_now_playing(&self) -> Option<NowPlayingState> {
        const WINDOWS_TO_UNIX_EPOCH_100NS: i64 = 116_444_736_000_000_000;

        let _com = ComScope::enter().ok()?;
        let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .ok()?
            .get()
            .ok()?;
        let session = manager.GetCurrentSession().ok()?;

        let playback_info = session.GetPlaybackInfo().ok()?;
        let status = playback_info.PlaybackStatus().ok()?;
        if status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Closed {
            return None;
        }
        let playing = status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing;
        let can_seek = playback_info
            .Controls()
            .and_then(|c| c.IsPlaybackPositionEnabled())
            .unwrap_or(false);

        let props = session.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
        let title = props.Title().map(|s| s.to_string()).unwrap_or_default();
        if title.trim().is_empty() {
            return None;
        }
        let artist_raw = props.Artist().map(|s| s.to_string()).unwrap_or_default();
        let artist = if artist_raw.trim().is_empty() {
            None
        } else {
            Some(artist_raw.trim().to_string())
        };

        let source_raw = session
            .SourceAppUserModelId()
            .map(|s| s.to_string())
            .unwrap_or_default();
        let source_app = friendly_media_source(&source_raw);

        let timeline = session.GetTimelineProperties().ok();
        let (position_ms, duration_ms) = if let Some(tl) = timeline {
            let start = tl.StartTime().map(|t| t.Duration).unwrap_or(0);
            let end = tl.EndTime().map(|t| t.Duration).unwrap_or(0);
            let pos = tl.Position().map(|t| t.Duration).unwrap_or(0);
            let duration_ms = ((end - start).max(0) / 10_000) as u64;
            let mut pos_ms = ((pos - start).max(0) / 10_000) as u64;

            if playing
                && let Ok(updated) = tl.LastUpdatedTime()
                && updated.UniversalTime > 0
                && let Ok(since_epoch) = SystemTime::now().duration_since(UNIX_EPOCH)
            {
                let now_100ns = (since_epoch.as_millis() as i64)
                    .saturating_mul(10_000)
                    .saturating_add(WINDOWS_TO_UNIX_EPOCH_100NS);
                let delta_ms = (now_100ns - updated.UniversalTime).max(0) as u64 / 10_000;
                // Only apply reasonable drift deltas (< 12 hours) to avoid clock-jump anomalies.
                if delta_ms < 43_200_000 {
                    pos_ms = pos_ms.saturating_add(delta_ms);
                }
            }

            if duration_ms > 0 {
                pos_ms = pos_ms.min(duration_ms);
            }
            (pos_ms, duration_ms)
        } else {
            (0, 0)
        };

        Some(NowPlayingState {
            title: title.trim().to_string(),
            artist,
            source_app,
            playing,
            position_ms,
            duration_ms,
            can_seek: can_seek && duration_ms > 0,
        })
    }

    fn seek_media(&self, position_ms: u64) -> CoreResult<()> {
        let _com = ComScope::enter()?;
        let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .map_err(|e| CoreError::Adapter(format!("media session manager unavailable: {e}")))?
            .get()
            .map_err(|e| CoreError::Adapter(format!("media session lookup failed: {e}")))?;
        let session = manager
            .GetCurrentSession()
            .map_err(|e| CoreError::Adapter(format!("no active media session: {e}")))?;

        let ticks = i64::try_from(position_ms)
            .unwrap_or(i64::MAX)
            .saturating_mul(10_000);
        let applied = session
            .TryChangePlaybackPositionAsync(ticks)
            .map_err(|e| CoreError::Adapter(format!("seek rejected: {e}")))?
            .get()
            .map_err(|e| CoreError::Adapter(format!("seek failed: {e}")))?;
        if !applied {
            return Err(CoreError::Adapter(
                "active player declined position seek".to_string(),
            ));
        }
        Ok(())
    }

    fn list_audio_outputs(&self) -> Vec<AudioOutputDevice> {
        let Ok(_com) = ComScope::enter() else {
            return vec![];
        };
        let Ok(enumerator): windows::core::Result<IMMDeviceEnumerator> =
            (unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) })
        else {
            return vec![];
        };

        let default_id = unsafe { enumerator.GetDefaultAudioEndpoint(eRender, eConsole) }
            .ok()
            .and_then(|dev| read_device_id(&dev));

        let Ok(collection) =
            (unsafe { enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) })
        else {
            return vec![];
        };
        let Ok(count) = (unsafe { collection.GetCount() }) else {
            return vec![];
        };

        let mut devices = Vec::with_capacity(count as usize);
        for idx in 0..count {
            let Ok(device) = (unsafe { collection.Item(idx) }) else {
                continue;
            };
            let Some(id) = read_device_id(&device) else {
                continue;
            };
            let name = read_device_friendly_name(&device).unwrap_or_else(|| "Speaker".to_string());
            let is_default = default_id.as_deref() == Some(id.as_str());
            devices.push(AudioOutputDevice {
                id,
                name,
                is_default,
            });
        }
        devices
    }

    fn set_audio_output(&self, device_id: &str) -> CoreResult<()> {
        if device_id.trim().is_empty() {
            return Err(CoreError::ActionValidation(
                "Audio output device_id cannot be empty".to_string(),
            ));
        }
        let _com = ComScope::enter()?;
        let policy: PolicyConfig = unsafe {
            CoCreateInstance(&CPOLICY_CONFIG_CLSID, None, CLSCTX_ALL)
        }
        .map_err(|e| CoreError::Adapter(format!("Audio policy service unavailable: {e}")))?;

        let wide_id = HSTRING::from(device_id);
        let roles: [ERole; 3] = [eConsole, eMultimedia, eCommunications];
        for role in roles {
            let hr = unsafe {
                (Interface::vtable(&policy).set_default_endpoint)(
                    Interface::as_raw(&policy),
                    PCWSTR(wide_id.as_ptr()),
                    role,
                )
            };
            if hr.is_err() {
                return Err(CoreError::Adapter(format!(
                    "Failed to switch default audio device: {hr:?}"
                )));
            }
        }
        Ok(())
    }

    fn lock_workstation(&self) -> CoreResult<()> {
        unsafe { LockWorkStation() }
            .map_err(|e| CoreError::Adapter(format!("LockWorkStation failed: {e}")))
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

const CPOLICY_CONFIG_CLSID: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);

#[repr(transparent)]
#[derive(Clone, Debug, PartialEq, Eq)]
struct PolicyConfig(IUnknown);

#[repr(C)]
struct PolicyConfigVtbl {
    base__: IUnknown_Vtbl,
    _reserved: [*const core::ffi::c_void; 10],
    set_default_endpoint:
        unsafe extern "system" fn(*mut core::ffi::c_void, PCWSTR, ERole) -> HRESULT,
    _set_endpoint_visibility: *const core::ffi::c_void,
}

unsafe impl Interface for PolicyConfig {
    type Vtable = PolicyConfigVtbl;
    const IID: GUID = GUID::from_u128(0xf8679f50_850a_41cf_9c72_430f290290c8);
}

impl windows::core::RuntimeType for PolicyConfig {
    const SIGNATURE: windows::core::imp::ConstBuffer =
        windows::core::imp::ConstBuffer::from_slice(b"interface(IPolicyConfig)");
}

fn read_device_id(device: &IMMDevice) -> Option<String> {
    let pwstr = unsafe { device.GetId() }.ok()?;
    let id = unsafe { pwstr.to_string() }.ok();
    unsafe { CoTaskMemFree(Some(pwstr.0.cast())) };
    id
}

fn read_device_friendly_name(device: &IMMDevice) -> Option<String> {
    let store = unsafe { device.OpenPropertyStore(STGM_READ) }.ok()?;
    let prop = unsafe { store.GetValue(&PKEY_Device_FriendlyName) }.ok()?;
    let bstr = unsafe { PropVariantToBSTR(&prop) }.ok()?;
    let text = bstr.to_string();
    if text.trim().is_empty() {
        None
    } else {
        Some(text)
    }
}
