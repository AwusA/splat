import { loadGoogleFontSpec, type DisplayFont } from "../../styles/fonts";
import { ar } from "./packs/ar";
import { bn } from "./packs/bn";
import { en } from "./packs/en";
import { es } from "./packs/es";
import { fr } from "./packs/fr";
import { hi } from "./packs/hi";
import { pt } from "./packs/pt";
import { ru } from "./packs/ru";
import { ur } from "./packs/ur";
import { zh } from "./packs/zh";
import {
  isConnectedScript,
  type DirectionAxis,
  type EffectId,
  type LanguagePack,
} from "./types";

export { isConnectedScript };
export type {
  DirectionAxis,
  EffectId,
  LanguageDirection,
  LanguageFontDef,
  LanguageNormalizeConfig,
  LanguagePack,
  LanguageScript,
  LanguageSentimentWords,
  SegmenterMode,
} from "./types";

/** Registered language packs (order does not affect lookup speed). */
export const LANGUAGE_PACKS: readonly LanguagePack[] = [
  en,
  zh,
  hi,
  es,
  fr,
  ar,
  bn,
  pt,
  ru,
  ur,
];

export const LANGUAGE_BY_CODE: Readonly<Record<string, LanguagePack>> =
  Object.fromEntries(LANGUAGE_PACKS.map((p) => [p.code.toLowerCase(), p]));

const ARABIC_DIACRITICS_RE =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u0640]/g;
const EDGE_PUNCT_RE = /^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu;
const COMBINING_MARKS_RE = /[\u0300-\u036f]/g;
const ONLY_PUNCT_OR_SPACE_RE = /^[\p{P}\p{S}\s]+$/u;

// Fast Unicode range detectors
const DEVANAGARI_RE = /[\u0900-\u097F]/;
const BENGALI_RE = /[\u0980-\u09FF]/;
const URDU_SPECIFIC_RE = /[\u0679\u0688\u0691\u06BA\u06BE\u06C1\u06C3\u06CC\u06D2\u067E\u0686\u06AF\u0698]/;
const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const CYRILLIC_RE = /[\u0400-\u04FF]/;
const CJK_RE = /[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF]/;

// Lightweight Latin language cues (zero external APIs)
const PT_CHAR_RE = /[ãõ]/i;
const ES_CHAR_RE = /[ñ¿¡]/i;
const FR_CHAR_RE = /[œæ]/i;
const PT_WORDS = new Set(["nao", "não", "voce", "você", "coracao", "coração", "meu", "minha", "com", "uma", "para", "tudo", "mais", "tambem", "também", "porque", "estou", "aqui", "agora", "noite", "seu", "sua"]);
const ES_WORDS = new Set(["que", "pero", "cuando", "contigo", "corazon", "corazón", "noche", "estoy", "eres", "todo", "todos", "esta", "está", "como", "cómo", "donde", "dónde", "siempre", "tengo", "quiero", "vida", "amor", "tu", "tú", "yo", "con", "por", "para", "sin", "mis", "tus"]);
const FR_WORDS = new Set(["je", "tu", "nous", "vous", "dans", "pour", "avec", "sur", "pas", "plus", "comme", "mais", "toujours", "jamais", "mon", "ton", "son", "ma", "ta", "sa", "est", "sont", "cest", "c'est", "une", "des", "les", "aux", "coeur", "cœur", "nuit", "vie"]);

/**
 * Normalizes a raw token according to the language pack's rules
 * (punctuation trimming, optional Arabic/Urdu tashkeel, tatweel & letter-form folding,
 * optional Latin diacritic stripping, optional case folding).
 */
export function normalizeForPack(raw: string, pack: LanguagePack): string {
  let s = raw.replace(EDGE_PUNCT_RE, "");
  if (!s) return "";

  const cfg = pack.normalize;
  if (
    cfg?.lowercase !== false &&
    pack.script !== "cjk" &&
    pack.script !== "arabic" &&
    pack.script !== "devanagari" &&
    pack.script !== "bengali"
  ) {
    s = s.toLowerCase();
  }

  const shouldFoldArabic =
    pack.script === "arabic" && Boolean(cfg?.foldArabicForms || cfg?.stripDiacritics);

  if (shouldFoldArabic) {
    s = s
      .replace(ARABIC_DIACRITICS_RE, "")
      .replace(/[إأآٱ]/g, "ا")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/ى/g, pack.code === "ur" ? "ی" : "ي")
      .replace(/ة/g, "ه");
  } else if (cfg?.stripDiacritics) {
    s = s.normalize("NFD").replace(COMBINING_MARKS_RE, "");
  }

  return s.trim();
}

/**
 * Resolves a raw token against a normalized per-pack lookup map using:
 * 1. Exact normalized match
 * 2. Optional prefix-stripped fallback (longest prefix first, requiring stem length >= 2)
 * 3. Optional suffix-stripped fallback (requiring stem length >= 2, also tested after prefix strip)
 */
function resolveInPackMap<T>(
  rawWord: string,
  pack: LanguagePack,
  map: ReadonlyMap<string, T> | undefined
): T | null {
  if (!map || map.size === 0) return null;

  const norm = normalizeForPack(rawWord, pack);
  if (!norm) return null;

  const exact = map.get(norm);
  if (exact !== undefined) return exact;

  const prefixes = SORTED_PREFIXES.get(pack.code);
  const suffixes = SORTED_SUFFIXES.get(pack.code);

  const trySuffixes = (candidate: string): T | null => {
    if (!suffixes) return null;
    for (const suffix of suffixes) {
      if (candidate.length >= suffix.length + 2 && candidate.endsWith(suffix)) {
        const stem = candidate.slice(0, -suffix.length);
        const hit = map.get(stem);
        if (hit !== undefined) return hit;
      }
    }
    return null;
  };

  if (prefixes) {
    for (const prefix of prefixes) {
      if (norm.length >= prefix.length + 2 && norm.startsWith(prefix)) {
        const stem = norm.slice(prefix.length);
        const hit = map.get(stem);
        if (hit !== undefined) return hit;
        const afterSuffix = trySuffixes(stem);
        if (afterSuffix !== null) return afterSuffix;
      }
    }
  }

  return trySuffixes(norm);
}

// Pre-built per-pack normalized lookup tables & sorted affix lists for O(1) runtime matching
const TRIGGER_MAPS = new Map<string, Map<string, EffectId>>();
const COLOR_MAPS = new Map<string, Map<string, string>>();
const NSFW_SETS = new Map<string, Map<string, true>>();
const FUNCTION_SETS = new Map<string, Map<string, true>>();
const DIRECTION_MAPS = new Map<string, Map<string, DirectionAxis>>();
const SENTIMENT_MAPS = new Map<string, Map<string, number>>();
const ICON_MAPS = new Map<string, Map<string, string>>();
const SORTED_PREFIXES = new Map<string, string[]>();
const SORTED_SUFFIXES = new Map<string, string[]>();

for (const pack of LANGUAGE_PACKS) {
  if (pack.normalize?.stripPrefixes && pack.normalize.stripPrefixes.length > 0) {
    const normalizedPrefixes = pack.normalize.stripPrefixes
      .map((p) => normalizeForPack(p, pack))
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    if (normalizedPrefixes.length > 0) {
      SORTED_PREFIXES.set(pack.code, Array.from(new Set(normalizedPrefixes)));
    }
  }
  if (pack.normalize?.suffixes && pack.normalize.suffixes.length > 0) {
    const normalizedSuffixes = pack.normalize.suffixes
      .map((s) => normalizeForPack(s, pack))
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    if (normalizedSuffixes.length > 0) {
      SORTED_SUFFIXES.set(pack.code, Array.from(new Set(normalizedSuffixes)));
    }
  }

  const triggerMap = new Map<string, EffectId>();
  const entries = Object.entries(pack.effectTriggers) as Array<[EffectId, readonly string[] | undefined]>;
  for (const [effectId, words] of entries) {
    if (!words) continue;
    for (const w of words) {
      const norm = normalizeForPack(w, pack);
      if (norm && !triggerMap.has(norm)) {
        triggerMap.set(norm, effectId);
      }
    }
  }
  TRIGGER_MAPS.set(pack.code, triggerMap);

  const colorMap = new Map<string, string>();
  if (pack.colorWords) {
    for (const [word, token] of Object.entries(pack.colorWords)) {
      const norm = normalizeForPack(word, pack);
      if (norm && !colorMap.has(norm)) {
        colorMap.set(norm, token);
      }
    }
  }
  COLOR_MAPS.set(pack.code, colorMap);

  const nsfwMap = new Map<string, true>();
  if (pack.nsfwWords) {
    for (const word of pack.nsfwWords) {
      const norm = normalizeForPack(word, pack);
      if (norm) nsfwMap.set(norm, true);
    }
  }
  NSFW_SETS.set(pack.code, nsfwMap);

  const fnMap = new Map<string, true>();
  if (pack.functionWords) {
    for (const word of pack.functionWords) {
      const norm = normalizeForPack(word, pack);
      if (norm) fnMap.set(norm, true);
    }
  }
  FUNCTION_SETS.set(pack.code, fnMap);

  const dirMap = new Map<string, DirectionAxis>();
  if (pack.directionWords) {
    const dirEntries = Object.entries(pack.directionWords) as Array<[DirectionAxis, readonly string[] | undefined]>;
    for (const [axis, words] of dirEntries) {
      if (!words) continue;
      for (const word of words) {
        const norm = normalizeForPack(word, pack);
        if (norm && !dirMap.has(norm)) dirMap.set(norm, axis);
      }
    }
  }
  DIRECTION_MAPS.set(pack.code, dirMap);

  const sentMap = new Map<string, number>();
  if (pack.sentimentWords?.positive) {
    for (const word of pack.sentimentWords.positive) {
      const norm = normalizeForPack(word, pack);
      if (norm && !sentMap.has(norm)) sentMap.set(norm, 1.6);
    }
  }
  if (pack.sentimentWords?.negative) {
    for (const word of pack.sentimentWords.negative) {
      const norm = normalizeForPack(word, pack);
      if (norm && !sentMap.has(norm)) sentMap.set(norm, -1.6);
    }
  }
  SENTIMENT_MAPS.set(pack.code, sentMap);

  const iconMap = new Map<string, string>();
  if (pack.iconWords) {
    for (const [word, keyword] of Object.entries(pack.iconWords)) {
      const norm = normalizeForPack(word, pack);
      if (norm && !iconMap.has(norm)) {
        iconMap.set(norm, keyword.trim().toLowerCase());
      }
    }
  }
  ICON_MAPS.set(pack.code, iconMap);
}

/**
 * Fast local Unicode-range (+ Latin cue) language detector.
 * Zero network calls, zero external dependencies.
 */
export function detectLanguageCode(text: string): string {
  if (!text) return "en";
  if (DEVANAGARI_RE.test(text)) return "hi";
  if (BENGALI_RE.test(text)) return "bn";
  if (ARABIC_RE.test(text)) {
    return URDU_SPECIFIC_RE.test(text) ? "ur" : "ar";
  }
  if (CYRILLIC_RE.test(text)) return "ru";
  if (CJK_RE.test(text)) return "zh";

  // Latin script disambiguation via unique characters & common stopwords
  if (ES_CHAR_RE.test(text)) return "es";
  if (PT_CHAR_RE.test(text)) return "pt";
  if (FR_CHAR_RE.test(text)) return "fr";

  const tokens = text
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(EDGE_PUNCT_RE, ""))
    .filter(Boolean);
  if (tokens.length === 0) return "en";

  let esScore = 0;
  let frScore = 0;
  let ptScore = 0;
  for (const tok of tokens) {
    const bare = tok.normalize("NFD").replace(COMBINING_MARKS_RE, "");
    if (ES_WORDS.has(tok) || ES_WORDS.has(bare)) esScore += 1;
    if (FR_WORDS.has(tok) || FR_WORDS.has(bare)) frScore += 1;
    if (PT_WORDS.has(tok) || PT_WORDS.has(bare)) ptScore += 1;
  }

  // Require at least 2 stopword hits (or 1 on very short lines with accents) to switch away from English
  const hasLatinAccent = /[àáâãäåçèéêëìíîïòóôõöùúûüÿ]/i.test(text);
  const threshold = hasLatinAccent ? 1 : 2;
  const maxScore = Math.max(esScore, frScore, ptScore);
  if (maxScore < threshold) return "en";
  if (ptScore === maxScore && ptScore > esScore && ptScore > frScore) return "pt";
  if (frScore === maxScore && frScore > esScore) return "fr";
  if (esScore === maxScore) return "es";
  return "en";
}

export function detectLanguagePack(text: string): LanguagePack {
  return LANGUAGE_BY_CODE[detectLanguageCode(text)] ?? en;
}

/**
 * Looks up a pack by BCP-47 code (e.g. "ar", "pt-BR") OR auto-detects from lyric text.
 */
export function getLanguagePack(codeOrText: string): LanguagePack {
  const clean = codeOrText.trim().toLowerCase();
  if (!clean) return en;
  if (LANGUAGE_BY_CODE[clean]) return LANGUAGE_BY_CODE[clean];
  const primary = clean.split("-")[0];
  if (LANGUAGE_BY_CODE[primary]) return LANGUAGE_BY_CODE[primary];
  return detectLanguagePack(codeOrText);
}

const wordSegmenterCache = new Map<string, Intl.Segmenter | null>();
const graphemeSegmenterCache = new Map<string, Intl.Segmenter | null>();

function getWordSegmenter(locale: string): Intl.Segmenter | null {
  if (wordSegmenterCache.has(locale)) return wordSegmenterCache.get(locale) ?? null;
  if (typeof Intl === "undefined" || typeof Intl.Segmenter !== "function") {
    wordSegmenterCache.set(locale, null);
    return null;
  }
  try {
    const seg = new Intl.Segmenter(locale, { granularity: "word" });
    wordSegmenterCache.set(locale, seg);
    return seg;
  } catch {
    wordSegmenterCache.set(locale, null);
    return null;
  }
}

function getGraphemeSegmenter(locale: string): Intl.Segmenter | null {
  if (graphemeSegmenterCache.has(locale)) return graphemeSegmenterCache.get(locale) ?? null;
  if (typeof Intl === "undefined" || typeof Intl.Segmenter !== "function") {
    graphemeSegmenterCache.set(locale, null);
    return null;
  }
  try {
    const seg = new Intl.Segmenter(locale, { granularity: "grapheme" });
    graphemeSegmenterCache.set(locale, seg);
    return seg;
  } catch {
    graphemeSegmenterCache.set(locale, null);
    return null;
  }
}

/**
 * Splits a lyric line into word/segment tokens.
 * - Uses built-in `Intl.Segmenter` for spaceless scripts (e.g. Chinese).
 * - Attaches trailing punctuation to the preceding segment so punctuation never orphans.
 * - Uses whitespace splitting for spaced scripts.
 */
export function segmentLine(text: string, pack: LanguagePack): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  if (pack.segmenter === "intl-segmenter") {
    const seg = getWordSegmenter(pack.code);
    if (seg) {
      const tokens: string[] = [];
      for (const part of seg.segment(trimmed)) {
        const piece = part.segment.trim();
        if (!piece) continue;
        if (ONLY_PUNCT_OR_SPACE_RE.test(piece)) {
          if (tokens.length > 0) {
            tokens[tokens.length - 1] += piece;
          } else {
            tokens.push(piece);
          }
          continue;
        }
        tokens.push(piece);
      }
      if (tokens.length > 0) return tokens;
    }
    return Array.from(trimmed).filter((ch) => !/\s/.test(ch));
  }

  return trimmed.split(/\s+/).filter(Boolean);
}

/**
 * Counts user-perceived grapheme clusters using `Intl.Segmenter`
 * so combining marks, vowel matras, and surrogate pairs count accurately.
 */
export function countGraphemes(text: string, locale = "en"): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const seg = getGraphemeSegmenter(locale);
  if (seg) {
    let count = 0;
    for (const _ of seg.segment(trimmed)) {
      count += 1;
    }
    return count;
  }
  return Array.from(trimmed).length;
}

/** Looks up a semantic effect ID for a word within the given language pack. */
export function lookupPackWordEffect(rawWord: string, pack: LanguagePack): EffectId | null {
  return resolveInPackMap(rawWord, pack, TRIGGER_MAPS.get(pack.code));
}

/** Looks up a canonical color swatch key (or `#hex`) for a word within the given language pack. */
export function lookupPackColorToken(rawWord: string, pack: LanguagePack): string | null {
  return resolveInPackMap(rawWord, pack, COLOR_MAPS.get(pack.code));
}

/** Returns true if a word matches the pack's NSFW censor list (exact + affix fallbacks). */
export function isPackNsfwWord(rawWord: string, pack: LanguagePack): boolean {
  return resolveInPackMap(rawWord, pack, NSFW_SETS.get(pack.code)) === true;
}

/** Returns true if a word matches the pack's function/stop-word list (exact normalized match only). */
export function isPackFunctionWord(rawWord: string, pack: LanguagePack): boolean {
  const map = FUNCTION_SETS.get(pack.code);
  if (!map || map.size === 0) return false;
  const norm = normalizeForPack(rawWord, pack);
  return norm.length > 0 && map.has(norm);
}

/** Looks up a directional drift cue ("up" | "down" | "left" | "right") within the given pack. */
export function lookupPackDirection(rawWord: string, pack: LanguagePack): DirectionAxis | null {
  return resolveInPackMap(rawWord, pack, DIRECTION_MAPS.get(pack.code));
}

/** Looks up a raw sentiment weight (+1.6 / -1.6 / 0) within the given language pack. */
export function lookupPackSentiment(rawWord: string, pack: LanguagePack): number {
  return resolveInPackMap(rawWord, pack, SENTIMENT_MAPS.get(pack.code)) ?? 0;
}

/** Looks up a canonical English icon keyword (e.g. "heart", "fire", "moon") within the given pack. */
export function lookupPackIconKeyword(rawWord: string, pack: LanguagePack): string | null {
  return resolveInPackMap(rawWord, pack, ICON_MAPS.get(pack.code));
}

/**
 * Builds the effective Canvas 2D font stack, weight, and letter-spacing for a line.
 * - For Latin packs: preserves the user's selected display font first, appending the pack's
 *   Google Font + fallback for crisp accented glyphs.
 * - For non-Latin scripts: uses the pack's expressive display font + fallback font, and
 *   forces `letterSpacing: "0px"` on connected scripts (Arabic, Urdu, Hindi, Bengali) and CJK.
 */
export function buildPackFontSpec(
  pack: LanguagePack,
  userFont: DisplayFont
): { fontStack: string; weight: string; letterSpacing: string } {
  const connected = Boolean(pack.connectedScript || isConnectedScript(pack.script));
  if (pack.script === "latin") {
    const extraFamilies = pack.fonts
      .map((f) => `"${f.family}"`)
      .filter((q) => !userFont.fontStack.includes(q));
    return {
      fontStack:
        extraFamilies.length > 0
          ? `${userFont.fontStack}, ${extraFamilies.join(", ")}`
          : userFont.fontStack,
      weight: userFont.weight,
      letterSpacing: userFont.letterSpacing,
    };
  }

  const display = pack.fonts.find((f) => f.role === "display") ?? pack.fonts[0];
  const fallbacks = pack.fonts
    .filter((f) => f !== display)
    .map((f) => `"${f.family}"`);
  const stackParts = [`"${display.family}"`, ...fallbacks, display.fallbackStack];
  const bestWeight = display.weights.includes(800)
    ? "800"
    : display.weights.includes(700)
      ? "700"
      : String(display.weights[display.weights.length - 1] ?? 700);

  return {
    fontStack: stackParts.join(", "),
    weight: bestWeight,
    letterSpacing:
      connected || pack.script === "cjk"
        ? "0px"
        : (display.letterSpacing ?? "0px"),
  };
}

const loadedPackPromises = new Map<string, Promise<void>>();

/**
 * Lazily loads all Google Fonts declared by a language pack (deduplicated, non-blocking).
 * Gracefully falls back to system fonts when offline.
 */
export function ensureLanguageFontsLoaded(pack: LanguagePack): Promise<void> {
  const existing = loadedPackPromises.get(pack.code);
  if (existing) return existing;

  const jobs = pack.fonts
    .filter((f) => Boolean(f.googleSpec))
    .map((f) => {
      const weight = f.weights.includes(800)
        ? "800"
        : f.weights.includes(700)
          ? "700"
          : String(f.weights[f.weights.length - 1] ?? 400);
      return loadGoogleFontSpec(f.family, f.googleSpec!, weight);
    });

  const promise = Promise.all(jobs).then(() => undefined);
  loadedPackPromises.set(pack.code, promise);
  return promise;
}
