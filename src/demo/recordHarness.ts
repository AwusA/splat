import type { AudioAgc } from "../engine/audioAgc";
import { wordTimingWeight } from "../engine/syllableTiming";
import type { KineticStage } from "../scenes/kineticStage";
import {
  DISPLAY_FONTS,
  loadDisplayFont,
  type DisplayFontId,
} from "../styles/fonts";
import type { PresetId, PresetMode } from "../styles/presets";
import type {
  AudioBands,
  SyncFrame,
  ThemeProfile,
  WordSource,
} from "../types/contracts";

const MAX_LINE_DURATION_MS = 6000;
const MIN_FG_BG_CONTRAST = 7.0;

const DEFAULT_THEME: ThemeProfile = {
  bg: "#0f1016",
  fg: "#f4f1ea",
  accent: "#ff4d6d",
  accent2: "#4cc9f0",
  fontFamily: "grotesque",
  energyPreset: "poster-block",
};

interface WordTiming {
  text: string;
  startMs: number;
  endMs: number;
}

interface LyricLine {
  startMs: number;
  endMs: number;
  text: string;
  words: WordTiming[];
  wordSource: WordSource;
}

interface ParsedLyrics {
  trackTitle: string;
  artist: string;
  lines: LyricLine[];
}

interface LyricLookup {
  currentWord: string;
  currentLine: string;
  nextLine: string;
  wordProgress: number;
  lineProgress: number;
  wordSource: WordSource;
}

export interface PrecomputedAudioBands {
  fps: number;
  frames: AudioBands[];
}

export interface DemoLoadConfig {
  lrcText: string;
  startSec?: number;
  durationSec?: number;
  bpm?: number;
  audioBands?: PrecomputedAudioBands | null;
  artDataUrl?: string | null;
  theme?: Partial<ThemeProfile> | null;
  preset?: string | null;
  font?: string | null;
  zoom?: boolean;
}

export interface DemoLoadResult {
  startMs: number;
  endMs: number;
  durationSec: number;
  lineCount: number;
  trackTitle: string;
  artist: string;
  theme: ThemeProfile;
  fontLabel: string;
  presetMode: PresetMode;
}

export interface DemoFinishResult {
  renderedFrames: number;
  elapsedMs: number;
}

export interface DemoState {
  finished: boolean;
  timeMs: number;
  renderedFrames: number;
}

export interface DemoSteppedInfo {
  totalFrames: number;
  dtMs: number;
}

export interface DemoStepResult {
  frameIndex: number;
  totalFrames: number;
  timeMs: number;
  finished: boolean;
}

export interface SplatDemoApi {
  ready: boolean;
  load(config: DemoLoadConfig): Promise<DemoLoadResult>;
  start(): void;
  beginStepped(fps: number): DemoSteppedInfo;
  stepFrame(): DemoStepResult;
  endStepped(): void;
  waitForFinish(): Promise<DemoFinishResult>;
  getState(): DemoState;
}

declare global {
  interface Window {
    __splatDemo?: SplatDemoApi;
  }
}

// ==================== LRC PARSER & LOOKUP ====================

function parseTimestampInner(inner: string): number | null {
  const trimmed = inner.trim();
  const colonIdx = trimmed.indexOf(":");
  if (colonIdx <= 0) return null;
  const minsStr = trimmed.slice(0, colonIdx);
  const rest = trimmed.slice(colonIdx + 1);
  if (!/^\d+$/.test(minsStr)) return null;

  const dotIdx = rest.indexOf(".");
  const secsStr = dotIdx >= 0 ? rest.slice(0, dotIdx) : rest;
  const fracStr = dotIdx >= 0 ? rest.slice(dotIdx + 1) : "0";
  if (!/^\d+$/.test(secsStr) || !/^\d+$/.test(fracStr)) return null;

  const mins = Number.parseInt(minsStr, 10);
  const secs = Number.parseInt(secsStr, 10);
  let ms: number;
  if (fracStr.length === 1) {
    ms = Number.parseInt(fracStr, 10) * 100;
  } else if (fracStr.length === 2) {
    ms = Number.parseInt(fracStr, 10) * 10;
  } else {
    ms = Number.parseInt(fracStr.slice(0, 3), 10);
  }
  return mins * 60_000 + secs * 1_000 + ms;
}

function parseLeadingLineTimestamps(line: string): {
  timestamps: number[];
  body: string;
} {
  const timestamps: number[] = [];
  let rest = line.trimStart();

  while (rest.startsWith("[")) {
    const closeIdx = rest.indexOf("]");
    if (closeIdx < 0) break;
    const inside = rest.slice(1, closeIdx);
    const ts = parseTimestampInner(inside);
    if (ts !== null) {
      timestamps.push(ts);
      rest = rest.slice(closeIdx + 1).trimStart();
    } else {
      break;
    }
  }

  return { timestamps, body: rest };
}

function parseEnhancedWords(
  body: string,
  lineStartMs: number
): { words: WordTiming[]; fullText: string; trailingEndMs: number | null } | null {
  if (!body.includes("<") || !body.includes(">")) return null;

  const taggedSegments: Array<{ startMs: number; text: string }> = [];
  let currentTs: number | null = null;
  let trailingEndMs: number | null = null;
  let cursor = 0;

  while (cursor < body.length) {
    const open = body.indexOf("<", cursor);
    if (open < 0) break;

    const textBefore = body.slice(cursor, open).trim();
    if (textBefore.length > 0) {
      const ts = currentTs ?? lineStartMs;
      for (const word of textBefore.split(/\s+/)) {
        if (word) taggedSegments.push({ startMs: ts, text: word });
      }
    }

    const close = body.indexOf(">", open + 1);
    if (close < 0) return null;
    const inside = body.slice(open + 1, close);
    const ts = parseTimestampInner(inside);
    if (ts === null) return null;
    currentTs = ts;
    cursor = close + 1;
  }

  const remainder = body.slice(cursor).trim();
  if (remainder.length > 0) {
    const ts = currentTs ?? lineStartMs;
    for (const word of remainder.split(/\s+/)) {
      if (word) taggedSegments.push({ startMs: ts, text: word });
    }
  } else {
    trailingEndMs = currentTs;
  }

  if (taggedSegments.length === 0) return null;

  const fullText = taggedSegments.map((s) => s.text).join(" ");
  const words: WordTiming[] = taggedSegments.map((seg, i) => {
    let endMs: number;
    if (i + 1 < taggedSegments.length) {
      endMs = Math.max(seg.startMs, taggedSegments[i + 1].startMs);
    } else if (trailingEndMs !== null) {
      endMs = Math.max(seg.startMs, trailingEndMs);
    } else {
      endMs = seg.startMs;
    }
    return { text: seg.text, startMs: seg.startMs, endMs };
  });

  return { words, fullText, trailingEndMs };
}

function buildEstimatedWords(
  text: string,
  startMs: number,
  endMs: number
): WordTiming[] {
  const tokens = text.split(/\s+/).filter((t) => t.length > 0);
  if (tokens.length === 0) return [];

  const totalDur = Math.max(0, endMs - startMs);
  const weights = tokens.map((w) => wordTimingWeight(w));
  const totalWeight = weights.reduce((acc, v) => acc + v, 0);

  const words: WordTiming[] = [];
  let cumWeight = 0;
  let prevEnd = startMs;

  for (let i = 0; i < tokens.length; i += 1) {
    const wStart = prevEnd;
    cumWeight += weights[i];
    const wEndRaw =
      i + 1 === tokens.length
        ? endMs
        : startMs + Math.floor((totalDur * cumWeight) / totalWeight);
    const wEnd = Math.max(wStart, wEndRaw);
    words.push({ text: tokens[i], startMs: wStart, endMs: wEnd });
    prevEnd = wEnd;
  }

  return words;
}

function parseLrc(input: string): ParsedLyrics {
  let trackTitle = "Splat Demo";
  let artist = "";
  const rawLines: Array<{ startMs: number; body: string }> = [];

  for (const line of input.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const metaMatch = /^\[(ti|ar):\s*(.*?)\s*\]$/i.exec(trimmed);
    if (metaMatch) {
      const key = metaMatch[1].toLowerCase();
      const val = metaMatch[2].trim();
      if (key === "ti" && val) trackTitle = val;
      if (key === "ar" && val) artist = val;
      continue;
    }

    const { timestamps, body } = parseLeadingLineTimestamps(trimmed);
    if (timestamps.length === 0) continue;
    for (const ts of timestamps) {
      rawLines.push({ startMs: ts, body: body.trim() });
    }
  }

  rawLines.sort((a, b) => a.startMs - b.startMs);

  const lines: LyricLine[] = rawLines.map((raw, i) => {
    const nextStart = i + 1 < rawLines.length ? rawLines[i + 1].startMs : null;

    if (!raw.body) {
      return {
        startMs: raw.startMs,
        endMs: nextStart ?? raw.startMs,
        text: "",
        words: [],
        wordSource: "none",
      };
    }

    const cappedEnd = Math.max(
      raw.startMs,
      nextStart !== null
        ? Math.min(nextStart, raw.startMs + MAX_LINE_DURATION_MS)
        : raw.startMs + MAX_LINE_DURATION_MS
    );

    const enhanced = parseEnhancedWords(raw.body, raw.startMs);
    if (enhanced) {
      const { words, fullText, trailingEndMs } = enhanced;
      let lineEndMs: number;
      if (trailingEndMs !== null) {
        const bounded = nextStart !== null ? Math.min(trailingEndMs, nextStart) : trailingEndMs;
        lineEndMs = Math.max(raw.startMs, bounded);
      } else {
        const last = words[words.length - 1];
        if (last && last.endMs <= last.startMs) {
          last.endMs = Math.max(last.startMs, cappedEnd);
        }
        lineEndMs = Math.max(raw.startMs, last ? last.endMs : cappedEnd);
      }
      return {
        startMs: raw.startMs,
        endMs: lineEndMs,
        text: fullText,
        words,
        wordSource: "exact",
      };
    }

    return {
      startMs: raw.startMs,
      endMs: cappedEnd,
      text: raw.body,
      words: buildEstimatedWords(raw.body, raw.startMs, cappedEnd),
      wordSource: "estimated",
    };
  });

  return { trackTitle, artist, lines };
}

function piecewiseWordLineProgress(
  words: WordTiming[],
  timeMs: number
): number | null {
  if (words.length === 0) return null;
  const weights = words.map((w) => Math.max(1, Array.from(w.text).length));
  const totalChars = weights.reduce((acc, v) => acc + v, 0);
  if (totalChars <= 0) return null;

  let cumBefore = 0;
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (timeMs < w.startMs) {
      return cumBefore / totalChars;
    }
    if (timeMs < w.endMs || i + 1 === words.length) {
      const dur = Math.max(1, w.endMs - w.startMs);
      const frac = Math.max(0, Math.min(1, (timeMs - w.startMs) / dur));
      return (cumBefore + frac * weights[i]) / totalChars;
    }
    cumBefore += weights[i];
  }

  return 1;
}

function lookupLyrics(lyrics: ParsedLyrics, timeMs: number): LyricLookup {
  const { lines } = lyrics;
  if (lines.length === 0) {
    return {
      currentWord: "",
      currentLine: "",
      nextLine: "",
      wordProgress: 0,
      lineProgress: 0,
      wordSource: "none",
    };
  }

  let activeIdx = -1;
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (lines[i].startMs <= timeMs) {
      activeIdx = i;
      break;
    }
  }

  const nextLineFrom = (startIdx: number): string => {
    for (let i = startIdx; i < lines.length; i += 1) {
      if (lines[i].text.length > 0) return lines[i].text;
    }
    return "";
  };

  if (activeIdx < 0) {
    return {
      currentWord: "",
      currentLine: "",
      nextLine: nextLineFrom(0),
      wordProgress: 0,
      lineProgress: 0,
      wordSource: "none",
    };
  }

  const line = lines[activeIdx];
  const nextLine = nextLineFrom(activeIdx + 1);
  if (!line.text || timeMs >= line.endMs) {
    return {
      currentWord: "",
      currentLine: "",
      nextLine,
      wordProgress: 0,
      lineProgress: 0,
      wordSource: "none",
    };
  }

  let word: WordTiming | undefined = line.words[0];
  for (let i = line.words.length - 1; i >= 0; i -= 1) {
    if (line.words[i].startMs <= timeMs) {
      word = line.words[i];
      break;
    }
  }

  let currentWord = "";
  let wordProgress = 0;
  if (word) {
    const dur = Math.max(1, word.endMs - word.startMs);
    wordProgress = Math.max(0, Math.min(1, (timeMs - word.startMs) / dur));
    currentWord = word.text;
  }

  const lineDur = Math.max(1, line.endMs - line.startMs);
  const linearProgress = Math.max(0, Math.min(1, (timeMs - line.startMs) / lineDur));
  const lineProgress =
    line.wordSource === "exact" && line.words.length > 0
      ? (piecewiseWordLineProgress(line.words, timeMs) ?? linearProgress)
      : linearProgress;

  return {
    currentWord,
    currentLine: line.text,
    nextLine,
    wordProgress,
    lineProgress,
    wordSource: line.wordSource,
  };
}

// ==================== PALETTE EXTRACTION (MIRRORS palette.rs) ====================

type Rgb = [number, number, number];

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function relativeLuminance(rgb: Rgb): number {
  return (
    0.2126 * srgbToLinear(rgb[0]) +
    0.7152 * srgbToLinear(rgb[1]) +
    0.0722 * srgbToLinear(rgb[2])
  );
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

function rgbToHex(rgb: Rgb): string {
  const toByteHex = (v: number) =>
    Math.round(Math.max(0, Math.min(255, v)))
      .toString(16)
      .padStart(2, "0");
  return `#${toByteHex(rgb[0])}${toByteHex(rgb[1])}${toByteHex(rgb[2])}`;
}

function rgbToHsl(rgb: Rgb): [number, number, number] {
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  const d = max - min;
  if (d < 1e-5) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (Math.abs(max - r) < 1e-5) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (Math.abs(max - g) < 1e-5) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return [((h % 360) + 360) % 360, Math.max(0, Math.min(1, s)), Math.max(0, Math.min(1, l))];
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(1, s));
  const ll = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c * 0.5;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hh < 60) [r1, g1, b1] = [c, x, 0];
  else if (hh < 120) [r1, g1, b1] = [x, c, 0];
  else if (hh < 180) [r1, g1, b1] = [0, c, x];
  else if (hh < 240) [r1, g1, b1] = [0, x, c];
  else if (hh < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return [
    Math.round(Math.max(0, Math.min(255, (r1 + m) * 255))),
    Math.round(Math.max(0, Math.min(255, (g1 + m) * 255))),
    Math.round(Math.max(0, Math.min(255, (b1 + m) * 255))),
  ];
}

function rgbChroma(rgb: Rgb): number {
  return (Math.max(rgb[0], rgb[1], rgb[2]) - Math.min(rgb[0], rgb[1], rgb[2])) / 255;
}

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function ensureHighContrastFg(bg: Rgb): Rgb {
  const bgLum = relativeLuminance(bg);
  const candidates: Rgb[] =
    bgLum > 0.35
      ? [
          [18, 18, 22],
          [12, 12, 14],
          [5, 5, 6],
          [0, 0, 0],
        ]
      : [
          [242, 242, 240],
          [248, 248, 246],
          [252, 252, 252],
          [255, 255, 255],
        ];
  for (const c of candidates) {
    if (contrastRatio(c, bg) >= MIN_FG_BG_CONTRAST) return c;
  }
  return bgLum > 0.35 ? [0, 0, 0] : [255, 255, 255];
}

type BlobPalette5 = [string, string, string, string, string];

const DEFAULT_BLOB_PALETTE: BlobPalette5 = [
  "#ff4d6d",
  "#4cc9f0",
  "#ffb703",
  "#8338ec",
  "#fb8500",
];

function extractThemeFromRgb(pixels: Rgb[]): { theme: ThemeProfile; blobPalette: BlobPalette5 } {
  if (pixels.length === 0) {
    return { theme: { ...DEFAULT_THEME }, blobPalette: [...DEFAULT_BLOB_PALETTE] as BlobPalette5 };
  }

  const buckets = new Map<number, [number, number, number, number]>();
  let satSum = 0;
  let lumSum = 0;

  for (const rgb of pixels) {
    const key = ((rgb[0] >> 3) << 10) | ((rgb[1] >> 3) << 5) | (rgb[2] >> 3);
    const existing = buckets.get(key);
    if (existing) {
      existing[0] += 1;
      existing[1] += rgb[0];
      existing[2] += rgb[1];
      existing[3] += rgb[2];
    } else {
      buckets.set(key, [1, rgb[0], rgb[1], rgb[2]]);
    }
    const [, s, l] = rgbToHsl(rgb);
    satSum += s;
    lumSum += l;
  }

  const avgSat = satSum / pixels.length;
  const avgLum = lumSum / pixels.length;

  interface Swatch {
    rgb: Rgb;
    count: number;
    h: number;
    s: number;
    l: number;
  }

  const swatches: Swatch[] = [];
  for (const [count, r, g, b] of buckets.values()) {
    const rgb: Rgb = [Math.floor(r / count), Math.floor(g / count), Math.floor(b / count)];
    const [h, s, l] = rgbToHsl(rgb);
    swatches.push({ rgb, count, h, s, l });
  }
  swatches.sort((a, b) => b.count - a.count);

  const dominant = swatches[0];
  const bg =
    avgLum > 0.68 && avgSat < 0.28
      ? hslToRgb(dominant.h, Math.min(dominant.s * 0.18, 0.08), 0.94)
      : hslToRgb(dominant.h, Math.min(dominant.s * 0.55, 0.45), clamp(dominant.l * 0.24, 0.05, 0.12));

  const fg = ensureHighContrastFg(bg);
  const isLightBg = relativeLuminance(bg) > 0.35;

  // 24 hue-sector clusters (15° per bin) from pre-filtered chromatic pixels only
  // so near-black/near-white/muddy transition bins cannot wash out vivid accents.
  interface HueBin {
    count: number;
    weightSum: number;
    rWSum: number;
    gWSum: number;
    bWSum: number;
    chromaSum: number;
    satSum: number;
  }

  const hueBins: HueBin[] = Array.from({ length: 24 }, () => ({
    count: 0,
    weightSum: 0,
    rWSum: 0,
    gWSum: 0,
    bWSum: 0,
    chromaSum: 0,
    satSum: 0,
  }));
  let chromaticCount = 0;

  for (const rgb of pixels) {
    const chroma = rgbChroma(rgb);
    const [h, s, l] = rgbToHsl(rgb);
    if (l > 0.07 && l < 0.91 && s >= 0.16 && chroma >= 0.1) {
      const binIdx = Math.floor(h / 15) % 24;
      const w = chroma * s;
      const bin = hueBins[binIdx];
      bin.count += 1;
      bin.weightSum += w;
      bin.rWSum += rgb[0] * w;
      bin.gWSum += rgb[1] * w;
      bin.bWSum += rgb[2] * w;
      bin.chromaSum += chroma;
      bin.satSum += s;
      chromaticCount += 1;
    }
  }

  interface HueCluster {
    count: number;
    h: number;
    s: number;
    l: number;
    avgChroma: number;
    avgSat: number;
    coverage: number;
    chromaShare: number;
  }

  const totalPixels = pixels.length;
  const totalChromatic = Math.max(1, chromaticCount);
  const clusters: HueCluster[] = [];
  for (const b of hueBins) {
    if (b.count > 0 && b.weightSum > 0) {
      const rgb: Rgb = [
        Math.round(clamp(b.rWSum / b.weightSum, 0, 255)),
        Math.round(clamp(b.gWSum / b.weightSum, 0, 255)),
        Math.round(clamp(b.bWSum / b.weightSum, 0, 255)),
      ];
      const [h, s, l] = rgbToHsl(rgb);
      clusters.push({
        count: b.count,
        h,
        s,
        l,
        avgChroma: b.chromaSum / b.count,
        avgSat: b.satSum / b.count,
        coverage: b.count / totalPixels,
        chromaShare: b.count / totalChromatic,
      });
    }
  }

  const minChromaticTotal = Math.max(3, Math.floor(pixels.length / 200));
  const minClusterCount = Math.max(3, Math.floor(pixels.length / 500));
  const ac1Score = (c: HueCluster) => c.coverage * (0.35 + 0.65 * Math.sqrt(c.avgChroma));
  let accentCluster: HueCluster | null = null;
  let accentBestScore = -1;
  if (chromaticCount >= minChromaticTotal) {
    for (const c of clusters) {
      if (c.count >= minClusterCount && c.chromaShare >= 0.08) {
        const score = ac1Score(c);
        if (score > accentBestScore) {
          accentBestScore = score;
          accentCluster = c;
        }
      }
    }
    if (!accentCluster) {
      for (const c of clusters) {
        if (c.count >= minClusterCount) {
          const score = ac1Score(c);
          if (score > accentBestScore) {
            accentBestScore = score;
            accentCluster = c;
          }
        }
      }
    }
  }

  let accent: Rgb;
  let accent2: Rgb;
  let blobRgbs: [Rgb, Rgb, Rgb, Rgb, Rgb];

  if (accentCluster) {
    accent = hslToRgb(
      accentCluster.h,
      clamp(accentCluster.s, 0.32, 0.85),
      isLightBg ? clamp(accentCluster.l, 0.3, 0.46) : clamp(accentCluster.l, 0.42, 0.58)
    );
    const [accentH, accentS, accentL] = rgbToHsl(accent);

    const minSecCount = Math.max(3, Math.floor(pixels.length / 400));
    let secCluster: HueCluster | null = null;
    let secBestScore = -1;
    for (const c of clusters) {
      const dist = hueDistance(c.h, accentH);
      if (
        c.count >= minSecCount &&
        c.chromaShare >= 0.015 &&
        c.avgChroma >= 0.13 &&
        c.avgSat >= 0.18 &&
        dist >= 35
      ) {
        const score = Math.sqrt(c.coverage) * c.avgChroma * (1 + 0.25 * (dist / 180));
        if (score > secBestScore) {
          secBestScore = score;
          secCluster = c;
        }
      }
    }

    const pickedHues: number[] = [accentH];
    if (secCluster) {
      accent2 = hslToRgb(
        secCluster.h,
        clamp(secCluster.s, 0.3, 0.82),
        isLightBg ? clamp(secCluster.l, 0.32, 0.48) : clamp(secCluster.l, 0.4, 0.58)
      );
      pickedHues.push(rgbToHsl(accent2)[0]);
    } else {
      const analogL = accentL > 0.5 ? clamp(accentL - 0.13, 0.3, 0.58) : clamp(accentL + 0.13, 0.34, 0.64);
      accent2 = hslToRgb((accentH + 26) % 360, clamp(accentS * 0.78, 0.24, 0.72), analogL);
    }

    const pickedRgbs: Rgb[] = [accent, accent2];
    const minExtraCount = Math.max(2, Math.floor(pixels.length / 550));
    const analogSteps: Array<[number, number, number]> = [
      [14, 0.88, 0.11],
      [-14, 0.82, -0.11],
      [22, 0.75, 0.05],
    ];

    for (let slotIdx = 2; slotIdx < 5; slotIdx += 1) {
      let best: HueCluster | null = null;
      let bestScore = -1;
      for (const c of clusters) {
        if (
          c.count < minExtraCount ||
          c.chromaShare < 0.012 ||
          c.avgChroma < 0.12 ||
          c.avgSat < 0.18
        ) {
          continue;
        }
        let minDist = 180;
        let tooClose = false;
        for (const ph of pickedHues) {
          const d = hueDistance(c.h, ph);
          if (d < 22) {
            tooClose = true;
            break;
          }
          if (d < minDist) minDist = d;
        }
        if (tooClose) continue;
        const score = Math.sqrt(c.coverage) * c.avgChroma * (1 + 0.2 * (minDist / 180));
        if (score > bestScore) {
          bestScore = score;
          best = c;
        }
      }

      if (best) {
        const rgb = hslToRgb(
          best.h,
          clamp(best.s, 0.3, 0.86),
          isLightBg ? clamp(best.l, 0.32, 0.48) : clamp(best.l, 0.4, 0.6)
        );
        pickedHues.push(rgbToHsl(rgb)[0]);
        pickedRgbs.push(rgb);
      } else {
        const base = pickedRgbs[slotIdx % pickedRgbs.length];
        const [bh, bs, bl] = rgbToHsl(base);
        const [dh, sm, dl] = analogSteps[slotIdx - 2];
        const targetL = isLightBg ? clamp(bl + dl, 0.26, 0.56) : clamp(bl + dl, 0.3, 0.68);
        pickedRgbs.push(hslToRgb((bh + dh + 360) % 360, clamp(bs * sm, 0.18, 0.78), targetL));
      }
    }
    blobRgbs = [pickedRgbs[0], pickedRgbs[1], pickedRgbs[2], pickedRgbs[3], pickedRgbs[4]];
  } else {
    const ls = isLightBg ? [0.28, 0.48, 0.38, 0.58, 0.22] : [0.78, 0.54, 0.66, 0.42, 0.84];
    const sCaps = isLightBg ? [0.16, 0.14, 0.12, 0.11, 0.1] : [0.14, 0.14, 0.12, 0.11, 0.1];
    blobRgbs = [
      hslToRgb(dominant.h, Math.min(dominant.s, sCaps[0]), ls[0]),
      hslToRgb(dominant.h, Math.min(dominant.s, sCaps[1]), ls[1]),
      hslToRgb(dominant.h, Math.min(dominant.s, sCaps[2]), ls[2]),
      hslToRgb(dominant.h, Math.min(dominant.s, sCaps[3]), ls[3]),
      hslToRgb(dominant.h, Math.min(dominant.s, sCaps[4]), ls[4]),
    ];
    accent = blobRgbs[0];
    accent2 = blobRgbs[1];
  }

  let fontFamily: ThemeProfile["fontFamily"] = "grotesque";
  let energyPreset: ThemeProfile["energyPreset"] = "poster-block";
  if (avgSat > 0.52 && avgLum < 0.55) {
    fontFamily = "geometric";
    energyPreset = "neon-tunnel";
  } else if (avgLum > 0.65 && avgSat < 0.3) {
    fontFamily = "editorial";
    energyPreset = "editorial-stack";
  }

  return {
    theme: {
      bg: rgbToHex(bg),
      fg: rgbToHex(fg),
      accent: rgbToHex(accent),
      accent2: rgbToHex(accent2),
      fontFamily,
      energyPreset,
    },
    blobPalette: [
      rgbToHex(blobRgbs[0]),
      rgbToHex(blobRgbs[1]),
      rgbToHex(blobRgbs[2]),
      rgbToHex(blobRgbs[3]),
      rgbToHex(blobRgbs[4]),
    ],
  };
}

async function extractThemeFromDataUrl(
  dataUrl: string
): Promise<{ theme: ThemeProfile; blobPalette: BlobPalette5 }> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Failed to decode cover art image"));
    img.src = dataUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { theme: { ...DEFAULT_THEME }, blobPalette: [...DEFAULT_BLOB_PALETTE] as BlobPalette5 };
  }

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, 96, 96);
  const { data } = ctx.getImageData(0, 0, 96, 96);
  const pixels: Rgb[] = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] >= 128) {
      pixels.push([data[i], data[i + 1], data[i + 2]]);
    }
  }
  return extractThemeFromRgb(pixels);
}

// ==================== PROCEDURAL MUSIC ENVELOPE ====================

function sampleProceduralBands(
  timeSec: number,
  bpm: number,
  lastBeatIdx: number
): { bands: AudioBands; beatIdx: number } {
  const safeBpm = Number.isFinite(bpm) && bpm > 0 ? bpm : 100;
  const beatsFloat = Math.max(0, (timeSec * safeBpm) / 60);
  const beatIdx = Math.floor(beatsFloat);
  const beatPhase = beatsFloat - beatIdx;
  const barBeat = beatIdx % 4;
  const isBeat = beatIdx > lastBeatIdx;

  // Periodic 16-beat build/dip + drop surge (after 2s warmup)
  const phraseBeat = beatsFloat % 16;
  let dropGain = 1.0;
  if (timeSec > 2.0) {
    if (phraseBeat >= 14.0 && phraseBeat < 16.0) {
      // Short tension dip right before the drop
      dropGain = 0.58;
    } else if (phraseBeat < 4.0 && beatIdx >= 16) {
      // Strong drop punch on the downbeat bar
      dropGain = 1.28;
    }
  }

  // Kick envelope: stronger punch on beats 1 & 3
  const kickAccent = barBeat === 0 ? 1.0 : barBeat === 2 ? 0.9 : 0.72;
  const kick = Math.exp(-beatPhase * 5.2) * kickAccent;
  const sub = 0.24 + 0.14 * Math.sin(beatsFloat * Math.PI * 0.5);
  const bass = clamp((sub + kick * 0.62) * dropGain, 0.12, 0.95);

  // Warm mid-band phrase swell + subtle snare bump on beats 2 & 4
  const snareHit = barBeat === 1 || barBeat === 3 ? Math.exp(-beatPhase * 7.0) * 0.28 : 0;
  const mid = clamp(
    (0.32 + 0.22 * (0.5 + 0.5 * Math.sin(beatsFloat * 0.65)) + snareHit) * dropGain,
    0.16,
    0.9
  );

  // Crisp 8th/16th hi-hat shimmer in high band
  const eighthPhase = (beatsFloat * 2) % 1;
  const sixteenthPhase = (beatsFloat * 4) % 1;
  const hat8 = Math.exp(-eighthPhase * 8.0) * 0.36;
  const hat16 = Math.exp(-sixteenthPhase * 12.0) * 0.18;
  const high = clamp(0.16 + hat8 + hat16, 0.12, 0.85);

  // Overall perceived RMS comfortably above AGC noise floor
  const rms = clamp((0.28 + bass * 0.34 + mid * 0.2 + high * 0.12) * Math.min(1.15, dropGain), 0.25, 0.88);

  return {
    bands: { bass, mid, high, rms, isBeat },
    beatIdx,
  };
}

// ==================== PRESET & FONT RESOLUTION ====================

function applyPresetOverride(stage: KineticStage, rawPreset: string): void {
  const key = rawPreset.trim().toLowerCase();
  if (key === "auto") {
    stage.setPresetMode("auto");
  } else if (key === "poster" || key === "poster-block") {
    stage.setPresetMode("poster-block");
  } else if (key === "editorial" || key === "editorial-stack") {
    stage.setPresetMode("editorial-stack");
  } else if (key === "contrast" || key === "high-contrast") {
    stage.setPreset("high-contrast" as PresetId);
  } else {
    console.warn(`[splatDemo] Unknown preset "${rawPreset}", keeping current preset.`);
  }
}

function resolveFontId(rawFont: string): DisplayFontId | null {
  const key = rawFont.trim().toLowerCase();
  const match = DISPLAY_FONTS.find(
    (f) =>
      f.id.toLowerCase() === key ||
      f.label.toLowerCase() === key ||
      f.label.toLowerCase().startsWith(key)
  );
  return match ? match.id : null;
}

// ==================== HARNESS INIT ====================

export function initRecordHarness(deps: {
  stage: KineticStage;
  audioAgc: AudioAgc;
}): void {
  const { stage, audioAgc } = deps;

  let lyrics: ParsedLyrics = { trackTitle: "Splat Demo", artist: "", lines: [] };
  let theme: ThemeProfile = { ...DEFAULT_THEME };
  let startMs = 0;
  let endMs = 5000;
  let bpm = 100;
  let audioBands: PrecomputedAudioBands | null = null;

  let running = false;
  let finished = false;
  let renderedFrames = 0;
  let currentTimeMs = 0;
  let startPerfMs = 0;
  let lastTickMs = 0;
  let lastBeatIdx = -1;
  let lastAudioFrameIdx = -1;

  let steppedActive = false;
  let virtualPerfMs = 0;
  let origPerfNow: (() => number) | null = null;
  let stepDtMs = 1000 / 60;
  let stepFrameIndex = 0;
  let stepTotalFrames = 1;

  let finishResolve: ((result: DemoFinishResult) => void) | null = null;
  let finishPromise = new Promise<DemoFinishResult>((resolve) => {
    finishResolve = resolve;
  });

  function buildFrame(timeMs: number, rms: number): SyncFrame {
    const lookup = lookupLyrics(lyrics, timeMs);
    return {
      trackTitle: lyrics.trackTitle,
      artist: lyrics.artist,
      isPlaying: true,
      timeMs,
      anchorDriftMs: 0,
      offsetMs: 0,
      currentWord: lookup.currentWord,
      currentLine: lookup.currentLine,
      nextLine: lookup.nextLine,
      wordProgress: lookup.wordProgress,
      lineProgress: lookup.lineProgress,
      wordSource: lookup.wordSource,
      lyricSource: "local",
      alignerState: "idle",
      alignLatencyMs: 0,
      rms,
    };
  }

  function sampleAudio(elapsedMs: number): AudioBands {
    if (audioBands && audioBands.frames.length > 0 && audioBands.fps > 0) {
      const targetIdx = Math.max(
        0,
        Math.min(
          audioBands.frames.length - 1,
          Math.floor((elapsedMs / 1000) * audioBands.fps)
        )
      );
      let beat = false;
      const scanStart = Math.max(0, lastAudioFrameIdx + 1);
      for (let i = scanStart; i <= targetIdx; i += 1) {
        if (audioBands.frames[i].isBeat) {
          beat = true;
        }
      }
      lastAudioFrameIdx = Math.max(lastAudioFrameIdx, targetIdx);
      const src = audioBands.frames[targetIdx];
      return {
        bass: src.bass,
        mid: src.mid,
        high: src.high,
        rms: src.rms,
        isBeat: beat,
      };
    }

    const result = sampleProceduralBands(elapsedMs / 1000, bpm, lastBeatIdx);
    lastBeatIdx = result.beatIdx;
    return result.bands;
  }

  function tick(): void {
    if (!running) return;

    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - lastTickMs) / 1000));
    lastTickMs = now;

    const elapsedMs = Math.max(0, now - startPerfMs);
    currentTimeMs = startMs + elapsedMs;

    const rawBands = sampleAudio(elapsedMs);
    const frame = buildFrame(currentTimeMs, rawBands.rms);
    const { bands: normBands, beat: normBeat } = audioAgc.update(
      dt,
      rawBands,
      rawBands.rms,
      rawBands.isBeat,
      true
    );

    stage.render(frame, normBands, theme, normBeat);
    renderedFrames += 1;

    if (!finished && currentTimeMs >= endMs) {
      finished = true;
      finishResolve?.({ renderedFrames, elapsedMs });
    }

    requestAnimationFrame(tick);
  }

  window.__splatDemo = {
    ready: true,

    async load(config: DemoLoadConfig): Promise<DemoLoadResult> {
      lyrics = parseLrc(config.lrcText);
      bpm = Number.isFinite(config.bpm) && (config.bpm ?? 0) > 0 ? (config.bpm as number) : 100;
      audioBands = config.audioBands ?? null;

      startMs = Math.max(0, Math.round((config.startSec ?? 0) * 1000));
      if (config.durationSec !== undefined && config.durationSec !== null && config.durationSec > 0) {
        endMs = startMs + Math.round(config.durationSec * 1000);
      } else {
        const lastEnd = lyrics.lines.reduce((max, l) => Math.max(max, l.endMs), startMs + 5000);
        endMs = Math.max(startMs + 2000, lastEnd + 1500);
      }

      if (config.artDataUrl) {
        try {
          const extracted = await extractThemeFromDataUrl(config.artDataUrl);
          theme = extracted.theme;
          stage.setBlobPalette(extracted.blobPalette);
          await stage.setArtwork(config.artDataUrl, "ok");
        } catch (err) {
          console.warn("[splatDemo] Cover art palette extraction failed:", err);
          theme = { ...DEFAULT_THEME };
          stage.setBlobPalette(DEFAULT_BLOB_PALETTE);
          await stage.setArtwork(null, "none");
        }
      } else {
        theme = { ...DEFAULT_THEME };
        stage.setBlobPalette(DEFAULT_BLOB_PALETTE);
        await stage.setArtwork(null, "none");
      }

      if (config.theme) {
        theme = { ...theme, ...config.theme };
      }

      if (config.preset) {
        applyPresetOverride(stage, config.preset);
      }

      if (config.zoom !== undefined && stage.isZoomEnabled() !== config.zoom) {
        stage.toggleZoom();
      }

      if (config.font) {
        const fontId = resolveFontId(config.font);
        if (fontId) {
          stage.setFont(fontId);
        } else {
          console.warn(`[splatDemo] Unknown font "${config.font}", keeping default.`);
        }
      }

      await loadDisplayFont(stage.getActiveFont());
      if (typeof document !== "undefined" && "fonts" in document) {
        await document.fonts.ready;
      }

      // Reset playback & AGC state
      running = false;
      finished = false;
      renderedFrames = 0;
      currentTimeMs = startMs;
      lastBeatIdx = -1;
      lastAudioFrameIdx = -1;
      finishPromise = new Promise<DemoFinishResult>((resolve) => {
        finishResolve = resolve;
      });
      audioAgc.reset();

      // Warm up 2 frames so WebGL2 shaders compile before capture starts
      const warmBands: AudioBands = { bass: 0.2, mid: 0.2, high: 0.15, rms: 0.22, isBeat: false };
      const warmFrame = buildFrame(startMs, warmBands.rms);
      stage.render(warmFrame, warmBands, theme, false);
      stage.render(warmFrame, warmBands, theme, false);

      return {
        startMs,
        endMs,
        durationSec: (endMs - startMs) / 1000,
        lineCount: lyrics.lines.filter((l) => l.text.length > 0).length,
        trackTitle: lyrics.trackTitle,
        artist: lyrics.artist,
        theme,
        fontLabel: stage.getActiveFont().label,
        presetMode: stage.getPresetMode(),
      };
    },

    start(): void {
      if (running) return;
      if (startMs < 8_000) {
        stage.replayArtworkIntro();
      }
      running = true;
      startPerfMs = performance.now();
      lastTickMs = startPerfMs;
      requestAnimationFrame(tick);
    },

    beginStepped(fps: number): DemoSteppedInfo {
      const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 60;
      running = false;
      finished = false;
      renderedFrames = 0;
      stepFrameIndex = 0;
      stepDtMs = 1000 / safeFps;
      stepTotalFrames = Math.max(1, Math.round(((endMs - startMs) / 1000) * safeFps));
      lastBeatIdx = -1;
      lastAudioFrameIdx = -1;
      audioAgc.reset();

      if (!origPerfNow) {
        origPerfNow = performance.now.bind(performance);
      }
      virtualPerfMs = origPerfNow();
      performance.now = () => virtualPerfMs;
      steppedActive = true;

      if (startMs < 8_000) {
        stage.replayArtworkIntro();
      }
      return { totalFrames: stepTotalFrames, dtMs: stepDtMs };
    },

    stepFrame(): DemoStepResult {
      if (!steppedActive) {
        return {
          frameIndex: stepFrameIndex,
          totalFrames: stepTotalFrames,
          timeMs: currentTimeMs,
          finished: true,
        };
      }
      virtualPerfMs += stepDtMs;
      const elapsedMs = stepFrameIndex * stepDtMs;
      currentTimeMs = startMs + elapsedMs;

      const rawBands = sampleAudio(elapsedMs);
      const frame = buildFrame(currentTimeMs, rawBands.rms);
      const { bands: normBands, beat: normBeat } = audioAgc.update(
        stepDtMs / 1000,
        rawBands,
        rawBands.rms,
        rawBands.isBeat,
        true
      );

      stage.render(frame, normBands, theme, normBeat);
      renderedFrames += 1;
      stepFrameIndex += 1;
      finished = stepFrameIndex >= stepTotalFrames;

      return {
        frameIndex: stepFrameIndex,
        totalFrames: stepTotalFrames,
        timeMs: currentTimeMs,
        finished,
      };
    },

    endStepped(): void {
      if (origPerfNow) {
        performance.now = origPerfNow;
        origPerfNow = null;
      }
      steppedActive = false;
    },

    waitForFinish(): Promise<DemoFinishResult> {
      return finishPromise;
    },

    getState(): DemoState {
      return {
        finished,
        timeMs: currentTimeMs,
        renderedFrames,
      };
    },
  };
}
