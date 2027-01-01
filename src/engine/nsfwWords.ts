import { isPackNsfwWord, type LanguagePack } from "./languages";
import { normalizeApostrophes } from "./lyricNormalize";

/**
 * Whole-word profanity detection and deterministic visual helpers for
 * NSFW redaction (torn cardstock bar) and aggressive crimson styling.
 * Strict whole-word matching only — innocent substrings like "class",
 * "grass", "pass", "assault", "cocktail" never match.
 */

const NSFW_WORDS = new Set([
  "fuck",
  "fucker",
  "fuckers",
  "fuckin",
  "fucking",
  "fucked",
  "fucks",
  "motherfucker",
  "motherfuckers",
  "motherfuckin",
  "motherfucking",
  "shit",
  "shits",
  "shitty",
  "shittin",
  "shitting",
  "bullshit",
  "bitch",
  "bitches",
  "bitchin",
  "bitching",
  "ass",
  "asses",
  "asshole",
  "assholes",
  "dumbass",
  "badass",
  "dick",
  "dicks",
  "dickhead",
  "cock",
  "cocks",
  "pussy",
  "pussies",
  "cunt",
  "cunts",
  "slut",
  "sluts",
  "whore",
  "whores",
  "bastard",
  "bastards",
  "damn",
  "damned",
  "goddamn",
  "nigga",
  "niggas",
  "nigger",
  "niggers",
  "hoe",
  "hoes",
  "fag",
  "faggot",
  "fags",
  "prick",
  "twat",
  "wanker",
  "bullshitting",
  "f**k",
  "f***",
  "sh*t",
  "s**t",
  "b*tch",
  "b****",
  "****",
  "***",
]);

function normalizeNsfwToken(raw: string): string {
  return normalizeApostrophes(raw)
    .toLowerCase()
    .replace(/^[^a-z0-9*]+|[^a-z0-9*']+$/g, "")
    .replace(/^([a-z]{2,})in'$/, "$1ing")
    .replace(/'/g, "");
}

export function isNsfwWord(rawWord: string, pack?: LanguagePack): boolean {
  if (pack && pack.code !== "en" && isPackNsfwWord(rawWord, pack)) {
    return true;
  }
  const clean = normalizeNsfwToken(rawWord);
  if (clean.length < 3) return false;
  return NSFW_WORDS.has(clean);
}

/** Deterministic integer seed per (lineIndex, wordIndex). */
export function nsfwSeed(lineIdx: number, wordIdx: number): number {
  let h = (Math.imul(lineIdx + 1, 0x9e3779b1) ^ Math.imul(wordIdx + 1, 0x85ebca77)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return h >>> 0;
}

/** Deterministic tilt angle in radians (±2.5° .. ±5.0°). */
export function nsfwTiltRad(lineIdx: number, wordIdx: number): number {
  const s = nsfwSeed(lineIdx, wordIdx);
  const sign = (s & 1) === 0 ? 1 : -1;
  const magDeg = 2.5 + (((s >>> 4) % 100) / 100) * 2.5;
  return (sign * magDeg * Math.PI) / 180;
}

/** Compact horizontal padding scaled to font size so the strip never overlaps neighbors. */
export function tornBarPadX(fontSize: number): number {
  return Math.max(6, Math.min(11, fontSize * 0.08));
}

/**
 * Generates a deterministic torn censor-tape polygon centered at (0, 0):
 * - Crisp, straight top & bottom edges (<= ±0.45px micro-irregularity)
 * - Jagged ripped paper ends strictly on the left & right edges
 */
export function buildTornBarPolygon(
  width: number,
  fontSize: number,
  seed: number,
  halfHeightOverride?: number
): [number, number][] {
  let s = seed >>> 0;
  const rand = (): number => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };

  const padX = tornBarPadX(fontSize);
  const halfW = width * 0.5 + padX;
  const halfH = halfHeightOverride ?? fontSize * 0.34;
  const segsX = Math.max(4, Math.min(10, Math.round((halfW * 2) / 28)));
  const endTeeth = 6;
  const pts: [number, number][] = [];

  // Top edge (left -> right): crisp & straight with micro-irregularity <= ±0.45px
  for (let i = 0; i <= segsX; i++) {
    const t = i / segsX;
    const x = -halfW + halfW * 2 * t;
    const micro = i === 0 || i === segsX ? 0 : (rand() - 0.5) * 0.9;
    pts.push([x, -halfH + micro]);
  }

  // Right jagged torn end (top -> bottom)
  for (let i = 1; i < endTeeth; i++) {
    const t = i / endTeeth;
    const y = -halfH + halfH * 2 * t;
    const dir = i % 2 === 1 ? 1 : -1;
    const jag = dir * (2.2 + rand() * 1.8);
    pts.push([halfW + jag, y]);
  }

  // Bottom edge (right -> left): crisp & straight with micro-irregularity <= ±0.45px
  for (let i = segsX; i >= 0; i--) {
    const t = i / segsX;
    const x = -halfW + halfW * 2 * t;
    const micro = i === 0 || i === segsX ? 0 : (rand() - 0.5) * 0.9;
    pts.push([x, halfH + micro]);
  }

  // Left jagged torn end (bottom -> top)
  for (let i = 1; i < endTeeth; i++) {
    const t = i / endTeeth;
    const y = halfH - halfH * 2 * t;
    const dir = i % 2 === 1 ? -1 : 1;
    const jag = dir * (2.2 + rand() * 1.8);
    pts.push([-halfW + jag, y]);
  }

  return pts;
}

/**
 * Deforms a torn paper strip polygon so the unpressed right edge curls upward
 * and foreshortens slightly while being smoothed onto the page (`0 <= peelP < 1`).
 * Once `peelP >= 0.999`, returns the original flat polygon untouched.
 */
export function deformTornBarForPeel(
  poly: readonly [number, number][],
  width: number,
  fontSize: number,
  peelP: number
): [number, number][] {
  if (peelP >= 0.999) {
    return poly as [number, number][];
  }
  const p = Math.max(0, Math.min(1, peelP));
  const padX = tornBarPadX(fontSize);
  const xL = -padX;
  const xR = width + padX;
  const span = Math.max(1, xR - xL);
  const pressX = xL + span * p;
  const liftFactor = 1 - p;

  return poly.map(([px, py]) => {
    if (px <= pressX) return [px, py];
    const excess = (px - pressX) / span; // 0 .. ~1
    // Gentle outward flare + upward curl like a sticker still peeling off
    const flareX = pressX + (px - pressX) * (0.76 + 0.24 * p) + Math.pow(excess, 1.1) * liftFactor * fontSize * 0.06;
    const curlY = py - Math.pow(excess, 1.45) * liftFactor * fontSize * 0.28;
    return [flareX, curlY];
  });
}
