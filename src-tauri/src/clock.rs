use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Condvar, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use sha2::{Digest, Sha256};
use windows::Foundation::{EventRegistrationToken, TypedEventHandler};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession,
    GlobalSystemMediaTransportControlsSessionManager,
    GlobalSystemMediaTransportControlsSessionMediaProperties,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus,
};
use windows::Storage::Streams::DataReader;
use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

pub const SEEK_SNAP_THRESHOLD_MS: i64 = 1_500;
const MAX_SNAPSHOT_AGE_MS: i64 = 6 * 60 * 60 * 1_000;
const MAX_THUMBNAIL_BYTES: u32 = 10 * 1024 * 1024;
const WINDOWS_TO_UNIX_EPOCH_TICKS: i64 = 116_444_736_000_000_000;

/// Computes the effective playback position by adding snapshot age while playing,
/// clamped to `MAX_SNAPSHOT_AGE_MS` and to `duration_ms` when known (> 0).
pub fn compute_effective_pos_ms(
    raw_pos_ms: i64,
    duration_ms: i64,
    is_playing: bool,
    snapshot_age_ms: i64,
) -> i64 {
    let age_ms = if is_playing {
        snapshot_age_ms.clamp(0, MAX_SNAPSHOT_AGE_MS)
    } else {
        0
    };
    let mut eff_pos_ms = (raw_pos_ms + age_ms).max(0);
    if duration_ms > 0 {
        eff_pos_ms = eff_pos_ms.min(duration_ms);
    }
    eff_pos_ms
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct TrackInfo {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: i64,
    pub source_app_id: String,
    pub thumbnail_bytes: Option<Vec<u8>>,
}

/// Returns true when the Windows GSMTC `SourceAppUserModelId` belongs to a web browser
/// or YouTube PWA so we can safely fall back to YouTube transcripts when LRCLIB misses.
pub fn is_browser_source(source_app_id: &str) -> bool {
    let lower = source_app_id.trim().to_lowercase();
    if lower.is_empty() {
        return false;
    }
    const MARKERS: &[&str] = &[
        "chrome",
        "msedge",
        "edge",
        "firefox",
        "308046b0af4a39cb",
        "brave",
        "opera",
        "vivaldi",
        "arc",
        "zen",
        "waterfox",
        "librewolf",
        "chromium",
        "youtube",
    ];
    MARKERS.iter().any(|m| lower.contains(m))
}

impl TrackInfo {
    pub fn identity_key(&self) -> (String, String, u64) {
        (
            self.artist.trim().to_lowercase(),
            self.title.trim().to_lowercase(),
            (self.duration_ms.max(0) / 1000) as u64,
        )
    }
}

/// Normalizes Apple Music's combined artist string by stripping trailing
/// `" — <album>"` (U+2014) or `" – <album>"` (U+2013), as well as YouTube's
/// trailing `" - Topic"` suffix, while preserving ASCII-hyphenated names
/// such as `"Jay-Z"` or `"Wu-Tang Clan"`.
pub fn normalize_artist(artist: &str, album: &str) -> String {
    let mut trimmed = artist.trim();
    let album_trimmed = album.trim();

    if !album_trimmed.is_empty() {
        for sep in [" \u{2014} ", " \u{2013} "] {
            let suffix = format!("{sep}{album_trimmed}");
            if let Some(stripped) = trimmed.strip_suffix(&suffix) {
                trimmed = stripped.trim();
                break;
            }
        }
    }

    // Fallback when album string is empty or formatted slightly differently.
    for sep in [" \u{2014} ", " \u{2013} "] {
        if let Some((prefix, _)) = trimmed.split_once(sep) {
            trimmed = prefix.trim();
            break;
        }
    }

    // Strip YouTube auto-generated channel suffix (" - Topic", case-insensitive).
    let lower = trimmed.to_lowercase();
    if lower.ends_with(" - topic") {
        let new_len = trimmed.len() - " - topic".len();
        trimmed = trimmed[..new_len].trim();
    }

    trimmed.to_string()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WindowCaptureStatus {
    Pending,
    Interrupted,
    Ready(Instant, Instant),
}

#[derive(Debug, Clone)]
pub struct InterpolatedClock {
    pub anchor_pos_ms: i64,
    pub anchor_instant: Instant,
    pub is_playing: bool,
    pub anchor_drift_ms: i64,
    pub continuous_since_track_ms: i64,
    pub continuous_since_instant: Instant,
}

impl InterpolatedClock {
    pub fn new(now: Instant) -> Self {
        Self {
            anchor_pos_ms: 0,
            anchor_instant: now,
            is_playing: false,
            anchor_drift_ms: 0,
            continuous_since_track_ms: 0,
            continuous_since_instant: now,
        }
    }

    pub fn now_ms(&self, now: Instant) -> i64 {
        if self.is_playing {
            let elapsed = now.saturating_duration_since(self.anchor_instant).as_millis() as i64;
            (self.anchor_pos_ms + elapsed).max(0)
        } else {
            self.anchor_pos_ms.max(0)
        }
    }

    pub fn reset_for_track(&mut self, pos_ms: i64, is_playing: bool, now: Instant) {
        let clamped = pos_ms.max(0);
        self.anchor_pos_ms = clamped;
        self.anchor_instant = now;
        self.is_playing = is_playing;
        self.anchor_drift_ms = 0;
        self.continuous_since_track_ms = clamped;
        self.continuous_since_instant = now;
    }

    pub fn apply_gsmtc_update(&mut self, effective_pos_ms: i64, is_playing: bool, now: Instant) {
        self.apply_gsmtc_update_with_freshness(effective_pos_ms, is_playing, true, now);
    }

    pub fn apply_gsmtc_update_with_freshness(
        &mut self,
        effective_pos_ms: i64,
        is_playing: bool,
        timeline_fresh: bool,
        now: Instant,
    ) {
        let clamped_pos = effective_pos_ms.max(0);
        let local_ms = self.now_ms(now);
        let drift = clamped_pos - local_ms;
        self.anchor_drift_ms = drift;

        match (self.is_playing, is_playing) {
            // Play -> Pause: freeze immediately and reset continuity.
            (true, false) => {
                let freeze_pos = if drift.abs() > SEEK_SNAP_THRESHOLD_MS {
                    clamped_pos
                } else {
                    local_ms
                };
                self.anchor_pos_ms = freeze_pos;
                self.anchor_instant = now;
                self.is_playing = false;
                self.continuous_since_track_ms = freeze_pos;
                self.continuous_since_instant = now;
            }
            // Pause -> Play: re-anchor to reported effective position and reset continuity.
            (false, true) => {
                self.anchor_pos_ms = clamped_pos;
                self.anchor_instant = now;
                self.is_playing = true;
                self.continuous_since_track_ms = clamped_pos;
                self.continuous_since_instant = now;
            }
            // Steady playing: only trust timeline updates when fresh (or raw pos / event changed).
            // Hard-snap on real seeks (> 1500ms); gently nudge smaller GSMTC quantization jitter.
            (true, true) => {
                if timeline_fresh && drift.abs() > SEEK_SNAP_THRESHOLD_MS {
                    self.anchor_pos_ms = clamped_pos;
                    self.anchor_instant = now;
                    self.continuous_since_track_ms = clamped_pos;
                    self.continuous_since_instant = now;
                } else if timeline_fresh && drift.abs() > 80 {
                    let nudge = (drift / 8).clamp(-50, 50);
                    self.anchor_pos_ms = (local_ms + nudge).max(0);
                    self.anchor_instant = now;
                }
            }
            // Steady paused: hard-snap only when drift exceeds threshold.
            (false, false) => {
                if drift.abs() > SEEK_SNAP_THRESHOLD_MS {
                    self.anchor_pos_ms = clamped_pos;
                    self.anchor_instant = now;
                    self.continuous_since_track_ms = clamped_pos;
                    self.continuous_since_instant = now;
                }
            }
        }
    }

    /// Maps `[slice_start_track_ms, slice_end_track_ms]` to monotonic capture
    /// `Instant`s if playback has continuously covered the full window.
    pub fn capture_window_instants(
        &self,
        slice_start_track_ms: i64,
        slice_end_track_ms: i64,
        now: Instant,
    ) -> WindowCaptureStatus {
        let current_ms = self.now_ms(now);
        if !self.is_playing || current_ms < slice_end_track_ms {
            return WindowCaptureStatus::Pending;
        }
        if self.continuous_since_track_ms > slice_start_track_ms {
            return WindowCaptureStatus::Interrupted;
        }
        let start_delta_ms = (slice_start_track_ms - self.continuous_since_track_ms).max(0) as u64;
        let end_delta_ms = (slice_end_track_ms - self.continuous_since_track_ms).max(0) as u64;
        WindowCaptureStatus::Ready(
            self.continuous_since_instant + Duration::from_millis(start_delta_ms),
            self.continuous_since_instant + Duration::from_millis(end_delta_ms),
        )
    }
}

fn current_unix_ticks_100ns() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| (d.as_nanos() / 100) as i64)
        .unwrap_or(0)
}

fn filetime_to_unix_ticks_100ns(filetime_universal_time: i64) -> i64 {
    filetime_universal_time - WINDOWS_TO_UNIX_EPOCH_TICKS
}

fn read_thumbnail_bytes(
    props: &GlobalSystemMediaTransportControlsSessionMediaProperties,
) -> Option<Vec<u8>> {
    let thumb_ref = props.Thumbnail().ok()?;
    let stream = thumb_ref.OpenReadAsync().ok()?.get().ok()?;
    let size = stream.Size().ok()?;
    if size == 0 || size > MAX_THUMBNAIL_BYTES as u64 {
        return None;
    }
    let len = size as u32;
    let reader = DataReader::CreateDataReader(&stream).ok()?;
    let loaded = reader.LoadAsync(len).ok()?.get().ok()?;
    if loaded == 0 {
        return None;
    }
    let mut buf = vec![0u8; loaded as usize];
    reader.ReadBytes(&mut buf).ok()?;
    Some(buf)
}

#[derive(Debug, Clone)]
pub enum GsmtcEvent {
    TrackChanged {
        generation: u64,
        info: TrackInfo,
    },
    ThumbnailUpdated {
        generation: u64,
        artist: String,
        title: String,
        thumbnail_bytes: Vec<u8>,
    },
}

fn sha256_bytes(bytes: &[u8]) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let out = hasher.finalize();
    let mut arr = [0u8; 32];
    arr.copy_from_slice(&out);
    arr
}

pub fn spawn_gsmtc_watcher(
    clock: Arc<Mutex<InterpolatedClock>>,
    track: Arc<Mutex<TrackInfo>>,
    event_tx: mpsc::Sender<GsmtcEvent>,
) {
    std::thread::Builder::new()
        .name("gsmtc-watcher".to_string())
        .spawn(move || {
            let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };

            let mut last_logged: Option<(String, String, i64, i64, bool)> = None;
            let mut current_track_key: Option<(String, String, u64)> = None;

            let props_changed_flag = Arc::new(AtomicBool::new(false));
            let timeline_changed_flag = Arc::new(AtomicBool::new(false));
            let wake_signal = Arc::new((Mutex::new(()), Condvar::new()));
            let mut registered_session: Option<(
                GlobalSystemMediaTransportControlsSession,
                Option<EventRegistrationToken>,
                Option<EventRegistrationToken>,
            )> = None;
            let mut last_timeline_updated_ft: i64 = 0;
            let mut last_raw_pos_ms: Option<i64> = None;

            let mut track_gen: u64 = 0;
            let mut prev_track_thumb_hash: Option<[u8; 32]> = None;
            let mut prev_track_album = String::new();
            let mut current_track_thumb_hash: Option<[u8; 32]> = None;
            let mut current_track_album = String::new();
            let mut thumb_resolved = false;
            let mut track_started_at = Instant::now();
            let mut retry_step: usize = 0;
            const RETRY_DELAYS_MS: [u64; 3] = [300, 800, 1800];

            let manager = loop {
                match GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                    .and_then(|op| op.get())
                {
                    Ok(mgr) => break mgr,
                    Err(e) => {
                        eprintln!("[gsmtc] failed to acquire session manager: {e}; retrying");
                        std::thread::sleep(Duration::from_secs(2));
                    }
                }
            };

            loop {
                let poll_result: windows::core::Result<()> = (|| {
                    let session = match manager.GetCurrentSession() {
                        Ok(s) => s,
                        Err(_) => {
                            if let Ok(mut c) = clock.lock() {
                                if c.is_playing {
                                    let now = Instant::now();
                                    let pos = c.now_ms(now);
                                    c.apply_gsmtc_update(pos, false, now);
                                }
                            }
                            return Ok(());
                        }
                    };

                    // Re-register GSMTC event handlers when the active session changes.
                    let needs_reg = registered_session
                        .as_ref()
                        .map(|(prev, _, _)| prev != &session)
                        .unwrap_or(true);
                    if needs_reg {
                        if let Some((prev, props_tok, tl_tok)) = registered_session.take() {
                            if let Some(tok) = props_tok {
                                let _ = prev.RemoveMediaPropertiesChanged(tok);
                            }
                            if let Some(tok) = tl_tok {
                                let _ = prev.RemoveTimelinePropertiesChanged(tok);
                            }
                        }
                        last_timeline_updated_ft = 0;
                        last_raw_pos_ms = None;

                        let p_flag = Arc::clone(&props_changed_flag);
                        let p_wake = Arc::clone(&wake_signal);
                        let props_tok = session
                            .MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| {
                                p_flag.store(true, Ordering::Release);
                                p_wake.1.notify_one();
                                Ok(())
                            }))
                            .ok();

                        let t_flag = Arc::clone(&timeline_changed_flag);
                        let t_wake = Arc::clone(&wake_signal);
                        let tl_tok = session
                            .TimelinePropertiesChanged(&TypedEventHandler::new(move |_, _| {
                                t_flag.store(true, Ordering::Release);
                                t_wake.1.notify_one();
                                Ok(())
                            }))
                            .ok();

                        registered_session = Some((session.clone(), props_tok, tl_tok));
                    }

                    let props = session.TryGetMediaPropertiesAsync()?.get()?;
                    let raw_title = props.Title()?.to_string();
                    let raw_artist = props.Artist()?.to_string();
                    let raw_album = props.AlbumTitle()?.to_string();

                    let playback = session.GetPlaybackInfo()?;
                    let status = playback.PlaybackStatus()?;
                    let is_playing =
                        status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing;
                    let status_label = format!("{status:?}");

                    let timeline = session.GetTimelineProperties()?;
                    let raw_pos_ms = timeline.Position()?.Duration / 10_000;
                    let start_ms = timeline.StartTime()?.Duration / 10_000;
                    let end_ms = timeline.EndTime()?.Duration / 10_000;
                    let duration_ms = (end_ms - start_ms).max(0);
                    let last_updated_ft = timeline.LastUpdatedTime()?.UniversalTime;

                    let raw_age_ms = if is_playing && last_updated_ft > 0 {
                        let now_ticks = current_unix_ticks_100ns();
                        let updated_ticks = filetime_to_unix_ticks_100ns(last_updated_ft);
                        (now_ticks - updated_ticks) / 10_000
                    } else {
                        0
                    };
                    let age_ms = raw_age_ms.clamp(0, MAX_SNAPSHOT_AGE_MS);
                    let eff_pos_ms =
                        compute_effective_pos_ms(raw_pos_ms, duration_ms, is_playing, raw_age_ms);

                    let source_app_id = session
                        .SourceAppUserModelId()
                        .map(|s| s.to_string())
                        .unwrap_or_default();

                    let artist = normalize_artist(&raw_artist, &raw_album);
                    let mut info = TrackInfo {
                        title: raw_title.trim().to_string(),
                        artist,
                        album: raw_album.trim().to_string(),
                        duration_ms,
                        source_app_id,
                        thumbnail_bytes: None,
                    };

                    let now = Instant::now();
                    let new_key = info.identity_key();
                    let track_changed = current_track_key.as_ref() != Some(&new_key)
                        && (!info.title.is_empty() || !info.artist.is_empty());

                    let drift_ms = if track_changed {
                        track_gen = track_gen.saturating_add(1);
                        prev_track_thumb_hash = current_track_thumb_hash.take();
                        prev_track_album = std::mem::take(&mut current_track_album);
                        current_track_album = info.album.trim().to_lowercase();
                        track_started_at = now;
                        retry_step = 0;
                        props_changed_flag.store(false, Ordering::Release);
                        timeline_changed_flag.store(false, Ordering::Release);
                        last_timeline_updated_ft = last_updated_ft;
                        last_raw_pos_ms = Some(raw_pos_ms);

                        let same_album = !current_track_album.is_empty()
                            && current_track_album == prev_track_album;
                        match read_thumbnail_bytes(&props) {
                            Some(bytes) => {
                                let hash = sha256_bytes(&bytes);
                                if prev_track_thumb_hash == Some(hash) && !same_album {
                                    eprintln!(
                                        "[gsmtc] gen={track_gen} stale previous-track thumbnail detected; scheduling retries"
                                    );
                                    thumb_resolved = false;
                                } else {
                                    current_track_thumb_hash = Some(hash);
                                    info.thumbnail_bytes = Some(bytes);
                                    thumb_resolved = true;
                                }
                            }
                            None => {
                                thumb_resolved = false;
                            }
                        }

                        current_track_key = Some(new_key);
                        if let Ok(mut t) = track.lock() {
                            *t = TrackInfo {
                                thumbnail_bytes: None,
                                ..info.clone()
                            };
                        }
                        if let Ok(mut c) = clock.lock() {
                            c.reset_for_track(eff_pos_ms, is_playing, now);
                        }
                        let _ = event_tx.send(GsmtcEvent::TrackChanged {
                            generation: track_gen,
                            info: info.clone(),
                        });
                        0
                    } else {
                        if !thumb_resolved && current_track_key.is_some() {
                            let props_fired = props_changed_flag.swap(false, Ordering::AcqRel);
                            let retry_due = retry_step < RETRY_DELAYS_MS.len()
                                && now.duration_since(track_started_at)
                                    >= Duration::from_millis(RETRY_DELAYS_MS[retry_step]);
                            if retry_due || props_fired {
                                if retry_due {
                                    retry_step += 1;
                                }
                                if let Some(bytes) = read_thumbnail_bytes(&props) {
                                    let hash = sha256_bytes(&bytes);
                                    let same_album = !current_track_album.is_empty()
                                        && current_track_album == prev_track_album;
                                    if prev_track_thumb_hash != Some(hash) || same_album {
                                        current_track_thumb_hash = Some(hash);
                                        thumb_resolved = true;
                                        eprintln!(
                                            "[gsmtc] gen={track_gen} thumbnail resolved on retry (step={retry_step} props_fired={props_fired})"
                                        );
                                        let _ = event_tx.send(GsmtcEvent::ThumbnailUpdated {
                                            generation: track_gen,
                                            artist: info.artist.clone(),
                                            title: info.title.clone(),
                                            thumbnail_bytes: bytes,
                                        });
                                    }
                                }
                            }
                        }

                        let tl_event = timeline_changed_flag.swap(false, Ordering::AcqRel);
                        let raw_pos_changed = last_raw_pos_ms != Some(raw_pos_ms);
                        let timeline_fresh = tl_event
                            || raw_pos_changed
                            || (last_updated_ft != 0 && last_updated_ft != last_timeline_updated_ft);
                        last_raw_pos_ms = Some(raw_pos_ms);
                        last_timeline_updated_ft = last_updated_ft;

                        if let Ok(mut c) = clock.lock() {
                            c.apply_gsmtc_update_with_freshness(
                                eff_pos_ms,
                                is_playing,
                                timeline_fresh,
                                now,
                            );
                            c.anchor_drift_ms
                        } else {
                            0
                        }
                    };

                    let sig = (
                        info.title.clone(),
                        status_label.clone(),
                        raw_pos_ms,
                        last_updated_ft,
                        is_playing,
                    );
                    if last_logged.as_ref() != Some(&sig) {
                        eprintln!(
                            "[gsmtc] track=\"{} - {}\" status={} raw_pos_ms={} age_ms={} eff_pos_ms={} drift_ms={}",
                            info.artist, info.title, status_label, raw_pos_ms, age_ms, eff_pos_ms, drift_ms
                        );
                        last_logged = Some(sig);
                    }

                    Ok(())
                })();

                if let Err(e) = poll_result {
                    eprintln!("[gsmtc] poll error: {e}");
                }

                if let Ok(guard) = wake_signal.0.lock() {
                    let _ = wake_signal.1.wait_timeout(guard, Duration::from_millis(100));
                }
            }
        })
        .expect("failed to spawn gsmtc-watcher thread");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_artist_strips_apple_music_album_suffix_and_preserves_hyphens() {
        assert_eq!(
            normalize_artist("Artist Name \u{2014} Sample Album", "Sample Album"),
            "Artist Name"
        );
        assert_eq!(
            normalize_artist("Artist Name \u{2013} Sample Album", "Sample Album"),
            "Artist Name"
        );
        assert_eq!(normalize_artist("Jay-Z", "The Black Album"), "Jay-Z");
        assert_eq!(
            normalize_artist("Jay-Z \u{2014} The Black Album", "The Black Album"),
            "Jay-Z"
        );
        assert_eq!(
            normalize_artist("Solo Artist \u{2014} Different Text", ""),
            "Solo Artist"
        );
        assert_eq!(normalize_artist("Artist Name - Topic", ""), "Artist Name");
        assert_eq!(normalize_artist("Jay-Z - topic", ""), "Jay-Z");
    }

    #[test]
    fn clock_interpolates_and_freezes_instantly_on_pause() {
        let t0 = Instant::now();
        let mut clock = InterpolatedClock::new(t0);
        clock.reset_for_track(1_000, true, t0);

        let t1 = t0 + Duration::from_millis(400);
        assert_eq!(clock.now_ms(t1), 1_400);

        // Pause with small drift (<= 250ms) freezes immediately at local interpolated time.
        clock.apply_gsmtc_update(1_450, false, t1);
        assert!(!clock.is_playing);
        assert_eq!(clock.now_ms(t1), 1_400);
        assert_eq!(clock.now_ms(t1 + Duration::from_secs(5)), 1_400);
    }

    #[test]
    fn clock_blends_small_drift_and_snaps_over_1500ms() {
        let t0 = Instant::now();
        let mut clock = InterpolatedClock::new(t0);
        clock.reset_for_track(10_000, true, t0);

        let t1 = t0 + Duration::from_millis(500);
        // Apple Music quantization jitter: drift = +800ms (<= 1500ms) -> gentle nudge, no continuity reset.
        clock.apply_gsmtc_update(11_300, true, t1);
        assert_eq!(clock.anchor_drift_ms, 800);
        assert_eq!(clock.now_ms(t1), 10_550);
        assert_eq!(clock.continuous_since_track_ms, 10_000);
        assert_eq!(clock.continuous_since_instant, t0);

        // Forward seek: drift = +2000ms (> 1500ms) -> hard snap and continuity reset.
        clock.apply_gsmtc_update(12_550, true, t1);
        assert_eq!(clock.anchor_drift_ms, 2_000);
        assert_eq!(clock.now_ms(t1), 12_550);
        assert_eq!(clock.continuous_since_track_ms, 12_550);
        assert_eq!(clock.continuous_since_instant, t1);

        // Backward seek: drift = -5000ms (> 1500ms) -> hard snap and continuity reset.
        let t2 = t1 + Duration::from_millis(100);
        clock.apply_gsmtc_update(7_650, true, t2);
        assert_eq!(clock.anchor_drift_ms, -5_000);
        assert_eq!(clock.now_ms(t2), 7_650);
        assert_eq!(clock.continuous_since_track_ms, 7_650);
        assert_eq!(clock.continuous_since_instant, t2);
    }

    #[test]
    fn capture_window_detects_ready_pause_and_seek_interruption() {
        let t0 = Instant::now();
        let mut clock = InterpolatedClock::new(t0);
        clock.reset_for_track(0, true, t0);

        // Before window end -> Pending
        assert_eq!(
            clock.capture_window_instants(1_000, 3_000, t0 + Duration::from_millis(2_500)),
            WindowCaptureStatus::Pending
        );

        // Sub-1500ms GSMTC jitter inside window must NOT interrupt alignment.
        clock.apply_gsmtc_update(3_400, true, t0 + Duration::from_millis(2_600));

        // After window end with continuous play -> Ready with exact instants
        assert_eq!(
            clock.capture_window_instants(1_000, 3_000, t0 + Duration::from_millis(3_100)),
            WindowCaptureStatus::Ready(
                t0 + Duration::from_millis(1_000),
                t0 + Duration::from_millis(3_000)
            )
        );

        // Pause inside window and resume -> Interrupted for [1000, 3000]
        let t_pause = t0 + Duration::from_millis(2_000);
        clock.apply_gsmtc_update(2_000, false, t_pause);
        let t_resume = t0 + Duration::from_millis(3_000);
        clock.apply_gsmtc_update(2_000, true, t_resume);
        assert_eq!(
            clock.capture_window_instants(1_000, 3_000, t_resume + Duration::from_millis(1_500)),
            WindowCaptureStatus::Interrupted
        );

        // Seek > 1500ms resets continuity -> Interrupted for window spanning pre-seek
        let t_seek = t_resume + Duration::from_millis(2_000);
        clock.apply_gsmtc_update(10_000, true, t_seek);
        assert_eq!(
            clock.capture_window_instants(8_000, 11_000, t_seek + Duration::from_millis(1_200)),
            WindowCaptureStatus::Interrupted
        );
    }

    #[test]
    fn steady_play_only_nudges_and_snaps_when_timeline_is_fresh() {
        let t0 = Instant::now();
        let mut clock = InterpolatedClock::new(t0);
        clock.reset_for_track(5_000, true, t0);

        let t1 = t0 + Duration::from_millis(200);
        // Stale timestamp with +200ms drift must NOT nudge.
        clock.apply_gsmtc_update_with_freshness(5_400, true, false, t1);
        assert_eq!(clock.now_ms(t1), 5_200);

        // Stale timestamp with large drift (> 1500ms) must NOT snap backward or forward.
        clock.apply_gsmtc_update_with_freshness(2_000, true, false, t1);
        assert_eq!(clock.now_ms(t1), 5_200);
        clock.apply_gsmtc_update_with_freshness(9_000, true, false, t1);
        assert_eq!(clock.now_ms(t1), 5_200);

        // Fresh timestamp with +200ms drift nudges by drift/8 = +25ms.
        clock.apply_gsmtc_update_with_freshness(5_400, true, true, t1);
        assert_eq!(clock.now_ms(t1), 5_225);

        // Fresh timestamp with large seek (> 1500ms) hard-snaps.
        clock.apply_gsmtc_update_with_freshness(9_000, true, true, t1);
        assert_eq!(clock.now_ms(t1), 9_000);
    }

    #[test]
    fn effective_pos_extrapolates_past_sixty_seconds_without_looping() {
        let duration_ms = 240_000;
        assert_eq!(
            compute_effective_pos_ms(0, duration_ms, true, 90_000),
            90_000
        );
        assert_eq!(
            compute_effective_pos_ms(10_000, duration_ms, true, 180_000),
            190_000
        );
        // Clamps to duration_ms when elapsed exceeds track length.
        assert_eq!(
            compute_effective_pos_ms(10_000, duration_ms, true, 300_000),
            duration_ms
        );
        // Ignores snapshot age while paused.
        assert_eq!(
            compute_effective_pos_ms(45_000, duration_ms, false, 90_000),
            45_000
        );

        // Continuous playback past 60s with stale (unchanged) snapshot never snaps back.
        let t0 = Instant::now();
        let mut clock = InterpolatedClock::new(t0);
        clock.reset_for_track(0, true, t0);

        let mut prev_ms = 0;
        for secs in [30_u64, 59, 60, 62, 65, 90, 120] {
            let now = t0 + Duration::from_secs(secs);
            // Simulate a stale snapshot stuck at 60s.
            clock.apply_gsmtc_update_with_freshness(60_000, true, false, now);
            let cur_ms = clock.now_ms(now);
            assert!(cur_ms >= prev_ms, "clock moved backward at {secs}s");
            assert_eq!(cur_ms, (secs * 1_000) as i64);
            prev_ms = cur_ms;
        }
    }

    #[test]
    fn detects_browser_and_youtube_sources() {
        assert!(is_browser_source("Chrome"));
        assert!(is_browser_source("MSEdge"));
        assert!(is_browser_source("308046B0AF4A39CB"));
        assert!(is_browser_source("Mozilla.Firefox"));
        assert!(is_browser_source("BraveSoftware.Brave-Browser"));
        assert!(is_browser_source("YouTube Music PWA"));
        assert!(!is_browser_source("AppleInc.AppleMusicWin_nzyj5cx40ttqa!App"));
        assert!(!is_browser_source("Spotify.exe"));
        assert!(!is_browser_source(""));
    }
}
