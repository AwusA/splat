mod aligner_bridge;
mod audio;
mod clock;
mod lrclib;
mod lyrics;
mod models;
mod overlay_luma;
mod palette;

use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant};

use tauri::{Emitter, Manager, State};

use aligner_bridge::{spawn_aligner_worker, AlignerSharedState};
use audio::{spawn_wasapi_loopback, AudioRingBuffer, RING_BUFFER_CAPACITY};
use clock::{spawn_gsmtc_watcher, InterpolatedClock, TrackInfo};
use lrclib::{
    build_http_client, cache_dir, cache_key, config_file_path, fetch_lrclib, load_from_cache,
    load_global_offset, load_track_offset, offsets_file_path, save_global_offset, save_to_cache,
    save_track_offset, RequestGuard,
};
use lyrics::{parse_lrc, ParsedLyrics};
use models::{AudioBands, LyricSource, SyncFrame, ThemeProfile, WordSource};
use palette::extract_theme_from_bytes;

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
            offset_ms: 0,
            track_offset_ms: 0,
            global_offset_ms: 0,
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

const OVERLAY_WIDTH_LOGICAL: f64 = 800.0;
const OVERLAY_HEIGHT_LOGICAL: f64 = 280.0;

#[derive(serde::Serialize, serde::Deserialize, Clone, Copy, Debug)]
struct SavedOverlayPos {
    x: i32,
    y: i32,
}

fn overlay_config_path() -> PathBuf {
    config_file_path().with_file_name("overlay.json")
}

fn load_overlay_pos() -> Option<(i32, i32)> {
    let raw = std::fs::read_to_string(overlay_config_path()).ok()?;
    let parsed: SavedOverlayPos = serde_json::from_str(&raw).ok()?;
    Some((parsed.x, parsed.y))
}

fn save_overlay_pos(pos: (i32, i32)) {
    let path = overlay_config_path();
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let payload = SavedOverlayPos { x: pos.0, y: pos.1 };
    if let Ok(json) = serde_json::to_string_pretty(&payload) {
        if let Err(e) = std::fs::write(&path, json) {
            eprintln!("[overlay] failed to save overlay position: {e}");
        }
    }
}

fn flush_overlay_pos(overlay_pos: &Arc<Mutex<Option<(i32, i32)>>>) {
    if let Ok(guard) = overlay_pos.lock() {
        if let Some(pos) = *guard {
            save_overlay_pos(pos);
        }
    }
}

fn is_pos_visible_on_any_monitor(x: i32, y: i32, app: &tauri::AppHandle) -> bool {
    let Ok(monitors) = app.available_monitors() else {
        return false;
    };
    for m in monitors {
        let mx = m.position().x;
        let my = m.position().y;
        let mw = m.size().width as i32;
        let mh = m.size().height as i32;
        let ow = (OVERLAY_WIDTH_LOGICAL * m.scale_factor()) as i32;
        let oh = (OVERLAY_HEIGHT_LOGICAL * m.scale_factor()) as i32;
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
    overlay_pos: Arc<Mutex<Option<(i32, i32)>>>,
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
async fn set_overlay_enabled(
    enabled: bool,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<bool, String> {
    eprintln!("[overlay] set_overlay_enabled({enabled}) called");
    if !enabled {
        flush_overlay_pos(&state.overlay_pos);
        if let Some(win) = app.get_webview_window("overlay") {
            win.close()
                .map_err(|e| format!("failed to close overlay window: {e}"))?;
            eprintln!("[overlay] closed overlay window");
        }
        let _ = app.emit("overlay-move-mode", false);
        return Ok(false);
    }

    if let Some(win) = app.get_webview_window("overlay") {
        let _ = win.show();
        let _ = win.set_ignore_cursor_events(true);
        overlay_luma::exclude_window_from_capture(&win);
        let _ = app.emit("overlay-move-mode", false);
        eprintln!("[overlay] showed existing overlay window");
        return Ok(true);
    }

    let saved_pos = state.overlay_pos.lock().ok().and_then(|g| *g);
    let restore_pos = saved_pos.filter(|&(x, y)| is_pos_visible_on_any_monitor(x, y, &app));

    let mut builder = tauri::WebviewWindowBuilder::new(
        &app,
        "overlay",
        tauri::WebviewUrl::App("index.html?window=overlay".into()),
    )
    .title("Lyrics Overlay")
    .inner_size(OVERLAY_WIDTH_LOGICAL, OVERLAY_HEIGHT_LOGICAL)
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
            let pos_x = monitor.position().x as f64 / scale + (mon_w - OVERLAY_WIDTH_LOGICAL) * 0.5;
            let pos_y = monitor.position().y as f64 / scale
                + (mon_h - OVERLAY_HEIGHT_LOGICAL - 72.0).max(40.0);
            builder = builder.position(pos_x, pos_y);
        }
    }

    let win = builder.build().map_err(|e| {
        eprintln!("[overlay] failed to build overlay window: {e}");
        format!("failed to create overlay window: {e}")
    })?;
    if let Some((x, y)) = restore_pos {
        let _ = win.set_position(tauri::Position::Physical(tauri::PhysicalPosition { x, y }));
        eprintln!("[overlay] restored position ({x}, {y})");
    }
    win.set_ignore_cursor_events(true).map_err(|e| {
        eprintln!("[overlay] failed to enable click-through: {e}");
        format!("failed to enable click-through on overlay window: {e}")
    })?;
    overlay_luma::exclude_window_from_capture(&win);
    let _ = app.emit("overlay-move-mode", false);
    eprintln!("[overlay] created transparent click-through overlay window");
    Ok(true)
}

#[tauri::command]
async fn set_overlay_locked(
    locked: bool,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<bool, String> {
    let Some(win) = app.get_webview_window("overlay") else {
        let _ = app.emit("overlay-move-mode", false);
        return Ok(true);
    };
    win.set_ignore_cursor_events(locked)
        .map_err(|e| format!("failed to update overlay lock state: {e}"))?;
    if locked {
        if let Ok(pos) = win.outer_position() {
            if let Ok(mut guard) = state.overlay_pos.lock() {
                *guard = Some((pos.x, pos.y));
            }
            save_overlay_pos((pos.x, pos.y));
        }
    } else {
        let _ = win.set_focus();
    }
    let _ = app.emit("overlay-move-mode", !locked);
    eprintln!("[overlay] locked={locked}");
    Ok(locked)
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
    if let Ok(mut guard) = state.overlay_pos.lock() {
        *guard = Some((x, y));
    }
    save_overlay_pos((x, y));
    Ok(())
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
    let ow = (OVERLAY_WIDTH_LOGICAL * scale) as i32;
    let oh = (OVERLAY_HEIGHT_LOGICAL * scale) as i32;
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
    if let Ok(mut guard) = state.overlay_pos.lock() {
        *guard = Some((target_x, target_y));
    }
    save_overlay_pos((target_x, target_y));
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
    let overlay_pos = Arc::new(Mutex::new(load_overlay_pos()));
    let bands = Arc::new(Mutex::new(AudioBands::default()));
    let rms_bits = Arc::new(AtomicU32::new(0.0f32.to_bits()));
    let ring = Arc::new(Mutex::new(AudioRingBuffer::new(RING_BUFFER_CAPACITY)));
    let req_guard = RequestGuard::new();
    let aligner_shared = AlignerSharedState::new();

    let (track_tx, track_rx) = mpsc::channel::<TrackInfo>();

    let app_state = AppState {
        clock: Arc::clone(&clock),
        track: Arc::clone(&track),
        lyrics: Arc::clone(&lyrics),
        theme: Arc::clone(&theme),
        overlay_pos: Arc::clone(&overlay_pos),
        _bands: Arc::clone(&bands),
        _rms_bits: Arc::clone(&rms_bits),
        _ring: Arc::clone(&ring),
        _req_guard: req_guard.clone(),
    };

    let lyrics_for_exit = Arc::clone(&lyrics);
    let overlay_pos_for_events = Arc::clone(&overlay_pos);
    let overlay_pos_for_exit = Arc::clone(&overlay_pos);
    let aligner_handle = spawn_aligner_worker(
        aligner_shared.clone(),
        Arc::clone(&clock),
        Arc::clone(&ring),
        Arc::clone(&lyrics),
    );
    let aligner_emit = aligner_shared.clone();

    let app = tauri::Builder::default()
        .manage(app_state)
        .on_window_event(move |window, event| {
            if window.label() == "main" {
                if matches!(
                    event,
                    tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed
                ) {
                    flush_overlay_pos(&overlay_pos_for_events);
                    if let Some(overlay) = window.app_handle().get_webview_window("overlay") {
                        let _ = overlay.close();
                    }
                }
            } else if window.label() == "overlay" {
                match event {
                    tauri::WindowEvent::Moved(pos) => {
                        if let Ok(mut guard) = overlay_pos_for_events.lock() {
                            *guard = Some((pos.x, pos.y));
                        }
                    }
                    tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed => {
                        flush_overlay_pos(&overlay_pos_for_events);
                    }
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            nudge_offset,
            nudge_global_offset,
            get_theme_profile,
            set_overlay_enabled,
            set_overlay_locked,
            set_overlay_position,
            snap_overlay,
            reload_sample_lrc
        ])
        .setup(move |app| {
            // Start WASAPI loopback capture on its dedicated high-priority thread.
            spawn_wasapi_loopback(Arc::clone(&ring), Arc::clone(&rms_bits), Arc::clone(&bands));

            // Start GSMTC watcher thread.
            spawn_gsmtc_watcher(Arc::clone(&clock), Arc::clone(&track), track_tx);

            // Spawn track-change listener -> ThemeProfile + Tier 1 cache / Tier 2 LRCLIB waterfall.
            let lyrics_for_fetch = Arc::clone(&lyrics);
            let theme_for_fetch = Arc::clone(&theme);
            let handle_for_theme = app.app_handle().clone();
            let guard_for_fetch = req_guard.clone();
            let http_client = build_http_client();
            tauri::async_runtime::spawn(async move {
                let (async_tx, mut async_rx) = tokio::sync::mpsc::unbounded_channel::<TrackInfo>();
                std::thread::Builder::new()
                    .name("track-bridge".to_string())
                    .spawn(move || {
                        while let Ok(info) = track_rx.recv() {
                            if async_tx.send(info).is_err() {
                                break;
                            }
                        }
                    })
                    .expect("failed to spawn track-bridge thread");

                while let Some(info) = async_rx.recv().await {
                    // Flush any newly aligned lines from the previous track before switching.
                    flush_dirty_cache(&lyrics_for_fetch);

                    // Extract and emit ThemeProfile from GSMTC album thumbnail (or fallback).
                    let new_theme = info
                        .thumbnail_bytes
                        .as_deref()
                        .map(extract_theme_from_bytes)
                        .unwrap_or_default();
                    if let Ok(mut t) = theme_for_fetch.lock() {
                        *t = new_theme.clone();
                    }
                    eprintln!(
                        "[palette] theme for \"{} - {}\": bg={} fg={} accent={} accent2={} font={:?} preset={:?}",
                        info.artist,
                        info.title,
                        new_theme.bg,
                        new_theme.fg,
                        new_theme.accent,
                        new_theme.accent2,
                        new_theme.font_family,
                        new_theme.energy_preset
                    );
                    let _ = handle_for_theme.emit("theme-profile", &new_theme);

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

                    let cache = cache_dir();
                    // Tier 1: disk cache
                    if let Some(cached) =
                        load_from_cache(&cache, &info.artist, &info.title, duration_secs)
                    {
                        if guard_for_fetch.is_current(req_id) {
                            eprintln!(
                                "[lyrics] req_id={req_id} cache hit for \"{} - {}\" ({} lines)",
                                info.artist,
                                info.title,
                                cached.lines.len()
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
                    tauri::async_runtime::spawn(async move {
                        let fetched = fetch_lrclib(
                            &client,
                            &info.artist,
                            &info.title,
                            &info.album,
                            duration_secs,
                        )
                        .await;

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
                                    eprintln!(
                                        "[lyrics] req_id={req_id} lrclib hit for \"{} - {}\" ({} lines)",
                                        info.artist,
                                        info.title,
                                        parsed.lines.len()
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
            flush_overlay_pos(&overlay_pos_for_exit);
            flush_dirty_cache(&lyrics_for_exit);
            aligner_handle.shutdown();
        }
    });
}
