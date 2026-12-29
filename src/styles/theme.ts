import type { ThemeProfile } from "../types/contracts";

export interface ResolvedTheme {
  bg: string;
  fg: string;
  accent: string;
  accent2: string;
  mutedAccent: string;
  charcoal: string;
  cream: string;
  editorialCream: string;
  editorialSlate: string;
  fontStack: string;
  geometricStack: string;
  swissStack: string;
  isLightBg: boolean;
}

const FONT_STACKS: Record<ThemeProfile["fontFamily"], string> = {
  grotesque: '"Helvetica Neue", "Segoe UI", Arial, ui-sans-serif, system-ui, sans-serif',
  geometric: '"Bahnschrift", "Avenir Next", "Segoe UI", ui-sans-serif, system-ui, sans-serif',
  editorial: '"Helvetica Neue", "Arial Narrow", "Segoe UI", ui-sans-serif, sans-serif',
};

const GEOMETRIC_STACK =
  '"Bahnschrift", "DIN Condensed", "Helvetica Neue", "Segoe UI", Arial, ui-sans-serif, sans-serif';
const SWISS_STACK = '"Helvetica Neue", "Inter", "Segoe UI", Arial, ui-sans-serif, sans-serif';

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length !== 6) return [17, 17, 17];
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [17, 17, 17];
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

/** High-contrast inverted text ink for any solid background bar/surface. */
export function pickInkForBg(hex: string): "#111111" | "#f4f1ea" {
  return relativeLuminance(hexToRgb(hex)) > 0.34 ? "#111111" : "#f4f1ea";
}

/** Desaturates/warms album accent for Swiss editorial typography. */
export function muteAccent(hex: string): string {
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  return hslToHex(h, Math.min(0.46, Math.max(0.24, s * 0.56)), Math.min(0.56, Math.max(0.4, l)));
}

/** Scales an accent color's HSL saturation tastefully for mood modulation. */
export function scaleHexSaturation(hex: string, factor: number): string {
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  const scaled = Math.max(0.08, Math.min(0.96, s * Math.max(0, factor)));
  return hslToHex(h, scaled, l);
}

export function resolveTheme(profile: ThemeProfile): ResolvedTheme {
  return {
    bg: profile.bg,
    fg: profile.fg,
    accent: profile.accent,
    accent2: profile.accent2,
    mutedAccent: muteAccent(profile.accent),
    charcoal: "#111111",
    cream: "#f4f1ea",
    editorialCream: "#e8dfd7",
    editorialSlate: "#152028",
    fontStack: FONT_STACKS[profile.fontFamily] ?? FONT_STACKS.grotesque,
    geometricStack: GEOMETRIC_STACK,
    swissStack: SWISS_STACK,
    isLightBg: relativeLuminance(hexToRgb(profile.bg)) > 0.35,
  };
}
