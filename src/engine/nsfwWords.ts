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
  return raw
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/^[^a-z0-9*]+|[^a-z0-9*]+$/g, "")
    .replace(/'/g, "");
}

export function isNsfwWord(rawWord: string): boolean {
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
 * Generates a deterministic torn-paper cutout bar polygon centered vertically at y=0,
 * sized tightly to the word bounds so it never spills into neighboring words or rows.
 */
export function buildTornBarPolygon(
  width: number,
  fontSize: number,
  seed: number
): [number, number][] {
  let s = seed >>> 0;
  const rand = (): number => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };

  const padX = tornBarPadX(fontSize);
  const halfH = fontSize * 0.43;
  const xL = -padX;
  const xR = width + padX;
  const segsX = Math.max(6, Math.min(14, Math.round((xR - xL) / 22)));
  const pts: [number, number][] = [];

  // Top torn edge (left -> right)
  for (let i = 0; i <= segsX; i++) {
    const t = i / segsX;
    const x = xL + (xR - xL) * t;
    const jag = (rand() - 0.5) * 4.5;
    pts.push([x, -halfH + jag]);
  }

  // Right jagged torn end (top -> bottom)
  pts.push([xR + 1 + rand() * 2, -halfH * 0.35]);
  pts.push([xR - 1.5 + rand() * 2, halfH * 0.08]);
  pts.push([xR + 0.8 + rand() * 2.2, halfH * 0.45]);

  // Bottom torn edge (right -> left)
  for (let i = segsX; i >= 0; i--) {
    const t = i / segsX;
    const x = xL + (xR - xL) * t;
    const jag = (rand() - 0.5) * 4.5;
    pts.push([x, halfH + jag]);
  }

  // Left jagged torn end (bottom -> top)
  pts.push([xL - 0.8 - rand() * 2.2, halfH * 0.4]);
  pts.push([xL + 1.5 - rand() * 2, -halfH * 0.05]);
  pts.push([xL - 1 - rand() * 2, -halfH * 0.42]);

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
