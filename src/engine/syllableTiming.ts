export const FUNCTION_WORDS: ReadonlySet<string> = new Set([
  "the",
  "a",
  "an",
  "to",
  "of",
  "in",
  "on",
  "at",
  "for",
  "and",
  "but",
  "or",
  "so",
  "as",
  "is",
  "am",
  "are",
  "was",
  "were",
  "be",
  "by",
  "with",
  "that",
  "this",
  "it",
  "my",
  "your",
  "i",
  "you",
  "we",
  "they",
  "me",
]);

/**
 * Returns true if the stripped lowercase token is a common English function word.
 */
export function isFunctionWord(rawWord: string): boolean {
  const clean = rawWord.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, "");
  return FUNCTION_WORDS.has(clean);
}

/**
 * Deterministic lightweight syllable estimator (pure local heuristic).
 * - Counts vowel clusters ([aeiouy]+)
 * - Subtracts silent trailing "e" when length > 3 and not "-le" (or -ee/-ye/-oe)
 * - Clamps to a minimum of 1 syllable per word
 */
export function countSyllables(rawWord: string): number {
  const clean = rawWord.toLowerCase().replace(/[^a-z]/g, "");
  if (!clean) return 1;
  const groups = clean.match(/[aeiouy]+/g);
  let count = groups ? groups.length : 1;
  if (
    clean.length > 3 &&
    clean.endsWith("e") &&
    !clean.endsWith("le") &&
    !clean.endsWith("ee") &&
    !clean.endsWith("ye") &&
    !clean.endsWith("oe")
  ) {
    count -= 1;
  }
  return Math.max(1, count);
}

/**
 * Smooth syllable-based duration weight so 1-syllable words stay readable
 * while multi-syllable words get proportionally more screen time.
 */
export function wordTimingWeight(rawWord: string): number {
  return 0.6 + 0.4 * countSyllables(rawWord);
}

/**
 * Remaps a linear line progress [0..1] into character-span progress [0..1]
 * using syllable-weighted word timing, leaving word-level timestamps untouched.
 */
export function remapEstimatedLineProgress(lineText: string, linearProgress: number): number {
  const p = Math.max(0, Math.min(1, linearProgress));
  if (p <= 0 || p >= 1) return p;

  const words = lineText.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return p;

  const totalChars = Math.max(
    1,
    words.reduce((acc, w) => acc + w.length, 0) + Math.max(0, words.length - 1)
  );
  const weights = words.map((w) => wordTimingWeight(w));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  if (totalWeight <= 0) return p;

  const targetW = p * totalWeight;
  let cumW = 0;
  let charCursor = 0;

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    const nextW = cumW + weights[i];
    const wordSpan = w.length + (i + 1 < words.length ? 1 : 0);
    if (targetW <= nextW || i === words.length - 1) {
      const local = Math.max(0, Math.min(1, (targetW - cumW) / Math.max(1e-6, weights[i])));
      return Math.max(0, Math.min(1, (charCursor + local * wordSpan) / totalChars));
    }
    cumW = nextW;
    charCursor += wordSpan;
  }
  return p;
}
