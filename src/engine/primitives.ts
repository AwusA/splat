import { pickInkForBg } from "../styles/theme";

const MAX_VISUAL_ROWS = 3;
const FEATHER_HALF_PCT = 19; // ~38% feathered transition zone (ONLY for plain hero-sweep)

const measureCanvas = document.createElement("canvas");
const measureCtx = measureCanvas.getContext("2d");

export interface SplitLine {
  main: string;
  adlib: string;
}

export function splitMainAndAdlib(rawLine: string): SplitLine {
  const trimmed = rawLine.trim();
  if (!trimmed) {
    return { main: "", adlib: "" };
  }
  const adlibs: string[] = [];
  const main = trimmed
    .replace(/\(([^)]+)\)/g, (_full, inner: string) => {
      const cleaned = inner.trim();
      if (cleaned) adlibs.push(cleaned);
      return " ";
    })
    .replace(/\s+/g, " ")
    .trim();

  if (!main && adlibs.length > 0) {
    return { main: adlibs.join(" "), adlib: "" };
  }
  return { main, adlib: adlibs.join(" · ") };
}

export function wrapLineForWidth(
  text: string,
  fontCss: string,
  maxWidthPx: number,
  maxRows = MAX_VISUAL_ROWS
): string[] {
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
  const targetWidth = Math.min(maxWidthPx, (fullWidth / Math.ceil(fullWidth / maxWidthPx)) * 1.12);
  const rows: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    const w = measureCtx.measureText(candidate).width;
    const canStartNewRow = rows.length + 1 < maxRows;
    if (canStartNewRow && (w > maxWidthPx || w > targetWidth)) {
      rows.push(current);
      current = words[i];
    } else {
      current = candidate;
    }
  }
  rows.push(current);
  return rows;
}

// ---------------------------------------------------------------------------
// 0. Plain Minimal Hero Feathered Sweep (ONLY move allowed to use a gradient)
// ---------------------------------------------------------------------------

interface RowSweepSpan {
  el: HTMLSpanElement;
  charStart: number;
  charEnd: number;
}

export interface FeatheredLineView {
  root: HTMLDivElement;
  setVisible(visible: boolean): void;
  updateText(
    rows: string[],
    fontSizePx: number,
    fontStack: string,
    uppercase: boolean,
    letterSpacing: string,
    lineHeight: string
  ): void;
  updateSweep(progress: number, activeColor: string, dimColor: string): void;
}

export function createFeatheredLineView(): FeatheredLineView {
  const root = document.createElement("div");
  root.style.display = "none";
  root.style.flexDirection = "column";
  root.style.alignItems = "center";
  root.style.textAlign = "center";
  root.style.position = "relative";
  root.style.zIndex = "4";

  let rowSpans: RowSweepSpan[] = [];
  let totalChars = 1;

  return {
    root,
    setVisible(visible: boolean): void {
      root.style.display = visible ? "flex" : "none";
    },
    updateText(rows, fontSizePx, fontStack, uppercase, letterSpacing, lineHeight): void {
      root.innerHTML = "";
      rowSpans = [];
      totalChars = Math.max(1, rows.reduce((s, r) => s + Math.max(1, r.length), 0));

      let cursor = 0;
      for (const rowText of rows) {
        const span = document.createElement("span");
        span.textContent = rowText;
        span.style.display = "block";
        span.style.whiteSpace = "nowrap";
        span.style.fontFamily = fontStack;
        span.style.fontSize = `${fontSizePx.toFixed(1)}px`;
        span.style.fontWeight = "800";
        span.style.lineHeight = lineHeight;
        span.style.letterSpacing = letterSpacing;
        span.style.textTransform = uppercase ? "uppercase" : "none";
        span.style.backgroundClip = "text";
        span.style.setProperty("-webkit-background-clip", "text");
        span.style.color = "transparent";
        span.style.setProperty("-webkit-text-fill-color", "transparent");
        span.style.padding = "0 0.08em";
        span.style.willChange = "background-image";
        root.appendChild(span);

        const len = Math.max(1, rowText.length);
        rowSpans.push({ el: span, charStart: cursor, charEnd: cursor + len });
        cursor += len;
      }
    },
    updateSweep(progress, activeColor, dimColor): void {
      const p = Math.max(0, Math.min(1, progress));
      for (const row of rowSpans) {
        const rStart = row.charStart / totalChars;
        const rEnd = row.charEnd / totalChars;
        const spanLen = Math.max(1e-4, rEnd - rStart);
        const localP = Math.max(0, Math.min(1, (p - rStart) / spanLen));

        const centerPct = -15 + localP * 130;
        const stopA = centerPct - FEATHER_HALF_PCT;
        const stopB = centerPct + FEATHER_HALF_PCT;

        if (localP <= 0) {
          row.el.style.backgroundImage = `linear-gradient(90deg, ${dimColor} 0%, ${dimColor} 100%)`;
        } else if (localP >= 1) {
          row.el.style.backgroundImage = `linear-gradient(90deg, ${activeColor} 0%, ${activeColor} 100%)`;
        } else {
          row.el.style.backgroundImage = `linear-gradient(90deg, ${activeColor} ${stopA.toFixed(1)}%, ${dimColor} ${stopB.toFixed(1)}%)`;
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 1. Poster Block Primitives (solid inverted tight bars, 3x3 masked grid, ±18° scatter)
// ---------------------------------------------------------------------------

export interface PosterBarsView {
  root: HTMLDivElement;
  setVisible(visible: boolean): void;
  updateText(
    rows: string[],
    fontSizePx: number,
    fontStack: string,
    accent: string,
    accent2: string,
    lineParity: number
  ): void;
  updateWipe(progress: number, beatFlash: number): void;
}

export function createPosterBarsView(): PosterBarsView {
  const root = document.createElement("div");
  root.style.display = "none";
  root.style.flexDirection = "column";
  root.style.alignItems = "center";
  root.style.gap = "10px";
  root.style.position = "relative";
  root.style.zIndex = "4";

  let rowItems: { el: HTMLDivElement; charStart: number; charEnd: number }[] = [];
  let totalChars = 1;

  return {
    root,
    setVisible(visible: boolean): void {
      root.style.display = visible ? "flex" : "none";
    },
    updateText(rows, fontSizePx, fontStack, accent, accent2, lineParity): void {
      root.innerHTML = "";
      rowItems = [];
      totalChars = Math.max(1, rows.reduce((s, r) => s + Math.max(1, r.length), 0));

      const barPalette = ["#f2f2f0", accent, accent2];
      let cursor = 0;

      rows.forEach((rowText, idx) => {
        const bar = document.createElement("div");
        bar.textContent = rowText.toUpperCase();
        bar.style.display = "inline-block";
        bar.style.whiteSpace = "nowrap";
        bar.style.fontFamily = fontStack;
        bar.style.fontSize = `${fontSizePx.toFixed(1)}px`;
        bar.style.fontWeight = "900";
        bar.style.lineHeight = "0.98";
        bar.style.letterSpacing = "-0.03em";
        bar.style.padding = "0.08em 0.2em 0.04em 0.2em";
        bar.style.willChange = "clip-path, transform";

        // Alternating tight-hugging solid bars with automatic inverted ink.
        const usePlainDark = rows.length >= 2 && idx === 0 && lineParity % 3 === 0;
        if (usePlainDark) {
          bar.style.background = "transparent";
          bar.style.color = "#f2f2f0";
        } else {
          const barBg = barPalette[(lineParity + idx) % barPalette.length];
          bar.style.background = barBg;
          bar.style.color = pickInkForBg(barBg);
        }

        root.appendChild(bar);
        const len = Math.max(1, rowText.length);
        rowItems.push({ el: bar, charStart: cursor, charEnd: cursor + len });
        cursor += len;
      });
    },
    updateWipe(progress, beatFlash): void {
      const p = Math.max(0, Math.min(1, progress));
      // Hard shutter wipe reveal per bar — crisp clip-path, zero gradients.
      for (let i = 0; i < rowItems.length; i++) {
        const item = rowItems[i];
        const rStart = item.charStart / totalChars;
        const rEnd = item.charEnd / totalChars;
        const span = Math.max(1e-4, rEnd - rStart);
        const local = Math.max(0, Math.min(1, (p - rStart) / (span * 0.55)));
        const rightInset = ((1 - local) * 100).toFixed(1);
        item.el.style.clipPath = `inset(0 ${rightInset}% 0 0)`;
        const punchX = i % 2 === 0 ? beatFlash * 6 : -beatFlash * 6;
        item.el.style.transform = `translate3d(${punchX.toFixed(1)}px, 0, 0)`;
      }
    },
  };
}

export interface PosterGridView {
  root: HTMLDivElement;
  setVisible(visible: boolean): void;
  update(phrase: string, fontStack: string, accent: string, accent2: string, parity: number): void;
  updateDrift(nowMs: number, bass: number, isPlaying: boolean): void;
}

/**
 * Full-bleed 3x3 tiled chorus grid: alternating solid accent / accent2 cell
 * backgrounds with thick solid #111111 horizontal bars masking each cell.
 * Drift runs strictly on continuous `performance.now()` (never resets on line change).
 */
export function createPosterGridView(): PosterGridView {
  const root = document.createElement("div");
  root.style.position = "fixed";
  root.style.inset = "0";
  root.style.display = "none";
  root.style.gridTemplateColumns = "repeat(3, 1fr)";
  root.style.gridTemplateRows = "repeat(3, 1fr)";
  root.style.gap = "4px";
  root.style.background = "#111111";
  root.style.zIndex = "3";
  root.style.overflow = "hidden";

  const cells: { cell: HTMLDivElement; bar: HTMLDivElement; text: HTMLSpanElement }[] = [];
  for (let i = 0; i < 9; i++) {
    const cell = document.createElement("div");
    cell.style.position = "relative";
    cell.style.display = "flex";
    cell.style.alignItems = "center";
    cell.style.justifyContent = "center";
    cell.style.overflow = "hidden";

    const bar = document.createElement("div");
    bar.style.position = "absolute";
    bar.style.left = "-4%";
    bar.style.right = "-4%";
    bar.style.height = "46%";
    bar.style.background = "#111111";
    bar.style.display = "flex";
    bar.style.alignItems = "center";
    bar.style.justifyContent = "center";

    const text = document.createElement("span");
    text.style.fontWeight = "900";
    text.style.textTransform = "uppercase";
    text.style.letterSpacing = "-0.03em";
    text.style.whiteSpace = "nowrap";
    text.style.fontSize = "clamp(18px, 2.4vw, 34px)";
    text.style.color = "#f2f2f0";
    text.style.willChange = "transform";

    bar.appendChild(text);
    cell.appendChild(bar);
    root.appendChild(cell);
    cells.push({ cell, bar, text });
  }

  return {
    root,
    setVisible(visible: boolean): void {
      root.style.display = visible ? "grid" : "none";
    },
    update(phrase, fontStack, accent, accent2, parity): void {
      const words = phrase.trim().toUpperCase().split(/\s+/).filter(Boolean);
      const shortPhrase = words.slice(0, 3).join(" ") || " ";
      cells.forEach(({ cell, text }, i) => {
        const bg = (i + parity) % 2 === 0 ? accent : accent2;
        cell.style.background = bg;
        const label = words.length > 3 && i % 2 === 1 ? words.slice(0, 2).join(" ") : shortPhrase;
        if (text.textContent !== label) {
          text.textContent = label;
        }
        text.style.fontFamily = fontStack;
      });
    },
    updateDrift(nowMs, bass, isPlaying): void {
      if (root.style.display === "none") return;
      const t = nowMs * 0.001;
      const speed = isPlaying ? 38 : 6;
      const wave = ((t * speed) % 160) - 80;
      const scale = 1 + bass * 0.04;
      cells.forEach(({ bar, text }, i) => {
        const row = Math.floor(i / 3);
        const dir = row % 2 === 0 ? 1 : -1;
        text.style.transform = `translate3d(${(dir * wave * 0.65).toFixed(1)}px, 0, 0)`;
        bar.style.transform = `scaleY(${scale.toFixed(3)})`;
      });
    },
  };
}

export interface PosterDiagonalView {
  root: HTMLDivElement;
  setVisible(visible: boolean): void;
  update(phrase: string, fontStack: string, accent: string, accent2: string, angleDeg: number): void;
  updateDrift(nowMs: number, bass: number, isPlaying: boolean): void;
}

/**
 * Full-frame ±18° diagonal repeat scatter with alternating full-opacity
 * inverted color bars drifting continuously from `performance.now()`.
 */
export function createPosterDiagonalView(): PosterDiagonalView {
  const root = document.createElement("div");
  root.style.position = "fixed";
  root.style.inset = "-25%";
  root.style.display = "none";
  root.style.flexDirection = "column";
  root.style.alignItems = "center";
  root.style.justifyContent = "center";
  root.style.gap = "14px";
  root.style.zIndex = "3";
  root.style.overflow = "hidden";
  root.style.pointerEvents = "none";
  root.style.willChange = "transform";

  const rows: { wrap: HTMLDivElement; bars: HTMLSpanElement[] }[] = [];
  for (let r = 0; r < 7; r++) {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.gap = "16px";
    wrap.style.whiteSpace = "nowrap";
    wrap.style.willChange = "transform";
    const bars: HTMLSpanElement[] = [];
    for (let c = 0; c < 4; c++) {
      const span = document.createElement("span");
      span.style.display = "inline-block";
      span.style.fontWeight = "900";
      span.style.textTransform = "uppercase";
      span.style.letterSpacing = "-0.03em";
      span.style.fontSize = "clamp(34px, 5vw, 68px)";
      span.style.lineHeight = "0.95";
      span.style.padding = "0.08em 0.24em 0.04em 0.24em";
      wrap.appendChild(span);
      bars.push(span);
    }
    root.appendChild(wrap);
    rows.push({ wrap, bars });
  }

  let currentAngle = -18;

  return {
    root,
    setVisible(visible: boolean): void {
      root.style.display = visible ? "flex" : "none";
    },
    update(phrase, fontStack, accent, accent2, angleDeg): void {
      currentAngle = angleDeg;
      const palette = ["#f2f2f0", accent, accent2];
      const text = (phrase.trim() || " ").toUpperCase();
      rows.forEach(({ bars }, rIdx) => {
        bars.forEach((span, cIdx) => {
          if (span.textContent !== text) {
            span.textContent = text;
          }
          const bg = palette[(rIdx + cIdx) % palette.length];
          span.style.background = bg;
          span.style.color = pickInkForBg(bg);
          span.style.fontFamily = fontStack;
        });
      });
    },
    updateDrift(nowMs, bass, isPlaying): void {
      if (root.style.display === "none") return;
      const t = nowMs * 0.001;
      const speed = isPlaying ? 52 : 8;
      const offset = ((t * speed) % 240) - 120;
      const scale = 1.06 + bass * 0.035;
      root.style.transform = `rotate(${currentAngle}deg) scale(${scale.toFixed(3)})`;
      rows.forEach(({ wrap }, rIdx) => {
        const dir = rIdx % 2 === 0 ? 1 : -1;
        wrap.style.transform = `translate3d(${(dir * offset).toFixed(1)}px, 0, 0)`;
      });
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Editorial Stack (strict left-aligned Swiss neo-grotesque, 2px hairlines, 90° lockup)
// ---------------------------------------------------------------------------

export type EditorialMode = "stack" | "split" | "perp";

export interface EditorialView {
  root: HTMLDivElement;
  setVisible(visible: boolean): void;
  update(
    mode: EditorialMode,
    mainLine: string,
    nextLine: string,
    adlib: string,
    fontStack: string,
    fg: string,
    mutedAccent: string
  ): void;
  updateProgress(progress: number, fg: string, mutedAccent: string): void;
}

export function createEditorialView(): EditorialView {
  const root = document.createElement("div");
  root.style.position = "fixed";
  root.style.inset = "0";
  root.style.display = "none";
  root.style.flexDirection = "column";
  root.style.justifyContent = "center";
  root.style.alignItems = "flex-start";
  root.style.padding = "8vh 7vw";
  root.style.boxSizing = "border-box";
  root.style.zIndex = "4";
  root.style.pointerEvents = "none";

  // Left vertical 2px hairline anchor
  const vRule = document.createElement("div");
  vRule.style.position = "absolute";
  vRule.style.left = "4.2vw";
  vRule.style.top = "14vh";
  vRule.style.bottom = "14vh";
  vRule.style.width = "2px";

  const body = document.createElement("div");
  body.style.display = "flex";
  body.style.flexDirection = "column";
  body.style.alignItems = "flex-start";
  body.style.width = "100%";
  body.style.gap = "14px";
  body.style.position = "relative";

  // Crisp single echo offset behind main line (NOT blurry)
  const echoEl = document.createElement("div");
  echoEl.style.position = "absolute";
  echoEl.style.left = "0";
  echoEl.style.top = "0";
  echoEl.style.fontWeight = "800";
  echoEl.style.textTransform = "uppercase";
  echoEl.style.letterSpacing = "-0.04em";
  echoEl.style.lineHeight = "0.98";
  echoEl.style.opacity = "0.14";
  echoEl.style.transform = "translate3d(18px, -10px, 0)";
  echoEl.style.pointerEvents = "none";
  echoEl.style.zIndex = "1";

  const wordsRow = document.createElement("div");
  wordsRow.style.display = "flex";
  wordsRow.style.flexWrap = "wrap";
  wordsRow.style.alignItems = "baseline";
  wordsRow.style.gap = "0 0.24em";
  wordsRow.style.position = "relative";
  wordsRow.style.zIndex = "2";
  wordsRow.style.maxWidth = "82vw";

  // Crisp 2px horizontal rule extending across the frame
  const hRuleWrap = document.createElement("div");
  hRuleWrap.style.display = "flex";
  hRuleWrap.style.alignItems = "center";
  hRuleWrap.style.width = "100%";
  hRuleWrap.style.gap = "18px";

  const hRule = document.createElement("div");
  hRule.style.height = "2px";
  hRule.style.flex = "1";

  const splitRightEl = document.createElement("span");
  splitRightEl.style.fontWeight = "800";
  splitRightEl.style.textTransform = "uppercase";
  splitRightEl.style.letterSpacing = "-0.04em";
  splitRightEl.style.whiteSpace = "nowrap";

  hRuleWrap.append(hRule, splitRightEl);

  const nextEl = document.createElement("div");
  nextEl.style.fontWeight = "700";
  nextEl.style.textTransform = "uppercase";
  nextEl.style.letterSpacing = "-0.02em";
  nextEl.style.fontSize = "clamp(16px, 2vw, 24px)";
  nextEl.style.opacity = "0.34";
  nextEl.style.maxWidth = "78vw";

  // Exact 90° perpendicular word lockup
  const perpEl = document.createElement("div");
  perpEl.style.position = "fixed";
  perpEl.style.right = "7vw";
  perpEl.style.top = "50%";
  perpEl.style.transformOrigin = "center center";
  perpEl.style.transform = "translateY(-50%) rotate(90deg)";
  perpEl.style.fontWeight = "900";
  perpEl.style.textTransform = "uppercase";
  perpEl.style.letterSpacing = "-0.03em";
  perpEl.style.fontSize = "clamp(32px, 5vw, 68px)";
  perpEl.style.whiteSpace = "nowrap";
  perpEl.style.display = "none";

  body.append(echoEl, wordsRow, hRuleWrap, nextEl);
  root.append(vRule, body, perpEl);

  let wordSpans: HTMLSpanElement[] = [];
  let activeMode: EditorialMode = "stack";
  let lastWordIdx = -1;

  return {
    root,
    setVisible(visible: boolean): void {
      root.style.display = visible ? "flex" : "none";
    },
    update(mode, mainLine, nextLine, adlib, fontStack, fg, mutedAccent): void {
      activeMode = mode;
      lastWordIdx = -1;
      vRule.style.background = fg;
      hRule.style.background = mutedAccent;

      const words = mainLine.trim().toUpperCase().split(/\s+/).filter(Boolean);
      const bigSize = "clamp(40px, 6.4vw, 94px)";

      wordsRow.innerHTML = "";
      wordSpans = [];

      let primaryWords = words;
      let rightText = "";
      let perpText = "";

      if (mode === "split" && words.length >= 2) {
        const cut = Math.max(1, Math.ceil(words.length * 0.55));
        primaryWords = words.slice(0, cut);
        rightText = words.slice(cut).join(" ");
      } else if (mode === "perp" && words.length >= 1) {
        perpText = adlib ? adlib.toUpperCase() : words[words.length - 1];
        primaryWords = adlib ? words : words.slice(0, Math.max(1, words.length - 1));
      }

      for (const w of primaryWords) {
        const span = document.createElement("span");
        span.textContent = w;
        span.style.fontFamily = fontStack;
        span.style.fontSize = bigSize;
        span.style.fontWeight = "900";
        span.style.letterSpacing = "-0.04em";
        span.style.lineHeight = "0.96";
        span.style.color = fg;
        wordsRow.appendChild(span);
        wordSpans.push(span);
      }

      echoEl.textContent = primaryWords.join(" ");
      echoEl.style.fontFamily = fontStack;
      echoEl.style.fontSize = bigSize;
      echoEl.style.color = mutedAccent;
      echoEl.style.display = mode === "stack" && primaryWords.length > 0 ? "block" : "none";

      splitRightEl.textContent = rightText;
      splitRightEl.style.fontFamily = fontStack;
      splitRightEl.style.fontSize = "clamp(28px, 4.2vw, 58px)";
      splitRightEl.style.color = mutedAccent;
      splitRightEl.style.display = rightText ? "inline-block" : "none";

      perpEl.textContent = perpText;
      perpEl.style.fontFamily = fontStack;
      perpEl.style.color = mutedAccent;
      perpEl.style.display = perpText ? "block" : "none";

      nextEl.textContent = nextLine.trim().toUpperCase();
      nextEl.style.fontFamily = fontStack;
      nextEl.style.color = fg;
    },
    updateProgress(progress, fg, mutedAccent): void {
      if (wordSpans.length === 0) return;
      const p = Math.max(0, Math.min(0.999, progress));
      const idx = Math.floor(p * wordSpans.length);
      if (idx === lastWordIdx) return;
      lastWordIdx = idx;

      wordSpans.forEach((span, i) => {
        if (i === idx) {
          if (activeMode === "split" || i % 2 === 1) {
            // Crisp outline emphasis (-webkit-text-stroke)
            span.style.color = "transparent";
            span.style.setProperty("-webkit-text-stroke", `2px ${mutedAccent}`);
            span.style.fontStyle = "italic";
          } else {
            span.style.color = mutedAccent;
            span.style.setProperty("-webkit-text-stroke", "0px transparent");
            span.style.fontStyle = "normal";
          }
        } else {
          span.style.color = fg;
          span.style.setProperty("-webkit-text-stroke", "0px transparent");
          span.style.fontStyle = "normal";
        }
      });
    },
  };
}

// ---------------------------------------------------------------------------
// 3. Neon Tunnel Primitives (condensed glowing drop + negative-space micro drop)
// ---------------------------------------------------------------------------

export interface NeonDropView {
  root: HTMLDivElement;
  setVisible(visible: boolean): void;
  updateText(rows: string[], fontSizePx: number, fontStack: string, ink: string, glowColor: string): void;
  updateWipe(progress: number, beatFlash: number): void;
}

export function createNeonDropView(): NeonDropView {
  const root = document.createElement("div");
  root.style.display = "none";
  root.style.flexDirection = "column";
  root.style.alignItems = "center";
  root.style.textAlign = "center";
  root.style.position = "relative";
  root.style.zIndex = "4";

  let spans: HTMLSpanElement[] = [];

  return {
    root,
    setVisible(visible: boolean): void {
      root.style.display = visible ? "flex" : "none";
    },
    updateText(rows, fontSizePx, fontStack, ink, glowColor): void {
      root.innerHTML = "";
      spans = [];
      for (const r of rows) {
        const s = document.createElement("span");
        s.textContent = r.toUpperCase();
        s.style.display = "block";
        s.style.whiteSpace = "nowrap";
        s.style.fontFamily = fontStack;
        s.style.fontSize = `${(fontSizePx * 1.16).toFixed(1)}px`;
        s.style.fontWeight = "800";
        s.style.lineHeight = "1.02";
        s.style.letterSpacing = "0.04em";
        s.style.color = ink;
        s.style.textShadow = `0 0 18px ${glowColor}, 0 0 42px ${glowColor}`;
        s.style.willChange = "clip-path, transform";
        root.appendChild(s);
        spans.push(s);
      }
    },
    updateWipe(progress, beatFlash): void {
      const p = Math.max(0, Math.min(1, progress));
      const len = Math.max(1, spans.length);
      spans.forEach((s, i) => {
        const rStart = i / len;
        const rEnd = (i + 1) / len;
        const local = Math.max(0, Math.min(1, (p - rStart) / Math.max(1e-4, (rEnd - rStart) * 0.6)));
        s.style.clipPath = `inset(0 ${((1 - local) * 100).toFixed(1)}% 0 0)`;
        s.style.transform = `scale(${(1 + beatFlash * 0.04).toFixed(3)})`;
      });
    },
  };
}

export interface NeonMicroView {
  el: HTMLDivElement;
  setVisible(visible: boolean): void;
  update(word: string, fontStack: string, ink: string): void;
}

/**
 * Negative-space drop: tiny, razor-sharp centered word suspended in massive empty space.
 */
export function createNeonMicroView(): NeonMicroView {
  const el = document.createElement("div");
  el.style.display = "none";
  el.style.position = "relative";
  el.style.zIndex = "4";
  el.style.fontSize = "clamp(14px, 1.5vw, 20px)";
  el.style.fontWeight = "700";
  el.style.letterSpacing = "0.38em";
  el.style.textTransform = "uppercase";
  el.style.textAlign = "center";
  el.style.whiteSpace = "nowrap";

  return {
    el,
    setVisible(visible: boolean): void {
      el.style.display = visible ? "block" : "none";
    },
    update(word, fontStack, ink): void {
      const upper = word.trim().toUpperCase();
      if (el.textContent !== upper) el.textContent = upper;
      el.style.fontFamily = fontStack;
      el.style.color = ink;
    },
  };
}
