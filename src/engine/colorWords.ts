import { lookupPackColorToken, type LanguagePack } from "./languages";
import { normalizeLyricToken } from "./lyricNormalize";
import { hexToRgb } from "../styles/theme";

export interface ColorWordSpec {
  onDark: string;
  onLight: string;
}

/**
 * Curated whole-word colour map with light, soft, desaturated print-ink tints
 * blended toward warm cream (onDark) or deep charcoal (onLight) so nothing ever
 * looks neon or disappears into the canvas.
 */
const COLOR_WORD_MAP: Record<string, ColorWordSpec> = {
  // Reds
  red: { onDark: "#dca2a2", onLight: "#8a4242" },
  crimson: { onDark: "#d4969e", onLight: "#80343f" },
  scarlet: { onDark: "#e0a098", onLight: "#944038" },
  ruby: { onDark: "#d694a4", onLight: "#84364a" },
  cherry: { onDark: "#dba0a8", onLight: "#8c3d48" },
  burgundy: { onDark: "#c7929c", onLight: "#6f3340" },
  maroon: { onDark: "#c49498", onLight: "#6c363b" },

  // Blues
  blue: { onDark: "#a6c2dc", onLight: "#3b5f80" },
  azure: { onDark: "#a4cadf", onLight: "#366582" },
  cobalt: { onDark: "#9eb8d9", onLight: "#37557d" },
  navy: { onDark: "#9ba9c4", onLight: "#2e3e5c" },
  indigo: { onDark: "#aba8d6", onLight: "#444078" },
  sapphire: { onDark: "#9fb9da", onLight: "#34547e" },
  cyan: { onDark: "#a0d4d8", onLight: "#2f6d73" },
  teal: { onDark: "#9ec8c6", onLight: "#2f6361" },
  turquoise: { onDark: "#9fd4ce", onLight: "#2c6d66" },

  // Greens
  green: { onDark: "#adc8ad", onLight: "#446945" },
  emerald: { onDark: "#9ec9b4", onLight: "#316950" },
  jade: { onDark: "#a2c6b6", onLight: "#386452" },
  mint: { onDark: "#b2d6c4", onLight: "#3d7058" },
  olive: { onDark: "#bec49e", onLight: "#596039" },
  sage: { onDark: "#b4c4b2", onLight: "#4a5f49" },

  // Yellows & Golds
  yellow: { onDark: "#e6dca4", onLight: "#7c6f2f" },
  amber: { onDark: "#e2c89c", onLight: "#805f2c" },
  gold: { onDark: "#e2cf9e", onLight: "#7c6328" },
  golden: { onDark: "#e2cf9e", onLight: "#7c6328" },
  honey: { onDark: "#e0cb9e", onLight: "#7d622b" },
  ochre: { onDark: "#d8bd96", onLight: "#76572e" },

  // Oranges & Warm corals
  orange: { onDark: "#e2b89a", onLight: "#8c5432" },
  peach: { onDark: "#e8c8b4", onLight: "#8a5a40" },
  coral: { onDark: "#e4b2a8", onLight: "#8c4a3f" },
  tangerine: { onDark: "#e5b694", onLight: "#90512a" },
  apricot: { onDark: "#e6c4a6", onLight: "#885936" },
  rust: { onDark: "#cfa08e", onLight: "#784231" },

  // Purples
  purple: { onDark: "#c2b0d4", onLight: "#5b4475" },
  violet: { onDark: "#c0aed8", onLight: "#58407a" },
  lavender: { onDark: "#cdc0de", onLight: "#65537c" },
  lilac: { onDark: "#d0bddc", onLight: "#6b5079" },
  plum: { onDark: "#bfa2bd", onLight: "#613d5e" },
  amethyst: { onDark: "#c4aed6", onLight: "#5d4375" },
  mauve: { onDark: "#c9b0be", onLight: "#67495b" },

  // Pinks
  pink: { onDark: "#e4bcd0", onLight: "#874b68" },
  rose: { onDark: "#dfb4be", onLight: "#824454" },
  magenta: { onDark: "#dca8cc", onLight: "#7f3c6b" },
  blush: { onDark: "#e6c6cc", onLight: "#85525b" },
  fuchsia: { onDark: "#daaad0", onLight: "#7d3d6f" },

  // Whites & Creams
  white: { onDark: "#f6f4ef", onLight: "#6e6a62" },
  ivory: { onDark: "#f3eee2", onLight: "#6b6352" },
  pearl: { onDark: "#eae6e1", onLight: "#635f59" },
  alabaster: { onDark: "#f0ece3", onLight: "#696459" },

  // Greys & Silvers
  grey: { onDark: "#b8bdc4", onLight: "#52575e" },
  gray: { onDark: "#b8bdc4", onLight: "#52575e" },
  silver: { onDark: "#c6ccd4", onLight: "#555c66" },
  ash: { onDark: "#b4b8b8", onLight: "#525656" },
  slate: { onDark: "#a8b4c2", onLight: "#445160" },
  charcoal: { onDark: "#9aa0a8", onLight: "#363b42" },

  // Browns & Metallics
  brown: { onDark: "#c4a892", onLight: "#634835" },
  copper: { onDark: "#d4a88e", onLight: "#784930" },
  bronze: { onDark: "#cbb090", onLight: "#6c5234" },
  chestnut: { onDark: "#c6a08e", onLight: "#684232" },
  sepia: { onDark: "#c8b29a", onLight: "#66503a" },
  hazel: { onDark: "#c6b294", onLight: "#665236" },

  // Darks (kept readable as cool slate-charcoal so they never vanish on dark bg)
  black: { onDark: "#8f98a6", onLight: "#202226" },
  obsidian: { onDark: "#8a92a4", onLight: "#1e2029" },
  ebony: { onDark: "#948f9a", onLight: "#262129" },
  onyx: { onDark: "#8d95a0", onLight: "#1f2328" },
};

function hexLuma(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function mixHex(aHex: string, bHex: string, t: number): string {
  const k = Math.max(0, Math.min(1, t));
  const [ar, ag, ab] = hexToRgb(aHex);
  const [br, bg, bb] = hexToRgb(bHex);
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const b = Math.round(ab + (bb - ab) * k);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

/**
 * Resolves a canonical color token (e.g. "red", "gold") or direct `#hex` string
 * to a curated `ColorWordSpec`.
 */
export function getColorSpecByToken(token: string): ColorWordSpec | null {
  const clean = token.trim().toLowerCase();
  if (!clean) return null;
  if (COLOR_WORD_MAP[clean]) return COLOR_WORD_MAP[clean];
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/.test(clean)) {
    return {
      onDark: mixHex("#f4f2ee", clean, 0.52),
      onLight: mixHex("#181818", clean, 0.58),
    };
  }
  return null;
}

/**
 * Exact whole-word lookup using the active `LanguagePack` (with prefix/suffix fallbacks),
 * preserving English `COLOR_WORD_MAP` behavior verbatim. Never performs substring matching.
 */
export function matchColorWord(rawWord: string, pack?: LanguagePack): ColorWordSpec | null {
  if (pack && pack.code !== "en") {
    const token = lookupPackColorToken(rawWord, pack);
    if (token) {
      return getColorSpecByToken(token);
    }
  }
  const clean = normalizeLyricToken(rawWord);
  if (clean.length < 3) return null;
  return COLOR_WORD_MAP[clean] ?? null;
}

/**
 * Resolves a soft, readable tint for the current surface ink and gently softens
 * it toward `fgHex` when mood saturation drops below 1.0x.
 */
export function resolveColorWordTint(
  spec: ColorWordSpec,
  fgHex: string,
  saturationScale: number
): string {
  const base = hexLuma(fgHex) > 0.4 ? spec.onDark : spec.onLight;
  const satClamp = Math.max(0, Math.min(1, saturationScale));
  const mix = 0.35 + 0.65 * satClamp;
  return mix >= 0.995 ? base : mixHex(fgHex, base, mix);
}
