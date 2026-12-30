import type { AudioBands } from "../types/contracts";

// ==================== ROLLING AUTO-GAIN NORMALIZATION (AGC) ====================
export const PEAK_ATTACK_TAU_SEC = 0.06;
export const PEAK_DECAY_TAU_SEC = 9.0;
export const SILENCE_DECAY_TAU_SEC = 0.12;

// Soft noise gate ramps from floor -> floor * 2.4 so silence drops smoothly to 0%
export const NOISE_FLOOR_BASS = 0.012;
export const NOISE_FLOOR_MID = 0.006;
export const NOISE_FLOOR_HIGH = 0.0025;
export const NOISE_FLOOR_RMS = 0.0012;

// Minimum peak ceilings prevent quiet background hiss from blowing up to 100%
export const MIN_PEAK_BASS = 0.08;
export const MIN_PEAK_MID = 0.045;
export const MIN_PEAK_HIGH = 0.016;
export const MIN_PEAK_RMS = 0.008;

// Perceptual power curves & headroom caps (loud kicks/peaks hit ~75–92%)
export const EXP_BASS = 0.92;
export const EXP_MID = 0.78;
export const EXP_HIGH = 0.72;
export const EXP_RMS = 0.82;

export const HEADROOM_BASS = 0.90;
export const HEADROOM_MID = 0.88;
export const HEADROOM_HIGH = 0.86;
export const HEADROOM_RMS = 0.88;

export const DEFAULT_AUDIO_SENSITIVITY = 0.8;

// Quiet-source beat fallback on normalized bass when raw WASAPI misses Rust's 0.04 floor
export const BEAT_AVG_TAU_SEC = 0.45;
export const BEAT_COOLDOWN_SEC = 0.16;
export const BEAT_NORM_MIN = 0.42;
export const BEAT_NORM_MULT = 1.38;
export const BEAT_NORM_ADD = 0.06;

export interface AudioAgcResult {
  bands: AudioBands;
  beat: boolean;
}

export interface AudioAgc {
  reset(): void;
  setSensitivity(value: number): void;
  getSensitivity(): number;
  update(
    dtSec: number,
    rawBands: AudioBands,
    rawFrameRms: number,
    rawBeat: boolean,
    isPlaying: boolean
  ): AudioAgcResult;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function softGate(value: number, floor: number): number {
  if (value <= floor) return 0;
  const hi = floor * 2.4;
  if (value >= hi) return value;
  const u = (value - floor) / (hi - floor);
  const s = u * u * (3 - 2 * u);
  return value * s;
}

function updatePeak(currentPeak: number, sample: number, minPeak: number, dt: number): number {
  const target = Math.max(minPeak, sample);
  const tau = target > currentPeak ? PEAK_ATTACK_TAU_SEC : PEAK_DECAY_TAU_SEC;
  const k = 1 - Math.exp(-dt / tau);
  return Math.max(minPeak, currentPeak + (target - currentPeak) * k);
}

function normalizeBand(
  value: number,
  peak: number,
  floor: number,
  exp: number,
  headroom: number
): number {
  const gated = softGate(value, floor);
  if (gated <= 0) return 0;
  const ratio = clamp01(gated / Math.max(1e-5, peak));
  return Math.pow(ratio, exp) * headroom;
}

/**
 * Rolling per-band auto-gain normalization (AGC) with soft noise gating and
 * quiet-source beat fallback so Splat stays expressive at low Windows/app volume.
 */
export function createAudioAgc(): AudioAgc {
  let peakBass = MIN_PEAK_BASS;
  let peakMid = MIN_PEAK_MID;
  let peakHigh = MIN_PEAK_HIGH;
  let peakRms = MIN_PEAK_RMS;

  let outBass = 0;
  let outMid = 0;
  let outHigh = 0;
  let outRms = 0;

  let normBassAvg = 0;
  let beatCooldown = 0;
  let sensitivity = DEFAULT_AUDIO_SENSITIVITY;

  return {
    reset(): void {
      peakBass = MIN_PEAK_BASS;
      peakMid = MIN_PEAK_MID;
      peakHigh = MIN_PEAK_HIGH;
      peakRms = MIN_PEAK_RMS;
      outBass = 0;
      outMid = 0;
      outHigh = 0;
      outRms = 0;
      normBassAvg = 0;
      beatCooldown = 0;
    },
    setSensitivity(value: number): void {
      if (Number.isFinite(value)) {
        sensitivity = Math.max(0.35, Math.min(2.0, value));
      }
    },
    getSensitivity(): number {
      return sensitivity;
    },
    update(dtSec, rawBands, rawFrameRms, rawBeat, isPlaying): AudioAgcResult {
      const dt = Math.max(0.001, Math.min(0.1, dtSec));
      beatCooldown = Math.max(0, beatCooldown - dt);

      const rawBass = clamp01(rawBands.bass);
      const rawMid = clamp01(rawBands.mid);
      const rawHigh = clamp01(rawBands.high);
      const rawRms = clamp01(Math.max(rawBands.rms, rawFrameRms));

      const activeAudio = isPlaying && rawRms >= NOISE_FLOOR_RMS;

      if (!activeAudio) {
        // Gently decay peaks & smoothly drop outputs to 0% during silence/pause
        peakBass = updatePeak(peakBass, 0, MIN_PEAK_BASS, dt);
        peakMid = updatePeak(peakMid, 0, MIN_PEAK_MID, dt);
        peakHigh = updatePeak(peakHigh, 0, MIN_PEAK_HIGH, dt);
        peakRms = updatePeak(peakRms, 0, MIN_PEAK_RMS, dt);

        const decay = Math.exp(-dt / SILENCE_DECAY_TAU_SEC);
        outBass *= decay;
        outMid *= decay;
        outHigh *= decay;
        outRms *= decay;
        normBassAvg *= decay;

        if (outBass < 0.002) outBass = 0;
        if (outMid < 0.002) outMid = 0;
        if (outHigh < 0.002) outHigh = 0;
        if (outRms < 0.002) outRms = 0;

        return {
          bands: {
            bass: outBass,
            mid: outMid,
            high: outHigh,
            rms: outRms,
            isBeat: false,
          },
          beat: false,
        };
      }

      peakBass = updatePeak(peakBass, rawBass, MIN_PEAK_BASS, dt);
      peakMid = updatePeak(peakMid, rawMid, MIN_PEAK_MID, dt);
      peakHigh = updatePeak(peakHigh, rawHigh, MIN_PEAK_HIGH, dt);
      peakRms = updatePeak(peakRms, rawRms, MIN_PEAK_RMS, dt);

      outBass = clamp01(
        normalizeBand(rawBass, peakBass, NOISE_FLOOR_BASS, EXP_BASS, HEADROOM_BASS) * sensitivity
      );
      outMid = clamp01(
        normalizeBand(rawMid, peakMid, NOISE_FLOOR_MID, EXP_MID, HEADROOM_MID) * sensitivity
      );
      outHigh = clamp01(
        normalizeBand(rawHigh, peakHigh, NOISE_FLOOR_HIGH, EXP_HIGH, HEADROOM_HIGH) * sensitivity
      );
      outRms = clamp01(
        normalizeBand(rawRms, peakRms, NOISE_FLOOR_RMS, EXP_RMS, HEADROOM_RMS) * sensitivity
      );

      let fallbackBeat = false;
      const spike =
        outBass > BEAT_NORM_MIN &&
        outBass > normBassAvg * BEAT_NORM_MULT + BEAT_NORM_ADD;
      if (beatCooldown <= 0 && (rawBeat || spike)) {
        beatCooldown = BEAT_COOLDOWN_SEC;
        fallbackBeat = true;
      }
      const avgK = 1 - Math.exp(-dt / BEAT_AVG_TAU_SEC);
      normBassAvg += (outBass - normBassAvg) * avgK;

      return {
        bands: {
          bass: outBass,
          mid: outMid,
          high: outHigh,
          rms: outRms,
          isBeat: fallbackBeat,
        },
        beat: fallbackBeat,
      };
    },
  };
}
