#![expect(clippy::needless_pass_by_value, reason = "Tauri command extractors require pass-by-value")]

use std::sync::Mutex;

use base64::Engine;
use serde::{Deserialize, Serialize};
use tauri::State;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
use lifestone_broadcast::ndi::{NdiRuntime, NdiSessionInfo, NdiStartRequest};

/// Map `output_id` ("main" | "alt") to Tauri window label.
fn window_label(output_id: &str) -> &'static str {
    match output_id {
        "alt" => "broadcast-alt",
        _ => "broadcast",
    }
}

/// Broadcast output HTML page path.
fn window_url() -> &'static str {
    "broadcast-output.html"
}

#[derive(Serialize)]
pub struct MonitorInfo {
    pub name: String,
    pub width: u32,
    pub height: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HdmiDisplayDiagnostics {
    pub logical_monitor_count: usize,
    pub physical_display_count: usize,
    pub is_duplicate_mode: bool,
}

#[cfg(target_os = "windows")]
fn count_windows_active_physical_displays() -> Option<usize> {
    const QDC_ONLY_ACTIVE_PATHS: u32 = 0x0000_0002;
    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetDisplayConfigBufferSizes(
            flags: u32,
            num_path_array_elements: *mut u32,
            num_mode_info_array_elements: *mut u32,
        ) -> i32;
    }

    let mut num_paths: u32 = 0;
    let mut num_modes: u32 = 0;
    // SAFETY: Stack pointers are valid for the duration of the synchronous Win32 query.
    let rc = unsafe {
        GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &mut num_paths, &mut num_modes)
    };
    if rc == 0 {
        Some(num_paths as usize)
    } else {
        None
    }
}

#[cfg(not(target_os = "windows"))]
fn count_windows_active_physical_displays() -> Option<usize> {
    None
}

#[tauri::command]
pub fn get_hdmi_display_diagnostics(
    app: tauri::AppHandle,
) -> Result<HdmiDisplayDiagnostics, String> {
    let logical_monitor_count = app.available_monitors().map_err(|e| e.to_string())?.len();
    let physical_display_count =
        count_windows_active_physical_displays().unwrap_or(logical_monitor_count);
    let is_duplicate_mode =
        physical_display_count > logical_monitor_count && logical_monitor_count <= 1;

    Ok(HdmiDisplayDiagnostics {
        logical_monitor_count,
        physical_display_count,
        is_duplicate_mode,
    })
}

#[tauri::command]
pub fn set_windows_display_extend_mode() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let system_root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".to_string());
        let display_switch = std::path::PathBuf::from(system_root)
            .join("System32")
            .join("DisplaySwitch.exe");

        std::process::Command::new(display_switch)
            .arg("/extend")
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to launch DisplaySwitch.exe /extend: {e}"))?;
        return Ok(());
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err("Automatic Extend display switching is only supported on Windows.".to_string())
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NdiFrameRequest {
    pub output_id: String,
    pub width: u32,
    pub height: u32,
    pub rgba_base64: String,
}

#[tauri::command]
pub fn list_monitors(app: tauri::AppHandle) -> Result<Vec<MonitorInfo>, String> {
    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    Ok(monitors
        .iter()
        .map(|m| {
            let size = m.size();
            MonitorInfo {
                name: m.name().cloned().unwrap_or_else(|| "Unknown".to_string()),
                width: size.width,
                height: size.height,
            }
        })
        .collect())
}

/// Ensure the broadcast window for a given output exists (creates hidden if not).
#[tauri::command]
pub fn ensure_broadcast_window(app: tauri::AppHandle, output_id: String) -> Result<(), String> {
    let label = window_label(&output_id);
    if app.get_webview_window(label).is_some() {
        return Ok(());
    }
    WebviewWindowBuilder::new(
        &app,
        label,
        WebviewUrl::App(window_url().into()),
    )
    .title(if output_id == "alt" { "Lifestone NDI Alt" } else { "Lifestone NDI" })
    .inner_size(1920.0, 1080.0)
    .visible(false)
    .skip_taskbar(true)
    .focused(false)
    .build()
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn open_broadcast_window(
    app: tauri::AppHandle,
    output_id: String,
    monitor_index: usize,
) -> Result<(), String> {
    let label = window_label(&output_id);
    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    let monitor = monitors
        .get(monitor_index)
        .ok_or_else(|| format!("Monitor index {monitor_index} out of range"))?;

    let pos = monitor.position();
    let size = monitor.size();

    // If window already exists (e.g. hidden for NDI), exit fullscreen before moving across monitors,
    // place inside target monitor bounds, show on that monitor first, then enter fullscreen so Windows
    // never fullscreens onto Primary Monitor 0 by mistake.
    if let Some(window) = app.get_webview_window(label) {
        let _ = window.set_fullscreen(false);
        let _ = window.set_decorations(false);
        let _ = window.set_resizable(false);
        let _ = window.set_always_on_top(false);
        window
            .set_position(tauri::Position::Physical(tauri::PhysicalPosition {
                x: pos.x + 32,
                y: pos.y + 32,
            }))
            .map_err(|e| e.to_string())?;
        window
            .set_size(tauri::Size::Physical(tauri::PhysicalSize {
                width: size.width.saturating_sub(64).max(640),
                height: size.height.saturating_sub(64).max(480),
            }))
            .map_err(|e| e.to_string())?;
        window.show().map_err(|e| e.to_string())?;
        let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
            x: pos.x,
            y: pos.y,
        }));
        let _ = window.set_fullscreen(true);
        if monitor_index == 0 {
            let _ = window.set_focus();
        } else if let Some(main_win) = app.get_webview_window("main") {
            let _ = main_win.set_focus();
        }
        return Ok(());
    }

    let title = if output_id == "alt" {
        "Projector - Alt"
    } else {
        "Projector - Program"
    };

    let created = WebviewWindowBuilder::new(
        &app,
        label,
        WebviewUrl::App(window_url().into()),
    )
    .title(title)
    .position(f64::from(pos.x + 32), f64::from(pos.y + 32))
    .inner_size(
        f64::from(size.width.saturating_sub(64).max(640)),
        f64::from(size.height.saturating_sub(64).max(480)),
    )
    .decorations(false)
    .resizable(false)
    .visible(true)
    .always_on_top(false)
    .skip_taskbar(false)
    .focused(monitor_index == 0)
    .build()
    .map_err(|e| e.to_string())?;

    let _ = created.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
        x: pos.x,
        y: pos.y,
    }));
    let _ = created.set_fullscreen(true);
    if monitor_index > 0 {
        if let Some(main_win) = app.get_webview_window("main") {
            let _ = main_win.set_focus();
        }
    }

    Ok(())
}

#[tauri::command]
pub fn close_broadcast_window(
    app: tauri::AppHandle,
    output_id: String,
    _runtime: State<'_, Mutex<NdiRuntime>>,
) -> Result<(), String> {
    let label = window_label(&output_id);
    if let Some(window) = app.get_webview_window(label) {
        window.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn start_ndi(
    output_id: String,
    runtime: State<'_, Mutex<NdiRuntime>>,
    request: NdiStartRequest,
) -> Result<NdiSessionInfo, String> {
    let mut runtime = runtime.lock().map_err(|e| e.to_string())?;
    runtime
        .start(output_id, request)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn stop_ndi(output_id: String, runtime: State<'_, Mutex<NdiRuntime>>) -> Result<(), String> {
    let mut runtime = runtime.lock().map_err(|e| e.to_string())?;
    runtime.stop(&output_id);
    Ok(())
}

#[derive(Serialize)]
pub struct NdiStatusResponse {
    pub active: bool,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
}

#[tauri::command]
pub fn get_ndi_status(
    output_id: String,
    runtime: State<'_, Mutex<NdiRuntime>>,
) -> Result<Option<NdiStatusResponse>, String> {
    let runtime = runtime.lock().map_err(|e| e.to_string())?;
    match runtime.current_info(&output_id) {
        Some(info) => Ok(Some(NdiStatusResponse {
            active: true,
            width: info.width,
            height: info.height,
            fps: info.fps,
        })),
        None => Ok(None),
    }
}

#[tauri::command]
pub fn push_ndi_frame(
    runtime: State<'_, Mutex<NdiRuntime>>,
    request: NdiFrameRequest,
) -> Result<(), String> {
    let rgba_data = base64::engine::general_purpose::STANDARD
        .decode(&request.rgba_base64)
        .map_err(|e| format!("base64 decode error: {e}"))?;
    let mut runtime = runtime.lock().map_err(|e| e.to_string())?;
    runtime
        .send_frame_rgba(&request.output_id, request.width, request.height, &rgba_data)
        .map_err(|e| e.to_string())
}
// === PowerPoint COM Sidecar Bridge ===
use std::io::{Read, Write};
use std::net::TcpStream;
use std::time::Duration;

const PPT_SIDECAR_HOST: &str = "127.0.0.1";
const PPT_SIDECAR_PORT: u16 = 47832;
const TCP_TIMEOUT_MS: u64 = 3000;

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct PptVersePayload {
    pub reference: String,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context: Option<String>,
}

#[tauri::command]
pub fn push_to_ppt(payload: PptVersePayload) -> Result<bool, String> {
    let addr = format!("{}:{}", PPT_SIDECAR_HOST, PPT_SIDECAR_PORT);
    let mut stream = TcpStream::connect_timeout(
        &addr.parse().map_err(|e| format!("Bad address: {e}"))?,
        Duration::from_millis(TCP_TIMEOUT_MS),
    ).map_err(|e| format!("Cannot connect to PPT sidecar: {e}. Is PowerPoint running and the sidecar started?"))?;
    
    let request = serde_json::json!({
        "action": "update",
        "reference": payload.reference,
        "text": payload.text,
        "context": payload.context.as_deref().unwrap_or(""),
    });
    
    let request_bytes = request.to_string() + "\n";
    stream.write_all(request_bytes.as_bytes()).map_err(|e| format!("Failed to send: {e}"))?;
    
    let mut response = String::new();
    stream.read_to_string(&mut response).map_err(|e| format!("Failed to read: {e}"))?;
    
    let parsed: serde_json::Value = serde_json::from_str(&response).map_err(|e| format!("Invalid response: {e}"))?;
    Ok(parsed.get("ok").and_then(|v| v.as_bool()).unwrap_or(false))
}

#[tauri::command]
pub fn clear_ppt_verse() -> Result<bool, String> {
    let addr = format!("{}:{}", PPT_SIDECAR_HOST, PPT_SIDECAR_PORT);
    let mut stream = TcpStream::connect_timeout(
        &addr.parse().map_err(|e| format!("Bad address: {e}"))?,
        Duration::from_millis(TCP_TIMEOUT_MS),
    ).map_err(|e| format!("Sidecar not available: {e}"))?;
    
    let request = serde_json::json!({"action": "clear"});
    stream.write_all((request.to_string() + "\n").as_bytes()).map_err(|e| format!("Send failed: {e}"))?;
    
    let mut response = String::new();
    stream.read_to_string(&mut response).ok();
    Ok(true)
}

#[tauri::command]
pub fn get_ppt_status() -> Result<bool, String> {
    let addr = format!("{}:{}", PPT_SIDECAR_HOST, PPT_SIDECAR_PORT);
    let mut stream = match TcpStream::connect_timeout(
        &addr.parse().map_err(|e| format!("Bad address: {e}"))?,
        Duration::from_millis(1000),
    ) {
        Ok(s) => s,
        Err(_) => return Ok(false),
    };
    
    let request = serde_json::json!({"action": "health"});
    stream.write_all((request.to_string() + "\n").as_bytes()).map_err(|e| e.to_string())?;
    
    let mut response = String::new();
    stream.read_to_string(&mut response).ok();
    let parsed: serde_json::Value = serde_json::from_str(&response).unwrap_or_default();
    Ok(parsed.get("ok").and_then(|v| v.as_bool()).unwrap_or(false))
}

/// Copy a user-selected motion background video into `%APPDATA%/com.lifestone.church/theme_media/`
/// so custom video themes persist durably across restarts without bloating `broadcast-themes.json`.
#[tauri::command]
pub fn import_theme_background_video(
    app: tauri::AppHandle,
    source_path: String,
) -> Result<String, String> {
    use std::path::Path;
    use std::time::{SystemTime, UNIX_EPOCH};

    let src = Path::new(source_path.trim());
    if !src.exists() || !src.is_file() {
        return Err("Selected video file does not exist.".to_string());
    }

    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    const ALLOWED_EXTS: &[&str] = &["mp4", "webm", "mov", "m4v", "ogv", "mkv", "avi"];
    if !ALLOWED_EXTS.contains(&ext.as_str()) {
        return Err(format!(
            "Unsupported video format '.{ext}'. Please choose an MP4, WebM, or MOV video."
        ));
    }

    let meta = std::fs::metadata(src).map_err(|e| format!("Cannot read video metadata: {e}"))?;
    const MAX_VIDEO_BYTES: u64 = 600 * 1024 * 1024; // 600 MB safety ceiling
    if meta.len() == 0 {
        return Err("Selected video file is empty.".to_string());
    }
    if meta.len() > MAX_VIDEO_BYTES {
        return Err("Video file exceeds 600 MB limit. Please use a shorter looping motion background.".to_string());
    }

    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    let media_dir = app_data.join("theme_media");
    std::fs::create_dir_all(&media_dir)
        .map_err(|e| format!("Failed to create theme_media directory: {e}"))?;

    // If the file already lives inside theme_media, reuse it directly without duplicating disk usage.
    if let (Ok(canon_src), Ok(canon_dir)) = (src.canonicalize(), media_dir.canonicalize()) {
        if canon_src.starts_with(&canon_dir) {
            return Ok(src.to_string_lossy().into_owned());
        }
    }

    let raw_stem = src
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("motion-bg");
    let safe_stem: String = raw_stem
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .take(48)
        .collect();
    let stem = if safe_stem.trim_matches('-').is_empty() {
        "motion-bg"
    } else {
        safe_stem.trim_matches('-')
    };

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let dest = media_dir.join(format!("{stem}-{stamp}.{ext}"));

    std::fs::copy(src, &dest).map_err(|e| format!("Failed to save video background: {e}"))?;
    Ok(dest.to_string_lossy().into_owned())
}

/// Read an imported motion background video as raw binary bytes over Tauri v2 IPC
/// (`ArrayBuffer` in the WebView), guaranteeing playback regardless of `plugin-fs` runtime scopes.
#[tauri::command]
pub fn read_theme_background_video(path: String) -> Result<tauri::ipc::Response, String> {
    use std::path::Path;

    let p = Path::new(path.trim());
    if !p.exists() || !p.is_file() {
        return Err(format!("Motion background video not found at '{}'.", p.display()));
    }

    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    const ALLOWED_EXTS: &[&str] = &["mp4", "webm", "mov", "m4v", "ogv", "mkv", "avi"];
    if !ALLOWED_EXTS.contains(&ext.as_str()) {
        return Err(format!("Unsupported video file extension '.{ext}'."));
    }

    let bytes = std::fs::read(p).map_err(|e| format!("Failed reading video file: {e}"))?;
    Ok(tauri::ipc::Response::new(bytes))
}
