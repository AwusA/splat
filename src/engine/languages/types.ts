import type { WordEffectKind } from "../wordEffects";

/**
 * Re-export Splat's existing semantic word effect IDs.
 * Language packs MUST map trigger words strictly to these IDs (do not invent new ones).
 */
export type EffectId = WordEffectKind;

export type LanguageDirection = "ltr" | "rtl";

export type LanguageScript =
  | "latin"
  | "cjk"
  | "devanagari"
  | "bengali"
  | "arabic"
  | "cyrillic";

export type SegmenterMode = "whitespace" | "intl-segmenter";

export type DirectionAxis = "up" | "down" | "left" | "right";

export interface LanguageFontDef {
  /** Human-readable Google Font name (e.g. "Noto Sans Devanagari"). */
  name: string;
  /** CSS font-family name used on Canvas 2D and DOM. */
  family: string;
  /** Optional Google Fonts css2 family query parameter (e.g. "Noto+Sans+Devanagari:wght@600;800"). */
  googleSpec?: string;
  /** Supported/desired font weights. */
  weights: readonly number[];
  /** Primary expressive display font or clean high-legibility fallback. */
  role: "display" | "fallback";
  /** CSS fallback stack if offline or glyph is missing. */
  fallbackStack: string;
  /** Optional letter-spacing override (always "0px" for cursive/connected & CJK scripts). */
  letterSpacing?: string;
}

export interface LanguageNormalizeConfig {
  /** Strip combining diacritics / accents / Arabic-Urdu tashkeel during trigger lookup. */
  stripDiacritics?: boolean;
  /** Fold Arabic/Urdu orthographic variants (أ/إ/آ/ٱ → ا, ؤ → و, ئ → ي, ى → ي/ی, ة → ه, strip tatweel/tashkeel). */
  foldArabicForms?: boolean;
  /** Fold characters to lowercase before lookup (disable for unicameral scripts). */
  lowercase?: boolean;
  /** Optional prefixes stripped as a fallback (e.g. Arabic "ال", "وال", "بال", "و") when stem length >= 2. */
  stripPrefixes?: readonly string[];
  /** Simple trailing suffixes stripped as a fallback when an exact word doesn't match (stem length >= 2). */
  suffixes?: readonly string[];
}

export interface LanguageSentimentWords {
  positive?: readonly string[];
  negative?: readonly string[];
}

export interface LanguagePack {
  /** BCP-47 language code (e.g. "en", "zh", "hi", "es", "fr", "ar", "bn", "pt", "ru", "ur"). */
  code: string;
  /** Display name including English and native name (e.g. "Hindi (हिन्दी)"). */
  name: string;
  /** Reading direction used for layout, RTL cursor, and sweep/wipe progression. */
  direction: LanguageDirection;
  /** Writing system family for font selection, shaping, and syllable/weight timing. */
  script: LanguageScript;
  /** Tokenization strategy: whitespace for spaced scripts, Intl.Segmenter for CJK. */
  segmenter: SegmenterMode;
  /** At least 2 Google Font definitions (1 expressive display + 1 clean fallback). */
  fonts: readonly [LanguageFontDef, LanguageFontDef, ...LanguageFontDef[]];
  /** Default line-height multiplier relative to fontSize (extra headroom for tall scripts). */
  lineHeightMultiplier: number;
  /** True for cursive/ligature-dependent scripts where splitting glyphs breaks shaping. */
  connectedScript?: boolean;
  /** Optional normalization rules for trigger-word, color, NSFW, direction, and sentiment matching. */
  normalize?: LanguageNormalizeConfig;
  /** Map of existing Splat effect IDs to native-language trigger words. */
  effectTriggers: Partial<Record<EffectId, readonly string[]>>;
  /** Map of native-language color words to canonical English swatch keys (e.g. "red", "gold") or `#hex`. */
  colorWords?: Readonly<Record<string, string>>;
  /** Optional profanity list for torn-cardstock censor-tape / muted crimson styling. */
  nsfwWords?: readonly string[];
  /** Common articles, prepositions, pronouns, and conjunctions for 0.30x micro-pop damping & motif filtering. */
  functionWords?: readonly string[];
  /** Optional directional motion triggers ("up" | "down" | "left" | "right") for subtle verse drift. */
  directionWords?: Partial<Record<DirectionAxis, readonly string[]>>;
  /** Optional compact sentiment words driving MoodEngine valence and focal camera zoom. */
  sentimentWords?: LanguageSentimentWords;
  /** Map of native lyric words to canonical English icon keywords (e.g. "heart", "fire", "rain", "moon"). */
  iconWords?: Readonly<Record<string, string>>;
}

/**
 * Returns true when a script relies on connected shaping / ligatures and MUST
 * never be split into individual characters or given non-zero letterSpacing.
 */
export function isConnectedScript(script: LanguageScript): boolean {
  return script === "arabic" || script === "devanagari" || script === "bengali";
}
