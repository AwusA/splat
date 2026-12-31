import { wordTimingWeight } from "../engine/syllableTiming";
import type { AudioBands, SyncFrame, ThemeProfile } from "../types/contracts";

export interface ShowcaseLine {
  id: string;
  text: string;
}

export const SHOWCASE_LINE_MS = 2800;
export const SHOWCASE_SWEEP_MS = 2400;
export const SHOWCASE_BPM = 100;

export const SHOWCASE_THEME: ThemeProfile = {
  bg: "#121010",
  fg: "#f4f1ea",
  accent: "#df6f31",
  accent2: "#1b77b1",
  fontFamily: "grotesque",
  energyPreset: "poster-block",
};

export const SHOWCASE_BLOB_PALETTE: [string, string, string, string, string] = [
  "#df6f31",
  "#1b77b1",
  "#e6c229",
  "#2eb872",
  "#d63248",
];

/**
 * Self-contained showcase script: all 13 new effects first, followed by all
 * 18 original word effects and 3 bonus feature lines (34 lines total).
 * Carefully phrased so no other trigger word shadows the intended effect.
 */
export const SHOWCASE_LINES: readonly ShowcaseLine[] = [
  // 13 new effects
  { id: "metallic-foil", text: "stamped in pure GOLD foil" },
  { id: "crystal-facet", text: "shaped like a clear DIAMOND" },
  { id: "wood-block", text: "printed from a WOOD block" },
  { id: "chalk-dust", text: "drawn with white CHALK marks" },
  { id: "neon-risograph", text: "a bold NEON ink pass" },
  { id: "fabric-stitch", text: "made with fine STITCH lines" },
  { id: "elastic-bounce", text: "make the letters BOUNCE up" },
  { id: "quake-rumble", text: "feel the ground SHAKE beneath" },
  { id: "rewind-tape", text: "hit the REWIND button now" },
  { id: "redact-stamp", text: "keep the SECRET file closed" },
  { id: "bloom-grow", text: "watch the petals BLOOM open" },
  { id: "tangle-scribble", text: "caught inside the CHAOS now" },
  { id: "liquid-wave", text: "feel the OCEAN breeze now" },
  // 18 original effects
  { id: "wet-drip", text: "watch the ink DRIP down" },
  { id: "snap-split", text: "watch the cardstock BREAK clean" },
  { id: "sharp-cut", text: "a clean SLICE straight through" },
  { id: "fade-ghost", text: "let the letters FADE away" },
  { id: "freeze", text: "the whole page FREEZE still" },
  { id: "heat", text: "let the paper BURN down" },
  { id: "spin-dizzy", text: "the room starts to SPIN" },
  { id: "heartbeat", text: "feel the HEARTBEAT in print" },
  { id: "heavy", text: "the metal type feels HEAVY" },
  { id: "electric", text: "a sudden SPARK of ink" },
  { id: "echo", text: "hear the ECHO in hall" },
  { id: "spacing-expand", text: "take it SLOW across line" },
  { id: "spacing-tighten", text: "pull it TIGHT to margin" },
  { id: "float-drift", text: "watch it FLOAT over desk" },
  { id: "loud-lift", text: "make it LOUD in here" },
  { id: "soft-whisper", text: "just a TINY ink mark" },
  { id: "soft-blur", text: "caught inside a BLURRY frame" },
  { id: "warm-glow", text: "a soft GLOW behind type" },
  // 3 bonus feature lines
  { id: "color-words", text: "stamped in CRIMSON, COBALT, and GOLD" },
  { id: "punctuation", text: "\"stay still!\" (softly?) wait..." },
  { id: "nsfw", text: "no damn censor tape stops this" },
];

export interface ShowcaseSample {
  frame: SyncFrame;
  bands: AudioBands;
  theme: ThemeProfile;
  beat: boolean;
}

export interface EffectsShowcase {
  isActive(): boolean;
  start(): void;
  stop(): void;
  sample(dtSec: number): ShowcaseSample;
}

function sampleWordInLine(
  text: string,
  progress: number
): { currentWord: string; wordProgress: number } {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return { currentWord: "", wordProgress: 0 };
  const weights = words.map((w) => wordTimingWeight(w));
  const totalWeight = Math.max(1e-6, weights.reduce((acc, v) => acc + v, 0));
  const pos = Math.max(0, Math.min(1, progress)) * totalWeight;
  let cursor = 0;
  for (let i = 0; i < words.length; i += 1) {
    const end = cursor + weights[i];
    if (pos <= end || i === words.length - 1) {
      const local = Math.max(0, Math.min(1, (pos - cursor) / Math.max(1e-6, weights[i])));
      return { currentWord: words[i], wordProgress: local };
    }
    cursor = end;
  }
  return { currentWord: words[words.length - 1], wordProgress: 1 };
}

function sampleProceduralAudio(timeSec: number, lastBeatIdx: number): { bands: AudioBands; beatIdx: number } {
  const beatsFloat = Math.max(0, (timeSec * SHOWCASE_BPM) / 60);
  const beatIdx = Math.floor(beatsFloat);
  const beatPhase = beatsFloat - beatIdx;
  const barBeat = beatIdx % 4;
  const isBeat = beatIdx > lastBeatIdx;

  const kickAccent = barBeat === 0 ? 1.0 : barBeat === 2 ? 0.88 : 0.68;
  const kick = Math.exp(-beatPhase * 5.0) * kickAccent;
  const sub = 0.22 + 0.12 * Math.sin(beatsFloat * Math.PI * 0.5);
  const bass = Math.min(1, sub * 0.45 + kick * 0.62);

  const midPulse = 0.34 + 0.18 * Math.sin(timeSec * 1.45) + 0.12 * Math.exp(-((beatPhase + 0.5) % 1) * 6.0);
  const mid = Math.max(0.1, Math.min(0.85, midPulse));

  const hatPhase = (beatsFloat * 2) % 1;
  const high = Math.max(0.08, Math.min(0.78, 0.18 + Math.exp(-hatPhase * 7.5) * 0.36));
  const rms = Math.max(0.14, Math.min(0.85, bass * 0.46 + mid * 0.36 + high * 0.18));

  return {
    bands: { bass, mid, high, rms, isBeat },
    beatIdx,
  };
}

export function createEffectsShowcase(): EffectsShowcase {
  const totalMs = SHOWCASE_LINES.length * SHOWCASE_LINE_MS;
  let active = false;
  let elapsedMs = 0;
  let lastBeatIdx = -1;

  return {
    isActive(): boolean {
      return active;
    },
    start(): void {
      active = true;
      elapsedMs = 0;
      lastBeatIdx = -1;
    },
    stop(): void {
      active = false;
      elapsedMs = 0;
      lastBeatIdx = -1;
    },
    sample(dtSec: number): ShowcaseSample {
      elapsedMs = (elapsedMs + Math.max(0, dtSec) * 1000) % totalMs;
      const idx = Math.floor(elapsedMs / SHOWCASE_LINE_MS) % SHOWCASE_LINES.length;
      const nextIdx = (idx + 1) % SHOWCASE_LINES.length;
      const localMs = elapsedMs - idx * SHOWCASE_LINE_MS;
      const lineProgress = Math.max(0, Math.min(1, localMs / SHOWCASE_SWEEP_MS));

      const line = SHOWCASE_LINES[idx];
      const next = SHOWCASE_LINES[nextIdx];
      const { currentWord, wordProgress } = sampleWordInLine(line.text, lineProgress);
      const { bands, beatIdx } = sampleProceduralAudio(elapsedMs / 1000, lastBeatIdx);
      const beat = beatIdx > lastBeatIdx;
      lastBeatIdx = beatIdx;

      const frame: SyncFrame = {
        trackTitle: "Effects Showcase",
        artist: "Splat Lab",
        isPlaying: true,
        timeMs: Math.round(elapsedMs),
        anchorDriftMs: 0,
        offsetMs: 0,
        currentWord,
        currentLine: line.text,
        nextLine: next.text,
        wordProgress,
        lineProgress,
        wordSource: "estimated",
        lyricSource: "local",
        alignerState: "idle",
        alignLatencyMs: 0,
        rms: bands.rms,
      };

      return { frame, bands, theme: SHOWCASE_THEME, beat };
    },
  };
}
