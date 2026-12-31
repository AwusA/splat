mod aligner_bridge;
mod artwork;
mod audio;
mod clock;
mod lrclib;
mod lyrics;
mod models;
mod overlay_luma;
mod palette;
mod youtube;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant};

use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, State};

use aligner_bridge::{spawn_aligner_worker, AlignerSharedState};
use artwork::{
    artwork_cache_dir, fetch_artwork_fallback, load_artwork_from_cache, save_artwork_to_cache,
};
use audio::{spawn_wasapi_loopback, AudioRingBuffer, RING_BUFFER_CAPACITY};
use clock::{spawn_gsmtc_watcher, GsmtcEvent, InterpolatedClock, TrackInfo};
use lrclib::{
    build_http_client, cache_dir, cache_key, config_file_path, fetch_lrclib, load_from_cache,
    load_global_offset, load_track_offset, offsets_file_path, save_global_offset, save_to_cache,
    save_track_offset, RequestGuard, DEFAULT_GLOBAL_OFFSET_MS,
};
use lyrics::{parse_lrc, ParsedLyrics};
use models::{AudioBands, LyricSource, SyncFrame, ThemeProfile, WordSource};
use palette::{default_blob_palette, extract_theme_with_palette};

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ThemeOriginPayload {
    art_source: String,
    art_data_url: Option<String>,
    blob_palette: [String; 5],
}

impl Default for ThemeOriginPayload {
    fn default() -> Self {
        Self {
            art_source: "none".to_string(),
            art_data_url: None,
            blob_palette: default_blob_palette(),
        }
    }
}

pub struct LyricState {
    pub lyrics: ParsedLyrics,
    pub source: LyricSource,
    pub offset_ms: i64,
    pub track_offset_ms: i64,
    pub global_offset_ms: i64,
    pub active_cache_key: Option<String>,
    pub active_track: Option<(String, String, u64)>,
    pub dirty_cache: bool,
}

impl Default for LyricState {
    fn default() -> Self {
        Self {
            lyrics: ParsedLyrics::default(),
            source: LyricSource::None,
            offset_ms: DEFAULT_GLOBAL_OFFSET_MS,
            track_offset_ms: 0,
            global_offset_ms: DEFAULT_GLOBAL_OFFSET_MS,
            active_cache_key: None,
            active_track: None,
            dirty_cache: false,
        }
    }
}

impl LyricState {
    fn recompute_offset(&mut self) {
        self.offset_ms = (self.global_offset_ms + self.track_offset_ms).clamp(-2000, 2000);
    }
}

fn flush_dirty_cache(lyrics: &Arc<Mutex<LyricState>>) {
    let payload = {
        let Ok(mut l) = lyrics.lock() else {
            return;
        };
        if !l.dirty_cache || l.source == LyricSource::Local {
            return;
        }
        let Some((artist, title, duration_secs)) = l.active_track.clone() else {
            return;
        };
        let enhanced = l.lyrics.to_enhanced_lrc();
        l.dirty_cache = false;
        (artist, title, duration_secs, enhanced)
    };

    if let Err(e) = save_to_cache(&cache_dir(), &payload.0, &payload.1, payload.2, &payload.3) {
        eprintln!("[lyrics] failed to flush enhanced cache: {e}");
    } else {
        eprintln!(
            "[lyrics] flushed enhanced cache for \"{} - {}\"",
            payload.0, payload.1
        );
    }
}

const OVERLAY_WIDTH_LOGICAL: f64 = 960.0;
const OVERLAY_HEIGHT_LOGICAL: f64 = 380.0;
const OVERLAY_MIN_W: f64 = 360.0;
const OVERLAY_MAX_W: f64 = 2560.0;
const OVERLAY_MIN_H: f64 = 140.0;
const OVERLAY_MAX_H: f64 = 1080.0;

#[derive(serde::Serialize, serde::Deserialize, Clone, Copy, Debug)]
struct SavedOverlayBounds {
    x: i32,
    y: i32,
    #[serde(default)]
    width: Option<f64>,
    #[serde(default)]
    height: Option<f64>,
}

#[derive(serde::Serialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
struct OverlayStatePayload {
    enabled: bool,
    locked: bool,
}

#[derive(serde::Serialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
struct OverlayPrefsPayload {
    scale: f32,
    ink_opacity: f32,
}

fn clamp_overlay_size(w: f64, h: f64) -> (f64, f64) {
    (
        w.clamp(OVERLAY_MIN_W, OVERLAY_MAX_W),
        h.clamp(OVERLAY_MIN_H, OVERLAY_MAX_H),
    )
}

fn overlay_config_path() -> PathBuf {
    config_file_path().with_file_name("overlay.json")
}

fn load_overlay_bounds() -> Option<SavedOverlayBounds> {
    let raw = std::fs::read_to_string(overlay_config_path()).ok()?;
    serde_json::from_str::<SavedOverlayBounds>(&raw).ok()
}

fn save_overlay_bounds(bounds: SavedOverlayBounds) {
    let path = overlay_config_path();
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(&bounds) {
        if let Err(e) = std::fs::write(&path, json) {
            eprintln!("[overlay] failed to save overlay bounds: {e}");
        }
    }
}

fn flush_overlay_bounds(overlay_bounds: &Arc<Mutex<Option<SavedOverlayBounds>>>) {
    if let Ok(guard) = overlay_bounds.lock() {
        if let Some(bounds) = *guard {
            save_overlay_bounds(bounds);
        }
    }
}

fn is_pos_visible_on_any_monitor(x: i32, y: i32, width: f64, height: f64, app: &tauri::AppHandle) -> bool {
    let Ok(monitors) = app.available_monitors() else {
        return false;
    };
    for m in monitors {
        let mx = m.position().x;
        let my = m.position().y;
        let mw = m.size().width as i32;
        let mh = m.size().height as i32;
        let ow = (width * m.scale_factor()) as i32;
        let oh = (height * m.scale_factor()) as i32;
        let overlap_w = (x + ow).min(mx + mw) - x.max(mx);
        let overlap_h = (y + oh).min(my + mh) - y.max(my);
        if overlap_w >= 120 && overlap_h >= 60 {
            return true;
        }
    }
    false
}

struct AppState {
    clock: Arc<Mutex<InterpolatedClock>>,
    track: Arc<Mutex<TrackInfo>>,
    lyrics: Arc<Mutex<LyricState>>,
    theme: Arc<Mutex<ThemeProfile>>,
    theme_origin: Arc<Mutex<ThemeOriginPayload>>,
    overlay_bounds: Arc<Mutex<Option<SavedOverlayBounds>>>,
    overlay_locked: Arc<AtomicBool>,
    _bands: Arc<Mutex<AudioBands>>,
    _rms_bits: Arc<AtomicU32>,
    _ring: Arc<Mutex<AudioRingBuffer>>,
    _req_guard: RequestGuard,
}

fn find_sample_lrc() -> Option<PathBuf> {
    let candidates = [
        PathBuf::from("test-assets/sample.lrc"),
        PathBuf::from("../test-assets/sample.lrc"),
    ];
    for p in candidates {
        if p.exists() {
            return Some(p);
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        let mut dir = exe.parent();
        for _ in 0..5 {
            if let Some(d) = dir {
                let candidate = d.join("test-assets").join("sample.lrc");
                if candidate.exists() {
                    return Some(candidate);
                }
                dir = d.parent();
            }
        }
    }
    None
}

#[tauri::command]
fn nudge_offset(delta_ms: i64, state: State<'_, AppState>) -> i64 {
    let (new_total, new_track, key_opt) = {
        let mut l = state.lyrics.lock().expect("lyrics mutex poisoned");
        l.track_offset_ms = (l.track_offset_ms + delta_ms).clamp(-2000, 2000);
        l.recompute_offset();
        (l.offset_ms, l.track_offset_ms, l.active_cache_key.clone())
    };
    if let Some(key) = key_opt {
        if let Err(e) = save_track_offset(&offsets_file_path(), &key, new_track) {
            eprintln!("[lyrics] failed to persist offset: {e}");
        }
    }
    new_total
}

#[tauri::command]
fn nudge_global_offset(delta_ms: i64, state: State<'_, AppState>) -> (i64, i64) {
    let (new_global, new_total) = {
        let mut l = state.lyrics.lock().expect("lyrics mutex poisoned");
        l.global_offset_ms = (l.global_offset_ms + delta_ms).clamp(-2000, 2000);
        l.recompute_offset();
        (l.global_offset_ms, l.offset_ms)
    };
    if let Err(e) = save_global_offset(&config_file_path(), new_global) {
        eprintln!("[lyrics] failed to persist global offset: {e}");
    }
    (new_global, new_total)
}

#[tauri::command]
fn get_theme_profile(state: State<'_, AppState>) -> ThemeProfile {
    state
        .theme
        .lock()
        .map(|t| t.clone())
        .unwrap_or_default()
}

#[tauri::command]
fn get_theme_origin(state: State<'_, AppState>) -> ThemeOriginPayload {
    state
        .theme_origin
        .lock()
        .map(|o| o.clone())
        .unwrap_or_default()
}

fn apply_overlay_enabled(
    app: &tauri::AppHandle,
    overlay_bounds: &Arc<Mutex<Option<SavedOverlayBounds>>>,
    overlay_locked: &Arc<AtomicBool>,
    enabled: bool,
) -> Result<bool, String> {
    eprintln!("[overlay] apply_overlay_enabled({enabled}) called");
    if !enabled {
        flush_overlay_bounds(overlay_bounds);
        overlay_locked.store(true, Ordering::Release);
        if let Some(win) = app.get_webview_window("overlay") {
            win.close()
                .map_err(|e| format!("failed to close overlay window: {e}"))?;
            eprintln!("[overlay] closed overlay window");
        }
        let _ = app.emit("overlay-move-mode", false);
        let _ = app.emit(
            "overlay-state-changed",
            OverlayStatePayload {
                enabled: false,
                locked: true,
            },
        );
        return Ok(false);
    }

    if let Some(win) = app.get_webview_window("overlay") {
        let _ = win.show();
        let _ = win.set_ignore_cursor_events(true);
        let _ = win.set_resizable(false);
        overlay_locked.store(true, Ordering::Release);
        overlay_luma::exclude_window_from_capture(&win);
        let _ = app.emit("overlay-move-mode", false);
        let _ = app.emit(
            "overlay-state-changed",
            OverlayStatePayload {
                enabled: true,
                locked: true,
            },
        );
        eprintln!("[overlay] showed existing overlay window");
        return Ok(true);
    }

    let saved = overlay_bounds.lock().ok().and_then(|g| *g);
    let (init_w, init_h) = match saved.and_then(|b| b.width.zip(b.height)) {
        Some((w, h)) => clamp_overlay_size(w, h),
        None => (OVERLAY_WIDTH_LOGICAL, OVERLAY_HEIGHT_LOGICAL),
    };
    let restore_pos = saved
        .map(|b| (b.x, b.y))
        .filter(|&(x, y)| is_pos_visible_on_any_monitor(x, y, init_w, init_h, app));

    let mut builder = tauri::WebviewWindowBuilder::new(
        app,
        "overlay",
        tauri::WebviewUrl::App("index.html?window=overlay".into()),
    )
    .title("Splat Overlay")
    .inner_size(init_w, init_h)
    .min_inner_size(OVERLAY_MIN_W, OVERLAY_MIN_H)
    .transparent(true)
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .shadow(false)
    .resizable(false)
    .visible(true);

    if restore_pos.is_none() {
        if let Ok(Some(monitor)) = app.primary_monitor() {
            let scale = monitor.scale_factor();
            let mon_w = monitor.size().width as f64 / scale;
            let mon_h = monitor.size().height as f64 / scale;
            let pos_x = monitor.position().x as f64 / scale + (mon_w - init_w) * 0.5;
            let pos_y = monitor.position().y as f64 / scale + (mon_h - init_h - 72.0).max(40.0);
            builder = builder.position(pos_x, pos_y);
        }
    }

    let win = builder.build().map_err(|e| {
        eprintln!("[overlay] failed to build overlay window: {e}");
        format!("failed to create overlay window: {e}")
    })?;
    if let Some((x, y)) = restore_pos {
        let _ = win.set_position(tauri::Position::Physical(tauri::PhysicalPosition { x, y }));
        eprintln!("[overlay] restored position ({x}, {y}) size ({init_w}, {init_h})");
    }
    win.set_ignore_cursor_events(true).map_err(|e| {
        eprintln!("[overlay] failed to enable click-through: {e}");
        format!("failed to enable click-through on overlay window: {e}")
    })?;
    overlay_locked.store(true, Ordering::Release);
    overlay_luma::exclude_window_from_capture(&win);
    let _ = app.emit("overlay-move-mode", false);
    let _ = app.emit(
        "overlay-state-changed",
        OverlayStatePayload {
            enabled: true,
            locked: true,
        },
    );
    eprintln!("[overlay] created transparent click-through overlay window");
    Ok(true)
}

fn apply_overlay_locked(
    app: &tauri::AppHandle,
    overlay_bounds: &Arc<Mutex<Option<SavedOverlayBounds>>>,
    overlay_locked: &Arc<AtomicBool>,
    locked: bool,
) -> Result<bool, String> {
    let Some(win) = app.get_webview_window("overlay") else {
        overlay_locked.store(true, Ordering::Release);
        let _ = app.emit("overlay-move-mode", false);
        let _ = app.emit(
            "overlay-state-changed",
            OverlayStatePayload {
                enabled: false,
                locked: true,
            },
        );
        return Ok(true);
    };
    win.set_ignore_cursor_events(locked)
        .map_err(|e| format!("failed to update overlay lock state: {e}"))?;
    let _ = win.set_resizable(!locked);
    overlay_locked.store(locked, Ordering::Release);

    if locked {
        let mut next = overlay_bounds.lock().ok().and_then(|g| *g).unwrap_or(
            SavedOverlayBounds {
                x: 0,
                y: 0,
                width: Some(OVERLAY_WIDTH_LOGICAL),
                height: Some(OVERLAY_HEIGHT_LOGICAL),
            },
        );
        if let Ok(pos) = win.outer_position() {
            next.x = pos.x;
            next.y = pos.y;
        }
        if let (Ok(size), Ok(scale)) = (win.inner_size(), win.scale_factor()) {
            let (cw, ch) = clamp_overlay_size(
                size.width as f64 / scale.max(0.5),
                size.height as f64 / scale.max(0.5),
            );
            next.width = Some(cw);
            next.height = Some(ch);
        }
        if let Ok(mut guard) = overlay_bounds.lock() {
            *guard = Some(next);
        }
        save_overlay_bounds(next);
    } else {
        let _ = win.set_focus();
    }
    let _ = app.emit("overlay-move-mode", !locked);
    let _ = app.emit(
        "overlay-state-changed",
        OverlayStatePayload {
            enabled: true,
            locked,
        },
    );
    eprintln!("[overlay] locked={locked}");
    Ok(locked)
}

#[tauri::command]
async fn set_overlay_enabled(
    enabled: bool,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<bool, String> {
    apply_overlay_enabled(&app, &state.overlay_bounds, &state.overlay_locked, enabled)
}

#[tauri::command]
async fn set_overlay_locked(
    locked: bool,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<bool, String> {
    apply_overlay_locked(&app, &state.overlay_bounds, &state.overlay_locked, locked)
}

#[tauri::command]
async fn set_overlay_position(
    x: i32,
    y: i32,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("overlay") {
        win.set_position(tauri::Position::Physical(tauri::PhysicalPosition { x, y }))
            .map_err(|e| format!("failed to set overlay position: {e}"))?;
    }
    let mut updated = None;
    if let Ok(mut guard) = state.overlay_bounds.lock() {
        let mut b = guard.unwrap_or(SavedOverlayBounds {
            x,
            y,
            width: Some(OVERLAY_WIDTH_LOGICAL),
            height: Some(OVERLAY_HEIGHT_LOGICAL),
        });
        b.x = x;
        b.y = y;
        *guard = Some(b);
        updated = Some(b);
    }
    if let Some(b) = updated {
        save_overlay_bounds(b);
    }
    Ok(())
}

#[tauri::command]
fn set_overlay_prefs(scale: f32, ink_opacity: f32, app: tauri::AppHandle) {
    let payload = OverlayPrefsPayload {
        scale: scale.clamp(0.7, 1.4),
        ink_opacity: ink_opacity.clamp(0.0, 1.0),
    };
    let _ = app.emit("overlay-prefs", payload);
}

#[tauri::command]
async fn snap_overlay(
    preset: String,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let Some(win) = app.get_webview_window("overlay") else {
        return Err("overlay window is not open".to_string());
    };
    let monitor = win
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| app.primary_monitor().ok().flatten())
        .ok_or_else(|| "no monitor detected".to_string())?;

    let mx = monitor.position().x;
    let my = monitor.position().y;
    let mw = monitor.size().width as i32;
    let mh = monitor.size().height as i32;
    let scale = monitor.scale_factor();
    let (ow, oh) = if let Ok(sz) = win.outer_size() {
        (sz.width as i32, sz.height as i32)
    } else {
        (
            (OVERLAY_WIDTH_LOGICAL * scale) as i32,
            (OVERLAY_HEIGHT_LOGICAL * scale) as i32,
        )
    };
    let pad = (48.0 * scale) as i32;

    let target_x = mx + (mw - ow) / 2;
    let target_y = match preset.as_str() {
        "top" => my + pad,
        "mid" | "center" => my + (mh - oh) / 2,
        _ => my + (mh - oh - (72.0 * scale) as i32).max(pad),
    };

    win.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
        x: target_x,
        y: target_y,
    }))
    .map_err(|e| format!("failed to snap overlay: {e}"))?;
    let mut updated = None;
    if let Ok(mut guard) = state.overlay_bounds.lock() {
        let mut b = guard.unwrap_or(SavedOverlayBounds {
            x: target_x,
            y: target_y,
            width: Some(ow as f64 / scale.max(0.5)),
            height: Some(oh as f64 / scale.max(0.5)),
        });
        b.x = target_x;
        b.y = target_y;
        *guard = Some(b);
        updated = Some(b);
    }
    if let Some(b) = updated {
        save_overlay_bounds(b);
    }
    Ok(())
}

#[tauri::command]
fn reload_sample_lrc(state: State<'_, AppState>) -> Result<String, String> {
    let path = find_sample_lrc().ok_or_else(|| "test-assets/sample.lrc not found".to_string())?;
    let raw = std::fs::read_to_string(&path)
        .map_err(|e| format!("failed to read {}: {e}", path.display()))?;
    let parsed = parse_lrc(&raw);
    let line_count = parsed.lines.len();

    {
        let mut l = state.lyrics.lock().expect("lyrics mutex poisoned");
        l.lyrics = parsed;
        l.source = LyricSource::Local;
        l.dirty_cache = false;
    }

    // If no GSMTC track is currently active/playing, start the local clock from 0
    // so the offline fixture can be inspected immediately.
    let should_start_local = state
        .clock
        .lock()
        .map(|c| !c.is_playing)
        .unwrap_or(false);
    if should_start_local {
        if let Ok(mut c) = state.clock.lock() {
            c.reset_for_track(0, true, Instant::now());
        }
        if let Ok(mut t) = state.track.lock() {
            if t.title.is_empty() {
                t.title = "Glass Lanterns (Offline Fixture)".to_string();
                t.artist = "Workshop Test Ensemble".to_string();
            }
        }
    }

    Ok(format!("loaded {line_count} lines from {}", path.display()))
}

#[cfg(target_os = "windows")]
fn spawn_global_hotkey_listener(
    app: tauri::AppHandle,
    overlay_bounds: Arc<Mutex<Option<SavedOverlayBounds>>>,
    overlay_locked: Arc<AtomicBool>,
) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        RegisterHotKey, UnregisterHotKey, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GetMessageW, MSG, WM_HOTKEY};

    const HOTKEY_ID_TOGGLE_DRAG: i32 = 1;
    const VK_M: u32 = 0x4D;

    let _ = std::thread::Builder::new()
        .name("global-hotkey".to_string())
        .spawn(move || unsafe {
            let res = RegisterHotKey(
                HWND(std::ptr::null_mut()),
                HOTKEY_ID_TOGGLE_DRAG,
                MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT,
                VK_M,
            );
            if let Err(e) = res {
                eprintln!("[hotkey] Ctrl+Shift+M registration failed: {e}");
                return;
            }
            eprintln!("[hotkey] registered global Ctrl+Shift+M for overlay drag toggle");

            let mut msg = MSG::default();
            while GetMessageW(&mut msg, HWND(std::ptr::null_mut()), 0, 0).as_bool() {
                if msg.message == WM_HOTKEY && msg.wParam.0 as i32 == HOTKEY_ID_TOGGLE_DRAG {
                    if app.get_webview_window("overlay").is_some() {
                        let next_locked = !overlay_locked.load(Ordering::Acquire);
                        let app_c = app.clone();
                        let bounds_c = Arc::clone(&overlay_bounds);
                        let locked_c = Arc::clone(&overlay_locked);
                        tauri::async_runtime::spawn(async move {
                            let _ = apply_overlay_locked(&app_c, &bounds_c, &locked_c, next_locked);
                        });
                    }
                }
            }

            let _ = UnregisterHotKey(HWND(std::ptr::null_mut()), HOTKEY_ID_TOGGLE_DRAG);
        });
}

#[cfg(not(target_os = "windows"))]
fn spawn_global_hotkey_listener(
    _app: tauri::AppHandle,
    _overlay_bounds: Arc<Mutex<Option<SavedOverlayBounds>>>,
    _overlay_locked: Arc<AtomicBool>,
) {
}

pub fn run() {
    let clock = Arc::new(Mutex::new(InterpolatedClock::new(Instant::now())));
    let track = Arc::new(Mutex::new(TrackInfo::default()));
    let initial_global_offset = load_global_offset(&config_file_path());
    let lyrics = Arc::new(Mutex::new(LyricState {
        global_offset_ms: initial_global_offset,
        offset_ms: initial_global_offset,
        ..Default::default()
    }));
    let theme = Arc::new(Mutex::new(ThemeProfile::default()));
    let theme_origin = Arc::new(Mutex::new(ThemeOriginPayload::default()));
    let overlay_bounds = Arc::new(Mutex::new(load_overlay_bounds()));
    let overlay_locked = Arc::new(AtomicBool::new(true));
    let bands = Arc::new(Mutex::new(AudioBands::default()));
    let rms_bits = Arc::new(AtomicU32::new(0.0f32.to_bits()));
    let ring = Arc::new(Mutex::new(AudioRingBuffer::new(RING_BUFFER_CAPACITY)));
    let req_guard = RequestGuard::new();
    let aligner_shared = AlignerSharedState::new();

    let (track_tx, track_rx) = mpsc::channel::<GsmtcEvent>();

    let app_state = AppState {
        clock: Arc::clone(&clock),
        track: Arc::clone(&track),
        lyrics: Arc::clone(&lyrics),
        theme: Arc::clone(&theme),
        theme_origin: Arc::clone(&theme_origin),
        overlay_bounds: Arc::clone(&overlay_bounds),
        overlay_locked: Arc::clone(&overlay_locked),
        _bands: Arc::clone(&bands),
        _rms_bits: Arc::clone(&rms_bits),
        _ring: Arc::clone(&ring),
        _req_guard: req_guard.clone(),
    };

    let lyrics_for_exit = Arc::clone(&lyrics);
    let overlay_bounds_for_events = Arc::clone(&overlay_bounds);
    let overlay_bounds_for_setup = Arc::clone(&overlay_bounds);
    let overlay_locked_for_setup = Arc::clone(&overlay_locked);
    let overlay_bounds_for_exit = Arc::clone(&overlay_bounds);
    let aligner_handle = spawn_aligner_worker(
        aligner_shared.clone(),
        Arc::clone(&clock),
        Arc::clone(&ring),
        Arc::clone(&lyrics),
    );
    let aligner_emit = aligner_shared.clone();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .manage(app_state)
        .on_window_event(move |window, event| {
            if window.label() == "main" {
                if matches!(
                    event,
                    tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed
                ) {
                    flush_overlay_bounds(&overlay_bounds_for_events);
                    if let Some(overlay) = window.app_handle().get_webview_window("overlay") {
                        let _ = overlay.close();
                    }
                }
            } else if window.label() == "overlay" {
                match event {
                    tauri::WindowEvent::Moved(pos) => {
                        if let Ok(mut guard) = overlay_bounds_for_events.lock() {
                            let mut b = guard.unwrap_or(SavedOverlayBounds {
                                x: pos.x,
                                y: pos.y,
                                width: Some(OVERLAY_WIDTH_LOGICAL),
                                height: Some(OVERLAY_HEIGHT_LOGICAL),
                            });
                            b.x = pos.x;
                            b.y = pos.y;
                            *guard = Some(b);
                        }
                    }
                    tauri::WindowEvent::Resized(size) => {
                        let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
                        let (cw, ch) =
                            clamp_overlay_size(size.width as f64 / scale, size.height as f64 / scale);
                        if let Ok(mut guard) = overlay_bounds_for_events.lock() {
                            if let Some(ref mut b) = *guard {
                                b.width = Some(cw);
                                b.height = Some(ch);
                            } else {
                                let pos = window.outer_position().unwrap_or_default();
                                *guard = Some(SavedOverlayBounds {
                                    x: pos.x,
                                    y: pos.y,
                                    width: Some(cw),
                                    height: Some(ch),
                                });
                            }
                        }
                    }
                    tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed => {
                        flush_overlay_bounds(&overlay_bounds_for_events);
                    }
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            nudge_offset,
            nudge_global_offset,
            get_theme_profile,
            get_theme_origin,
            set_overlay_enabled,
            set_overlay_locked,
            set_overlay_position,
            set_overlay_prefs,
            snap_overlay,
            reload_sample_lrc
        ])
        .setup(move |app| {
            #[cfg(any(target_os = "macos", windows, target_os = "linux"))]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;

            // System tray icon & menu
            let show_item = MenuItemBuilder::with_id("tray_show", "Show / Hide Splat").build(app)?;
            let overlay_item = MenuItemBuilder::with_id("tray_overlay", "Toggle Overlay").build(app)?;
            let drag_item =
                MenuItemBuilder::with_id("tray_drag", "Toggle Overlay Drag (Ctrl+Shift+M)").build(app)?;
            let quit_item = MenuItemBuilder::with_id("tray_quit", "Quit Splat").build(app)?;
            let tray_menu = MenuBuilder::new(app)
                .items(&[&show_item, &overlay_item, &drag_item, &quit_item])
                .build()?;

            let bounds_for_tray = Arc::clone(&overlay_bounds_for_setup);
            let locked_for_tray = Arc::clone(&overlay_locked_for_setup);
            let mut tray_builder = TrayIconBuilder::new()
                .menu(&tray_menu)
                .tooltip("Splat")
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        if let Some(win) = tray.app_handle().get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                })
                .on_menu_event(move |app_handle, event| match event.id().as_ref() {
                    "tray_show" => {
                        if let Some(win) = app_handle.get_webview_window("main") {
                            let is_vis = win.is_visible().unwrap_or(true);
                            if is_vis {
                                let _ = win.hide();
                            } else {
                                let _ = win.show();
                                let _ = win.unminimize();
                                let _ = win.set_focus();
                            }
                        }
                    }
                    "tray_overlay" => {
                        let currently_open = app_handle.get_webview_window("overlay").is_some();
                        let app_c = app_handle.clone();
                        let b_c = Arc::clone(&bounds_for_tray);
                        let l_c = Arc::clone(&locked_for_tray);
                        tauri::async_runtime::spawn(async move {
                            let _ = apply_overlay_enabled(&app_c, &b_c, &l_c, !currently_open);
                        });
                    }
                    "tray_drag" => {
                        if app_handle.get_webview_window("overlay").is_some() {
                            let next_locked = !locked_for_tray.load(Ordering::Acquire);
                            let app_c = app_handle.clone();
                            let b_c = Arc::clone(&bounds_for_tray);
                            let l_c = Arc::clone(&locked_for_tray);
                            tauri::async_runtime::spawn(async move {
                                let _ = apply_overlay_locked(&app_c, &b_c, &l_c, next_locked);
                            });
                        }
                    }
                    "tray_quit" => {
                        app_handle.exit(0);
                    }
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let tray = tray_builder.build(app)?;
            app.manage(tray);

            // Global hotkey listener (Ctrl+Shift+M -> toggle overlay drag mode)
            spawn_global_hotkey_listener(
                app.app_handle().clone(),
                Arc::clone(&overlay_bounds_for_setup),
                Arc::clone(&overlay_locked_for_setup),
            );

            // Start WASAPI loopback capture on its dedicated high-priority thread.
            spawn_wasapi_loopback(Arc::clone(&ring), Arc::clone(&rms_bits), Arc::clone(&bands));

            // Start GSMTC watcher thread.
            spawn_gsmtc_watcher(Arc::clone(&clock), Arc::clone(&track), track_tx);

            // Spawn track-change listener -> ThemeProfile + Tier 1 cache / Tier 2 LRCLIB waterfall.
            let lyrics_for_fetch = Arc::clone(&lyrics);
            let theme_for_fetch = Arc::clone(&theme);
            let theme_origin_for_fetch = Arc::clone(&theme_origin);
            let track_for_art = Arc::clone(&track);
            let handle_for_theme = app.app_handle().clone();
            let guard_for_fetch = req_guard.clone();
            let http_client = build_http_client();
            tauri::async_runtime::spawn(async move {
                let (async_tx, mut async_rx) = tokio::sync::mpsc::unbounded_channel::<GsmtcEvent>();
                std::thread::Builder::new()
                    .name("track-bridge".to_string())
                    .spawn(move || {
                        while let Ok(evt) = track_rx.recv() {
                            if async_tx.send(evt).is_err() {
                                break;
                            }
                        }
                    })
                    .expect("failed to spawn track-bridge thread");

                let apply_and_emit_theme = |bytes: Option<&[u8]>,
                                            artist: &str,
                                            title: &str,
                                            theme_arc: &Arc<Mutex<ThemeProfile>>,
                                            origin_arc: &Arc<Mutex<ThemeOriginPayload>>,
                                            handle: &tauri::AppHandle|
                 -> &'static str {
                    let (new_theme, blob_palette, art_source, art_data_url) =
                        extract_theme_with_palette(bytes);
                    if let Ok(mut t) = theme_arc.lock() {
                        *t = new_theme.clone();
                    }
                    let origin = ThemeOriginPayload {
                        art_source: art_source.to_string(),
                        art_data_url,
                        blob_palette,
                    };
                    if let Ok(mut o) = origin_arc.lock() {
                        *o = origin.clone();
                    }
                    eprintln!(
                        "[palette] theme for \"{} - {}\" (art={art_source}): bg={} fg={} accent={} accent2={} font={:?} preset={:?}",
                        artist,
                        title,
                        new_theme.bg,
                        new_theme.fg,
                        new_theme.accent,
                        new_theme.accent2,
                        new_theme.font_family,
                        new_theme.energy_preset
                    );
                    let _ = handle.emit("theme-profile", &new_theme);
                    let _ = handle.emit("theme-origin", &origin);
                    art_source
                };

                let art_guard = RequestGuard::new();
                let resolved_art_id = Arc::new(AtomicU64::new(0));
                let mut active_gsmtc_gen: u64 = 0;
                let mut active_art_id: u64 = 0;

                while let Some(evt) = async_rx.recv().await {
                    let info = match evt {
                        GsmtcEvent::ThumbnailUpdated {
                            generation,
                            artist,
                            title,
                            thumbnail_bytes,
                        } => {
                            if generation != active_gsmtc_gen {
                                continue;
                            }
                            if resolved_art_id.load(Ordering::Acquire) == active_art_id {
                                continue;
                            }
                            let src = apply_and_emit_theme(
                                Some(thumbnail_bytes.as_slice()),
                                &artist,
                                &title,
                                &theme_for_fetch,
                                &theme_origin_for_fetch,
                                &handle_for_theme,
                            );
                            if src == "ok" {
                                resolved_art_id.store(active_art_id, Ordering::Release);
                                let album = track_for_art
                                    .lock()
                                    .map(|t| t.album.clone())
                                    .unwrap_or_default();
                                let _ = save_artwork_to_cache(
                                    &artwork_cache_dir(),
                                    &artist,
                                    &title,
                                    &album,
                                    &thumbnail_bytes,
                                );
                            }
                            continue;
                        }
                        GsmtcEvent::TrackChanged { generation, info } => {
                            active_gsmtc_gen = generation;
                            info
                        }
                    };

                    // Flush any newly aligned lines from the previous track before switching.
                    flush_dirty_cache(&lyrics_for_fetch);

                    let art_id = art_guard.next_id();
                    active_art_id = art_id;

                    if let Some(ref bytes) = info.thumbnail_bytes {
                        let art_source = apply_and_emit_theme(
                            Some(bytes.as_slice()),
                            &info.artist,
                            &info.title,
                            &theme_for_fetch,
                            &theme_origin_for_fetch,
                            &handle_for_theme,
                        );
                        if art_source == "ok" {
                            resolved_art_id.store(art_id, Ordering::Release);
                            let _ = save_artwork_to_cache(
                                &artwork_cache_dir(),
                                &info.artist,
                                &info.title,
                                &info.album,
                                bytes,
                            );
                        }
                    }

                    if resolved_art_id.load(Ordering::Acquire) != art_id {
                        let cached = load_artwork_from_cache(
                            &artwork_cache_dir(),
                            &info.artist,
                            &info.title,
                            &info.album,
                        );
                        let cache_ok = cached.as_deref().is_some_and(|bytes| {
                            apply_and_emit_theme(
                                Some(bytes),
                                &info.artist,
                                &info.title,
                                &theme_for_fetch,
                                &theme_origin_for_fetch,
                                &handle_for_theme,
                            ) == "ok"
                        });
                        if cache_ok {
                            resolved_art_id.store(art_id, Ordering::Release);
                        } else {
                            // Clear previous track's artwork preview while retries/fallback run.
                            apply_and_emit_theme(
                                None,
                                &info.artist,
                                &info.title,
                                &theme_for_fetch,
                                &theme_origin_for_fetch,
                                &handle_for_theme,
                            );
                            let http_art = http_client.clone();
                            let art_guard_c = art_guard.clone();
                            let resolved_c = Arc::clone(&resolved_art_id);
                            let theme_c = Arc::clone(&theme_for_fetch);
                            let origin_c = Arc::clone(&theme_origin_for_fetch);
                            let handle_c = handle_for_theme.clone();
                            let artist_c = info.artist.clone();
                            let title_c = info.title.clone();
                            let album_c = info.album.clone();
                            tauri::async_runtime::spawn(async move {
                                // Let GSMTC's 300ms retry settle locally before hitting the network.
                                tokio::time::sleep(Duration::from_millis(450)).await;
                                if !art_guard_c.is_current(art_id)
                                    || resolved_c.load(Ordering::Acquire) == art_id
                                {
                                    return;
                                }
                                let Some(bytes) = fetch_artwork_fallback(
                                    &http_art, &artist_c, &title_c, &album_c,
                                )
                                .await
                                else {
                                    return;
                                };
                                if !art_guard_c.is_current(art_id)
                                    || resolved_c.load(Ordering::Acquire) == art_id
                                {
                                    return;
                                }
                                let (new_theme, blob_palette, art_source, art_data_url) =
                                    extract_theme_with_palette(Some(bytes.as_slice()));
                                if art_source != "ok" {
                                    return;
                                }
                                if let Ok(mut t) = theme_c.lock() {
                                    *t = new_theme.clone();
                                }
                                let origin = ThemeOriginPayload {
                                    art_source: art_source.to_string(),
                                    art_data_url,
                                    blob_palette,
                                };
                                if let Ok(mut o) = origin_c.lock() {
                                    *o = origin.clone();
                                }
                                resolved_c.store(art_id, Ordering::Release);
                                let _ = save_artwork_to_cache(
                                    &artwork_cache_dir(),
                                    &artist_c,
                                    &title_c,
                                    &album_c,
                                    &bytes,
                                );
                                eprintln!(
                                    "[palette] theme for \"{} - {}\" (art={art_source}, fallback=itunes): bg={} fg={} accent={} accent2={} font={:?} preset={:?}",
                                    artist_c,
                                    title_c,
                                    new_theme.bg,
                                    new_theme.fg,
                                    new_theme.accent,
                                    new_theme.accent2,
                                    new_theme.font_family,
                                    new_theme.energy_preset
                                );
                                let _ = handle_c.emit("theme-profile", &new_theme);
                                let _ = handle_c.emit("theme-origin", &origin);
                            });
                        }
                    }

                    let req_id = guard_for_fetch.next_id();
                    let duration_secs = (info.duration_ms.max(0) / 1000) as u64;
                    let key = cache_key(&info.artist, &info.title, duration_secs);
                    let saved_track_offset = load_track_offset(&offsets_file_path(), &key);

                    // Reset state for new track immediately.
                    if let Ok(mut l) = lyrics_for_fetch.lock() {
                        l.lyrics = ParsedLyrics::default();
                        l.source = LyricSource::None;
                        l.track_offset_ms = saved_track_offset;
                        l.recompute_offset();
                        l.active_cache_key = Some(key);
                        l.active_track =
                            Some((info.artist.clone(), info.title.clone(), duration_secs));
                        l.dirty_cache = false;
                    }

                    let _ = handle_for_theme.emit(
                        "lyric-origin",
                        serde_json::json!({ "isYoutubeTranscript": false }),
                    );

                    let cache = cache_dir();
                    // Tier 1: disk cache
                    if let Some((cached, is_youtube)) =
                        load_from_cache(&cache, &info.artist, &info.title, duration_secs)
                    {
                        if guard_for_fetch.is_current(req_id) {
                            eprintln!(
                                "[lyrics] req_id={req_id} cache hit for \"{} - {}\" ({} lines, youtube={is_youtube})",
                                info.artist,
                                info.title,
                                cached.lines.len()
                            );
                            let _ = handle_for_theme.emit(
                                "lyric-origin",
                                serde_json::json!({ "isYoutubeTranscript": is_youtube }),
                            );
                            if let Ok(mut l) = lyrics_for_fetch.lock() {
                                l.lyrics = cached;
                                l.source = LyricSource::Cache;
                            }
                        }
                        continue;
                    }

                    // Tier 2: LRCLIB online fetch (guarded by monotonic req_id)
                    let client = http_client.clone();
                    let lyrics_ref = Arc::clone(&lyrics_for_fetch);
                    let guard_ref = guard_for_fetch.clone();
                    let handle_for_origin = handle_for_theme.clone();
                    tauri::async_runtime::spawn(async move {
                        let mut fetched = fetch_lrclib(
                            &client,
                            &info.artist,
                            &info.title,
                            &info.album,
                            duration_secs,
                        )
                        .await;
                        let mut from_youtube = false;

                        if fetched.is_none() {
                            let is_browser = clock::is_browser_source(&info.source_app_id);
                            eprintln!(
                                "[lyrics] req_id={req_id} lrclib miss for \"{} - {}\" (source_app_id=\"{}\" is_browser={is_browser})",
                                info.artist, info.title, info.source_app_id
                            );
                            if is_browser && guard_ref.is_current(req_id) {
                                fetched = youtube::fetch_youtube_transcript_lrc(
                                    &client,
                                    req_id,
                                    &info.artist,
                                    &info.title,
                                    duration_secs,
                                )
                                .await;
                                from_youtube = fetched.is_some();
                            }
                        }

                        if !guard_ref.is_current(req_id) {
                            eprintln!("[lyrics] discarding stale req_id={req_id}");
                            return;
                        }

                        if let Some(raw_lrc) = fetched {
                            let parsed = parse_lrc(&raw_lrc);
                            if !parsed.lines.is_empty() {
                                if let Err(e) = save_to_cache(
                                    &cache,
                                    &info.artist,
                                    &info.title,
                                    duration_secs,
                                    &raw_lrc,
                                ) {
                                    eprintln!("[lyrics] failed to write cache: {e}");
                                }
                                if guard_ref.is_current(req_id) {
                                    let label = if from_youtube { "youtube" } else { "lrclib" };
                                    eprintln!(
                                        "[lyrics] req_id={req_id} {label} hit for \"{} - {}\" ({} lines)",
                                        info.artist,
                                        info.title,
                                        parsed.lines.len()
                                    );
                                    let _ = handle_for_origin.emit(
                                        "lyric-origin",
                                        serde_json::json!({ "isYoutubeTranscript": from_youtube }),
                                    );
                                    if let Ok(mut l) = lyrics_ref.lock() {
                                        l.lyrics = parsed;
                                        l.source = LyricSource::Lrclib;
                                    }
                                }
                            }
                        } else {
                            eprintln!(
                                "[lyrics] req_id={req_id} no synced lyrics for \"{} - {}\"",
                                info.artist, info.title
                            );
                        }
                    });
                }
            });

            // 60Hz SyncFrame & AudioBands emitter
            let handle = app.app_handle().clone();
            let clock_emit = Arc::clone(&clock);
            let track_emit = Arc::clone(&track);
            let lyrics_emit = Arc::clone(&lyrics);
            let rms_emit = Arc::clone(&rms_bits);
            let bands_emit = Arc::clone(&bands);

            tauri::async_runtime::spawn(async move {
                let mut ticker = tokio::time::interval(Duration::from_millis(16));
                loop {
                    ticker.tick().await;
                    let now = Instant::now();
                    let (time_ms, is_playing, anchor_drift_ms) = match clock_emit.lock() {
                        Ok(c) => (c.now_ms(now), c.is_playing, c.anchor_drift_ms),
                        Err(_) => (0, false, 0),
                    };

                    let (track_title, artist) = match track_emit.lock() {
                        Ok(t) => (t.title.clone(), t.artist.clone()),
                        Err(_) => (String::new(), String::new()),
                    };

                    let rms = f32::from_bits(rms_emit.load(Ordering::Acquire));
                    let current_bands = match bands_emit.lock() {
                        Ok(mut b) => {
                            let snapshot = *b;
                            b.is_beat = false;
                            snapshot
                        }
                        Err(_) => AudioBands::default(),
                    };
                    let aligner_state = aligner_emit.state();
                    let align_latency_ms = aligner_emit.latency_ms();

                    let frame = match lyrics_emit.lock() {
                        Ok(l) => {
                            let lookup = l.lyrics.lookup(time_ms + l.offset_ms);
                            SyncFrame {
                                track_title,
                                artist,
                                is_playing,
                                time_ms,
                                anchor_drift_ms,
                                offset_ms: l.offset_ms,
                                current_word: lookup.current_word,
                                current_line: lookup.current_line,
                                next_line: lookup.next_line,
                                word_progress: lookup.word_progress,
                                line_progress: lookup.line_progress,
                                word_source: lookup.word_source,
                                lyric_source: l.source,
                                aligner_state,
                                align_latency_ms,
                                rms,
                            }
                        }
                        Err(_) => SyncFrame {
                            track_title,
                            artist,
                            is_playing,
                            time_ms,
                            anchor_drift_ms,
                            word_source: WordSource::None,
                            lyric_source: LyricSource::None,
                            aligner_state,
                            align_latency_ms,
                            rms,
                            ..Default::default()
                        },
                    };

                    let _ = handle.emit("sync-frame", &frame);
                    let _ = handle.emit("audio-bands", &current_bands);
                }
            });

            // ~1.5 Hz overlay backdrop luminance sampler (skips capture when overlay is closed)
            let handle_luma = app.app_handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut ticker = tokio::time::interval(Duration::from_millis(650));
                let mut hysteresis = overlay_luma::LumaHysteresis::new();
                loop {
                    ticker.tick().await;
                    let Some(win) = handle_luma.get_webview_window("overlay") else {
                        hysteresis.reset();
                        continue;
                    };
                    let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) else {
                        continue;
                    };
                    let (x, y, w, h) = (pos.x, pos.y, size.width as i32, size.height as i32);
                    let luma_opt = tokio::task::spawn_blocking(move || {
                        overlay_luma::sample_region_luminance(x, y, w, h)
                    })
                    .await
                    .ok()
                    .flatten();

                    if let Some(luma) = luma_opt {
                        if let Some(is_bright) = hysteresis.update(luma) {
                            let payload =
                                overlay_luma::OverlayBackdropLuminance { is_bright, luma };
                            let _ = handle_luma.emit("overlay-backdrop-luminance", payload);
                        }
                    }
                }
            });

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(move |_app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            flush_overlay_bounds(&overlay_bounds_for_exit);
            flush_dirty_cache(&lyrics_for_exit);
            aligner_handle.shutdown();
        }
    });
}
