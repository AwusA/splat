use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use windows::core::GUID;
use windows::Win32::Media::Audio::{
    eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator, MMDeviceEnumerator,
    AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK,
    WAVEFORMATEX, WAVEFORMATEXTENSIBLE,
};
use windows::Win32::Media::Multimedia::WAVE_FORMAT_IEEE_FLOAT;
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED,
};
use windows::Win32::System::Threading::{
    GetCurrentThread, SetThreadPriority, THREAD_PRIORITY_HIGHEST,
};

pub const TARGET_SAMPLE_RATE: u32 = 16_000;
pub const RING_BUFFER_SECONDS: usize = 30;
pub const RING_BUFFER_CAPACITY: usize = TARGET_SAMPLE_RATE as usize * RING_BUFFER_SECONDS;

const WAVE_FORMAT_PCM_TAG: u16 = 0x0001;
const WAVE_FORMAT_EXTENSIBLE_TAG: u16 = 0xFFFE;
// Standard Windows KSDATAFORMAT subtype GUIDs (ksmedia.h).
const SUBTYPE_PCM: GUID = GUID::from_u128(0x00000001_0000_0010_8000_00aa00389b71);
const SUBTYPE_IEEE_FLOAT: GUID = GUID::from_u128(0x00000003_0000_0010_8000_00aa00389b71);

pub struct AudioRingBuffer {
    buf: Vec<f32>,
    write_pos: usize,
    pub total_written: u64,
    pub last_capture_instant: Instant,
}

impl AudioRingBuffer {
    pub fn new(capacity: usize) -> Self {
        Self {
            buf: vec![0.0; capacity],
            write_pos: 0,
            total_written: 0,
            last_capture_instant: Instant::now(),
        }
    }

    pub fn push_samples(&mut self, samples: &[f32], captured_at: Instant) {
        let cap = self.buf.len();
        if cap == 0 || samples.is_empty() {
            return;
        }
        for &s in samples {
            self.buf[self.write_pos] = s;
            self.write_pos = (self.write_pos + 1) % cap;
        }
        self.total_written += samples.len() as u64;
        self.last_capture_instant = captured_at;
    }

    #[allow(dead_code)]
    pub fn read_last(&self, count: usize) -> Vec<f32> {
        let cap = self.buf.len();
        let available = (self.total_written as usize).min(cap);
        let n = count.min(available);
        let mut out = Vec::with_capacity(n);
        let start = (self.write_pos + cap - n) % cap;
        for i in 0..n {
            out.push(self.buf[(start + i) % cap]);
        }
        out
    }

    /// Slices PCM covering `[start_instant, end_instant]` mapped relative to
    /// `self.last_capture_instant` (corresponding to `self.total_written`).
    /// Returns `None` if `end_instant <= start_instant` or if `start_instant`
    /// has already been overwritten or lies before the start of captured audio.
    pub fn slice_by_instant(
        &self,
        start_instant: Instant,
        end_instant: Instant,
        sample_rate: u32,
    ) -> Option<Vec<f32>> {
        if end_instant <= start_instant || self.buf.is_empty() || self.total_written == 0 {
            return None;
        }
        let end_age = self.last_capture_instant.checked_duration_since(end_instant)?;
        let start_age = self.last_capture_instant.checked_duration_since(start_instant)?;
        if start_age < end_age {
            return None;
        }

        let sr = sample_rate as f64;
        let start_offset_samples = (start_age.as_secs_f64() * sr).round() as u64;
        let end_offset_samples = (end_age.as_secs_f64() * sr).round() as u64;
        if start_offset_samples <= end_offset_samples {
            return None;
        }

        let cap = self.buf.len() as u64;
        let available = self.total_written.min(cap);
        if start_offset_samples > available {
            return None;
        }

        let count = (start_offset_samples - end_offset_samples) as usize;
        let cap_usize = self.buf.len();
        let start_idx =
            (self.write_pos + cap_usize - (start_offset_samples as usize % cap_usize)) % cap_usize;
        let mut out = Vec::with_capacity(count);
        for i in 0..count {
            out.push(self.buf[(start_idx + i) % cap_usize]);
        }
        Some(out)
    }
}

pub struct LinearResampler {
    ratio: f64,
    pos: f64,
    prev_sample: f32,
    has_prev: bool,
}

impl LinearResampler {
    pub fn new(src_rate: u32, dst_rate: u32) -> Self {
        let ratio = (src_rate.max(1) as f64) / (dst_rate.max(1) as f64);
        Self {
            ratio,
            pos: 0.0,
            prev_sample: 0.0,
            has_prev: false,
        }
    }

    pub fn process(&mut self, input: &[f32], out: &mut Vec<f32>) {
        if input.is_empty() {
            return;
        }
        if !self.has_prev {
            self.prev_sample = input[0];
            self.has_prev = true;
        }

        let len = input.len() as f64;
        while self.pos < len {
            let idx = self.pos.floor() as isize;
            let frac = (self.pos - idx as f64) as f32;
            let s0 = if idx <= 0 {
                self.prev_sample
            } else {
                input[(idx - 1) as usize]
            };
            let s1 = input[(idx.max(0) as usize).min(input.len() - 1)];
            out.push(s0 + (s1 - s0) * frac);
            self.pos += self.ratio;
        }

        self.pos -= len;
        self.prev_sample = input[input.len() - 1];
    }
}

pub fn compute_rms(samples: &[f32]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let sum_sq: f64 = samples.iter().map(|&s| (s as f64) * (s as f64)).sum();
    (sum_sq / samples.len() as f64).sqrt().clamp(0.0, 1.0) as f32
}

#[derive(Debug, Clone, Copy)]
enum SampleEncoding {
    Float32,
    Pcm16,
    Pcm24,
    Pcm32,
}

unsafe fn detect_encoding(mix_fmt: *const WAVEFORMATEX) -> Option<(u32, u16, u16, SampleEncoding)> {
    let fmt = &*mix_fmt;
    let sample_rate = fmt.nSamplesPerSec;
    let channels = fmt.nChannels;
    let bits = fmt.wBitsPerSample;
    let tag = fmt.wFormatTag;

    let encoding = if tag == WAVE_FORMAT_IEEE_FLOAT as u16 && bits == 32 {
        SampleEncoding::Float32
    } else if tag == WAVE_FORMAT_PCM_TAG {
        match bits {
            16 => SampleEncoding::Pcm16,
            24 => SampleEncoding::Pcm24,
            32 => SampleEncoding::Pcm32,
            _ => return None,
        }
    } else if tag == WAVE_FORMAT_EXTENSIBLE_TAG {
        let ext = &*(mix_fmt as *const WAVEFORMATEXTENSIBLE);
        let sub: GUID = ext.SubFormat;
        if sub == SUBTYPE_IEEE_FLOAT && bits == 32 {
            SampleEncoding::Float32
        } else if sub == SUBTYPE_PCM {
            match bits {
                16 => SampleEncoding::Pcm16,
                24 => SampleEncoding::Pcm24,
                32 => SampleEncoding::Pcm32,
                _ => return None,
            }
        } else {
            return None;
        }
    } else {
        return None;
    };

    Some((sample_rate, channels, bits, encoding))
}

unsafe fn decode_mono(
    data: *const u8,
    frames: usize,
    channels: usize,
    encoding: SampleEncoding,
    is_silent: bool,
    mono_out: &mut Vec<f32>,
) {
    mono_out.clear();
    mono_out.reserve(frames);
    if is_silent || channels == 0 {
        mono_out.resize(frames, 0.0);
        return;
    }

    let inv_ch = 1.0 / (channels as f32);
    match encoding {
        SampleEncoding::Float32 => {
            let samples = std::slice::from_raw_parts(data as *const f32, frames * channels);
            for frame in samples.chunks_exact(channels) {
                let sum: f32 = frame.iter().copied().sum();
                mono_out.push((sum * inv_ch).clamp(-1.0, 1.0));
            }
        }
        SampleEncoding::Pcm16 => {
            let samples = std::slice::from_raw_parts(data as *const i16, frames * channels);
            for frame in samples.chunks_exact(channels) {
                let sum: f32 = frame.iter().map(|&s| s as f32 / 32_768.0).sum();
                mono_out.push((sum * inv_ch).clamp(-1.0, 1.0));
            }
        }
        SampleEncoding::Pcm24 => {
            let frame_bytes = channels * 3;
            let bytes = std::slice::from_raw_parts(data, frames * frame_bytes);
            for frame in bytes.chunks_exact(frame_bytes) {
                let mut sum = 0.0f32;
                for ch in frame.chunks_exact(3) {
                    let raw = (ch[0] as i32) | ((ch[1] as i32) << 8) | ((ch[2] as i32) << 16);
                    let signed = if raw & 0x0080_0000 != 0 {
                        raw | !0x00FF_FFFF
                    } else {
                        raw
                    };
                    sum += signed as f32 / 8_388_608.0;
                }
                mono_out.push((sum * inv_ch).clamp(-1.0, 1.0));
            }
        }
        SampleEncoding::Pcm32 => {
            let samples = std::slice::from_raw_parts(data as *const i32, frames * channels);
            for frame in samples.chunks_exact(channels) {
                let sum: f32 = frame.iter().map(|&s| s as f32 / 2_147_483_648.0).sum();
                mono_out.push((sum * inv_ch).clamp(-1.0, 1.0));
            }
        }
    }
}

unsafe fn run_loopback_session(
    ring: &Arc<Mutex<AudioRingBuffer>>,
    rms_bits: &Arc<AtomicU32>,
) -> windows::core::Result<()> {
    let enumerator: IMMDeviceEnumerator =
        CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
    let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?;
    let audio_client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;

    let mix_fmt = audio_client.GetMixFormat()?;
    let format_info = detect_encoding(mix_fmt);
    let Some((src_rate, channels, bits, encoding)) = format_info else {
        CoTaskMemFree(Some(mix_fmt as *const _));
        eprintln!("[audio] unsupported WASAPI mix format");
        return Ok(());
    };

    eprintln!(
        "[audio] WASAPI loopback initialized: {} Hz, {} ch, {}-bit ({:?})",
        src_rate, channels, bits, encoding
    );

    // 100 ms buffer duration in 100-ns units
    let buffer_duration_hns = 1_000_000i64;
    let init_res = audio_client.Initialize(
        AUDCLNT_SHAREMODE_SHARED,
        AUDCLNT_STREAMFLAGS_LOOPBACK,
        buffer_duration_hns,
        0,
        mix_fmt,
        None,
    );
    CoTaskMemFree(Some(mix_fmt as *const _));
    init_res?;

    let capture_client: IAudioCaptureClient = audio_client.GetService()?;
    audio_client.Start()?;

    let mut resampler = LinearResampler::new(src_rate, TARGET_SAMPLE_RATE);
    let mut mono_buf: Vec<f32> = Vec::with_capacity(4096);
    let mut resampled_buf: Vec<f32> = Vec::with_capacity(2048);
    let mut last_packet_at = Instant::now();
    let mut zero_buf: Vec<f32> = Vec::new();

    loop {
        let mut packet_len = capture_client.GetNextPacketSize()?;
        let mut got_packet = false;

        while packet_len > 0 {
            got_packet = true;
            let mut data_ptr = std::ptr::null_mut();
            let mut num_frames = 0u32;
            let mut flags = 0u32;

            capture_client.GetBuffer(&mut data_ptr, &mut num_frames, &mut flags, None, None)?;
            let is_silent = (flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32)) != 0;

            decode_mono(
                data_ptr,
                num_frames as usize,
                channels as usize,
                encoding,
                is_silent,
                &mut mono_buf,
            );
            capture_client.ReleaseBuffer(num_frames)?;

            resampled_buf.clear();
            resampler.process(&mono_buf, &mut resampled_buf);

            if !resampled_buf.is_empty() {
                let rms = compute_rms(&resampled_buf);
                rms_bits.store(rms.to_bits(), Ordering::Release);

                let now = Instant::now();
                if let Ok(mut guard) = ring.lock() {
                    guard.push_samples(&resampled_buf, now);
                }
                last_packet_at = now;
            }

            packet_len = capture_client.GetNextPacketSize()?;
        }

        if !got_packet {
            let now = Instant::now();
            let gap = now.saturating_duration_since(last_packet_at);
            if gap > Duration::from_millis(20) {
                let gap_samples =
                    ((gap.as_secs_f64() * TARGET_SAMPLE_RATE as f64).round() as usize)
                        .min(RING_BUFFER_CAPACITY);
                if gap_samples > 0 {
                    zero_buf.resize(gap_samples, 0.0);
                    if let Ok(mut guard) = ring.lock() {
                        guard.push_samples(&zero_buf, now);
                    }
                    rms_bits.store(0.0f32.to_bits(), Ordering::Release);
                    last_packet_at = now;
                }
            }
            std::thread::sleep(Duration::from_millis(10));
        }
    }
}

pub fn spawn_wasapi_loopback(ring: Arc<Mutex<AudioRingBuffer>>, rms_bits: Arc<AtomicU32>) {
    std::thread::Builder::new()
        .name("wasapi-loopback".to_string())
        .spawn(move || unsafe {
            let _ = SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_HIGHEST);
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);

            loop {
                if let Err(e) = run_loopback_session(&ring, &rms_bits) {
                    eprintln!("[audio] WASAPI loopback error: {e}; retrying in 2s");
                    rms_bits.store(0.0f32.to_bits(), Ordering::Release);
                }
                std::thread::sleep(Duration::from_secs(2));
            }
        })
        .expect("failed to spawn wasapi-loopback thread");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ring_buffer_wraps_and_reads_latest_samples() {
        let mut ring = AudioRingBuffer::new(4);
        let now = Instant::now();
        ring.push_samples(&[1.0, 2.0, 3.0], now);
        assert_eq!(ring.read_last(10), vec![1.0, 2.0, 3.0]);

        ring.push_samples(&[4.0, 5.0, 6.0], now);
        assert_eq!(ring.total_written, 6);
        assert_eq!(ring.read_last(4), vec![3.0, 4.0, 5.0, 6.0]);
        assert_eq!(ring.read_last(2), vec![5.0, 6.0]);
    }

    #[test]
    fn linear_resampler_downsamples_48k_to_16k() {
        let mut resampler = LinearResampler::new(48_000, 16_000);
        let input = vec![0.5f32; 480];
        let mut out = Vec::new();
        resampler.process(&input, &mut out);
        assert_eq!(out.len(), 160);
        assert!(out.iter().all(|&s| (s - 0.5).abs() < 1e-4));
    }

    #[test]
    fn compute_rms_handles_empty_silence_and_dc() {
        assert_eq!(compute_rms(&[]), 0.0);
        assert_eq!(compute_rms(&[0.0, 0.0, 0.0]), 0.0);
        assert!((compute_rms(&[0.5, -0.5, 0.5, -0.5]) - 0.5).abs() < 1e-5);
    }

    #[test]
    fn slice_by_instant_handles_normal_wraparound_and_oob() {
        let t0 = Instant::now();
        // 10 samples at 10 Hz = 1000 ms capacity
        let mut ring = AudioRingBuffer::new(10);
        let s1: Vec<f32> = (0..8).map(|i| i as f32).collect();
        ring.push_samples(&s1, t0 + Duration::from_millis(800));

        // [200ms, 600ms] => indices 2..6
        let mid = ring
            .slice_by_instant(
                t0 + Duration::from_millis(200),
                t0 + Duration::from_millis(600),
                10,
            )
            .expect("mid slice should exist");
        assert_eq!(mid, vec![2.0, 3.0, 4.0, 5.0]);

        // Wrap around: push 6 more samples (total 14, last 10 are 4..14) at t0+1400ms
        let s2: Vec<f32> = (8..14).map(|i| i as f32).collect();
        ring.push_samples(&s2, t0 + Duration::from_millis(1400));

        // [800ms, 1200ms] => values 8, 9, 10, 11
        let wrapped = ring
            .slice_by_instant(
                t0 + Duration::from_millis(800),
                t0 + Duration::from_millis(1200),
                10,
            )
            .expect("wrapped slice should exist");
        assert_eq!(wrapped, vec![8.0, 9.0, 10.0, 11.0]);

        // Overwritten region [100ms, 500ms] => None
        assert!(ring
            .slice_by_instant(
                t0 + Duration::from_millis(100),
                t0 + Duration::from_millis(500),
                10,
            )
            .is_none());

        // End after last_capture_instant => None
        assert!(ring
            .slice_by_instant(
                t0 + Duration::from_millis(900),
                t0 + Duration::from_millis(1600),
                10,
            )
            .is_none());
    }
}
