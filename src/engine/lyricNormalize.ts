/**
 * Lightweight, zero-dependency English lyric token normalization and
 * stem-fallback candidate generation.
 *
 * - Normalizes curly/modifier apostrophes to straight `'`.
 * - Maps trailing colloquial `-in'` contractions to `-ing` (e.g. `bleedin'` -> `bleeding`,
 *   `cryin'` -> `crying`, `burnin'` -> `burning`) without mutating displayed text.
 * - Generates ordered whole-word stem candidates (>= 3 chars) for exact-match-miss fallback.
 *   Never performs broad substring matching.
 */

const VOWEL_RE = /[aeiou]/;
const DOUBLED_CONSONANT_RE = /([bcdfghjklmnpqrstvwxz])\1$/;

export function normalizeApostrophes(raw: string): string {
  return raw.replace(/[’‘ʼ`]/g, "'");
}

/**
 * Normalizes a single English token for dictionary lookup:
 * lowercases, normalizes apostrophes, strips surrounding punctuation while
 * preserving a trailing apostrophe long enough to expand `-in'` -> `-ing`.
 */
export function normalizeLyricToken(raw: string): string {
  let token = normalizeApostrophes(raw)
    .toLowerCase()
    .replace(/^[^a-z]+|[^a-z']+$/g, "");
  if (!token) return "";
  // Expand trailing colloquial `-in'` -> `-ing` only when at least 2 letters precede `in'`.
  // e.g. `cryin'` -> `crying`, `bleedin'` -> `bleeding`, `burnin'` -> `burning`,
  // while leaving `in'` / `sin'` untouched.
  token = token.replace(/^([a-z]{2,})in'$/, "$1ing");
  // Strip any remaining trailing/leading apostrophes after contraction expansion.
  return token.replace(/^'+|'+$/g, "");
}

/**
 * Normalizes a whole English line for phrase/regex matching:
 * preserves internal apostrophes (e.g. `don't`, `what's`) while expanding
 * word-final colloquial `-in'` contractions to `-ing`.
 */
export function normalizeLyricLine(line: string): string {
  return normalizeApostrophes(line)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9'\s]+/g, " ")
    .replace(/\b([a-z]{2,})in'(?=\s|$)/g, "$1ing")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Returns ordered candidate stems for exact-match-miss dictionary lookup.
 * Always includes the normalized token itself first, followed by conservative
 * suffix-stripped forms (all length >= 3).
 */
export function getLyricStemCandidates(raw: string): string[] {
  const token = normalizeLyricToken(raw);
  if (token.length < 3) return [];

  const seen = new Set<string>();
  const out: string[] = [];
  const push = (s: string) => {
    if (s.length >= 3 && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  };

  push(token);

  // -ying -> -ie (dying -> die, lying -> lie)
  if (token.endsWith("ying") && token.length >= 5) {
    push(token.slice(0, -4) + "ie");
  }

  // -ing (bleeding -> bleed, freezing -> freeze, dripping -> drip, shattering -> shatter)
  if (token.endsWith("ing") && token.length >= 5) {
    const base = token.slice(0, -3);
    push(base);
    if (DOUBLED_CONSONANT_RE.test(base)) {
      push(base.slice(0, -1));
    }
    if (VOWEL_RE.test(base) && !base.endsWith("e")) {
      push(base + "e");
    }
  }

  // -ied -> -y (cried -> cry, dried -> dry)
  if (token.endsWith("ied") && token.length >= 5) {
    push(token.slice(0, -3) + "y");
  } else if (token.endsWith("ed") && token.length >= 4) {
    const base = token.slice(0, -2);
    push(base);
    if (DOUBLED_CONSONANT_RE.test(base)) {
      push(base.slice(0, -1));
    }
    if (VOWEL_RE.test(base) && !base.endsWith("e")) {
      push(base + "e");
    }
  }

  // -ies -> -y / -ie (cries -> cry, lies -> lie, skies -> sky)
  if (token.endsWith("ies") && token.length >= 5) {
    push(token.slice(0, -3) + "y");
    push(token.slice(0, -3) + "ie");
  } else if (token.endsWith("es") && token.length >= 5) {
    push(token.slice(0, -2));
    push(token.slice(0, -1));
  } else if (token.endsWith("s") && !token.endsWith("ss") && token.length >= 4) {
    push(token.slice(0, -1));
  }

  // -iest / -est (heaviest -> heavy, brightest -> bright, hottest -> hot)
  if (token.endsWith("iest") && token.length >= 6) {
    push(token.slice(0, -4) + "y");
  } else if (token.endsWith("est") && token.length >= 5) {
    const base = token.slice(0, -3);
    push(base);
    if (DOUBLED_CONSONANT_RE.test(base)) {
      push(base.slice(0, -1));
    }
    if (VOWEL_RE.test(base) && !base.endsWith("e")) {
      push(base + "e");
    }
  }

  // -ier / -er (heavier -> heavy, brighter -> bright, hotter -> hot)
  if (token.endsWith("ier") && token.length >= 5) {
    push(token.slice(0, -3) + "y");
  } else if (token.endsWith("er") && token.length >= 5) {
    const base = token.slice(0, -2);
    push(base);
    if (DOUBLED_CONSONANT_RE.test(base)) {
      push(base.slice(0, -1));
    }
    if (VOWEL_RE.test(base) && !base.endsWith("e")) {
      push(base + "e");
    }
  }

  // -ily / -ly (heavily -> heavy, slowly -> slow, softly -> soft)
  if (token.endsWith("ily") && token.length >= 5) {
    push(token.slice(0, -3) + "y");
  } else if (token.endsWith("ly") && token.length >= 5) {
    const base = token.slice(0, -2);
    push(base);
    if (VOWEL_RE.test(base) && !base.endsWith("e")) {
      push(base + "e");
    }
  }

  // -y (dusty -> dust, icy -> ice, smoky -> smoke, frosty -> frost)
  if (token.endsWith("y") && token.length >= 4) {
    const base = token.slice(0, -1);
    push(base);
    if (DOUBLED_CONSONANT_RE.test(base)) {
      push(base.slice(0, -1));
    }
    if (VOWEL_RE.test(base) && !base.endsWith("e")) {
      push(base + "e");
    }
  }

  return out;
}

/**
 * Looks up a token in a dictionary `Record<string, T>` by exact normalized match
 * first, then falls back through conservative stem candidates.
 */
export function lookupWordWithStem<T>(
  raw: string,
  table: Record<string, T>
): T | undefined {
  const candidates = getLyricStemCandidates(raw);
  for (const cand of candidates) {
    const hit = table[cand];
    if (hit !== undefined) return hit;
  }
  return undefined;
}
