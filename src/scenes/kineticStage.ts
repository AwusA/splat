import { Director } from "../engine/director";
import {
  createBlockMaskView,
  createEchoTrailView,
  createFeatheredLineView,
  createGhostAdlibView,
  createTiledGridView,
  splitMainAndAdlib,
  wrapLineForWidth,
} from "../engine/primitives";
import { CriticallyDampedSpring } from "../engine/springs";
import { nextPreset, PRESETS, type LayoutMove, type PresetId } from "../styles/presets";
import { hexToRgba, resolveTheme } from "../styles/theme";
import type { AudioBands, SyncFrame, ThemeProfile } from "../types/contracts";
import { createGrainOverlay } from "./grainOverlay";
import { createTunnelCanvas } from "./tunnelCanvas";

export interface KineticStageInfo {
  presetId: PresetId;
  presetLabel: string;
  move: LayoutMove;
  instrumentalGapSec: number;
}

export interface KineticStage {
  setPreset(presetId: PresetId): void;
  cyclePreset(): PresetId;
  getPreset(): PresetId;
  getInfo(): KineticStageInfo;
  render(frame: SyncFrame, bands: AudioBands, themeProfile: ThemeProfile, beatTriggered: boolean): void;
  destroy(): void;
}

export function createKineticStage(root: HTMLElement): KineticStage {
  const stage = document.createElement("div");
  stage.style.position = "relative";
  stage.style.width = "100%";
  stage.style.height = "100%";
  stage.style.overflow = "hidden";
  stage.style.display = "flex";
  stage.style.alignItems = "center";
  stage.style.justifyContent = "center";
  stage.style.background = "#0b0b0b";

  const tunnel = createTunnelCanvas();
  const tiledGrid = createTiledGridView();
  const ghostAdlib = createGhostAdlibView();

  const contentLayer = document.createElement("div");
  contentLayer.style.position = "relative";
  contentLayer.style.display = "flex";
  contentLayer.style.flexDirection = "column";
  contentLayer.style.alignItems = "center";
  contentLayer.style.justifyContent = "center";
  contentLayer.style.width = "100%";
  contentLayer.style.padding = "0 48px";
  contentLayer.style.boxSizing = "border-box";
  contentLayer.style.zIndex = "3";
  contentLayer.style.willChange = "transform, opacity";

  const heroBox = document.createElement("div");
  heroBox.style.position = "relative";
  heroBox.style.display = "flex";
  heroBox.style.flexDirection = "column";
  heroBox.style.alignItems = "center";
  heroBox.style.justifyContent = "center";

  const blockMask = createBlockMaskView();
  const echoTrail = createEchoTrailView();
  const featheredLine = createFeatheredLineView();

  heroBox.append(blockMask.el, echoTrail.root, featheredLine.root);

  const nextLineEl = document.createElement("div");
  nextLineEl.style.marginTop = "22px";
  nextLineEl.style.fontSize = "clamp(16px, 2.2vw, 26px)";
  nextLineEl.style.fontWeight = "500";
  nextLineEl.style.lineHeight = "1.3";
  nextLineEl.style.maxWidth = "78vw";
  nextLineEl.style.textAlign = "center";
  nextLineEl.style.minHeight = "1.3em";
  nextLineEl.style.willChange = "opacity, transform";

  contentLayer.append(heroBox, nextLineEl);

  const grain = createGrainOverlay(0.045);

  stage.append(tunnel.el, tiledGrid.root, ghostAdlib.el, contentLayer, grain);
  root.appendChild(stage);

  const director = new Director();

  // Critically damped springs driven strictly inside requestAnimationFrame.
  const entryY = new CriticallyDampedSpring(0, 22);
  const entryOpacity = new CriticallyDampedSpring(1, 18);
  const scaleSpring = new CriticallyDampedSpring(1, 20);
  const tiltSpring = new CriticallyDampedSpring(0, 18);
  const maskScaleX = new CriticallyDampedSpring(0, 20);
  const tunnelOpacity = new CriticallyDampedSpring(0, 6);
  const echoOpacity = new CriticallyDampedSpring(0, 14);
  const gridOpacity = new CriticallyDampedSpring(0, 10);

  let presetId: PresetId = "poster-block";
  let manualOverride = false;
  let lastTrackKey = "";
  let lastRawLine = "";
  let lastWrapWidth = 0;
  let lastPresetRendered: PresetId = presetId;
  let lastRenderTime = performance.now();
  let smoothedProgress = 0;
  let gridScrollPx = 0;
  let blockWidthPx = 420;
  let blockHeightPx = 90;
  let currentRows: string[] = [];
  let currentAdlib = "";
  let currentFontSizePx = 56;
  let lastMove: LayoutMove = "hero-sweep";
  let lastGapSec = 0;
  let lineParity = 0;

  const setPresetInternal = (id: PresetId, isManual: boolean) => {
    presetId = id;
    if (isManual) {
      manualOverride = true;
    }
    const cfg = PRESETS[id];
    entryY.omega = cfg.springOmega;
    scaleSpring.omega = cfg.springOmega;
    tiltSpring.omega = cfg.springOmega;
    director.resetForPreset(id);
  };

  return {
    setPreset(id: PresetId): void {
      setPresetInternal(id, true);
    },
    cyclePreset(): PresetId {
      const next = nextPreset(presetId);
      setPresetInternal(next, true);
      return next;
    },
    getPreset(): PresetId {
      return presetId;
    },
    getInfo(): KineticStageInfo {
      return {
        presetId,
        presetLabel: PRESETS[presetId].label,
        move: lastMove,
        instrumentalGapSec: lastGapSec,
      };
    },
    render(frame, bands, themeProfile, beatTriggered): void {
      const now = performance.now();
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastRenderTime) / 1000));
      lastRenderTime = now;

      // Default to ThemeProfile.energyPreset on track change unless user overrode manually.
      const trackKey = `${frame.artist}|${frame.trackTitle}`;
      if (trackKey !== lastTrackKey && frame.trackTitle) {
        lastTrackKey = trackKey;
        if (!manualOverride) {
          setPresetInternal(themeProfile.energyPreset, false);
        }
      }

      const theme = resolveTheme(themeProfile);
      const preset = PRESETS[presetId];
      const dir = director.update(
        presetId,
        frame.currentLine,
        frame.wordSource,
        bands,
        dtSec,
        now
      );
      lastMove = dir.move;
      lastGapSec = dir.instrumentalGapSec;

      // Determine active palette colors (Editorial Stack flips warm off-white <-> deep slate).
      let bgHex = theme.bg;
      let fgHex = theme.fg;
      if (presetId === "editorial-stack") {
        if (dir.editorialInverted) {
          bgHex = theme.editorialLightBg;
          fgHex = theme.editorialLightFg;
        } else {
          bgHex = theme.editorialDarkBg;
          fgHex = theme.editorialDarkFg;
        }
      } else if (presetId === "neon-tunnel") {
        bgHex = "#080612";
        fgHex = "#f7f6ff";
      }

      stage.style.background = bgHex;

      // Re-wrap off-screen whenever line text, preset, or viewport width changes.
      const viewportW = window.innerWidth;
      const maxTextW = Math.max(260, viewportW * 0.80);
      const lineChanged = frame.currentLine !== lastRawLine;
      const needsLayout =
        lineChanged ||
        presetId !== lastPresetRendered ||
        Math.abs(viewportW - lastWrapWidth) > 24;

      if (lineChanged) {
        lastRawLine = frame.currentLine;
        smoothedProgress = Math.max(0, Math.min(1, frame.lineProgress));
        if (frame.currentLine.trim()) {
          lineParity += 1;
          entryY.snap(presetId === "poster-block" ? 34 : 22);
          entryY.setTarget(0);
          entryOpacity.snap(0.28);
          entryOpacity.setTarget(1);
          scaleSpring.snap(presetId === "poster-block" ? 0.94 : 0.97);
          scaleSpring.setTarget(1);
          const tiltSign = lineParity % 2 === 0 ? 1 : -1;
          tiltSpring.snap(tiltSign * preset.tiltMaxDeg);
          tiltSpring.setTarget(presetId === "poster-block" ? tiltSign * 1.1 : 0);
          maskScaleX.snap(0.05);
          maskScaleX.setTarget(1);
        }
      } else if (frame.isPlaying) {
        const rawTarget = Math.max(0, Math.min(1, frame.lineProgress));
        if (rawTarget + 0.15 < smoothedProgress) {
          smoothedProgress = rawTarget;
        } else {
          const alpha = 1 - Math.exp(-14 * dtSec);
          smoothedProgress += (rawTarget - smoothedProgress) * alpha;
        }
      }

      if (beatTriggered && frame.isPlaying) {
        if (presetId === "poster-block") {
          scaleSpring.impulse(0.65);
          const tiltSign = lineParity % 2 === 0 ? 1 : -1;
          tiltSpring.impulse(tiltSign * 8);
        } else {
          scaleSpring.impulse(0.32);
        }
      }

      if (needsLayout) {
        lastWrapWidth = viewportW;
        lastPresetRendered = presetId;
        const split = splitMainAndAdlib(frame.currentLine);
        currentAdlib = split.adlib;

        const baseFontSize = Math.max(28, Math.min(72, viewportW * 0.052));
        currentFontSizePx = presetId === "editorial-stack" ? baseFontSize * 1.06 : baseFontSize;
        const displayMain = preset.uppercase ? split.main.toUpperCase() : split.main;
        const fontCss = `800 ${currentFontSizePx.toFixed(1)}px ${theme.fontStack}`;

        currentRows = displayMain
          ? wrapLineForWidth(displayMain, fontCss, maxTextW, 3)
          : frame.wordSource === "none"
            ? []
            : [];

        featheredLine.updateText(
          currentRows,
          currentFontSizePx,
          theme.fontStack,
          preset.uppercase,
          preset.letterSpacing,
          preset.lineHeight
        );

        echoTrail.update(
          currentRows,
          currentFontSizePx,
          theme.fontStack,
          preset.uppercase,
          preset.letterSpacing,
          preset.lineHeight,
          dir.useAccent2 ? theme.accent2 : theme.accent
        );

        // Estimate block mask size from longest row character count (no DOM layout reads).
        const maxLen = currentRows.reduce((m, r) => Math.max(m, r.length), 0);
        blockWidthPx = Math.min(maxTextW * 1.06, Math.max(160, maxLen * currentFontSizePx * 0.62 + 56));
        blockHeightPx = Math.max(
          currentFontSizePx * 1.35,
          currentRows.length * currentFontSizePx * Number.parseFloat(preset.lineHeight) + 28
        );

        ghostAdlib.updateText(
          currentAdlib,
          theme.fontStack,
          presetId === "editorial-stack" ? fgHex : theme.accent
        );

        const nextText = frame.nextLine ? (preset.uppercase ? frame.nextLine.toUpperCase() : frame.nextLine) : "";
        if (nextLineEl.textContent !== nextText) {
          nextLineEl.textContent = nextText;
        }
        nextLineEl.style.fontFamily = theme.fontStack;
      }

      // Advance springs
      const y = entryY.step(dtSec);
      const op = entryOpacity.step(dtSec);
      const sc = scaleSpring.step(dtSec);
      const tilt = tiltSpring.step(dtSec);
      const mScaleX = maskScaleX.step(dtSec);

      tunnelOpacity.setTarget(dir.tunnelOpacityTarget);
      const tOp = tunnelOpacity.step(dtSec);

      const wantEcho = dir.move === "stacked-echo" && currentRows.length > 0;
      echoOpacity.setTarget(wantEcho ? 1 : 0);
      const eOp = echoOpacity.step(dtSec);

      const wantGrid = dir.move === "tiled-grid" && currentRows.length > 0;
      gridOpacity.setTarget(wantGrid ? 1 : 0);
      const gOp = gridOpacity.step(dtSec);

      // Update tunnel canvas (instrumental breaks > 2s or neon-tunnel preset)
      tunnel.render(dtSec, tOp, bands, theme.accent, theme.accent2, frame.isPlaying);

      // Update tiled marquee grid
      if (gOp > 0.01) {
        gridScrollPx = (gridScrollPx + dtSec * (frame.isPlaying ? 34 + bands.bass * 45 : 0)) % 140;
        tiledGrid.update(
          currentRows[0] ?? frame.currentLine,
          dir.denseGrid,
          theme.fontStack,
          fgHex,
          dir.useAccent2 ? theme.accent2 : theme.accent
        );
      }
      tiledGrid.setState(gOp, gridScrollPx, 1 + bands.bass * 0.04);

      // Update ghost ad-lib layer
      const adlibOp = currentAdlib ? (presetId === "editorial-stack" ? 0.09 : 0.06) : 0;
      ghostAdlib.setState(adlibOp, Math.sin(now * 0.0008) * 28);

      // Update solid block mask (Poster Block move or subtle accent bar)
      const isBlockMask = dir.move === "block-mask" && currentRows.length > 0;
      const maskColor = dir.useAccent2 ? theme.accent2 : theme.accent;
      blockMask.update(
        maskColor,
        isBlockMask ? 0.92 : 0,
        isBlockMask ? mScaleX : 0,
        presetId === "poster-block" ? tilt * 0.7 : 0,
        blockWidthPx,
        blockHeightPx
      );

      // Update echo trails
      echoTrail.setVisibility(eOp, 10 + bands.mid * 18);

      // Update per-line sequential feathered gradient sweep
      const activeTextColor = isBlockMask ? "#0b0b0b" : fgHex;
      const dimTextColor = isBlockMask
        ? "rgba(11, 11, 11, 0.36)"
        : hexToRgba(fgHex, 0.28);
      const glowCss =
        preset.glowStrength > 0
          ? `drop-shadow(0 0 ${(10 + bands.bass * 18).toFixed(1)}px ${hexToRgba(theme.accent2, 0.45)})`
          : "none";
      featheredLine.updateSweep(smoothedProgress, activeTextColor, dimTextColor, glowCss);

      // Update nextLine contrast
      nextLineEl.style.color = hexToRgba(fgHex, 0.32);

      // Apply GPU transform & opacity to main content layer
      const bassLift = frame.isPlaying ? bands.bass * 0.02 : 0;
      contentLayer.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(${(sc + bassLift).toFixed(3)}) rotate(${tilt.toFixed(2)}deg)`;
      contentLayer.style.opacity = currentRows.length > 0 ? op.toFixed(3) : "0.4";
    },
    destroy(): void {
      tunnel.destroy();
    },
  };
}
