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

export type OklabColor = [number, number, number];

function srgbToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function linearToSrgbByte(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  const s = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.round(Math.max(0, Math.min(255, s * 255)));
}

/** Converts #RRGGBB sRGB hex into perceptual Oklab (L, a, b) so polarity flips avoid muddy gray midpoints. */
export function hexToOklab(hex: string): OklabColor {
  const [r8, g8, b8] = hexToRgb(hex);
  const r = srgbToLinear(r8);
  const g = srgbToLinear(g8);
  const b = srgbToLinear(b8);

  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  return [
    0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  ];
}

export function oklabToHex(lab: OklabColor): string {
  const [L, a, b] = lab;
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  const rb = linearToSrgbByte(r);
  const gb = linearToSrgbByte(g);
  const bb = linearToSrgbByte(bl);
  return `#${rb.toString(16).padStart(2, "0")}${gb.toString(16).padStart(2, "0")}${bb.toString(16).padStart(2, "0")}`;
}

export function lerpOklab(from: OklabColor, to: OklabColor, t: number): OklabColor {
  const k = Math.max(0, Math.min(1, t));
  return [
    from[0] + (to[0] - from[0]) * k,
    from[1] + (to[1] - from[1]) * k,
    from[2] + (to[2] - from[2]) * k,
  ];
}

export function mixHexOklab(fromHex: string, toHex: string, t: number): string {
  if (t <= 0) return fromHex;
  if (t >= 1) return toHex;
  return oklabToHex(lerpOklab(hexToOklab(fromHex), hexToOklab(toHex), t));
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
