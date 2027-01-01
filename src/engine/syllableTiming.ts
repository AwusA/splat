import {
  countGraphemes,
  detectLanguagePack,
  isPackFunctionWord,
  segmentLine,
  type LanguagePack,
} from "./languages";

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
 * Returns true if the token is a common function word in the active language pack
 * (falls back to English `FUNCTION_WORDS` for `en` or omitted pack).
 */
export function isFunctionWord(rawWord: string, pack?: LanguagePack): boolean {
  if (pack && pack.code !== "en") {
    return isPackFunctionWord(rawWord, pack);
  }
  const clean = rawWord.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, "");
  return FUNCTION_WORDS.has(clean);
}

const LATIN_VOWELS_RE = /[aeiouyàáâãäåèéêëìíîïòóôõöùúûüÿœæ]+/g;
const CYRILLIC_VOWELS_RE = /[аеёиоуыэюя]+/g;
const INDIC_ARABIC_COMBINING_RE =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u0900-\u0903\u093A-\u094F\u0951-\u0957\u0962-\u0963\u0981-\u0983\u09BC\u09BE-\u09CD\u09D7\u09E2-\u09E3]/g;
const NON_LETTER_PUNCT_RE = /[\p{P}\p{S}\s]/gu;

/**
 * Deterministic script-aware syllable / timing weight estimator (pure local heuristic).
 * - Latin (en/es/fr/pt): counts ASCII + accented vowel clusters (silent trailing "e" only for English)
 * - Cyrillic (ru): counts Cyrillic vowel clusters (аеёиоуыэюя)
 * - CJK (zh): weights by grapheme count
 * - Devanagari/Bengali/Arabic/Urdu: counts base grapheme clusters with combining marks/tashkeel stripped
 * - Clamps to a minimum of 1 unit per word
 */
export function countSyllables(rawWord: string, pack?: LanguagePack): number {
  const activePack = pack ?? detectLanguagePack(rawWord);
  if (activePack.script === "cjk") {
    const cleaned = rawWord.replace(NON_LETTER_PUNCT_RE, "");
    return Math.max(1, countGraphemes(cleaned, activePack.code));
  }

  if (
    activePack.script === "devanagari" ||
    activePack.script === "bengali" ||
    activePack.script === "arabic"
  ) {
    const stripped = rawWord
      .replace(NON_LETTER_PUNCT_RE, "")
      .replace(INDIC_ARABIC_COMBINING_RE, "");
    return Math.max(1, Math.round(countGraphemes(stripped, activePack.code) * 0.7));
  }

  if (activePack.script === "cyrillic") {
    const clean = rawWord.toLowerCase().replace(NON_LETTER_PUNCT_RE, "");
    if (!clean) return 1;
    const groups = clean.match(CYRILLIC_VOWELS_RE);
    return Math.max(1, groups ? groups.length : 1);
  }

  // Latin (en / es / fr / pt)
  const clean = rawWord.toLowerCase().replace(/[^a-zàáâãäåèéêëìíîïòóôõöùúûüÿœæ]/g, "");
  if (!clean) return 1;
  const groups = clean.match(LATIN_VOWELS_RE);
  let count = groups ? groups.length : 1;
  if (
    activePack.code === "en" &&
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
export function wordTimingWeight(rawWord: string, pack?: LanguagePack): number {
  return 0.6 + 0.4 * countSyllables(rawWord, pack);
}

/**
 * Remaps a linear line progress [0..1] into character-span progress [0..1]
 * using script-aware syllable/grapheme-weighted word timing, leaving word-level timestamps untouched.
 */
export function remapEstimatedLineProgress(
  lineText: string,
  linearProgress: number,
  pack?: LanguagePack
): number {
  const p = Math.max(0, Math.min(1, linearProgress));
  if (p <= 0 || p >= 1) return p;

  const activePack = pack ?? detectLanguagePack(lineText);
  const words = segmentLine(lineText, activePack);
  if (words.length <= 1) return p;

  const hasSpaces = activePack.segmenter === "whitespace";
  const totalChars = Math.max(
    1,
    words.reduce((acc, w) => acc + w.length, 0) + (hasSpaces ? Math.max(0, words.length - 1) : 0)
  );
  const weights = words.map((w) => wordTimingWeight(w, activePack));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  if (totalWeight <= 0) return p;

  const targetW = p * totalWeight;
  let cumW = 0;
  let charCursor = 0;

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    const nextW = cumW + weights[i];
    const wordSpan = w.length + (hasSpaces && i + 1 < words.length ? 1 : 0);
    if (targetW <= nextW || i === words.length - 1) {
      const local = Math.max(0, Math.min(1, (targetW - cumW) / Math.max(1e-6, weights[i])));
      return Math.max(0, Math.min(1, (charCursor + local * wordSpan) / totalChars));
    }
    cumW = nextW;
    charCursor += wordSpan;
  }
  return p;
}
