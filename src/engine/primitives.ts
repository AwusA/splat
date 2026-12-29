import type { LayoutMove } from "../styles/presets";
import { hexToRgba, pickInkForBg, type ResolvedTheme } from "../styles/theme";
import type { AudioBands } from "../types/contracts";

const MAX_VISUAL_ROWS = 3;
const FEATHER_HALF_PCT = 19; // ~38% feathered transition zone (ONLY for feathered-spotlight)

const measureCanvas = document.createElement("canvas");
const measureCtx = measureCanvas.getContext("2d");

export interface CompositionInstance {
  el: HTMLDivElement;
  move: LayoutMove;
  bgHex: string;
  fgHex: string;
  cameraRotationDeg: number;
  update(nowMs: number, progress: number, bands: AudioBands, isPlaying: boolean, beatFlash: number): void;
}

export interface CompositionBuildInput {
  move: LayoutMove;
  currentLine: string;
  nextLine: string;
  theme: ResolvedTheme;
  viewportW: number;
  viewportH: number;
  lineParity: number;
  surfaceInverted: boolean;
  highContrast: boolean;
}

function wrapFullLine(text: string, fontCss: string, maxWidthPx: number, maxRows = MAX_VISUAL_ROWS): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  if (words.length === 1 || maxWidthPx <= 0 || !measureCtx) {
    return [clean];
  }
  measureCtx.font = fontCss;
  const fullWidth = measureCtx.measureText(clean).width;
  if (fullWidth <= maxWidthPx) {
    return [clean];
  }
  const numRows = Math.min(maxRows, Math.max(2, Math.ceil(fullWidth / maxWidthPx)));
  const targetWidth = Math.min(maxWidthPx, (fullWidth / numRows) * 1.12);
  const rows: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    const w = measureCtx.measureText(candidate).width;
    const canWrap = rows.length + 1 < maxRows;
    if (canWrap && (w > maxWidthPx || w > targetWidth)) {
      rows.push(current);
      current = words[i];
    } else {
      current = candidate;
    }
  }
  rows.push(current);
  return rows;
}

function fitFontSize(text: string, maxWidthPx: number, basePx: number, minPx = 24): number {
  const len = Math.max(1, text.trim().length);
  if (len <= 18) return basePx;
  if (len <= 32) return Math.max(minPx, basePx * 0.86);
  if (len <= 48) return Math.max(minPx, basePx * 0.72);
  return Math.max(minPx, Math.min(basePx * 0.62, (maxWidthPx / len) * 2.2));
}

function makeLayerRoot(): HTMLDivElement {
  const el = document.createElement("div");
  el.style.position = "absolute";
  el.style.inset = "0";
  el.style.display = "flex";
  el.style.flexDirection = "column";
  el.style.alignItems = "center";
  el.style.justifyContent = "center";
  el.style.boxSizing = "border-box";
  el.style.overflow = "hidden";
  el.style.willChange = "transform, opacity, clip-path";
  return el;
}

// ---------------------------------------------------------------------------
// 1. Knockout Bar Stack (video_1) — tight inverted bars with crisp clip-path wipes
// ---------------------------------------------------------------------------
function buildKnockoutBars(input: CompositionBuildInput): CompositionInstance {
  const { currentLine, theme, viewportW, lineParity, surfaceInverted, highContrast } = input;
  const bgHex = surfaceInverted ? theme.cream : theme.charcoal;
  const fgHex = surfaceInverted ? theme.charcoal : theme.cream;
  const accentA = highContrast ? theme.cream : theme.accent;
  const accentB = highContrast ? "#ffe600" : theme.accent2;

  const el = makeLayerRoot();
  el.style.padding = "6vh 6vw";
  el.style.gap = "10px";

  const basePx = Math.max(30, Math.min(82, viewportW * 0.062));
  const fontSize = fitFontSize(currentLine, viewportW * 0.84, basePx, 28);
  const maxW = viewportW * 0.82;
  const rows = wrapFullLine(
    currentLine.toUpperCase(),
    `900 ${fontSize.toFixed(1)}px ${theme.geometricStack}`,
    maxW,
    4
  );

  const barPalette = surfaceInverted
    ? [theme.charcoal, accentA, accentB]
    : [theme.cream, accentA, accentB];

  const items: { bar: HTMLDivElement; charStart: number; charEnd: number }[] = [];
  const totalChars = Math.max(1, rows.reduce((s, r) => s + Math.max(1, r.length), 0));
  let cursor = 0;

  rows.forEach((rowText, idx) => {
    const bar = document.createElement("div");
    bar.textContent = rowText;
    bar.style.display = "inline-block";
    bar.style.whiteSpace = "nowrap";
    bar.style.fontFamily = theme.geometricStack;
    bar.style.fontSize = `${fontSize.toFixed(1)}px`;
    bar.style.fontWeight = "900";
    bar.style.lineHeight = "0.96";
    bar.style.letterSpacing = "-0.04em";
    bar.style.padding = "0.08em 0.2em 0.04em 0.2em";
    bar.style.willChange = "clip-path, transform";

    const bareRow = rows.length >= 2 && (lineParity + idx) % 4 === 0;
    if (bareRow) {
      bar.style.background = "transparent";
      bar.style.color = fgHex;
    } else {
      const barBg = barPalette[(lineParity + idx) % barPalette.length];
      bar.style.background = barBg;
      bar.style.color = pickInkForBg(barBg);
    }

    el.appendChild(bar);
    const len = Math.max(1, rowText.length);
    items.push({ bar, charStart: cursor, charEnd: cursor + len });
    cursor += len;
  });

  return {
    el,
    move: "knockout-bars",
    bgHex,
    fgHex,
    cameraRotationDeg: 0,
    update(_nowMs, progress, _bands, _isPlaying, beatFlash): void {
      const p = Math.max(0, Math.min(1, progress));
      items.forEach((it, i) => {
        const rStart = it.charStart / totalChars;
        const rEnd = it.charEnd / totalChars;
        const span = Math.max(1e-4, rEnd - rStart);
        // Fast crisp horizontal wipe per row.
        const local = Math.max(0, Math.min(1, (p - rStart * 0.85) / (span * 0.45)));
        const rightInset = ((1 - local) * 100).toFixed(1);
        it.bar.style.clipPath = `inset(0 ${rightInset}% 0 0)`;
        const punch = (i % 2 === 0 ? 1 : -1) * beatFlash * 7;
        it.bar.style.transform = `translate3d(${punch.toFixed(1)}px, 0, 0)`;
      });
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Baseline Slit-Rise (video_1) — sequential rows rising from crisp slit floors
// ---------------------------------------------------------------------------
function buildSlitRise(input: CompositionBuildInput): CompositionInstance {
  const { currentLine, nextLine, theme, viewportW, surfaceInverted } = input;
  const bgHex = surfaceInverted ? theme.cream : theme.charcoal;
  const fgHex = surfaceInverted ? theme.charcoal : theme.cream;

  const el = makeLayerRoot();
  el.style.padding = "8vh 7vw";
  el.style.gap = "8px";

  const basePx = Math.max(32, Math.min(84, viewportW * 0.062));
  const fontSize = fitFontSize(currentLine, viewportW * 0.84, basePx, 28);
  const rows = wrapFullLine(
    currentLine.toUpperCase(),
    `900 ${fontSize.toFixed(1)}px ${theme.geometricStack}`,
    viewportW * 0.84,
    4
  );

  const rowEls: { inner: HTMLSpanElement; startFrac: number }[] = [];
  rows.forEach((rowText, idx) => {
    const mask = document.createElement("div");
    mask.style.overflow = "hidden";
    mask.style.padding = "0.02em 0.06em";

    const inner = document.createElement("span");
    inner.textContent = rowText;
    inner.style.display = "block";
    inner.style.whiteSpace = "nowrap";
    inner.style.fontFamily = theme.geometricStack;
    inner.style.fontSize = `${fontSize.toFixed(1)}px`;
    inner.style.fontWeight = "900";
    inner.style.lineHeight = "1.02";
    inner.style.letterSpacing = "-0.035em";
    inner.style.color = idx === rows.length - 1 ? theme.accent : fgHex;
    inner.style.willChange = "transform";

    mask.appendChild(inner);
    el.appendChild(mask);
    rowEls.push({ inner, startFrac: idx / Math.max(1, rows.length + 1) });
  });

  if (nextLine.trim()) {
    const rule = document.createElement("div");
    rule.style.width = "64px";
    rule.style.height = "2px";
    rule.style.background = hexToRgba(fgHex, 0.35);
    rule.style.marginTop = "16px";
    el.appendChild(rule);

    const preview = document.createElement("div");
    preview.textContent = nextLine.trim().toUpperCase();
    preview.style.fontFamily = theme.swissStack;
    preview.style.fontSize = "clamp(14px, 1.8vw, 22px)";
    preview.style.fontWeight = "600";
    preview.style.letterSpacing = "-0.01em";
    preview.style.color = hexToRgba(fgHex, 0.38);
    preview.style.marginTop = "8px";
    preview.style.textAlign = "center";
    preview.style.maxWidth = "78vw";
    el.appendChild(preview);
  }

  return {
    el,
    move: "slit-rise",
    bgHex,
    fgHex,
    cameraRotationDeg: 0,
    update(_nowMs, progress, _bands, _isPlaying, beatFlash): void {
      const p = Math.max(0, Math.min(1, progress));
      for (const r of rowEls) {
        const local = Math.max(0, Math.min(1, (p - r.startFrac * 0.65) / 0.28));
        const eased = 1 - Math.pow(1 - local, 3);
        const yPct = (1 - eased) * 112;
        const bouncePx = -beatFlash * 6;
        r.inner.style.transform = `translate3d(0, calc(${yPct.toFixed(1)}% + ${bouncePx.toFixed(1)}px), 0)`;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 3. Swiss Left-Aligned Push (video_2) — crisp highlight + 2px hairline rule
// ---------------------------------------------------------------------------
function buildSwissPush(input: CompositionBuildInput): CompositionInstance {
  const { currentLine, nextLine, theme, viewportW, surfaceInverted } = input;
  const bgHex = surfaceInverted ? theme.editorialCream : theme.editorialSlate;
  const fgHex = surfaceInverted ? theme.editorialSlate : theme.editorialCream;
  const accent = theme.mutedAccent;

  const el = makeLayerRoot();
  el.style.alignItems = "flex-start";
  el.style.padding = "8vh 8vw";

  const vRule = document.createElement("div");
  vRule.style.position = "absolute";
  vRule.style.left = "4.8vw";
  vRule.style.top = "14vh";
  vRule.style.bottom = "14vh";
  vRule.style.width = "2px";
  vRule.style.background = hexToRgba(fgHex, 0.72);
  el.appendChild(vRule);

  const stack = document.createElement("div");
  stack.style.display = "flex";
  stack.style.flexDirection = "column";
  stack.style.alignItems = "flex-start";
  stack.style.width = "100%";
  stack.style.gap = "16px";

  const words = currentLine.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const basePx = Math.max(34, Math.min(88, viewportW * 0.064));
  const fontSize = fitFontSize(currentLine, viewportW * 0.8, basePx, 28);

  const wordRow = document.createElement("div");
  wordRow.style.display = "flex";
  wordRow.style.flexWrap = "wrap";
  wordRow.style.alignItems = "baseline";
  wordRow.style.gap = "0.06em 0.24em";
  wordRow.style.maxWidth = "82vw";

  const spans: HTMLSpanElement[] = [];
  for (const w of words) {
    const s = document.createElement("span");
    s.textContent = w;
    s.style.fontFamily = theme.swissStack;
    s.style.fontSize = `${fontSize.toFixed(1)}px`;
    s.style.fontWeight = "900";
    s.style.lineHeight = "0.96";
    s.style.letterSpacing = "-0.04em";
    s.style.color = fgHex;
    wordRow.appendChild(s);
    spans.push(s);
  }
  stack.appendChild(wordRow);

  const hRule = document.createElement("div");
  hRule.style.height = "2px";
  hRule.style.width = "100%";
  hRule.style.background = accent;
  hRule.style.transformOrigin = "left center";
  stack.appendChild(hRule);

  if (nextLine.trim()) {
    const preview = document.createElement("div");
    preview.textContent = nextLine.trim().toUpperCase();
    preview.style.fontFamily = theme.swissStack;
    preview.style.fontSize = "clamp(16px, 2vw, 24px)";
    preview.style.fontWeight = "700";
    preview.style.letterSpacing = "-0.02em";
    preview.style.color = hexToRgba(fgHex, 0.36);
    preview.style.maxWidth = "78vw";
    stack.appendChild(preview);
  }

  el.appendChild(stack);

  let lastActive = -1;

  return {
    el,
    move: "swiss-push",
    bgHex,
    fgHex,
    cameraRotationDeg: 0,
    update(_nowMs, progress): void {
      const p = Math.max(0, Math.min(0.999, progress));
      hRule.style.transform = `scaleX(${(0.2 + p * 0.8).toFixed(3)})`;
      if (spans.length === 0) return;
      const idx = Math.floor(p * spans.length);
      if (idx === lastActive) return;
      lastActive = idx;

      spans.forEach((s, i) => {
        if (i === idx) {
          if (i % 2 === 1) {
            s.style.color = "transparent";
            s.style.setProperty("-webkit-text-stroke", `2px ${accent}`);
            s.style.fontStyle = "italic";
          } else {
            s.style.color = accent;
            s.style.setProperty("-webkit-text-stroke", "0px transparent");
            s.style.fontStyle = "normal";
          }
        } else {
          s.style.color = fgHex;
          s.style.setProperty("-webkit-text-stroke", "0px transparent");
          s.style.fontStyle = "normal";
        }
      });
    },
  };
}

// ---------------------------------------------------------------------------
// 4. Staggered Brick Bands (video_1) — FULL line repeated, continuous performance.now()
// ---------------------------------------------------------------------------
function buildBrickBands(input: CompositionBuildInput): CompositionInstance {
  const { currentLine, theme, viewportW, highContrast } = input;
  const fullPhrase = currentLine.trim().toUpperCase();
  const accentA = highContrast ? "#ffe600" : theme.accent;
  const accentB = highContrast ? theme.cream : theme.accent2;
  const bgHex = theme.charcoal;
  const fgHex = theme.cream;

  const el = makeLayerRoot();
  el.style.justifyContent = "space-evenly";
  el.style.padding = "2vh 0";

  const fontSize = Math.max(28, Math.min(64, viewportW * 0.048));
  const bands: { band: HTMLDivElement; track: HTMLDivElement; isHero: boolean; dir: number; baseBg: string }[] = [];

  for (let i = 0; i < 5; i++) {
    const isHero = i === 2;
    const band = document.createElement("div");
    band.style.width = "100%";
    band.style.overflow = "hidden";
    band.style.padding = "10px 0";
    band.style.display = "flex";
    band.style.alignItems = "center";

    const baseBg = isHero ? accentA : i % 2 === 0 ? theme.charcoal : accentB;
    band.style.background = baseBg;

    const track = document.createElement("div");
    track.style.display = "flex";
    track.style.alignItems = "center";
    track.style.gap = "56px";
    track.style.whiteSpace = "nowrap";
    track.style.willChange = "transform";

    // Repeat the COMPLETE line 4x so the marquee never truncates or shows gaps.
    const repeats = isHero ? 3 : 4;
    for (let r = 0; r < repeats; r++) {
      const span = document.createElement("span");
      span.textContent = fullPhrase;
      span.style.fontFamily = theme.geometricStack;
      span.style.fontSize = `${(isHero ? fontSize * 1.15 : fontSize).toFixed(1)}px`;
      span.style.fontWeight = "900";
      span.style.letterSpacing = "-0.03em";
      span.style.lineHeight = "1.0";
      span.style.color = pickInkForBg(baseBg);
      track.appendChild(span);
    }

    band.appendChild(track);
    el.appendChild(band);
    bands.push({ band, track, isHero, dir: i % 2 === 0 ? 1 : -1, baseBg });
  }

  let beatToggle = false;
  let lastFlashHigh = false;

  return {
    el,
    move: "brick-bands",
    bgHex,
    fgHex,
    cameraRotationDeg: 0,
    update(nowMs, _progress, b, isPlaying, beatFlash): void {
      const t = nowMs * 0.001;
      const speed = isPlaying ? 75 + b.bass * 65 : 14;
      const spanPx = 420;

      const flashHigh = beatFlash > 0.6;
      if (flashHigh && !lastFlashHigh) {
        beatToggle = !beatToggle;
      }
      lastFlashHigh = flashHigh;

      bands.forEach((item, idx) => {
        const phase = ((t * speed * (item.isHero ? 1.0 : 0.72 + idx * 0.08)) % spanPx) - spanPx * 0.5;
        item.track.style.transform = `translate3d(${(item.dir * phase).toFixed(1)}px, 0, 0)`;

        if (flashHigh && !item.isHero) {
          const flippedBg = beatToggle ? theme.cream : theme.charcoal;
          item.band.style.background = flippedBg;
          const ink = pickInkForBg(flippedBg);
          for (let c = 0; c < item.track.children.length; c++) {
            (item.track.children[c] as HTMLElement).style.color = ink;
          }
        } else if (!flashHigh) {
          item.band.style.background = item.baseBg;
          const ink = pickInkForBg(item.baseBg);
          for (let c = 0; c < item.track.children.length; c++) {
            (item.track.children[c] as HTMLElement).style.color = ink;
          }
        }
      });
    },
  };
}

// ---------------------------------------------------------------------------
// 5. 90° Perpendicular Lockup (video_1 / video_2) — exact right-angle two-axis lockup
// ---------------------------------------------------------------------------
function buildPerpLockup(input: CompositionBuildInput): CompositionInstance {
  const { currentLine, theme, viewportW, surfaceInverted } = input;
  const bgHex = surfaceInverted ? theme.editorialCream : theme.charcoal;
  const fgHex = surfaceInverted ? theme.editorialSlate : theme.cream;

  const words = currentLine.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const splitIdx = words.length <= 1 ? 1 : Math.ceil(words.length / 2);
  const horizText = words.slice(0, splitIdx).join(" ");
  const vertText = words.slice(splitIdx).join(" ");

  const el = makeLayerRoot();
  el.style.padding = "8vh 8vw";

  const lockup = document.createElement("div");
  lockup.style.display = "flex";
  lockup.style.flexDirection = "row";
  lockup.style.alignItems = "flex-start";
  lockup.style.justifyContent = "center";
  lockup.style.gap = "20px";

  const fontSize = Math.max(30, Math.min(72, viewportW * 0.056));

  const horizEl = document.createElement("div");
  horizEl.textContent = horizText;
  horizEl.style.fontFamily = theme.geometricStack;
  horizEl.style.fontSize = `${fontSize.toFixed(1)}px`;
  horizEl.style.fontWeight = "900";
  horizEl.style.letterSpacing = "-0.04em";
  horizEl.style.lineHeight = "0.95";
  horizEl.style.color = fgHex;
  horizEl.style.textAlign = "right";
  horizEl.style.maxWidth = "44vw";

  const rule = document.createElement("div");
  rule.style.width = "3px";
  rule.style.minHeight = "22vh";
  rule.style.background = theme.accent;
  rule.style.alignSelf = "stretch";

  const vertEl = document.createElement("div");
  vertEl.textContent = vertText;
  vertEl.style.fontFamily = theme.geometricStack;
  vertEl.style.fontSize = `${fontSize.toFixed(1)}px`;
  vertEl.style.fontWeight = "900";
  vertEl.style.letterSpacing = "-0.04em";
  vertEl.style.lineHeight = "0.95";
  vertEl.style.color = theme.accent;
  vertEl.style.writingMode = "vertical-rl";
  vertEl.style.textOrientation = "mixed";
  vertEl.style.maxHeight = "56vh";

  lockup.append(horizEl);
  if (vertText) {
    lockup.append(rule, vertEl);
  }
  el.appendChild(lockup);

  return {
    el,
    move: "perp-lockup",
    bgHex,
    fgHex,
    cameraRotationDeg: input.lineParity % 2 === 0 ? 0 : 0,
    update(_nowMs, progress, _bands, _isPlaying, beatFlash): void {
      const p = Math.max(0, Math.min(1, progress));
      const p1 = Math.max(0, Math.min(1, p / 0.45));
      const p2 = Math.max(0, Math.min(1, (p - 0.3) / 0.45));
      horizEl.style.clipPath = `inset(0 ${((1 - p1) * 100).toFixed(1)}% 0 0)`;
      vertEl.style.clipPath = `inset(0 0 ${((1 - p2) * 100).toFixed(1)}% 0)`;
      rule.style.transform = `scaleY(${(0.3 + Math.min(1, p * 1.4) * 0.7 + beatFlash * 0.08).toFixed(3)})`;
    },
  };
}

// ---------------------------------------------------------------------------
// 6. Clean Feathered Spotlight — quiet/slow verses only
// ---------------------------------------------------------------------------
function buildFeatheredSpotlight(input: CompositionBuildInput): CompositionInstance {
  const { currentLine, nextLine, theme, viewportW, surfaceInverted } = input;
  const bgHex = surfaceInverted ? theme.cream : theme.charcoal;
  const fgHex = surfaceInverted ? theme.charcoal : theme.cream;
  const dimHex = hexToRgba(fgHex, 0.28);

  const el = makeLayerRoot();
  el.style.padding = "8vh 8vw";
  el.style.gap = "20px";

  const basePx = Math.max(30, Math.min(72, viewportW * 0.054));
  const fontSize = fitFontSize(currentLine, viewportW * 0.82, basePx, 26);
  const rows = wrapFullLine(
    currentLine,
    `700 ${fontSize.toFixed(1)}px ${theme.fontStack}`,
    viewportW * 0.82,
    3
  );

  const spans: { span: HTMLSpanElement; charStart: number; charEnd: number }[] = [];
  const totalChars = Math.max(1, rows.reduce((s, r) => s + Math.max(1, r.length), 0));
  let cursor = 0;

  const block = document.createElement("div");
  block.style.display = "flex";
  block.style.flexDirection = "column";
  block.style.alignItems = "center";
  block.style.textAlign = "center";

  for (const r of rows) {
    const span = document.createElement("span");
    span.textContent = r;
    span.style.display = "block";
    span.style.whiteSpace = "nowrap";
    span.style.fontFamily = theme.fontStack;
    span.style.fontSize = `${fontSize.toFixed(1)}px`;
    span.style.fontWeight = "700";
    span.style.lineHeight = "1.18";
    span.style.letterSpacing = "-0.02em";
    span.style.backgroundClip = "text";
    span.style.setProperty("-webkit-background-clip", "text");
    span.style.color = "transparent";
    span.style.setProperty("-webkit-text-fill-color", "transparent");
    span.style.padding = "0 0.08em";
    block.appendChild(span);

    const len = Math.max(1, r.length);
    spans.push({ span, charStart: cursor, charEnd: cursor + len });
    cursor += len;
  }
  el.appendChild(block);

  if (nextLine.trim()) {
    const preview = document.createElement("div");
    preview.textContent = nextLine.trim();
    preview.style.fontFamily = theme.fontStack;
    preview.style.fontSize = "clamp(15px, 2vw, 24px)";
    preview.style.fontWeight = "500";
    preview.style.color = hexToRgba(fgHex, 0.34);
    preview.style.textAlign = "center";
    preview.style.maxWidth = "78vw";
    el.appendChild(preview);
  }

  return {
    el,
    move: "feathered-spotlight",
    bgHex,
    fgHex,
    cameraRotationDeg: 0,
    update(_nowMs, progress): void {
      const p = Math.max(0, Math.min(1, progress));
      for (const it of spans) {
        const rStart = it.charStart / totalChars;
        const rEnd = it.charEnd / totalChars;
        const local = Math.max(0, Math.min(1, (p - rStart) / Math.max(1e-4, rEnd - rStart)));
        if (local <= 0) {
          it.span.style.backgroundImage = `linear-gradient(90deg, ${dimHex} 0%, ${dimHex} 100%)`;
        } else if (local >= 1) {
          it.span.style.backgroundImage = `linear-gradient(90deg, ${fgHex} 0%, ${fgHex} 100%)`;
        } else {
          const center = -15 + local * 130;
          it.span.style.backgroundImage = `linear-gradient(90deg, ${fgHex} ${(center - FEATHER_HALF_PCT).toFixed(1)}%, ${dimHex} ${(center + FEATHER_HALF_PCT).toFixed(1)}%)`;
        }
      }
    },
  };
}

export function buildComposition(input: CompositionBuildInput): CompositionInstance {
  switch (input.move) {
    case "knockout-bars":
      return buildKnockoutBars(input);
    case "slit-rise":
      return buildSlitRise(input);
    case "swiss-push":
      return buildSwissPush(input);
    case "brick-bands":
      return buildBrickBands(input);
    case "perp-lockup":
      return buildPerpLockup(input);
    case "feathered-spotlight":
      return buildFeatheredSpotlight(input);
  }
}
