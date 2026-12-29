const MAX_VISUAL_ROWS = 3;
const FEATHER_HALF_PCT = 19; // ~38% feathered transition zone per row

const measureCanvas = document.createElement("canvas");
const measureCtx = measureCanvas.getContext("2d");

export interface SplitLine {
  main: string;
  adlib: string;
}

/**
 * Separates parenthetical ad-libs `(yeah, yeah)` from main lyric text.
 * If the entire line is parenthetical, promotes its inner text as main so it stays visible.
 */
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

/**
 * Pre-measures and wraps a line off-screen using Canvas 2D `measureText`
 * so the rAF loop never triggers DOM layout reflow.
 */
export function wrapLineForWidth(
  text: string,
  fontCss: string,
  maxWidthPx: number,
  maxRows = MAX_VISUAL_ROWS
): string[] {
  const clean = text.trim();
  if (!clean) {
    return [];
  }
  const words = clean.split(/\s+/);
  if (words.length === 1 || maxWidthPx <= 0 || !measureCtx) {
    return [clean];
  }

  measureCtx.font = fontCss;
  const fullWidth = measureCtx.measureText(clean).width;
  if (fullWidth <= maxWidthPx) {
    return [clean];
  }

  // Greedy balanced wrap: target width slightly tighter than maxWidth so 2-line wraps look even.
  const targetWidth = Math.min(maxWidthPx, fullWidth / Math.ceil(fullWidth / maxWidthPx) * 1.12);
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

export interface RowSweepSpan {
  el: HTMLSpanElement;
  charStart: number;
  charEnd: number;
}

export interface FeatheredLineView {
  root: HTMLDivElement;
  updateText(
    rows: string[],
    fontSizePx: number,
    fontStack: string,
    uppercase: boolean,
    letterSpacing: string,
    lineHeight: string
  ): void;
  updateSweep(progress: number, activeColor: string, dimColor: string, glowCss: string): void;
}

/**
 * Renders each wrapped row as an independent `white-space: nowrap` block span
 * so row 1 sweeps completely left-to-right BEFORE row 2 begins.
 */
export function createFeatheredLineView(): FeatheredLineView {
  const root = document.createElement("div");
  root.style.display = "flex";
  root.style.flexDirection = "column";
  root.style.alignItems = "center";
  root.style.position = "relative";
  root.style.zIndex = "3";

  let rowSpans: RowSweepSpan[] = [];
  let totalChars = 1;

  return {
    root,
    updateText(
      rows: string[],
      fontSizePx: number,
      fontStack: string,
      uppercase: boolean,
      letterSpacing: string,
      lineHeight: string
    ): void {
      root.innerHTML = "";
      rowSpans = [];

      const safeRows = rows.length > 0 ? rows : [];
      totalChars = Math.max(
        1,
        safeRows.reduce((sum, r) => sum + Math.max(1, r.length), 0)
      );

      let cursor = 0;
      for (const rowText of safeRows) {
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
    updateSweep(progress: number, activeColor: string, dimColor: string, glowCss: string): void {
      const p = Math.max(0, Math.min(1, progress));
      for (const row of rowSpans) {
        const rStart = row.charStart / totalChars;
        const rEnd = row.charEnd / totalChars;
        const spanLen = Math.max(1e-4, rEnd - rStart);
        const localP = Math.max(0, Math.min(1, (p - rStart) / spanLen));

        // Sweep center across [-15%, 115%] sequentially per visual row.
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
        row.el.style.filter = glowCss;
      }
    },
  };
}

export interface EchoTrailView {
  root: HTMLDivElement;
  update(
    rows: string[],
    fontSizePx: number,
    fontStack: string,
    uppercase: boolean,
    letterSpacing: string,
    lineHeight: string,
    color: string
  ): void;
  setVisibility(opacity: number, spreadPx: number): void;
}

export function createEchoTrailView(): EchoTrailView {
  const root = document.createElement("div");
  root.style.position = "absolute";
  root.style.inset = "0";
  root.style.display = "flex";
  root.style.flexDirection = "column";
  root.style.alignItems = "center";
  root.style.justifyContent = "center";
  root.style.pointerEvents = "none";
  root.style.zIndex = "2";

  const makeLayer = () => {
    const el = document.createElement("div");
    el.style.position = "absolute";
    el.style.display = "flex";
    el.style.flexDirection = "column";
    el.style.alignItems = "center";
    el.style.textAlign = "center";
    el.style.fontWeight = "800";
    el.style.willChange = "transform, opacity";
    root.appendChild(el);
    return el;
  };

  const layerA = makeLayer();
  const layerB = makeLayer();

  return {
    root,
    update(rows, fontSizePx, fontStack, uppercase, letterSpacing, lineHeight, color): void {
      for (const layer of [layerA, layerB]) {
        layer.innerHTML = "";
        layer.style.fontFamily = fontStack;
        layer.style.fontSize = `${fontSizePx.toFixed(1)}px`;
        layer.style.letterSpacing = letterSpacing;
        layer.style.lineHeight = lineHeight;
        layer.style.textTransform = uppercase ? "uppercase" : "none";
        layer.style.color = color;
        for (const r of rows) {
          const s = document.createElement("span");
          s.textContent = r;
          s.style.display = "block";
          s.style.whiteSpace = "nowrap";
          layer.appendChild(s);
        }
      }
    },
    setVisibility(opacity: number, spreadPx: number): void {
      const op = Math.max(0, Math.min(1, opacity));
      layerA.style.opacity = (op * 0.24).toFixed(3);
      layerB.style.opacity = (op * 0.12).toFixed(3);
      layerA.style.transform = `translate3d(${(-spreadPx).toFixed(1)}px, ${(spreadPx * 0.18).toFixed(1)}px, 0)`;
      layerB.style.transform = `translate3d(${(spreadPx * 1.45).toFixed(1)}px, ${(-spreadPx * 0.22).toFixed(1)}px, 0)`;
    },
  };
}

export interface BlockMaskView {
  el: HTMLDivElement;
  update(color: string, opacity: number, scaleX: number, tiltDeg: number, widthPx: number, heightPx: number): void;
}

export function createBlockMaskView(): BlockMaskView {
  const el = document.createElement("div");
  el.style.position = "absolute";
  el.style.left = "50%";
  el.style.top = "50%";
  el.style.zIndex = "1";
  el.style.pointerEvents = "none";
  el.style.transformOrigin = "left center";
  el.style.willChange = "transform, opacity";

  return {
    el,
    update(color, opacity, scaleX, tiltDeg, widthPx, heightPx): void {
      el.style.width = `${Math.max(0, widthPx).toFixed(0)}px`;
      el.style.height = `${Math.max(0, heightPx).toFixed(0)}px`;
      el.style.marginLeft = `${(-widthPx * 0.5).toFixed(0)}px`;
      el.style.marginTop = `${(-heightPx * 0.5).toFixed(0)}px`;
      el.style.background = color;
      el.style.opacity = Math.max(0, Math.min(1, opacity)).toFixed(3);
      el.style.transform = `rotate(${tiltDeg.toFixed(2)}deg) scaleX(${Math.max(0, scaleX).toFixed(3)})`;
    },
  };
}

export interface GhostAdlibView {
  el: HTMLDivElement;
  updateText(text: string, fontStack: string, color: string): void;
  setState(opacity: number, shiftX: number): void;
}

export function createGhostAdlibView(): GhostAdlibView {
  const el = document.createElement("div");
  el.style.position = "absolute";
  el.style.inset = "0";
  el.style.display = "flex";
  el.style.alignItems = "center";
  el.style.justifyContent = "center";
  el.style.fontSize = "clamp(88px, 16vw, 220px)";
  el.style.fontWeight = "800";
  el.style.fontStyle = "italic";
  el.style.letterSpacing = "-0.04em";
  el.style.whiteSpace = "nowrap";
  el.style.textTransform = "uppercase";
  el.style.pointerEvents = "none";
  el.style.zIndex = "1";
  el.style.willChange = "transform, opacity";

  return {
    el,
    updateText(text, fontStack, color): void {
      if (el.textContent !== text) {
        el.textContent = text;
      }
      el.style.fontFamily = fontStack;
      el.style.color = color;
    },
    setState(opacity, shiftX): void {
      el.style.opacity = Math.max(0, Math.min(1, opacity)).toFixed(3);
      el.style.transform = `translate3d(${shiftX.toFixed(1)}px, 0, 0)`;
    },
  };
}

export interface TiledGridView {
  root: HTMLDivElement;
  update(phrase: string, dense: boolean, fontStack: string, color: string, accent: string): void;
  setState(opacity: number, scrollPx: number, beatScale: number): void;
}

export function createTiledGridView(): TiledGridView {
  const root = document.createElement("div");
  root.style.position = "absolute";
  root.style.inset = "-6%";
  root.style.display = "grid";
  root.style.gap = "12px";
  root.style.alignItems = "center";
  root.style.justifyItems = "center";
  root.style.overflow = "hidden";
  root.style.pointerEvents = "none";
  root.style.zIndex = "1";
  root.style.willChange = "opacity, transform";

  let cells: HTMLDivElement[] = [];
  let currentCount = 0;

  return {
    root,
    update(phrase, dense, fontStack, color, accent): void {
      const cols = dense ? 3 : 2;
      const rows = dense ? 3 : 2;
      const count = cols * rows;
      root.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
      root.style.gridTemplateRows = `repeat(${rows}, 1fr)`;

      if (count !== currentCount) {
        root.innerHTML = "";
        cells = [];
        currentCount = count;
        for (let i = 0; i < count; i++) {
          const cell = document.createElement("div");
          cell.style.fontWeight = "800";
          cell.style.textTransform = "uppercase";
          cell.style.whiteSpace = "nowrap";
          cell.style.letterSpacing = "-0.03em";
          cell.style.willChange = "transform";
          root.appendChild(cell);
          cells.push(cell);
        }
      }

      const display = phrase.trim() || " ";
      const fontSize = dense ? "clamp(18px, 2.5vw, 34px)" : "clamp(24px, 3.4vw, 48px)";
      cells.forEach((cell, i) => {
        if (cell.textContent !== display) {
          cell.textContent = display;
        }
        cell.style.fontFamily = fontStack;
        cell.style.fontSize = fontSize;
        cell.style.color = i % 2 === 0 ? color : accent;
        cell.style.opacity = i % 2 === 0 ? "0.18" : "0.14";
      });
    },
    setState(opacity, scrollPx, beatScale): void {
      const op = Math.max(0, Math.min(1, opacity));
      root.style.opacity = op.toFixed(3);
      if (op < 0.01) return;
      root.style.transform = `scale(${beatScale.toFixed(3)})`;
      cells.forEach((cell, i) => {
        const dir = Math.floor(i / 2) % 2 === 0 ? 1 : -1;
        cell.style.transform = `translate3d(${(dir * scrollPx).toFixed(1)}px, 0, 0)`;
      });
    },
  };
}
