import type { ThemeProfile } from "../types/contracts";

export interface ResolvedTheme {
  bg: string;
  fg: string;
  accent: string;
  accent2: string;
  fontStack: string;
  isLightBg: boolean;
  editorialLightBg: string;
  editorialLightFg: string;
  editorialDarkBg: string;
  editorialDarkFg: string;
}

const FONT_STACKS: Record<ThemeProfile["fontFamily"], string> = {
  grotesque: '"Helvetica Neue", "Segoe UI", Arial, ui-sans-serif, system-ui, sans-serif',
  geometric: '"Bahnschrift", "Avenir Next", "Segoe UI", ui-sans-serif, system-ui, sans-serif',
  editorial: 'Georgia, "Times New Roman", "Palatino Linotype", ui-serif, serif',
};

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length !== 6) {
    return [11, 11, 11];
  }
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return [11, 11, 11];
  }
  return [r, g, b];
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

function isLightHex(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.55;
}

export function resolveTheme(profile: ThemeProfile): ResolvedTheme {
  return {
    bg: profile.bg,
    fg: profile.fg,
    accent: profile.accent,
    accent2: profile.accent2,
    fontStack: FONT_STACKS[profile.fontFamily] ?? FONT_STACKS.grotesque,
    isLightBg: isLightHex(profile.bg),
    editorialLightBg: "#f2eee6",
    editorialLightFg: "#14161a",
    editorialDarkBg: "#12151c",
    editorialDarkFg: "#f2eee6",
  };
}
