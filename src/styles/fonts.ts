export type DisplayFontId =
  | "caprasimo"
  | "syne"
  | "anton"
  | "archivo-black"
  | "bricolage"
  | "instrument-serif"
  | "space-grotesk"
  | "rubik-mono"
  | "cairo"
  | "system-condensed";

export interface DisplayFont {
  id: DisplayFontId;
  label: string;
  family?: string; // CSS font-family name
  url?: string; // Local bundled font URL
  format?: "truetype" | "opentype";
  googleSpec?: string; // Google Fonts css2 family query parameter
  weight: string;
  letterSpacing: string;
  fontStack: string;
}

const SANS_FALLBACK =
  '"LV-Caprasimo", "Bahnschrift Condensed", "Impact", "Arial Black", "Helvetica Neue", sans-serif';

export const ARABIC_FONT_STACK =
  '"Cairo", "Segoe UI", "Tahoma", "Noto Sans Arabic", sans-serif';

const STORAGE_KEY = "splat:display-font";
const LEGACY_STORAGE_KEY = "lyrics-visualizer:display-font";

export const DISPLAY_FONTS: readonly DisplayFont[] = [
  {
    id: "caprasimo",
    label: "Caprasimo (Default)",
    family: "LV-Caprasimo",
    url: "/fonts/Caprasimo-Regular.ttf",
    format: "truetype",
    weight: "400",
    letterSpacing: "-0.015em",
    fontStack: `"LV-Caprasimo", "Bahnschrift Condensed", "Impact", "Arial Black", sans-serif`,
  },
  {
    id: "syne",
    label: "Syne ExtraBold",
    family: "Syne",
    googleSpec: "Syne:wght@800",
    weight: "800",
    letterSpacing: "-0.03em",
    fontStack: `"Syne", ${SANS_FALLBACK}`,
  },
  {
    id: "anton",
    label: "Anton",
    family: "Anton",
    googleSpec: "Anton",
    weight: "400",
    letterSpacing: "-0.01em",
    fontStack: `"Anton", ${SANS_FALLBACK}`,
  },
  {
    id: "archivo-black",
    label: "Archivo Black",
    family: "Archivo Black",
    googleSpec: "Archivo+Black",
    weight: "400",
    letterSpacing: "-0.03em",
    fontStack: `"Archivo Black", ${SANS_FALLBACK}`,
  },
  {
    id: "bricolage",
    label: "Bricolage Grotesque",
    family: "Bricolage Grotesque",
    googleSpec: "Bricolage+Grotesque:wght@800",
    weight: "800",
    letterSpacing: "-0.03em",
    fontStack: `"Bricolage Grotesque", ${SANS_FALLBACK}`,
  },
  {
    id: "instrument-serif",
    label: "Instrument Serif",
    family: "Instrument Serif",
    googleSpec: "Instrument+Serif",
    weight: "400",
    letterSpacing: "-0.01em",
    fontStack: `"Instrument Serif", "Georgia", serif`,
  },
  {
    id: "space-grotesk",
    label: "Space Grotesk",
    family: "Space Grotesk",
    googleSpec: "Space+Grotesk:wght@700",
    weight: "700",
    letterSpacing: "-0.03em",
    fontStack: `"Space Grotesk", ${SANS_FALLBACK}`,
  },
  {
    id: "rubik-mono",
    label: "Rubik Mono One",
    family: "Rubik Mono One",
    googleSpec: "Rubik+Mono+One",
    weight: "400",
    letterSpacing: "-0.05em",
    fontStack: `"Rubik Mono One", ${SANS_FALLBACK}`,
  },
  {
    id: "cairo",
    label: "Cairo (Arabic/Latin)",
    family: "Cairo",
    googleSpec: "Cairo:wght@700;800",
    weight: "800",
    letterSpacing: "0px",
    fontStack: `"Cairo", ${SANS_FALLBACK}`,
  },
  {
    id: "system-condensed",
    label: "System Condensed",
    weight: "900",
    letterSpacing: "-0.04em",
    fontStack: '"Bahnschrift Condensed", "Impact", "Arial Black", "Helvetica Neue", sans-serif',
  },
];

let stylesInjected = false;
const injectedGoogleSpecs = new Set<string>();
let arabicLoadedPromise: Promise<void> | null = null;

/**
 * Registers local @font-face declarations with `font-display: swap`.
 */
export function injectLocalFontStyles(): void {
  if (stylesInjected || typeof document === "undefined") return;
  stylesInjected = true;

  const rules = DISPLAY_FONTS.filter((f) => f.family && f.url)
    .map(
      (f) => `@font-face {
  font-family: "${f.family}";
  src: url("${f.url}") format("${f.format}");
  font-weight: ${f.weight};
  font-style: normal;
  font-display: swap;
}`
    )
    .join("\n");

  const style = document.createElement("style");
  style.setAttribute("data-splat-local-fonts", "true");
  style.textContent = rules;
  document.head.appendChild(style);
}

function injectGoogleFontLink(spec: string): void {
  if (typeof document === "undefined" || injectedGoogleSpecs.has(spec)) return;
  injectedGoogleSpecs.add(spec);

  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${spec}&display=swap`;
  link.setAttribute("data-splat-gfont", spec);
  document.head.appendChild(link);
}

export function getDisplayFontById(id: string | null | undefined): DisplayFont {
  return DISPLAY_FONTS.find((f) => f.id === id) ?? DISPLAY_FONTS[0];
}

export function getSavedDisplayFont(): DisplayFont {
  try {
    const saved =
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_STORAGE_KEY);
    return getDisplayFontById(saved);
  } catch {
    return DISPLAY_FONTS[0];
  }
}

export function saveDisplayFont(id: DisplayFontId): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // ignore storage errors
  }
}

export function selectDisplayFont(id: DisplayFontId): DisplayFont {
  return getDisplayFontById(id);
}

export function nextDisplayFont(current: DisplayFontId, step: 1 | -1 = 1): DisplayFont {
  const idx = Math.max(
    0,
    DISPLAY_FONTS.findIndex((f) => f.id === current)
  );
  const nextIdx = (idx + step + DISPLAY_FONTS.length) % DISPLAY_FONTS.length;
  return DISPLAY_FONTS[nextIdx];
}

/**
 * Reusable lazy Google Font loader shared by DisplayFont selection and language packs.
 * Deduplicates `<link>` tags, never throws, and falls back gracefully when offline.
 */
export async function loadGoogleFontSpec(
  family: string,
  googleSpec: string,
  weight = "700"
): Promise<void> {
  if (!family || !googleSpec || typeof document === "undefined" || !("fonts" in document)) {
    return;
  }
  injectGoogleFontLink(googleSpec);
  try {
    await document.fonts.load(`${weight} 64px "${family}"`);
  } catch (err) {
    console.warn(`[fonts] failed to load Google Font ${family}:`, err);
  }
}

/**
 * Non-blocking font loader (injects Google Fonts stylesheet lazily on demand).
 * Never throws or stalls rAF; gracefully falls back offline.
 */
export async function loadDisplayFont(font: DisplayFont): Promise<void> {
  if (!font.family || typeof document === "undefined" || !("fonts" in document)) {
    return;
  }
  if (font.googleSpec) {
    return loadGoogleFontSpec(font.family, font.googleSpec, font.weight);
  }
  try {
    await document.fonts.load(`${font.weight} 64px "${font.family}"`);
  } catch (err) {
    console.warn(`[fonts] failed to load ${font.label}:`, err);
  }
}

/**
 * Lazily ensures Cairo (Arabic + Latin) is loaded when an Arabic lyric appears.
 */
export function ensureArabicFontLoaded(): Promise<void> {
  if (arabicLoadedPromise) return arabicLoadedPromise;
  const cairo = getDisplayFontById("cairo");
  arabicLoadedPromise = loadDisplayFont(cairo);
  return arabicLoadedPromise;
}
