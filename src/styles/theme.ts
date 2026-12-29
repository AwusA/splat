import type { ThemeProfile } from "../types/contracts";

export interface ResolvedTheme {
  bg: string;
  fg: string;
  accent: string;
  accent2: string;
  mutedAccent: string;
  fontStack: string;
  condensedStack: string;
  swissStack: string;
  isLightBg: boolean;
  editorialLightBg: string;
  editorialLightFg: string;
  editorialDarkBg: string;
  editorialDarkFg: string;
  neonPrimaryBg: string;
  neonSecondaryBg: string;
  neonInk: string;
  neonAccent: string;
}

const FONT_STACKS: Record<ThemeProfile["fontFamily"], string> = {
  grotesque: '"Helvetica Neue", "Segoe UI", Arial, ui-sans-serif, system-ui, sans-serif',
  geometric: '"Bahnschrift", "Avenir Next", "Segoe UI", ui-sans-serif, system-ui, sans-serif',
  editorial: '"Helvetica Neue", "Arial Narrow", "Segoe UI", ui-sans-serif, sans-serif',
};

const CONDENSED_STACK =
  '"Bahnschrift Condensed", "DIN Condensed", "Arial Narrow", "Impact", ui-sans-serif, sans-serif';
const SWISS_STACK =
  '"Helvetica Neue", "Inter", "Segoe UI", Arial, ui-sans-serif, sans-serif';

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length !== 6) {
    return [17, 17, 17];
  }
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return [17, 17, 17];
  }
  return [r, g, b];
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

function relativeLuminance(rgb: [number, number, number]): number {
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(rgb[0]) + 0.7152 * toLin(rgb[1]) + 0.0722 * toLin(rgb[2]);
}

function rgbToHsl(rgb: [number, number, number]): [number, number, number] {
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  const d = max - min;
  if (d < 1e-5) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (Math.abs(max - r) < 1e-5) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (Math.abs(max - g) < 1e-5) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return [(h + 360) % 360, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(1, s));
  const ll = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c * 0.5;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hh < 60) [r1, g1, b1] = [c, x, 0];
  else if (hh < 120) [r1, g1, b1] = [x, c, 0];
  else if (hh < 180) [r1, g1, b1] = [0, c, x];
  else if (hh < 240) [r1, g1, b1] = [0, x, c];
  else if (hh < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  const toByte = (v: number) => Math.round(Math.max(0, Math.min(255, (v + m) * 255)));
  return `#${toByte(r1).toString(16).padStart(2, "0")}${toByte(g1).toString(16).padStart(2, "0")}${toByte(b1).toString(16).padStart(2, "0")}`;
}

/**
 * Automatic high-contrast inverted text ink for tight solid color bars.
 */
export function pickInkForBg(hex: string): "#111111" | "#f2f2f0" {
  return relativeLuminance(hexToRgb(hex)) > 0.34 ? "#111111" : "#f2f2f0";
}

/**
 * Desaturates and warms the album accent into a disciplined single Swiss highlight.
 */
export function muteAccent(hex: string): string {
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  const mutedS = Math.min(0.46, Math.max(0.24, s * 0.58));
  const mutedL = Math.min(0.56, Math.max(0.42, l));
  return hslToHex(h, mutedS, mutedL);
}

/**
 * Deep midnight blue (#08144a) / deep crimson (#4a0616) neon backdrops ordered by album hue.
 */
export function neonBackdropFromTheme(profile: ThemeProfile): {
  primary: string;
  secondary: string;
  ink: string;
  accent: string;
} {
  const [h] = rgbToHsl(hexToRgb(profile.accent));
  const isWarm = h < 55 || h > 300;
  if (isWarm) {
    return {
      primary: "#4a0616",
      secondary: "#08144a",
      ink: "#ffe600",
      accent: "#00f0ff",
    };
  }
  return {
    primary: "#08144a",
    secondary: "#4a0616",
    ink: "#00f0ff",
    accent: "#ffe600",
  };
}

export function resolveTheme(profile: ThemeProfile): ResolvedTheme {
  const neon = neonBackdropFromTheme(profile);
  return {
    bg: profile.bg,
    fg: profile.fg,
    accent: profile.accent,
    accent2: profile.accent2,
    mutedAccent: muteAccent(profile.accent),
    fontStack: FONT_STACKS[profile.fontFamily] ?? FONT_STACKS.grotesque,
    condensedStack: CONDENSED_STACK,
    swissStack: SWISS_STACK,
    isLightBg: relativeLuminance(hexToRgb(profile.bg)) > 0.35,
    editorialLightBg: "#e8dfd7",
    editorialLightFg: "#152028",
    editorialDarkBg: "#152028",
    editorialDarkFg: "#e8dfd7",
    neonPrimaryBg: neon.primary,
    neonSecondaryBg: neon.secondary,
    neonInk: neon.ink,
    neonAccent: neon.accent,
  };
}
