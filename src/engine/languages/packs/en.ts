import type { LanguagePack } from "../types";

/**
 * English starter pack.
 * NOTE: Full English semantic rules remain in `src/engine/wordEffects.ts` (`WORD_RULES`)
 * so existing English behavior is 100% preserved.
 */
export const en: LanguagePack = {
  code: "en",
  name: "English",
  direction: "ltr",
  script: "latin",
  segmenter: "whitespace",
  fonts: [
    {
      name: "Caprasimo",
      family: "LV-Caprasimo",
      weights: [400],
      role: "display",
      fallbackStack: '"Bahnschrift Condensed", "Impact", "Arial Black", sans-serif',
      letterSpacing: "-0.015em",
    },
    {
      name: "Syne",
      family: "Syne",
      googleSpec: "Syne:wght@800",
      weights: [800],
      role: "fallback",
      fallbackStack: '"Helvetica Neue", Arial, sans-serif',
      letterSpacing: "-0.03em",
    },
  ],
  lineHeightMultiplier: 1.04,
  normalize: {
    stripDiacritics: false,
    lowercase: true,
  },
  effectTriggers: {
    heat: ["fire", "burn", "flame", "hot", "blaze"],
    freeze: ["cold", "ice", "freeze", "frozen", "snow"],
    "wet-drip": ["rain", "cry", "tears", "drip", "melt"],
    heartbeat: ["heart", "heartbeat", "pulse"],
    "snap-split": ["break", "broken", "split", "apart"],
    "float-drift": ["fly", "float", "sky", "cloud", "air"],
    "fade-ghost": ["fade", "ghost", "vanish", "silence", "whisper"],
    "soft-whisper": ["tiny", "little", "soft", "hush"],
    "loud-lift": ["loud", "scream", "shout", "huge", "big"],
    echo: ["echo", "again", "shadow", "mirror"],
    "warm-glow": ["glow", "shine", "bright"],
    "soft-blur": ["dream", "fog", "blurry"],
    heavy: ["heavy", "weight", "stone", "sink", "gravity"],
    electric: ["spark", "shock", "electric", "glitch"],
    "spin-dizzy": ["spin", "dizzy", "spiral", "turn"],
    "sharp-cut": ["cut", "slice", "sharp", "knife", "blade"],
    "spacing-expand": ["slow", "wide", "stretch", "far", "alone"],
    "spacing-tighten": ["close", "tight", "squeeze", "trapped"],
    "metallic-foil": ["gold", "golden", "silver", "chrome"],
    "crystal-facet": ["diamond", "crystal", "glass"],
    "wood-block": ["wood", "forest", "timber"],
    "chalk-dust": ["dust", "sand", "ash", "chalk"],
    "neon-risograph": ["neon", "laser"],
    "fabric-stitch": ["silk", "velvet", "thread", "stitch"],
    "elastic-bounce": ["bounce", "jump", "spring"],
    "quake-rumble": ["shake", "quake", "thunder", "crash", "boom"],
    "rewind-tape": ["rewind", "reverse", "yesterday"],
    "redact-stamp": ["secret", "lie", "lies", "erase"],
    "bloom-grow": ["grow", "bloom", "flower", "blossom"],
    "tangle-scribble": ["mess", "chaos", "crazy", "lost"],
    "liquid-wave": ["wave", "waves", "ocean", "tide"],
  },
};
