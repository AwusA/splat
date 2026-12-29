import { scoreLineSentiment } from "./sentiment";

export interface MoodAudioInput {
  bass: number;
  mid: number;
  high: number;
  rms: number;
}

export interface MoodSnapshot {
  moodTarget: number;
  moodValence: number;
  reactivityScale: number;
  saturationScale: number;
  lyricScore: number;
  energyScore: number;
  brightnessScore: number;
  beatScore: number;
  pacingScore: number;
}

const LYRIC_WEIGHT = 0.35;
const ENERGY_WEIGHT = 0.25;
const BRIGHTNESS_WEIGHT = 0.15;
const BEAT_WEIGHT = 0.15;
const PACING_WEIGHT = 0.1;

const LYRIC_BUFFER_WEIGHTS: readonly number[] = [1.0, 0.7, 0.45, 0.25, 0.1];
const BEAT_WINDOW_SEC = 5.0;
const MOOD_TIME_CONSTANT_SEC = 1.75;
const GAP_INTERLUDE_MS = 5_500;
const GAP_HOLD_MS = 1_500;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampMood(value: number): number {
  return clamp(value, -1.0, 1.0);
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Unified 5-signal Mood Engine producing a smoothed valence in [-1.0, 1.0]
 * along with bounded reactivity and saturation multipliers.
 */
export class MoodEngine {
  // Most recent line first, capped at 5 entries.
  private lyricHistory: number[] = [];
  private rmsBaseline: number | null = null;
  private beatTimestamps: number[] = [];
  private playTimeSec = 0;

  private lastLinePlayTimeSec: number | null = null;
  private lastLineWordCount = 0;

  private lyricScore = 0;
  private energyScore = 0;
  private brightnessScore = 0;
  private beatScore = 0;
  private pacingScore = 0;

  private moodTarget = 0;
  private moodValence = 0;

  resetForTrack(): void {
    this.lyricHistory = [];
    this.rmsBaseline = null;
    this.beatTimestamps = [];
    this.playTimeSec = 0;
    this.lastLinePlayTimeSec = null;
    this.lastLineWordCount = 0;
    this.lyricScore = 0;
    this.energyScore = 0;
    this.brightnessScore = 0;
    this.beatScore = 0;
    this.pacingScore = 0;
    this.moodTarget = 0;
    // Let moodValence ease naturally toward the new track's mood instead of hard-snapping.
  }

  onNewLine(lineText: string, gapElapsedMs = 0): void {
    const score = scoreLineSentiment(lineText);
    this.lyricHistory.unshift(score);
    if (this.lyricHistory.length > LYRIC_BUFFER_WEIGHTS.length) {
      this.lyricHistory.length = LYRIC_BUFFER_WEIGHTS.length;
    }

    const words = countWords(lineText);
    if (this.lastLinePlayTimeSec !== null && this.lastLineWordCount > 0) {
      const elapsed = clamp(this.playTimeSec - this.lastLinePlayTimeSec, 0.5, 15.0);
      const wps = this.lastLineWordCount / elapsed;
      const wpsScore = clampMood((wps - 2.2) / 1.0); // <=1.2 -> -1.0, ~2.2 -> 0.0, >=3.2 -> +1.0
      // Long preceding pause nudges pacing downward slightly.
      const gapPenalty = gapElapsedMs > GAP_HOLD_MS ? clamp((gapElapsedMs - GAP_HOLD_MS) / 4000, 0, 1) * 0.45 : 0;
      const nextPacing = clampMood(wpsScore - gapPenalty);
      this.pacingScore = clampMood(this.pacingScore * 0.35 + nextPacing * 0.65);
    }

    this.lastLinePlayTimeSec = this.playTimeSec;
    this.lastLineWordCount = words;
  }

  recordBeat(): void {
    const t = this.playTimeSec;
    const prev = this.beatTimestamps[this.beatTimestamps.length - 1];
    if (prev !== undefined && t - prev < 0.08) {
      return;
    }
    this.beatTimestamps.push(t);
  }

  update(
    dtSec: number,
    bands: MoodAudioInput,
    isPlaying: boolean,
    gapElapsedMs: number
  ): MoodSnapshot {
    const dt = clamp(dtSec, 0.001, 0.05);

    if (isPlaying) {
      this.playTimeSec += dt;
    }

    // 1. Rolling Lyric Sentiment (weight 0.35)
    if (gapElapsedMs >= GAP_INTERLUDE_MS && this.lyricHistory.length > 0) {
      const decay = Math.exp(-dt * 0.3);
      for (let i = 0; i < this.lyricHistory.length; i++) {
        this.lyricHistory[i] *= decay;
      }
    }
    if (this.lyricHistory.length > 0) {
      let weightedSum = 0;
      let weightTotal = 0;
      for (let i = 0; i < this.lyricHistory.length; i++) {
        const w = LYRIC_BUFFER_WEIGHTS[i];
        weightedSum += this.lyricHistory[i] * w;
        weightTotal += w;
      }
      this.lyricScore = weightTotal > 0 ? clampMood(weightedSum / weightTotal) : 0;
    } else {
      this.lyricScore = 0;
    }

    // 2. Relative Energy (weight 0.25)
    const rms = clamp(bands.rms, 0, 1);
    if (isPlaying && rms > 0.004) {
      if (this.rmsBaseline === null) {
        this.rmsBaseline = rms;
      } else {
        // Faster calibration during the first ~4s of a track, then slow 25s baseline.
        const tau = this.playTimeSec < 4.0 ? 2.5 : 25.0;
        const alpha = 1 - Math.exp(-dt / tau);
        this.rmsBaseline += (rms - this.rmsBaseline) * alpha;
      }
    }
    if (this.rmsBaseline !== null) {
      const denom = Math.max(this.rmsBaseline * 0.6, 0.05);
      const rawEnergy = clampMood((rms - this.rmsBaseline) / denom);
      this.energyScore += (rawEnergy - this.energyScore) * (1 - Math.exp(-dt / 0.4));
      this.energyScore = clampMood(this.energyScore);
    } else {
      this.energyScore = 0;
    }

    // 3. Spectral Brightness (weight 0.15)
    const totalSpec = bands.bass + bands.mid + bands.high;
    let rawBright = 0;
    if (totalSpec > 0.025) {
      // Neutral midpoint ~ -0.25 for typical full-mix music balances.
      const balance = bands.high * 2.0 - (bands.bass + bands.mid);
      rawBright = clampMood((balance + 0.25) / 0.55);
    }
    this.brightnessScore += (rawBright - this.brightnessScore) * (1 - Math.exp(-dt / 0.45));
    this.brightnessScore = clampMood(this.brightnessScore);

    // 4. Beat / Onset Density (weight 0.15)
    const cutoff = this.playTimeSec - BEAT_WINDOW_SEC;
    while (this.beatTimestamps.length > 0 && this.beatTimestamps[0] < cutoff) {
      this.beatTimestamps.shift();
    }
    if (this.playTimeSec > 0.25) {
      const windowDur = clamp(this.playTimeSec, 2.0, BEAT_WINDOW_SEC);
      const beatsPerSec = this.beatTimestamps.length / windowDur;
      let rawBeat = 0;
      if (beatsPerSec <= 1.6) {
        // <= 0.6 -> -1.0, 1.6 -> 0.0
        rawBeat = clampMood((beatsPerSec - 1.6) / 1.0);
      } else {
        // 1.6 -> 0.0, >= 2.8 -> +1.0
        rawBeat = clampMood((beatsPerSec - 1.6) / 1.2);
      }
      this.beatScore += (rawBeat - this.beatScore) * (1 - Math.exp(-dt / 0.5));
      this.beatScore = clampMood(this.beatScore);
    } else {
      this.beatScore = 0;
    }

    // 5. Lyric Pacing (weight 0.10) — pull gently negative during long gaps
    if (isPlaying && gapElapsedMs > GAP_HOLD_MS) {
      const gapFrac = clamp((gapElapsedMs - GAP_HOLD_MS) / 8000, 0, 1);
      const targetGapPacing = -0.2 - gapFrac * 0.8;
      this.pacingScore += (targetGapPacing - this.pacingScore) * (1 - Math.exp(-dt / 2.2));
      this.pacingScore = clampMood(this.pacingScore);
    }

    this.moodTarget = clampMood(
      this.lyricScore * LYRIC_WEIGHT +
        this.energyScore * ENERGY_WEIGHT +
        this.brightnessScore * BRIGHTNESS_WEIGHT +
        this.beatScore * BEAT_WEIGHT +
        this.pacingScore * PACING_WEIGHT
    );

    // Gentle organic interpolation (~1.75s time constant)
    this.moodValence += (this.moodTarget - this.moodValence) * (1 - Math.exp(-dt / MOOD_TIME_CONSTANT_SEC));
    this.moodValence = clampMood(this.moodValence);

    // Steeper curved saturation response on negative moods, restrained on positive:
    // saturationScale: -1.0 -> 0.18x, -0.60 -> ~0.43x, -0.39 -> ~0.58x, 0.0 -> 1.00x, +1.0 -> 1.25x
    // reactivityScale: -1.0 -> 0.45x, 0.0 -> 1.00x, +1.0 -> 1.45x
    const saturationScale =
      this.moodValence < 0
        ? 1.0 - Math.pow(Math.min(1, -this.moodValence), 0.7) * 0.82
        : 1.0 + this.moodValence * 0.25;
    const reactivityScale =
      this.moodValence < 0
        ? 1.0 + this.moodValence * 0.55
        : 1.0 + this.moodValence * 0.45;

    return {
      moodTarget: this.moodTarget,
      moodValence: this.moodValence,
      reactivityScale,
      saturationScale,
      lyricScore: this.lyricScore,
      energyScore: this.energyScore,
      brightnessScore: this.brightnessScore,
      beatScore: this.beatScore,
      pacingScore: this.pacingScore,
    };
  }
}
