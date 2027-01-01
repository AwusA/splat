import {
  detectLanguagePack,
  lookupPackSentiment,
  segmentLine,
  type LanguagePack,
} from "./languages";

/**
 * Fast, deterministic local sentiment scorer (VADER-style lexicon) returning
 * a clamped lyric valence score in [-1.0, 1.0].
 * Handles negation (1–2 preceding tokens), intensifiers/dampeners, and common lyric slang.
 */

const NEGATIONS = new Set([
  "not",
  "no",
  "never",
  "none",
  "nobody",
  "nothing",
  "neither",
  "nowhere",
  "without",
  "dont",
  "doesnt",
  "didnt",
  "cant",
  "cannot",
  "couldnt",
  "wont",
  "wouldnt",
  "shouldnt",
  "aint",
  "isnt",
  "arent",
  "wasnt",
  "werent",
  "hardly",
  "barely",
]);

const INTENSIFIERS = new Set([
  "very",
  "so",
  "really",
  "too",
  "super",
  "always",
  "forever",
  "totally",
  "completely",
  "deeply",
  "mad",
  "hella",
  "extra",
  "ever",
  "most",
  "truly",
]);

const DAMPENERS = new Set([
  "kinda",
  "kind",
  "sorta",
  "little",
  "slightly",
  "almost",
  "maybe",
  "sometimes",
  "bit",
]);

// Positive (+0.4 .. +2.2) and negative (-0.4 .. -2.2) lyric valence lexicon
const VALENCE: Record<string, number> = {
  // Strong positive / euphoric
  love: 1.9,
  loved: 1.8,
  loving: 1.8,
  happy: 1.9,
  joy: 2.0,
  joyful: 2.0,
  paradise: 2.0,
  heaven: 1.8,
  blessed: 1.8,
  amazing: 1.9,
  beautiful: 1.8,
  wonderful: 1.9,
  perfect: 1.7,
  magic: 1.5,
  magical: 1.6,
  euphoria: 2.1,
  ecstasy: 2.0,
  celebrate: 1.8,
  triumph: 1.8,
  victory: 1.8,
  glory: 1.6,
  shine: 1.4,
  shining: 1.5,
  glow: 1.3,
  glowing: 1.4,
  bright: 1.3,
  golden: 1.4,
  gold: 1.1,
  sun: 1.1,
  sunshine: 1.7,
  summer: 1.2,
  smile: 1.7,
  smiling: 1.7,
  laugh: 1.6,
  laughing: 1.6,
  kiss: 1.5,
  dance: 1.5,
  dancing: 1.5,
  party: 1.4,
  good: 1.2,
  great: 1.5,
  best: 1.6,
  better: 1.1,
  win: 1.5,
  winning: 1.6,
  winner: 1.6,
  free: 1.3,
  freedom: 1.6,
  alive: 1.5,
  hope: 1.4,
  hopeful: 1.5,
  dream: 1.1,
  dreams: 1.2,
  dreaming: 1.2,
  star: 1.0,
  stars: 1.1,
  sweet: 1.3,
  warm: 1.1,
  safe: 1.1,
  peace: 1.6,
  peaceful: 1.6,
  calm: 1.1,
  trust: 1.3,
  faith: 1.3,
  proud: 1.5,
  strong: 1.2,
  stronger: 1.3,
  rise: 1.1,
  rising: 1.2,
  fly: 1.1,
  flying: 1.2,
  high: 0.9,
  higher: 1.1,
  forever: 0.8,
  together: 1.2,
  home: 0.9,
  angel: 1.5,
  crown: 1.1,
  king: 1.0,
  queen: 1.1,
  diamond: 1.1,
  diamonds: 1.2,
  rich: 1.1,

  // Positive lyric slang
  lit: 1.4,
  vibe: 1.2,
  vibes: 1.3,
  vibing: 1.3,
  dope: 1.3,
  fire: 1.1,
  flex: 0.9,
  slay: 1.4,
  goat: 1.5,
  iconic: 1.4,
  legend: 1.3,
  fresh: 1.0,
  cool: 0.9,
  fine: 0.8,
  chill: 0.8,
  sweetheart: 1.5,
  darling: 1.4,
  baby: 0.6,
  honey: 1.0,

  // Mild / moderate negative
  sad: -1.8,
  sadness: -1.9,
  cry: -1.7,
  crying: -1.8,
  cryin: -1.8,
  tears: -1.6,
  tear: -1.4,
  weep: -1.7,
  hurt: -1.8,
  hurts: -1.8,
  hurting: -1.9,
  hurtin: -1.9,
  pain: -1.9,
  painful: -1.9,
  ache: -1.5,
  aching: -1.6,
  broken: -1.9,
  break: -1.2,
  heartbreak: -2.2,
  heartbroken: -2.2,
  shatter: -1.7,
  shattered: -1.8,
  alone: -1.5,
  lonely: -1.8,
  loneliness: -1.9,
  empty: -1.5,
  hollow: -1.5,
  numb: -1.6,
  lost: -1.3,
  miss: -1.0,
  missing: -1.1,
  gone: -1.1,
  leave: -0.9,
  leaving: -1.0,
  left: -0.6,
  goodbye: -1.3,
  regret: -1.6,
  sorry: -1.0,
  guilt: -1.5,
  guilty: -1.5,
  shame: -1.6,
  afraid: -1.5,
  scared: -1.5,
  fear: -1.6,
  dark: -1.1,
  darkness: -1.4,
  shadow: -0.9,
  shadows: -1.0,
  cold: -1.0,
  frozen: -1.1,
  freeze: -0.9,
  rain: -0.7,
  storm: -1.0,
  drown: -1.8,
  drowning: -1.9,
  sink: -1.2,
  sinking: -1.3,
  fall: -0.9,
  falling: -1.0,
  fell: -0.9,
  bleed: -1.8,
  bleeding: -1.9,
  blood: -1.4,
  scar: -1.3,
  scars: -1.4,
  wound: -1.6,
  ghost: -1.1,
  haunt: -1.3,
  haunted: -1.4,
  nightmare: -2.0,
  hell: -1.7,
  devil: -1.5,
  evil: -1.8,
  hate: -2.0,
  hated: -1.9,
  angry: -1.7,
  anger: -1.7,
  rage: -1.8,
  mad: -1.2,
  bitter: -1.4,
  jealous: -1.3,
  lie: -1.5,
  lies: -1.6,
  lied: -1.6,
  liar: -1.8,
  fake: -1.4,
  betray: -1.9,
  betrayed: -2.0,
  bad: -1.2,
  worst: -1.8,
  worse: -1.4,
  fail: -1.5,
  failed: -1.5,
  wrong: -1.1,
  sick: -1.3,
  tired: -1.0,
  exhausted: -1.3,
  heavy: -0.8,
  fade: -0.8,
  fading: -0.9,
  dead: -1.9,
  die: -1.9,
  dying: -2.0,
  death: -2.1,
  kill: -1.9,
  killed: -1.9,
  grave: -1.8,
  burn: -0.9,
  burned: -1.1,
  crash: -1.3,
  wreck: -1.4,
  ruin: -1.6,
  ruined: -1.7,
  trapped: -1.6,
  cage: -1.4,
  prison: -1.5,
  crybaby: -1.4,
  toxic: -1.8,
  savage: -0.5,
  low: -0.9,
  blue: -0.6,
  gloom: -1.5,
  misery: -2.0,
  miserable: -2.0,
  suffer: -1.9,
  suffering: -2.0,
  despair: -2.1,
  hopeless: -2.0,
  heartless: -2.0,
  soulless: -1.8,
  helpless: -1.7,
  worthless: -1.9,
};

function tokenize(line: string): string[] {
  return line
    .toLowerCase()
    .replace(/['’]/gu, "")
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Scores a single lyric line once when it becomes active.
 * Returns a clamped valence in [-1.0, 1.0] (0.0 for empty/short lines).
 */
export function scoreLineSentiment(line: string, pack?: LanguagePack): number {
  const activePack = pack ?? detectLanguagePack(line);
  if (activePack.code !== "en") {
    const tokens = segmentLine(line, activePack);
    if (tokens.length === 0) return 0.0;
    let sum = 0;
    let hits = 0;
    for (const tok of tokens) {
      const val = lookupPackSentiment(tok, activePack);
      if (val !== 0) {
        sum += val;
        hits += 1;
      }
    }
    if (hits === 0) return 0.0;
    const norm = sum / Math.sqrt(sum * sum + 2.6);
    return Math.max(-1.0, Math.min(1.0, norm));
  }

  const tokens = tokenize(line);
  if (tokens.length < 2) {
    return 0.0;
  }

  let sum = 0;
  let hits = 0;

  for (let i = 0; i < tokens.length; i++) {
    const word = tokens[i];
    const base = VALENCE[word];
    if (base === undefined) continue;

    hits += 1;
    let mod = 1.0;

    // Look back up to 2 tokens for negation or intensity modifiers
    for (let j = Math.max(0, i - 2); j < i; j++) {
      const prev = tokens[j];
      if (NEGATIONS.has(prev)) {
        mod *= -0.78;
      } else if (INTENSIFIERS.has(prev)) {
        mod *= 1.3;
      } else if (DAMPENERS.has(prev)) {
        mod *= 0.7;
      }
    }

    sum += base * mod;
  }

  if (hits === 0) {
    return 0.0;
  }

  // Smooth VADER-style normalization into [-1, 1]
  const norm = sum / Math.sqrt(sum * sum + 2.6);
  return Math.max(-1.0, Math.min(1.0, norm));
}

/**
 * Scores a single word against the sentiment lexicon using the same
 * VADER-style normalization into [-1.0, 1.0]. Returns 0.0 if absent.
 */
export function scoreWordSentiment(rawWord: string, pack?: LanguagePack): number {
  const activePack = pack ?? detectLanguagePack(rawWord);
  if (activePack.code !== "en") {
    const base = lookupPackSentiment(rawWord, activePack);
    if (base === 0) return 0.0;
    const norm = base / Math.sqrt(base * base + 2.6);
    return Math.max(-1.0, Math.min(1.0, norm));
  }

  const clean = rawWord
    .toLowerCase()
    .replace(/['’]s$/u, "")
    .replace(/['’]/gu, "")
    .replace(/[^a-z]/g, "");
  if (clean.length < 3) return 0.0;

  let base = VALENCE[clean];
  if (base === undefined) {
    const stems: string[] = [];
    if (clean.endsWith("ing") && clean.length > 5) {
      stems.push(clean.slice(0, -3), `${clean.slice(0, -3)}e`);
    }
    if (clean.endsWith("es") && clean.length > 4) stems.push(clean.slice(0, -2));
    if (clean.endsWith("ed") && clean.length > 4) {
      stems.push(clean.slice(0, -2), clean.slice(0, -1));
    }
    if (clean.endsWith("s") && clean.length > 3) stems.push(clean.slice(0, -1));
    for (const s of stems) {
      if (VALENCE[s] !== undefined) {
        base = VALENCE[s];
        break;
      }
    }
  }

  if (base === undefined) return 0.0;
  const norm = base / Math.sqrt(base * base + 2.6);
  return Math.max(-1.0, Math.min(1.0, norm));
}
