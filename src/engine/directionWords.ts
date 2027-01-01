import {
  detectLanguagePack,
  lookupPackDirection,
  segmentLine,
  type LanguagePack,
} from "./languages";

export type DriftDirection = "none" | "up" | "down" | "left" | "right";
export type ActiveDriftDirection = Exclude<DriftDirection, "none">;

export interface DriftMatch {
  direction: ActiveDriftDirection;
  phrase: string;
  triggerProgress: number;
}

// Pre-masked non-directional idioms (replaced with spaces to preserve char indices)
const IDIOMS: readonly string[] = [
  // Up idioms
  "what's up", "whats up", "sup", "give up", "gave up", "giving up",
  "grow up", "grew up", "wake up", "woke up", "hold up", "shut up",
  "mess up", "fucked up", "messed up", "listen up", "hurry up", "light up",
  "cheer up", "show up", "break up", "make up", "catch up", "pick up",
  "end up", "ended up", "add up", "keep up", "open up", "step up",
  "sign up", "line up", "head up", "up to you", "up to me", "up all night",
  // Down idioms
  "let me down", "let you down", "slow down", "calm down", "settle down",
  "lay it down", "write it down", "break down", "shut down", "hold it down",
  "down for", "down with", "down bad",
  // Right idioms
  "right here", "right now", "right there", "right away", "all right",
  "alright", "that's right", "you're right", "you right", "so right",
  "feels right", "do right", "make it right", "right back", "right next",
  "right by", "right through", "my right",
  // Left idioms
  "left me", "left you", "left us", "left behind", "left out", "left over",
  "left alone", "left for", "she left", "he left", "they left", "i left",
  "you left", "we left", "nothing left", "no one left", "all that's left",
].sort((a, b) => b.length - a.length);

// Tier 2 — Explicit spatial phrases for ambiguous direction words
const TIER2_PHRASES_RAW: readonly { direction: ActiveDriftDirection; phrase: string }[] = [
  // left
  { direction: "left", phrase: "to the left" },
  { direction: "left", phrase: "on the left" },
  { direction: "left", phrase: "turn left" },
  { direction: "left", phrase: "look left" },
  { direction: "left", phrase: "go left" },
  { direction: "left", phrase: "move left" },
  { direction: "left", phrase: "step left" },
  { direction: "left", phrase: "slide left" },
  { direction: "left", phrase: "head left" },
  { direction: "left", phrase: "lean left" },
  // right
  { direction: "right", phrase: "to the right" },
  { direction: "right", phrase: "on the right" },
  { direction: "right", phrase: "turn right" },
  { direction: "right", phrase: "look right" },
  { direction: "right", phrase: "go right" },
  { direction: "right", phrase: "move right" },
  { direction: "right", phrase: "step right" },
  { direction: "right", phrase: "slide right" },
  { direction: "right", phrase: "head right" },
  { direction: "right", phrase: "lean right" },
  // up
  { direction: "up", phrase: "way up" },
  { direction: "up", phrase: "high up" },
  { direction: "up", phrase: "up high" },
  { direction: "up", phrase: "look up" },
  { direction: "up", phrase: "hands up" },
  { direction: "up", phrase: "go up" },
  { direction: "up", phrase: "going up" },
  // down
  { direction: "down", phrase: "way down" },
  { direction: "down", phrase: "deep down" },
  { direction: "down", phrase: "down low" },
  { direction: "down", phrase: "go down" },
  { direction: "down", phrase: "going down" },
  { direction: "down", phrase: "come down" },
  { direction: "down", phrase: "coming down" },
  { direction: "down", phrase: "fall down" },
  { direction: "down", phrase: "fell down" },
  { direction: "down", phrase: "pull me down" },
  { direction: "down", phrase: "drag me down" },
  { direction: "down", phrase: "knees down" },
  { direction: "down", phrase: "head down" },
  { direction: "down", phrase: "look down" },
];
const TIER2_PHRASES = [...TIER2_PHRASES_RAW].sort((a, b) => b.phrase.length - a.phrase.length);

// Tier 1 — High-confidence motion/spatial single words (always trigger whole-word)
const TIER1_WORDS: readonly { direction: ActiveDriftDirection; word: string }[] = [
  // down
  { direction: "down", word: "fall" },
  { direction: "down", word: "falling" },
  { direction: "down", word: "fell" },
  { direction: "down", word: "drop" },
  { direction: "down", word: "dropping" },
  { direction: "down", word: "dropped" },
  { direction: "down", word: "sink" },
  { direction: "down", word: "sinking" },
  { direction: "down", word: "sank" },
  { direction: "down", word: "drown" },
  { direction: "down", word: "drowning" },
  { direction: "down", word: "descend" },
  { direction: "down", word: "descending" },
  { direction: "down", word: "below" },
  { direction: "down", word: "underneath" },
  // up
  { direction: "up", word: "rise" },
  { direction: "up", word: "rising" },
  { direction: "up", word: "rose" },
  { direction: "up", word: "float" },
  { direction: "up", word: "floating" },
  { direction: "up", word: "ascend" },
  { direction: "up", word: "ascending" },
  { direction: "up", word: "climb" },
  { direction: "up", word: "climbing" },
  { direction: "up", word: "lift" },
  { direction: "up", word: "lifting" },
  { direction: "up", word: "soar" },
  { direction: "up", word: "soaring" },
  { direction: "up", word: "above" },
  { direction: "up", word: "sky" },
  // left / right
  { direction: "left", word: "west" },
  { direction: "right", word: "east" },
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function makeWordBoundaryRegex(phrase: string, global = false): RegExp {
  return new RegExp(`(?<![a-z0-9'])${escapeRegExp(phrase)}(?![a-z0-9'])`, global ? "g" : "");
}

const IDIOM_REGEXES = IDIOMS.map((phrase) => makeWordBoundaryRegex(phrase, true));
const TIER2_REGEXES = TIER2_PHRASES.map((entry) => ({
  ...entry,
  re: makeWordBoundaryRegex(entry.phrase, false),
}));
const TIER1_REGEXES = TIER1_WORDS.map((entry) => ({
  ...entry,
  re: makeWordBoundaryRegex(entry.word, false),
}));

function normalizeLine(line: string): string {
  return line
    .trim()
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[^a-z0-9'\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Context-aware, idiom-safe directional drift detector.
 * Returns the matched direction, phrase, and normalized triggerProgress (0..0.95),
 * or null if no directional cue survives idiom masking and axis cancellation.
 */
export function detectLineDrift(line: string, pack?: LanguagePack): DriftMatch | null {
  const activePack = pack ?? detectLanguagePack(line);
  if (activePack.code !== "en") {
    const tokens = segmentLine(line, activePack);
    if (tokens.length === 0) return null;
    let hasUp = false;
    let hasDown = false;
    let hasLeft = false;
    let hasRight = false;
    let firstHit: { direction: ActiveDriftDirection; phrase: string; idx: number } | null = null;
    for (let i = 0; i < tokens.length; i += 1) {
      const dir = lookupPackDirection(tokens[i], activePack);
      if (!dir) continue;
      if (dir === "up") hasUp = true;
      else if (dir === "down") hasDown = true;
      else if (dir === "left") hasLeft = true;
      else if (dir === "right") hasRight = true;
      if (!firstHit) {
        firstHit = { direction: dir, phrase: tokens[i], idx: i };
      }
    }
    if (!firstHit || (hasUp && hasDown) || (hasLeft && hasRight)) return null;
    return {
      direction: firstHit.direction,
      phrase: firstHit.phrase,
      triggerProgress: Math.max(0, Math.min(0.95, firstHit.idx / Math.max(1, tokens.length))),
    };
  }

  const normalized = normalizeLine(line);
  if (!normalized) return null;

  // Mask out non-directional idioms with equal-length spaces to preserve char indices.
  let masked = normalized;
  for (const re of IDIOM_REGEXES) {
    masked = masked.replace(re, (m) => " ".repeat(m.length));
  }

  let hasUp = false;
  let hasDown = false;
  let hasLeft = false;
  let hasRight = false;
  let best: { direction: ActiveDriftDirection; phrase: string; index: number } | null = null;

  const consider = (direction: ActiveDriftDirection, phrase: string, index: number) => {
    if (direction === "up") hasUp = true;
    else if (direction === "down") hasDown = true;
    else if (direction === "left") hasLeft = true;
    else if (direction === "right") hasRight = true;

    if (
      !best ||
      index < best.index ||
      (index === best.index && phrase.length > best.phrase.length)
    ) {
      best = { direction, phrase, index };
    }
  };

  for (const entry of TIER2_REGEXES) {
    const m = entry.re.exec(masked);
    if (m) {
      consider(entry.direction, entry.phrase, m.index);
    }
  }

  for (const entry of TIER1_REGEXES) {
    const m = entry.re.exec(masked);
    if (m) {
      consider(entry.direction, entry.word, m.index);
    }
  }

  if (!best) return null;
  if ((hasUp && hasDown) || (hasLeft && hasRight)) {
    return null;
  }

  const chosen = best as { direction: ActiveDriftDirection; phrase: string; index: number };
  const triggerProgress = Math.max(0, Math.min(0.95, chosen.index / Math.max(1, normalized.length)));
  return {
    direction: chosen.direction,
    phrase: chosen.phrase,
    triggerProgress,
  };
}
