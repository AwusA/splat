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

/**
 * Generates a deterministic torn-paper cutout bar polygon centered vertically at y=0,
 * spanning approximately [-7 .. width + 7] x [-height/2 .. +height/2].
 */
export function buildTornBarPolygon(
  width: number,
  height: number,
  seed: number
): [number, number][] {
  let s = seed >>> 0;
  const rand = (): number => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };

  const padX = 7;
  const halfH = height * 0.46;
  const xL = -padX;
  const xR = width + padX;
  const segsX = Math.max(5, Math.min(12, Math.round(width / 24)));
  const pts: [number, number][] = [];

  // Top torn edge (left -> right)
  for (let i = 0; i <= segsX; i++) {
    const t = i / segsX;
    const x = xL + (xR - xL) * t;
    const jag = (rand() - 0.5) * 6.5;
    pts.push([x, -halfH + jag]);
  }

  // Right jagged torn end (top -> bottom)
  pts.push([xR + 2 + rand() * 3.5, -halfH * 0.35]);
  pts.push([xR - 2.5 + rand() * 3, halfH * 0.08]);
  pts.push([xR + 1.5 + rand() * 4, halfH * 0.45]);

  // Bottom torn edge (right -> left)
  for (let i = segsX; i >= 0; i--) {
    const t = i / segsX;
    const x = xL + (xR - xL) * t;
    const jag = (rand() - 0.5) * 6.5;
    pts.push([x, halfH + jag]);
  }

  // Left jagged torn end (bottom -> top)
  pts.push([xL - 1.5 - rand() * 4, halfH * 0.4]);
  pts.push([xL + 2 - rand() * 3, -halfH * 0.05]);
  pts.push([xL - 2 - rand() * 3.5, -halfH * 0.42]);

  return pts;
}
