import { CriticallyDampedSpring } from "../engine/springs";
import {
  mapEnergyPresetToId,
  nextPreset,
  PRESETS,
  type LayoutMove,
  type PresetId,
  type PresetMode,
} from "../styles/presets";
import { hexToRgba, pickInkForBg, resolveTheme, type ResolvedTheme } from "../styles/theme";
import type { AudioBands, SyncFrame, ThemeProfile } from "../types/contracts";

export interface KineticStageInfo {
  presetId: PresetId;
  presetMode: PresetMode;
  presetLabel: string;
  move: LayoutMove;
  instrumentalGapSec: number;
}

export interface KineticStage {
  setPreset(presetId: PresetId): void;
  setPresetMode(mode: PresetMode): void;
  getPresetMode(): PresetMode;
  cyclePreset(): PresetId;
  getPreset(): PresetId;
  getInfo(): KineticStageInfo;
  render(frame: SyncFrame, bands: AudioBands, themeProfile: ThemeProfile, beatTriggered: boolean): void;
  destroy(): void;
}

interface WrappedRow {
  text: string;
  width: number;
  charStart: number;
  charEnd: number;
  words: { text: string; xOffset: number; width: number }[];
}

interface LineLayout {
  raw: string;
  rows: WrappedRow[];
  fontSize: number;
  lineHeightPx: number;
  totalHeight: number;
  totalChars: number;
  fontCss: string;
  align: "center" | "left";
}

const EDITORIAL_LIGHT_BG = "#ebe5dc";
const EDITORIAL_LIGHT_FG = "#121518";
const EDITORIAL_DARK_BG = "#121518";
const EDITORIAL_DARK_FG = "#ebe5dc";

const TRANSITION_DURATION_SEC = 0.4;
const INSTRUMENTAL_DELAY_SEC = 1.5;
const EDITORIAL_FLIP_COOLDOWN_MS = 9_500;
const ATTACK_PER_FRAME = 0.25;
const RELEASE_PER_FRAME = 0.06;

function easeOutExpo(t: number): number {
  if (t >= 1) return 1;
  if (t <= 0) return 0;
  return 1 - Math.pow(2, -10 * t);
}

function createStaticGrainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const size = 128;
  const tile = document.createElement("canvas");
  tile.width = size;
  tile.height = size;
  const tctx = tile.getContext("2d");
  if (!tctx) return null;

  const img = tctx.createImageData(size, size);
  const data = img.data;
  let seed = 0x5f3759df;
  for (let i = 0; i < data.length; i += 4) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const v = (seed >>> 24) & 0xff;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  tctx.putImageData(img, 0, 0);
  return ctx.createPattern(tile, "repeat");
}

function setLetterSpacing(ctx: CanvasRenderingContext2D, value: string): void {
  if ("letterSpacing" in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = value;
  }
}

function buildLineLayout(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number,
  baseFontSize: number,
  fontStack: string,
  uppercase: boolean,
  letterSpacingCss: string,
  lineHeightRatio: number,
  align: "center" | "left"
): LineLayout {
  const display = (uppercase ? rawText.toUpperCase() : rawText).trim();
  if (!display) {
    return {
      raw: rawText,
      rows: [],
      fontSize: baseFontSize,
      lineHeightPx: baseFontSize * lineHeightRatio,
      totalHeight: 0,
      totalChars: 1,
      fontCss: `800 ${baseFontSize.toFixed(1)}px ${fontStack}`,
      align,
    };
  }

  // Adaptive font sizing so long lyrics always stay legible & never truncate.
  const len = display.length;
  let fontSize = baseFontSize;
  if (len > 54) fontSize = Math.max(24, baseFontSize * 0.62);
  else if (len > 38) fontSize = Math.max(26, baseFontSize * 0.74);
  else if (len > 26) fontSize = Math.max(28, baseFontSize * 0.86);

  const fontCss = `800 ${fontSize.toFixed(1)}px ${fontStack}`;
  ctx.font = fontCss;
  setLetterSpacing(ctx, letterSpacingCss);

  const words = display.split(/\s+/);
  const fullW = ctx.measureText(display).width;
  const rowStrings: string[] = [];

  if (words.length <= 1 || fullW <= maxWidth) {
    rowStrings.push(display);
  } else {
    const estRows = Math.min(4, Math.max(2, Math.ceil(fullW / maxWidth)));
    const targetW = Math.min(maxWidth, (fullW / estRows) * 1.12);
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      const w = ctx.measureText(candidate).width;
      const canWrap = rowStrings.length < 3;
      if (canWrap && (w > maxWidth || w > targetW)) {
        rowStrings.push(current);
        current = words[i];
      } else {
        current = candidate;
      }
    }
    rowStrings.push(current);
  }

  // If any single row still overflows maxWidth slightly, scale down once cleanly.
  let maxRowW = 0;
  for (const r of rowStrings) {
    maxRowW = Math.max(maxRowW, ctx.measureText(r).width);
  }
  if (maxRowW > maxWidth && maxRowW > 0) {
    fontSize = Math.max(20, fontSize * (maxWidth / maxRowW) * 0.98);
    ctx.font = `800 ${fontSize.toFixed(1)}px ${fontStack}`;
  }

  const finalFontCss = `800 ${fontSize.toFixed(1)}px ${fontStack}`;
  const spaceW = ctx.measureText(" ").width;
  const rows: WrappedRow[] = [];
  let charCursor = 0;

  for (const r of rowStrings) {
    const rowWidth = ctx.measureText(r).width;
    const rowWords = r.split(/\s+/);
    const wordInfos: { text: string; xOffset: number; width: number }[] = [];
    let wx = 0;
    for (const wt of rowWords) {
      const ww = ctx.measureText(wt).width;
      wordInfos.push({ text: wt, xOffset: wx, width: ww });
      wx += ww + spaceW;
    }
    const rLen = Math.max(1, r.length);
    rows.push({
      text: r,
      width: rowWidth,
      charStart: charCursor,
      charEnd: charCursor + rLen,
      words: wordInfos,
    });
    charCursor += rLen;
  }

  const lineHeightPx = fontSize * lineHeightRatio;
  return {
    raw: rawText,
    rows,
    fontSize,
    lineHeightPx,
    totalHeight: rows.length * lineHeightPx,
    totalChars: Math.max(1, charCursor),
    fontCss: finalFontCss,
    align,
  };
}

/**
 * Single, razor-sharp, 60fps-locked High-DPI Canvas 2D renderer.
 * Zero DOM text churn, zero subpixel shivering, zero raw FFT camera shaking.
 */
export function createKineticStage(root: HTMLElement): KineticStage {
  const canvas = document.createElement("canvas");
  canvas.style.position = "fixed";
  canvas.style.inset = "0";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  root.appendChild(canvas);

  const ctx = canvas.getContext("2d", { alpha: false });
  const grainPattern = ctx ? createStaticGrainPattern(ctx) : null;

  let width = 1;
  let height = 1;
  let dpr = 1;
  let layoutDirty = true;

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, Math.floor(window.innerWidth));
    height = Math.max(1, Math.floor(window.innerHeight));
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    layoutDirty = true;
  };

  resize();
  window.addEventListener("resize", resize);

  // Smoothed audio envelopes (attack ~0.25, release ~0.06 per 60Hz frame)
  let sBass = 0;
  let sMid = 0;
  let sHigh = 0;
  let sRms = 0;

  // State
  let presetMode: PresetMode = "auto";
  let presetId: PresetId = "poster-block";
  let lastTrackKey = "";
  let lastLineText = "";
  let lastNextText = "";
  let lastRenderTime = performance.now();
  let smoothedProgress = 0;
  let transitionElapsed = TRANSITION_DURATION_SEC;
  let instrumentalGapSec = 0;
  let highEnergyActive = false;

  // Editorial curtain wipe state (strict >= 9.5s cooldown)
  let editorialInverted = false;
  let prevEditorialInverted = false;
  let lastFlipAt = -EDITORIAL_FLIP_COOLDOWN_MS;
  const curtainSpring = new CriticallyDampedSpring(1, 11);

  // Smooth springs
  const interludeSpring = new CriticallyDampedSpring(0, 7);

  // Cached text layouts (only recomputed on line change / preset change / resize)
  let currentLayout: LineLayout | null = null;
  let outgoingLayout: LineLayout | null = null;
  let nextLayout: LineLayout | null = null;
  let lastMove: LayoutMove = "poster-clean";
  let lastPresetRendered: PresetId = presetId;

  const smoothBand = (curr: number, target: number, dtScale: number): number => {
    const k = target > curr ? ATTACK_PER_FRAME : RELEASE_PER_FRAME;
    const alpha = 1 - Math.pow(1 - k, dtScale);
    return Math.max(0, Math.min(1, curr + (target - curr) * alpha));
  };

  const drawPosterScene = (
    c: CanvasRenderingContext2D,
    theme: ResolvedTheme,
    frame: SyncFrame,
    nowMs: number,
    isHighContrast: boolean
  ) => {
    // Deep matte surface derived from album palette
    const bgHex = isHighContrast
      ? "#0f0f10"
      : theme.isLightBg
        ? "#101114"
        : theme.bg;
    const fgHex = "#f4f1ea";
    const accentHex = isHighContrast ? "#ffe600" : theme.accent;
    const accent2Hex = isHighContrast ? "#f4f1ea" : theme.accent2;

    c.fillStyle = bgHex;
    c.fillRect(0, 0, width, height);

    // Ultra-soft slow breathing radial wash (zero strobing, zero shaking)
    const t = nowMs * 0.00028;
    const washX = width * (0.5 + Math.sin(t) * 0.14);
    const washY = height * (0.48 + Math.cos(t * 0.7) * 0.1);
    const washR = Math.max(width, height) * (0.46 + sBass * 0.12 + sRms * 0.08);
    const rad = c.createRadialGradient(washX, washY, 0, washX, washY, washR);
    rad.addColorStop(0, hexToRgba(accentHex, 0.13 + sBass * 0.08));
    rad.addColorStop(0.5, hexToRgba(accent2Hex, 0.05 + sRms * 0.04));
    rad.addColorStop(1, "rgba(0, 0, 0, 0)");
    c.fillStyle = rad;
    c.fillRect(0, 0, width, height);

    // Lyrics fade/glide smoothly off-stage during instrumental interlude
    const lyricAlpha = Math.max(0, 1 - interludeSpring.value * 1.25);
    if (lyricAlpha <= 0.01) return;

    const e = easeOutExpo(Math.min(1, transitionElapsed / TRANSITION_DURATION_SEC));
    const centerX = width * 0.5;
    const centerY = height * 0.48;
    const interludeShiftY = -interludeSpring.value * 44;

    c.save();
    c.globalAlpha = lyricAlpha;
    c.textBaseline = "middle";
    c.textAlign = "center";

    // Outgoing line glides smoothly upward into a dimmed "previous line" slot
    if (outgoingLayout && outgoingLayout.rows.length > 0 && currentLayout) {
      const outLayout = outgoingLayout;
      const targetPrevY =
        centerY - currentLayout.totalHeight * 0.5 - outLayout.lineHeightPx * 0.9 - 14;
      const startY = centerY - outLayout.totalHeight * 0.5;
      const outY = startY + (targetPrevY - startY) * e + interludeShiftY;
      const outScale = 1 - e * 0.42;
      const outAlpha = (1 - e * 0.78) * 0.85;

      c.save();
      c.globalAlpha = lyricAlpha * outAlpha;
      c.font = outLayout.fontCss;
      setLetterSpacing(c, PRESETS[presetId].letterSpacing);
      c.translate(centerX, outY + outLayout.totalHeight * 0.5);
      c.scale(outScale, outScale);
      c.fillStyle = fgHex;
      outLayout.rows.forEach((row, i) => {
        const ry = (i - (outLayout.rows.length - 1) * 0.5) * outLayout.lineHeightPx;
        c.fillText(row.text, 0, ry);
      });
      c.restore();
    }

    // Incoming/active line rises cleanly out of per-row baseline clip masks
    if (currentLayout && currentLayout.rows.length > 0) {
      const curLayout = currentLayout;
      const useKnockout = highEnergyActive || isHighContrast;
      lastMove = useKnockout ? "poster-knockout" : "poster-clean";

      c.font = curLayout.fontCss;
      setLetterSpacing(c, PRESETS[presetId].letterSpacing);
      const startTopY = centerY - curLayout.totalHeight * 0.5 + interludeShiftY;

      curLayout.rows.forEach((row, idx) => {
        const rowCenterY = startTopY + idx * curLayout.lineHeightPx + curLayout.lineHeightPx * 0.5;
        const rowTop = rowCenterY - curLayout.lineHeightPx * 0.56;
        const rowH = curLayout.lineHeightPx * 1.12;

        // Per-row progress (sequential across wrapped rows)
        const rStart = row.charStart / curLayout.totalChars;
        const rEnd = row.charEnd / curLayout.totalChars;
        const localP = Math.max(0, Math.min(1, (smoothedProgress - rStart) / Math.max(1e-4, rEnd - rStart)));

        // Smooth rise out of horizontal baseline mask (~380ms easeOutExpo)
        const riseOffset = (1 - e) * (rowH * 0.92);

        c.save();
        c.beginPath();
        c.rect(0, rowTop, width, rowH);
        c.clip();

        const drawY = rowCenterY + riseOffset;
        const rowLeft = centerX - row.width * 0.5;
        const rowRight = centerX + row.width * 0.5;

        if (useKnockout) {
          // Tight solid inverted knockout bar behind active row
          const padX = curLayout.fontSize * 0.22;
          const padY = curLayout.fontSize * 0.14;
          const barLeft = rowLeft - padX;
          const barTotalW = row.width + padX * 2;
          const barW = barTotalW * Math.max(0, Math.min(1, localP));
          const barTop = drawY - curLayout.fontSize * 0.52 - padY * 0.4;
          const barH = curLayout.fontSize * 1.04 + padY * 0.8;

          // Base crisp white/cream text outside bar
          c.fillStyle = hexToRgba(fgHex, 0.34);
          c.fillText(row.text, centerX, drawY);

          if (barW > 1) {
            const barColor = idx % 2 === 0 ? accentHex : accent2Hex;
            c.fillStyle = barColor;
            c.fillRect(barLeft, barTop, barW, barH);

            // Clipped inverted text strictly inside the solid bar
            c.save();
            c.beginPath();
            c.rect(barLeft, barTop, barW, barH);
            c.clip();
            c.fillStyle = pickInkForBg(barColor);
            c.fillText(row.text, centerX, drawY);
            c.restore();
          }
        } else {
          // Crisp Canvas 2D sequential feathered gradient (zero DOM churn)
          if (localP <= 0) {
            c.fillStyle = hexToRgba(fgHex, 0.26);
          } else if (localP >= 1) {
            c.fillStyle = fgHex;
          } else {
            const feather = Math.max(48, row.width * 0.36);
            const sweepX = rowLeft - feather * 0.5 + (row.width + feather) * localP;
            const grad = c.createLinearGradient(sweepX - feather * 0.5, 0, sweepX + feather * 0.5, 0);
            grad.addColorStop(0, fgHex);
            grad.addColorStop(1, hexToRgba(fgHex, 0.26));
            c.fillStyle = grad;
          }
          // Avoid degenerate gradient when row width is tiny
          void rowRight;
          c.fillText(row.text, centerX, drawY);
        }

        c.restore();
      });
    }

    // Dimmed next-line preview gently below
    if (nextLayout && nextLayout.rows.length > 0 && frame.nextLine.trim()) {
      const baseTopY = currentLayout
        ? centerY + currentLayout.totalHeight * 0.5 + 34 + interludeShiftY
        : centerY + interludeShiftY;
      c.save();
      c.globalAlpha = lyricAlpha * 0.34;
      c.font = nextLayout.fontCss;
      setLetterSpacing(c, "-0.015em");
      c.fillStyle = fgHex;
      nextLayout.rows.forEach((row, i) => {
        c.fillText(row.text, centerX, baseTopY + i * nextLayout!.lineHeightPx);
      });
      c.restore();
    }

    c.restore();
  };

  const drawEditorialLayer = (
    c: CanvasRenderingContext2D,
    theme: ResolvedTheme,
    frame: SyncFrame,
    inverted: boolean
  ) => {
    const bg = inverted ? EDITORIAL_LIGHT_BG : EDITORIAL_DARK_BG;
    const fg = inverted ? EDITORIAL_LIGHT_FG : EDITORIAL_DARK_FG;
    const accent = theme.mutedAccent;

    c.fillStyle = bg;
    c.fillRect(0, 0, width, height);

    const lyricAlpha = Math.max(0, 1 - interludeSpring.value * 1.25);
    if (lyricAlpha <= 0.01) return;

    const marginX = Math.max(40, width * 0.085);
    const ruleX = Math.max(20, width * 0.052);
    const e = easeOutExpo(Math.min(1, transitionElapsed / TRANSITION_DURATION_SEC));
    const interludeShiftY = -interludeSpring.value * 36;

    // Subtle structural left vertical hairline
    c.fillStyle = hexToRgba(fg, 0.22 * lyricAlpha);
    c.fillRect(ruleX, height * 0.16, 2, height * 0.68);

    c.save();
    c.globalAlpha = lyricAlpha;
    c.textBaseline = "middle";
    c.textAlign = "left";

    if (currentLayout && currentLayout.rows.length > 0) {
      const topY = height * 0.44 - currentLayout.totalHeight * 0.5 + interludeShiftY;
      c.font = currentLayout.fontCss;
      setLetterSpacing(c, PRESETS["editorial-stack"].letterSpacing);

      currentLayout.rows.forEach((row, idx) => {
        const rowCenterY = topY + idx * currentLayout!.lineHeightPx + currentLayout!.lineHeightPx * 0.5;
        const rowTop = rowCenterY - currentLayout!.lineHeightPx * 0.56;
        const rowH = currentLayout!.lineHeightPx * 1.12;
        const riseOffset = (1 - e) * (rowH * 0.85);

        const rStart = row.charStart / currentLayout!.totalChars;
        const rEnd = row.charEnd / currentLayout!.totalChars;
        const localP = Math.max(0, Math.min(1, (smoothedProgress - rStart) / Math.max(1e-4, rEnd - rStart)));
        const activeWordIdx =
          localP > 0 && localP < 1
            ? Math.min(row.words.length - 1, Math.floor(localP * row.words.length))
            : -1;

        c.save();
        c.beginPath();
        c.rect(marginX - 8, rowTop, width - marginX, rowH);
        c.clip();

        const drawY = rowCenterY + riseOffset;
        row.words.forEach((w, wi) => {
          if (localP >= 1 || wi < activeWordIdx) {
            c.fillStyle = fg;
          } else if (wi === activeWordIdx) {
            c.fillStyle = accent;
          } else {
            c.fillStyle = hexToRgba(fg, 0.36);
          }
          c.fillText(w.text, marginX + w.xOffset, drawY);
        });
        c.restore();
      });

      // Crisp 2px horizontal hairline progress rule synced to lineProgress
      const ruleY = topY + currentLayout.totalHeight + 22;
      const ruleW = Math.min(width - marginX * 2, width * 0.72);
      c.fillStyle = hexToRgba(fg, 0.16);
      c.fillRect(marginX, ruleY, ruleW, 2);
      c.fillStyle = accent;
      c.fillRect(marginX, ruleY, ruleW * Math.max(0, Math.min(1, smoothedProgress)), 2);

      // Clean next-line preview underneath
      if (nextLayout && nextLayout.rows.length > 0 && frame.nextLine.trim()) {
        c.save();
        c.globalAlpha = lyricAlpha * 0.36;
        c.font = nextLayout.fontCss;
        setLetterSpacing(c, "-0.015em");
        c.fillStyle = fg;
        const nextY = ruleY + 34;
        nextLayout.rows.slice(0, 2).forEach((row, i) => {
          c.fillText(row.text, marginX, nextY + i * nextLayout!.lineHeightPx);
        });
        c.restore();
      }
    }

    c.restore();
  };

  const drawEditorialScene = (c: CanvasRenderingContext2D, theme: ResolvedTheme, frame: SyncFrame) => {
    lastMove = "editorial-flip";
    const wipe = Math.max(0, Math.min(1, curtainSpring.value));
    if (wipe >= 0.999) {
      drawEditorialLayer(c, theme, frame, editorialInverted);
      return;
    }

    // Draw outgoing surface underneath, then sweep a single crisp solid curtain rectangle
    drawEditorialLayer(c, theme, frame, prevEditorialInverted);
    c.save();
    c.beginPath();
    c.rect(0, 0, width * wipe, height);
    c.clip();
    drawEditorialLayer(c, theme, frame, editorialInverted);
    c.restore();
  };

  const drawInterlude = (
    c: CanvasRenderingContext2D,
    theme: ResolvedTheme,
    frame: SyncFrame,
    alpha: number
  ) => {
    if (alpha <= 0.01) return;

    const isEditorial = presetId === "editorial-stack";
    const fg = isEditorial
      ? editorialInverted
        ? EDITORIAL_LIGHT_FG
        : EDITORIAL_DARK_FG
      : "#f4f1ea";
    const accent = isEditorial ? theme.mutedAccent : theme.accent;
    const accent2 = isEditorial ? fg : theme.accent2;

    c.save();
    c.globalAlpha = alpha;

    const marginX = Math.max(40, width * 0.085);
    const centerY = height * 0.5;

    // Track title & artist in crisp small-caps/tracked typography
    c.textAlign = "left";
    c.textBaseline = "middle";

    const title = (frame.trackTitle.trim() || "INSTRUMENTAL").toUpperCase();
    const artist = frame.artist.trim().toUpperCase();
    const titleSize = Math.max(20, Math.min(44, width * 0.034));

    c.font = `700 ${titleSize.toFixed(1)}px ${theme.geometricStack}`;
    setLetterSpacing(c, "0.06em");
    c.fillStyle = fg;
    c.fillText(title, marginX, centerY - 12);

    if (artist) {
      c.font = `600 ${Math.max(11, titleSize * 0.36).toFixed(1)}px ${theme.swissStack}`;
      setLetterSpacing(c, "0.2em");
      c.fillStyle = hexToRgba(fg, 0.52);
      c.fillText(artist, marginX, centerY + titleSize * 0.72);
    }

    // 4 slow, smoothly interpolated architectural bars driven by sBass/sMid/sHigh/sRms
    const barValues = [sBass, sMid, sHigh, sRms];
    const barColors = [accent, accent2, accent, fg];
    const barW = Math.max(10, Math.min(24, width * 0.018));
    const barGap = Math.max(10, barW * 0.75);
    const maxBarH = Math.min(180, height * 0.28);
    const startX = width - marginX - (barValues.length * barW + (barValues.length - 1) * barGap);

    barValues.forEach((v, i) => {
      const h = Math.max(12, v * maxBarH);
      const bx = startX + i * (barW + barGap);
      const by = centerY + maxBarH * 0.5 - h;
      c.fillStyle = hexToRgba(barColors[i], i === 3 ? 0.35 : 0.85);
      c.fillRect(bx, by, barW, h);
    });

    c.restore();
  };

  return {
    setPreset(id: PresetId): void {
      presetMode = id;
      presetId = id;
      layoutDirty = true;
    },
    setPresetMode(mode: PresetMode): void {
      presetMode = mode;
      if (mode !== "auto") {
        presetId = mode;
        layoutDirty = true;
      }
    },
    getPresetMode(): PresetMode {
      return presetMode;
    },
    cyclePreset(): PresetId {
      const next = nextPreset(presetId);
      presetMode = next;
      presetId = next;
      layoutDirty = true;
      return next;
    },
    getPreset(): PresetId {
      return presetId;
    },
    getInfo(): KineticStageInfo {
      return {
        presetId,
        presetMode,
        presetLabel: PRESETS[presetId].label,
        move: instrumentalGapSec > INSTRUMENTAL_DELAY_SEC ? "interlude" : lastMove,
        instrumentalGapSec,
      };
    },
    render(frame, bands, themeProfile): void {
      if (!ctx) return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastRenderTime) / 1000));
      lastRenderTime = now;
      const dtScale = dt * 60;

      // Smooth audio envelopes (attack ~0.25, release ~0.06) — zero jitter
      sBass = smoothBand(sBass, bands.bass, dtScale);
      sMid = smoothBand(sMid, bands.mid, dtScale);
      sHigh = smoothBand(sHigh, bands.high, dtScale);
      sRms = smoothBand(sRms, bands.rms, dtScale);

      // Hysteresis for Poster knockout bars on high-energy sections
      if (sRms > 0.36) highEnergyActive = true;
      else if (sRms < 0.25) highEnergyActive = false;

      // Auto-select preset on track change when mode is "auto"
      const trackKey = `${frame.artist}|${frame.trackTitle}`;
      if (trackKey !== lastTrackKey && frame.trackTitle) {
        lastTrackKey = trackKey;
        if (presetMode === "auto") {
          presetId = mapEnergyPresetToId(themeProfile.energyPreset);
          layoutDirty = true;
        }
      }

      const theme = resolveTheme(themeProfile);
      const preset = PRESETS[presetId];
      const hasLine = frame.currentLine.trim().length > 0 && frame.wordSource !== "none";

      if (!hasLine) {
        instrumentalGapSec += dt;
      } else {
        instrumentalGapSec = 0;
      }

      // Editorial curtain wipe ONLY on major section/energy shifts (>= 9.5s cooldown)
      if (
        presetId === "editorial-stack" &&
        sRms > 0.38 &&
        now - lastFlipAt >= EDITORIAL_FLIP_COOLDOWN_MS
      ) {
        prevEditorialInverted = editorialInverted;
        editorialInverted = !editorialInverted;
        lastFlipAt = now;
        curtainSpring.snap(0);
        curtainSpring.setTarget(1);
      }
      curtainSpring.step(dt);

      // Recompute cached layouts only when line text, preset, or viewport changes
      const lineChanged = frame.currentLine !== lastLineText;
      const nextChanged = frame.nextLine !== lastNextText;
      const presetChanged = presetId !== lastPresetRendered;

      if (lineChanged || presetChanged || layoutDirty) {
        if (lineChanged && currentLayout && currentLayout.rows.length > 0 && !presetChanged) {
          outgoingLayout = currentLayout;
        } else if (presetChanged || layoutDirty) {
          outgoingLayout = null;
        }

        lastLineText = frame.currentLine;
        lastPresetRendered = presetId;
        smoothedProgress = Math.max(0, Math.min(1, frame.lineProgress));
        transitionElapsed = 0;

        const isEditorial = presetId === "editorial-stack";
        const maxW = Math.max(260, width * (isEditorial ? 0.8 : 0.82));
        const baseFontSize = Math.max(28, Math.min(78, width * 0.056));
        const fontStack = isEditorial ? theme.swissStack : theme.geometricStack;

        currentLayout = hasLine
          ? buildLineLayout(
              ctx,
              frame.currentLine,
              maxW,
              baseFontSize,
              fontStack,
              preset.uppercase,
              preset.letterSpacing,
              Number.parseFloat(preset.lineHeight),
              isEditorial ? "left" : "center"
            )
          : null;
      } else if (frame.isPlaying) {
        const rawTarget = Math.max(0, Math.min(1, frame.lineProgress));
        if (rawTarget + 0.15 < smoothedProgress) {
          smoothedProgress = rawTarget;
        } else {
          const alpha = 1 - Math.exp(-15 * dt);
          smoothedProgress += (rawTarget - smoothedProgress) * alpha;
        }
      }

      if (nextChanged || presetChanged || layoutDirty) {
        lastNextText = frame.nextLine;
        const isEditorial = presetId === "editorial-stack";
        const maxW = Math.max(240, width * 0.78);
        const nextSize = Math.max(15, Math.min(24, width * 0.02));
        nextLayout = frame.nextLine.trim()
          ? buildLineLayout(
              ctx,
              frame.nextLine,
              maxW,
              nextSize,
              isEditorial ? theme.swissStack : theme.fontStack,
              isEditorial,
              "-0.015em",
              1.28,
              isEditorial ? "left" : "center"
            )
          : null;
      }

      layoutDirty = false;
      transitionElapsed = Math.min(TRANSITION_DURATION_SEC, transitionElapsed + dt);

      interludeSpring.setTarget(instrumentalGapSec > INSTRUMENTAL_DELAY_SEC ? 1 : 0);
      const iVal = interludeSpring.step(dt);

      // Single crisp Canvas 2D frame draw
      if (presetId === "editorial-stack") {
        drawEditorialScene(ctx, theme, frame);
      } else {
        drawPosterScene(ctx, theme, frame, now, presetId === "high-contrast");
      }

      drawInterlude(ctx, theme, frame, iVal);

      // Static subtle noise pattern (zero per-frame redraw cost)
      if (grainPattern) {
        ctx.save();
        ctx.globalAlpha = 0.03;
        ctx.fillStyle = grainPattern;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    },
    destroy(): void {
      window.removeEventListener("resize", resize);
    },
  };
}
