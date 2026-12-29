export type DisplayFontId =
  | "default"
  | "dextor"
  | "movement-direct-black"
  | "movement-direct-thin"
  | "movement-indirect-black"
  | "movement-indirect-thin"
  | "amorpho"
  | "caprasimo";

export interface DisplayFont {
  id: DisplayFontId;
  label: string;
  family?: string; // @font-face family name (undefined for system default)
  url?: string;
  format?: "truetype" | "opentype";
  weight: string;
  letterSpacing: string;
  fontStack: string;
}

const SANS_FALLBACK =
  '"Bahnschrift Condensed", "Impact", "Arial Black", "Helvetica Neue", sans-serif';

const STORAGE_KEY = "lyrics-visualizer:display-font";

export const DISPLAY_FONTS: readonly DisplayFont[] = [
  {
    id: "default",
    label: "Default",
    weight: "900",
    letterSpacing: "-0.04em",
    fontStack: SANS_FALLBACK,
  },
  {
    id: "dextor",
    label: "Dextor",
    family: "LV-Dextor",
    url: "/fonts/Dextore-Regular-BF65d41bdcc7403.ttf",
    format: "truetype",
    weight: "400",
    letterSpacing: "-0.01em",
    fontStack: `"LV-Dextor", ${SANS_FALLBACK}`,
  },
  {
    id: "movement-direct-black",
    label: "Movement Direct Black",
    family: "LV-Movement-DirectBlack",
    url: "/fonts/Movement-DirectBlack.otf",
    format: "opentype",
    weight: "900",
    letterSpacing: "-0.02em",
    fontStack: `"LV-Movement-DirectBlack", ${SANS_FALLBACK}`,
  },
  {
    id: "movement-direct-thin",
    label: "Movement Direct Thin",
    family: "LV-Movement-DirectThin",
    url: "/fonts/Movement-DirectThin.otf",
    format: "opentype",
    weight: "200",
    letterSpacing: "0.01em",
    fontStack: `"LV-Movement-DirectThin", ${SANS_FALLBACK}`,
  },
  {
    id: "movement-indirect-black",
    label: "Movement Indirect Black",
    family: "LV-Movement-IndirectBlack",
    url: "/fonts/Movement-IndirectBlack.otf",
    format: "opentype",
    weight: "900",
    letterSpacing: "-0.02em",
    fontStack: `"LV-Movement-IndirectBlack", ${SANS_FALLBACK}`,
  },
  {
    id: "movement-indirect-thin",
    label: "Movement Indirect Thin",
    family: "LV-Movement-IndirectThin",
    url: "/fonts/Movement-IndirectThin.otf",
    format: "opentype",
    weight: "200",
    letterSpacing: "0.01em",
    fontStack: `"LV-Movement-IndirectThin", ${SANS_FALLBACK}`,
  },
  {
    id: "amorpho",
    label: "Amorpho",
    family: "LV-Amorpho",
    url: "/fonts/amorpho-envato.otf",
    format: "opentype",
    weight: "400",
    letterSpacing: "-0.01em",
    fontStack: `"LV-Amorpho", ${SANS_FALLBACK}`,
  },
  {
    id: "caprasimo",
    label: "Caprasimo",
    family: "LV-Caprasimo",
    url: "/fonts/Caprasimo-Regular.ttf",
    format: "truetype",
    weight: "400",
    letterSpacing: "-0.015em",
    fontStack: `"LV-Caprasimo", ${SANS_FALLBACK}`,
  },
];

let stylesInjected = false;

/**
 * Registers all local @font-face declarations with `font-display: swap`.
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
  style.setAttribute("data-lv-local-fonts", "true");
  style.textContent = rules;
  document.head.appendChild(style);
}

export function getDisplayFontById(id: string | null | undefined): DisplayFont {
  return DISPLAY_FONTS.find((f) => f.id === id) ?? DISPLAY_FONTS[0];
}

export function getSavedDisplayFont(): DisplayFont {
  try {
    return getDisplayFontById(window.localStorage.getItem(STORAGE_KEY));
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

export function nextDisplayFont(current: DisplayFontId, step: 1 | -1 = 1): DisplayFont {
  const idx = Math.max(
    0,
    DISPLAY_FONTS.findIndex((f) => f.id === current)
  );
  const nextIdx = (idx + step + DISPLAY_FONTS.length) % DISPLAY_FONTS.length;
  return DISPLAY_FONTS[nextIdx];
}

/**
 * Non-blocking `document.fonts.load` wrapper so Canvas only re-measures after
 * the font face is decoded (never throws or stalls rAF).
 */
export async function loadDisplayFont(font: DisplayFont): Promise<void> {
  if (!font.family || typeof document === "undefined" || !("fonts" in document)) {
    return;
  }
  try {
    await document.fonts.load(`${font.weight} 64px "${font.family}"`);
  } catch (err) {
    console.warn(`[fonts] failed to load ${font.label}:`, err);
  }
}
