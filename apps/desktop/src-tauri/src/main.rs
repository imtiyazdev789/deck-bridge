// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if std::env::args().any(|a| a == "--export-bindings") {
        deckbridge_desktop_lib::export_bindings()
            .expect("failed to export tauri-specta TypeScript bindings");
        return;
    }

    #[cfg(target_os = "linux")]
    apply_linux_wayland_nvidia_guard();

    deckbridge_desktop_lib::run();
}

#[cfg(target_os = "linux")]
fn apply_linux_wayland_nvidia_guard() {
    let opt_out = std::env::var("DECKBRIDGE_KEEP_DMABUF").is_ok_and(|v| v == "1");
    if opt_out {
        return;
    }

    let is_wayland = std::env::var("XDG_SESSION_TYPE")
        .map(|v| v.eq_ignore_ascii_case("wayland"))
        .unwrap_or(false)
        || std::env::var_os("WAYLAND_DISPLAY").is_some();

    let has_nvidia = std::path::Path::new("/proc/driver/nvidia/version").exists();

    if is_wayland && has_nvidia && std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        // SAFETY: Executed single-threaded at process entry before Tauri/WebKitGTK initializes.
        unsafe {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
    }
}
