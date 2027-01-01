# Contributing a Language Pack

Add a new language to Splat in ~5 minutes with zero translation APIs or backend changes.

## 1. Copy the template

Create `src/engine/languages/packs/<code>.ts` (use a BCP-47 code like `ja.ts`, `ko.ts`, `tr.ts`):

```ts
import type { LanguagePack } from "../types";

export const xx: LanguagePack = {
  code: "xx",
  name: "Language Name (Native Name)",
  direction: "ltr", // or "rtl"
  script: "latin", // "latin" | "cjk" | "devanagari" | "bengali" | "arabic" | "cyrillic"
  segmenter: "whitespace", // or "intl-segmenter" for spaceless scripts
  connectedScript: false, // true for Arabic, Urdu, Devanagari, Bengali
  fonts: [
    {
      name: "Expressive Display Font",
      family: "Display Font Name",
      googleSpec: "Display+Font+Name:wght@700;800",
      weights: [700, 800],
      role: "display",
      fallbackStack: '"Fallback Font Name", system-ui, sans-serif',
      letterSpacing: "0px", // ALWAYS "0px" for connected/cursive & CJK scripts
    },
    {
      name: "Clean Fallback Font",
      family: "Fallback Font Name",
      googleSpec: "Fallback+Font+Name:wght@600;800",
      weights: [600, 800],
      role: "fallback",
      fallbackStack: "system-ui, sans-serif",
      letterSpacing: "0px",
    },
  ],
  lineHeightMultiplier: 1.0, // Use >= 1.30 for Indic/Arabic, >= 1.50 for Nastaliq Urdu
  normalize: {
    stripDiacritics: true,
    foldArabicForms: false, // true for Arabic/Urdu (أ/إ/آ→ا, ى→ي/ی, ة→ه, strip tashkeel/tatweel)
    lowercase: true,
    stripPrefixes: [], // e.g. ["وال", "بال", "ال", "و"] for Arabic (stem length must stay >= 2)
    suffixes: [],
  },
  effectTriggers: {
    heat: ["..."],
    freeze: ["..."],
    "wet-drip": ["..."],
    heartbeat: ["..."],
    "snap-split": ["..."],
    "float-drift": ["..."],
    "fade-ghost": ["..."],
    "soft-whisper": ["..."],
    "loud-lift": ["..."],
    echo: ["..."],
    "warm-glow": ["..."],
    "soft-blur": ["..."],
    heavy: ["..."],
    electric: ["..."],
    "spin-dizzy": ["..."],
    "sharp-cut": ["..."],
    "spacing-expand": ["..."],
    "spacing-tighten": ["..."],
    "metallic-foil": ["..."],
    "crystal-facet": ["..."],
    "wood-block": ["..."],
    "chalk-dust": ["..."],
    "neon-risograph": ["..."],
    "fabric-stitch": ["..."],
    "elastic-bounce": ["..."],
    "quake-rumble": ["..."],
    "rewind-tape": ["..."],
    "redact-stamp": ["..."],
    "bloom-grow": ["..."],
    "tangle-scribble": ["..."],
    "liquid-wave": ["..."],
  },
  colorWords: {
    // Map native words to Splat's canonical English swatch keys (or #hex)
    // red, crimson, blue, azure, green, emerald, yellow, gold, orange, purple, pink, white, gray, silver, brown, black
  },
  functionWords: [
    // Common articles, prepositions, pronouns & conjunctions (0.30x micro-pop damping & motif filtering)
  ],
  nsfwWords: [
    // Optional profanity list for torn-cardstock censor-tape / muted crimson styling
  ],
  directionWords: {
    // Optional subtle verse drift triggers
    up: [],
    down: [],
    left: [],
    right: [],
  },
  sentimentWords: {
    // Optional compact valence lexicon driving MoodEngine & focal camera zoom
    positive: [],
    negative: [],
  },
  iconWords: {
    // Optional map of native lyric words to canonical English icon keywords (e.g. "heart", "fire", "rain", "moon")
  },
};
```

## 2. Translate trigger words

Map natural, high-frequency lyric words directly to Splat's existing `WordEffectKind` IDs (defined in `src/engine/wordEffects.ts`). Do not invent new effect IDs.

## 3. Add at least 2 Google Fonts

Include:
1. One expressive **display** font matching Splat's bold kinetic poster feel.
2. One clean high-legibility **fallback** font, plus local OS system fallbacks for offline use.

## 4. Register in `index.ts`

1. Import your pack in `src/engine/languages/index.ts`.
2. Add it to `LANGUAGE_PACKS`.
3. If the language shares a script with another pack (e.g. Spanish/French/Portuguese or Arabic/Urdu), add a lightweight Unicode or stopword cue inside `detectLanguageCode`.

## 5. Verify

Run:

```bash
npm run build
```

All typography effects remain strictly stepped "on 3s" (8 fps), and connected scripts (`arabic`, `devanagari`, `bengali`) are always drawn as contiguous shaped runs with `letterSpacing: "0px"`.
