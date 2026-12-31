use std::collections::HashSet;
use std::io::{BufRead, BufReader, Write};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use serde::{Deserialize, Serialize};

use crate::audio::{AudioRingBuffer, TARGET_SAMPLE_RATE};
use crate::clock::{InterpolatedClock, WindowCaptureStatus};
use crate::lyrics::{are_word_timings_sane, WordTiming};
use crate::models::{AlignerState, LyricSource, WordSource};
use crate::LyricState;

/// Single tunable confidence threshold for accepting aligned lines.
pub const DEFAULT_CONFIDENCE_THRESHOLD: f32 = 0.15;
pub const ALIGN_WINDOW_PAD_MS: i64 = 300;
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
pub struct AlignWindowRequest {
    pub id: u64,
    #[serde(rename = "type")]
    pub req_type: &'static str,
    pub sample_rate: u32,
    pub window_start_ms: i64,
    pub pcm_f32_b64: String,
    pub line_text: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AlignedWordDto {
    pub word: String,
    pub start_ms: i64,
    pub end_ms: i64,
    pub confidence: f32,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AlignWindowResponse {
    #[allow(dead_code)]
    pub id: Option<u64>,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub latency_ms: i64,
    #[serde(default)]
    pub words: Vec<AlignedWordDto>,
    #[serde(default)]
    pub message: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct SidecarStartupEvent {
    #[serde(rename = "type")]
    event_type: String,
    #[serde(default)]
    device: String,
    #[serde(default)]
    message: Option<String>,
}

fn state_to_u8(state: AlignerState) -> u8 {
    match state {
        AlignerState::Idle => 0,
        AlignerState::Warming => 1,
        AlignerState::Ready => 2,
        AlignerState::Aligning => 3,
        AlignerState::Error => 4,
    }
}

fn u8_to_state(v: u8) -> AlignerState {
    match v {
        1 => AlignerState::Warming,
        2 => AlignerState::Ready,
        3 => AlignerState::Aligning,
        4 => AlignerState::Error,
        _ => AlignerState::Idle,
    }
}

#[derive(Clone)]
pub struct AlignerSharedState {
    state: Arc<AtomicU8>,
    latency_ms: Arc<AtomicI64>,
}

impl AlignerSharedState {
    pub fn new() -> Self {
        Self {
            state: Arc::new(AtomicU8::new(state_to_u8(AlignerState::Idle))),
            latency_ms: Arc::new(AtomicI64::new(0)),
        }
    }

    pub fn set_state(&self, state: AlignerState) {
        self.state.store(state_to_u8(state), Ordering::Release);
    }

    pub fn state(&self) -> AlignerState {
        u8_to_state(self.state.load(Ordering::Acquire))
    }

    pub fn set_latency_ms(&self, latency_ms: i64) {
        self.latency_ms.store(latency_ms.max(0), Ordering::Release);
    }

    pub fn latency_ms(&self) -> i64 {
        self.latency_ms.load(Ordering::Acquire)
    }
}

pub struct AlignerHandle {
    shutdown_flag: Arc<AtomicBool>,
    child_stdin: Arc<Mutex<Option<ChildStdin>>>,
    child: Arc<Mutex<Option<Child>>>,
}

impl AlignerHandle {
    pub fn shutdown(&self) {
        self.shutdown_flag.store(true, Ordering::Release);
        if let Ok(mut stdin_guard) = self.child_stdin.lock() {
            if let Some(mut stdin) = stdin_guard.take() {
                let _ = writeln!(stdin, r#"{{"id":0,"type":"shutdown"}}"#);
                let _ = stdin.flush();
            }
        }
        if let Ok(mut child_guard) = self.child.lock() {
            if let Some(mut child) = child_guard.take() {
                // Give the sidecar a brief chance to exit cleanly before terminating.
                for _ in 0..10 {
                    if let Ok(Some(_)) = child.try_wait() {
                        return;
                    }
                    std::thread::sleep(Duration::from_millis(50));
                }
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

impl Drop for AlignerHandle {
    fn drop(&mut self) {
        self.shutdown();
    }
}

pub fn encode_pcm_f32_b64(samples: &[f32]) -> String {
    let mut bytes = Vec::with_capacity(samples.len() * 4);
    for &s in samples {
        bytes.extend_from_slice(&s.to_le_bytes());
    }
    BASE64_STANDARD.encode(&bytes)
}

pub fn response_confidence_stats(resp: &AlignWindowResponse) -> (usize, f32, f32) {
    if resp.words.is_empty() {
        return (0, 0.0, 0.0);
    }
    let sum: f32 = resp.words.iter().map(|w| w.confidence).sum();
    let min = resp
        .words
        .iter()
        .map(|w| w.confidence)
        .fold(f32::INFINITY, f32::min);
    (resp.words.len(), sum / resp.words.len() as f32, min)
}

pub fn accept_alignment_response(
    resp: &AlignWindowResponse,
    threshold: f32,
) -> Option<Vec<WordTiming>> {
    if resp.status != "ok" || resp.words.is_empty() {
        return None;
    }
    let (_, mean_conf, _) = response_confidence_stats(resp);
    if mean_conf < threshold {
        return None;
    }
    let mut words = Vec::with_capacity(resp.words.len());
    let mut prev_end = i64::MIN;
    for w in &resp.words {
        let start_ms = w.start_ms.max(0).max(prev_end);
        let end_ms = w.end_ms.max(start_ms + 1);
        prev_end = end_ms;
        words.push(WordTiming {
            text: w.word.clone(),
            start_ms,
            end_ms,
        });
    }
    let line_start = words.first()?.start_ms;
    let line_end = words.last()?.end_ms;
    if !are_word_timings_sane(&words, line_start, line_end) {
        return None;
    }
    Some(words)
}

fn find_aligner_paths() -> Option<(PathBuf, PathBuf)> {
    let check_root = |root: PathBuf| -> Option<(PathBuf, PathBuf)> {
        let py = root.join("aligner").join(".venv").join("Scripts").join("python.exe");
        let server = root.join("aligner").join("server.py");
        if py.exists() && server.exists() {
            Some((py, server))
        } else {
            None
        }
    };

    for candidate in [PathBuf::from("."), PathBuf::from("..")] {
        if let Some(found) = check_root(candidate) {
            return Some(found);
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        let mut dir = exe.parent();
        for _ in 0..6 {
            if let Some(d) = dir {
                if let Some(found) = check_root(d.to_path_buf()) {
                    return Some(found);
                }
                dir = d.parent();
            }
        }
    }

    None
}

fn send_and_read(
    child_stdin: &Arc<Mutex<Option<ChildStdin>>>,
    reader: &mut BufReader<ChildStdout>,
    req: &AlignWindowRequest,
) -> Option<AlignWindowResponse> {
    let json = serde_json::to_string(req).ok()?;
    {
        let mut guard = child_stdin.lock().ok()?;
        let stdin = guard.as_mut()?;
        writeln!(stdin, "{json}").ok()?;
        stdin.flush().ok()?;
    }

    let mut line = String::new();
    let n = reader.read_line(&mut line).ok()?;
    if n == 0 {
        return None;
    }
    serde_json::from_str::<AlignWindowResponse>(line.trim()).ok()
}

pub fn spawn_aligner_worker(
    shared: AlignerSharedState,
    clock: Arc<Mutex<InterpolatedClock>>,
    ring: Arc<Mutex<AudioRingBuffer>>,
    lyrics: Arc<Mutex<LyricState>>,
) -> AlignerHandle {
    let shutdown_flag = Arc::new(AtomicBool::new(false));
    let child_stdin: Arc<Mutex<Option<ChildStdin>>> = Arc::new(Mutex::new(None));
    let child_arc: Arc<Mutex<Option<Child>>> = Arc::new(Mutex::new(None));

    let handle = AlignerHandle {
        shutdown_flag: Arc::clone(&shutdown_flag),
        child_stdin: Arc::clone(&child_stdin),
        child: Arc::clone(&child_arc),
    };

    std::thread::Builder::new()
        .name("aligner-bridge".to_string())
        .spawn(move || {
            let Some((python_exe, server_py)) = find_aligner_paths() else {
                eprintln!("[aligner_bridge] sidecar venv/server.py not found; staying disabled");
                shared.set_state(AlignerState::Error);
                return;
            };

            shared.set_state(AlignerState::Warming);
            eprintln!(
                "[aligner_bridge] launching {} {}",
                python_exe.display(),
                server_py.display()
            );

            let mut child = match Command::new(&python_exe)
                .arg(&server_py)
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::inherit())
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
            {
                Ok(c) => c,
                Err(e) => {
                    eprintln!("[aligner_bridge] failed to spawn sidecar: {e}");
                    shared.set_state(AlignerState::Error);
                    return;
                }
            };

            let stdin = child.stdin.take();
            let Some(stdout) = child.stdout.take() else {
                eprintln!("[aligner_bridge] missing sidecar stdout pipe");
                let _ = child.kill();
                shared.set_state(AlignerState::Error);
                return;
            };

            if let Ok(mut guard) = child_stdin.lock() {
                *guard = stdin;
            }
            if let Ok(mut guard) = child_arc.lock() {
                *guard = Some(child);
            }

            let mut reader = BufReader::new(stdout);
            let mut startup_line = String::new();
            match reader.read_line(&mut startup_line) {
                Ok(n) if n > 0 => {
                    match serde_json::from_str::<SidecarStartupEvent>(startup_line.trim()) {
                        Ok(ev) if ev.event_type == "ready" => {
                            eprintln!("[aligner_bridge] sidecar ready on device={}", ev.device);
                            shared.set_state(AlignerState::Ready);
                        }
                        Ok(ev) => {
                            eprintln!(
                                "[aligner_bridge] sidecar startup error: {}",
                                ev.message.unwrap_or_default()
                            );
                            shared.set_state(AlignerState::Error);
                            return;
                        }
                        Err(e) => {
                            eprintln!(
                                "[aligner_bridge] invalid startup line '{startup_line}': {e}"
                            );
                            shared.set_state(AlignerState::Error);
                            return;
                        }
                    }
                }
                _ => {
                    eprintln!("[aligner_bridge] sidecar exited before ready handshake");
                    shared.set_state(AlignerState::Error);
                    return;
                }
            }

            let mut active_key: Option<String> = None;
            let mut attempted_lines: HashSet<usize> = HashSet::new();
            let mut next_req_id: u64 = 1;

            while !shutdown_flag.load(Ordering::Acquire) {
                let candidate = {
                    let Ok(l) = lyrics.lock() else {
                        std::thread::sleep(Duration::from_millis(100));
                        continue;
                    };

                    if l.source == LyricSource::Local || l.source == LyricSource::None {
                        None
                    } else {
                        if active_key != l.active_cache_key {
                            active_key = l.active_cache_key.clone();
                            attempted_lines.clear();
                        }
                        let offset_ms = l.offset_ms;
                        let key_snapshot = l.active_cache_key.clone();

                        l.lyrics.lines.iter().enumerate().find_map(|(idx, line)| {
                            if attempted_lines.contains(&idx)
                                || line.word_source != WordSource::Estimated
                                || line.text.is_empty()
                            {
                                return None;
                            }
                            Some((
                                idx,
                                line.start_ms,
                                line.end_ms,
                                line.text.clone(),
                                offset_ms,
                                key_snapshot.clone(),
                            ))
                        })
                    }
                };

                let Some((line_idx, line_start_ms, line_end_ms, line_text, offset_ms, key_snap)) =
                    candidate
                else {
                    std::thread::sleep(Duration::from_millis(100));
                    continue;
                };

                // Map lyric timeline into playback clock time (lookup uses time_ms + offset_ms).
                let slice_start_track_ms = (line_start_ms - offset_ms - ALIGN_WINDOW_PAD_MS).max(0);
                let slice_end_track_ms =
                    (line_end_ms - offset_ms + ALIGN_WINDOW_PAD_MS).max(slice_start_track_ms + 200);
                let window_start_ms = slice_start_track_ms + offset_ms;

                let now = Instant::now();
                let status = match clock.lock() {
                    Ok(c) => c.capture_window_instants(
                        slice_start_track_ms,
                        slice_end_track_ms,
                        now,
                    ),
                    Err(_) => WindowCaptureStatus::Pending,
                };

                match status {
                    WindowCaptureStatus::Pending => {
                        std::thread::sleep(Duration::from_millis(100));
                    }
                    WindowCaptureStatus::Interrupted => {
                        attempted_lines.insert(line_idx);
                        eprintln!(
                            "[aligner_bridge] skipping line {line_idx} (interrupted by pause/seek)"
                        );
                    }
                    WindowCaptureStatus::Ready(start_inst, end_inst) => {
                        attempted_lines.insert(line_idx);

                        let pcm_opt = ring
                            .lock()
                            .ok()
                            .and_then(|r| r.slice_by_instant(start_inst, end_inst, TARGET_SAMPLE_RATE));

                        let Some(pcm) = pcm_opt else {
                            eprintln!(
                                "[aligner_bridge] skipping line {line_idx} (audio slice unavailable)"
                            );
                            continue;
                        };

                        let req = AlignWindowRequest {
                            id: next_req_id,
                            req_type: "align_window",
                            sample_rate: TARGET_SAMPLE_RATE,
                            window_start_ms,
                            pcm_f32_b64: encode_pcm_f32_b64(&pcm),
                            line_text: line_text.clone(),
                        };
                        next_req_id += 1;

                        shared.set_state(AlignerState::Aligning);
                        let resp_opt = send_and_read(&child_stdin, &mut reader, &req);

                        if shutdown_flag.load(Ordering::Acquire) {
                            break;
                        }

                        let Some(resp) = resp_opt else {
                            eprintln!("[aligner_bridge] sidecar pipe closed unexpectedly");
                            shared.set_state(AlignerState::Error);
                            return;
                        };

                        shared.set_latency_ms(resp.latency_ms);
                        shared.set_state(AlignerState::Ready);

                        let (word_count, mean_conf, min_conf) = response_confidence_stats(&resp);
                        if let Some(words) =
                            accept_alignment_response(&resp, DEFAULT_CONFIDENCE_THRESHOLD)
                        {
                            if let Ok(mut l) = lyrics.lock() {
                                if l.active_cache_key == key_snap {
                                    if let Some(line) = l.lyrics.lines.get_mut(line_idx) {
                                        if line.text == line_text {
                                            eprintln!(
                                                "[aligner_bridge] accepted line {line_idx} (words={word_count}, mean_conf={mean_conf:.3}, min_conf={min_conf:.3}, latency_ms={})",
                                                resp.latency_ms
                                            );
                                            line.apply_aligned_words(words);
                                            l.dirty_cache = true;
                                        }
                                    }
                                }
                            }
                        } else {
                            let msg_suffix = resp
                                .message
                                .as_deref()
                                .filter(|m| !m.is_empty())
                                .map(|m| format!(", msg={m}"))
                                .unwrap_or_default();
                            eprintln!(
                                "[aligner_bridge] kept line {line_idx} as estimated (status={}, words={word_count}, mean_conf={mean_conf:.3}, min_conf={min_conf:.3}, threshold={DEFAULT_CONFIDENCE_THRESHOLD:.2}, latency_ms={}{msg_suffix})",
                                resp.status,
                                resp.latency_ms
                            );
                        }
                    }
                }
            }
        })
        .expect("failed to spawn aligner-bridge thread");

    handle
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn request_serializes_matching_spec_section_3_4() {
        let req = AlignWindowRequest {
            id: 42,
            req_type: "align_window",
            sample_rate: 16_000,
            window_start_ms: 14_800,
            pcm_f32_b64: encode_pcm_f32_b64(&[0.0, 0.5, -0.5]),
            line_text: "Fingers in the blackbird pie".to_string(),
        };
        let v = serde_json::to_value(&req).unwrap();
        assert_eq!(v["id"], 42);
        assert_eq!(v["type"], "align_window");
        assert_eq!(v["sample_rate"], 16_000);
        assert_eq!(v["window_start_ms"], 14_800);
        assert_eq!(v["line_text"], "Fingers in the blackbird pie");

        let decoded = BASE64_STANDARD
            .decode(v["pcm_f32_b64"].as_str().unwrap())
            .unwrap();
        assert_eq!(decoded.len(), 12);
        assert_eq!(f32::from_le_bytes(decoded[4..8].try_into().unwrap()), 0.5);
    }

    #[test]
    fn confidence_threshold_accepts_above_and_rejects_below_015() {
        let good = AlignWindowResponse {
            id: Some(1),
            status: "ok".to_string(),
            latency_ms: 28,
            words: vec![
                AlignedWordDto {
                    word: "Hello".to_string(),
                    start_ms: 1000,
                    end_ms: 1400,
                    confidence: 0.24,
                },
                AlignedWordDto {
                    word: "world".to_string(),
                    start_ms: 1400,
                    end_ms: 1800,
                    confidence: 0.16,
                },
            ],
            message: None,
        };
        let (count, mean, min) = response_confidence_stats(&good);
        assert_eq!(count, 2);
        assert!((mean - 0.20).abs() < 1e-4);
        assert!((min - 0.16).abs() < 1e-4);
        let accepted = accept_alignment_response(&good, DEFAULT_CONFIDENCE_THRESHOLD)
            .expect("should accept above 0.15");
        assert_eq!(accepted.len(), 2);
        assert_eq!(accepted[0].start_ms, 1000);

        let low = AlignWindowResponse {
            id: Some(2),
            status: "ok".to_string(),
            latency_ms: 28,
            words: vec![AlignedWordDto {
                word: "Hello".to_string(),
                start_ms: 1000,
                end_ms: 1400,
                confidence: 0.10,
            }],
            message: None,
        };
        assert!(accept_alignment_response(&low, DEFAULT_CONFIDENCE_THRESHOLD).is_none());
    }
}
