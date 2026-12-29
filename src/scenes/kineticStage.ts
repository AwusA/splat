import { Director } from "../engine/director";
import {
  createEditorialView,
  createFeatheredLineView,
  createNeonDropView,
  createNeonMicroView,
  createPosterBarsView,
  createPosterDiagonalView,
  createPosterGridView,
  splitMainAndAdlib,
  wrapLineForWidth,
  type EditorialMode,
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
  stage.style.background = "#111111";

  const tunnel = createTunnelCanvas();
  const posterGrid = createPosterGridView();
  const posterDiagonal = createPosterDiagonalView();
  const editorialView = createEditorialView();

  const centerLayer = document.createElement("div");
  centerLayer.style.position = "relative";
  centerLayer.style.display = "flex";
  centerLayer.style.flexDirection = "column";
  centerLayer.style.alignItems = "center";
  centerLayer.style.justifyContent = "center";
  centerLayer.style.width = "100%";
  centerLayer.style.padding = "0 48px";
  centerLayer.style.boxSizing = "border-box";
  centerLayer.style.zIndex = "4";
  centerLayer.style.willChange = "transform, opacity";

  const featheredLine = createFeatheredLineView();
  const posterBars = createPosterBarsView();
  const neonDrop = createNeonDropView();
  const neonMicro = createNeonMicroView();

  const nextLineEl = document.createElement("div");
  nextLineEl.style.marginTop = "20px";
  nextLineEl.style.fontSize = "clamp(15px, 2vw, 24px)";
  nextLineEl.style.fontWeight = "600";
  nextLineEl.style.lineHeight = "1.25";
  nextLineEl.style.maxWidth = "78vw";
  nextLineEl.style.textAlign = "center";
  nextLineEl.style.minHeight = "1.25em";
  nextLineEl.style.letterSpacing = "-0.01em";

  centerLayer.append(featheredLine.root, posterBars.root, neonDrop.root, neonMicro.el, nextLineEl);

  const grain = createGrainOverlay(0.04);

  stage.append(tunnel.el, posterGrid.root, posterDiagonal.root, editorialView.root, centerLayer, grain);
  root.appendChild(stage);

  const director = new Director();

  // Critically damped springs strictly inside rAF (zero sloppy small tilts).
  const entryY = new CriticallyDampedSpring(0, 26);
  const entryOpacity = new CriticallyDampedSpring(1, 22);
  const scaleSpring = new CriticallyDampedSpring(1, 26);
  const tunnelOpacity = new CriticallyDampedSpring(0, 7);

  let presetId: PresetId = "poster-block";
  let manualOverride = false;
  let lastTrackKey = "";
  let lastRawLine = "";
  let lastMoveRendered: LayoutMove = "poster-bars";
  let lastPresetRendered: PresetId = presetId;
  let lastWrapWidth = 0;
  let lastRenderTime = performance.now();
  let smoothedProgress = 0;
  let beatFlash = 0;
  let lastMove: LayoutMove = "poster-bars";
  let lastGapSec = 0;

  const setPresetInternal = (id: PresetId, isManual: boolean) => {
    presetId = id;
    if (isManual) {
      manualOverride = true;
    }
    const cfg = PRESETS[id];
    entryY.omega = cfg.springOmega;
    scaleSpring.omega = cfg.springOmega;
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

      if (beatTriggered && frame.isPlaying) {
        beatFlash = 1.0;
        scaleSpring.impulse(presetId === "poster-block" ? 0.55 : 0.35);
      } else {
        beatFlash = Math.max(0, beatFlash - dtSec * 8.0);
      }

      // Surface background per preset (exact reference palettes)
      let bgHex = "#111111";
      let fgHex = "#f2f2f0";
      if (presetId === "editorial-stack") {
        bgHex = dir.editorialInverted ? theme.editorialLightBg : theme.editorialDarkBg;
        fgHex = dir.editorialInverted ? theme.editorialLightFg : theme.editorialDarkFg;
      } else if (presetId === "neon-tunnel") {
        bgHex = dir.neonAltBackdrop ? theme.neonSecondaryBg : theme.neonPrimaryBg;
        fgHex = theme.neonInk;
      }
      stage.style.background = bgHex;

      const viewportW = window.innerWidth;
      const maxTextW = Math.max(260, viewportW * 0.80);
      const lineChanged = frame.currentLine !== lastRawLine;
      const needsLayout =
        lineChanged ||
        dir.move !== lastMoveRendered ||
        presetId !== lastPresetRendered ||
        Math.abs(viewportW - lastWrapWidth) > 24;

      if (lineChanged) {
        lastRawLine = frame.currentLine;
        smoothedProgress = Math.max(0, Math.min(1, frame.lineProgress));
        if (frame.currentLine.trim()) {
          entryY.snap(presetId === "poster-block" ? 20 : 14);
          entryY.setTarget(0);
          entryOpacity.snap(0.45);
          entryOpacity.setTarget(1);
          scaleSpring.snap(presetId === "poster-block" ? 0.96 : 0.985);
          scaleSpring.setTarget(1);
        }
      } else if (frame.isPlaying) {
        const rawTarget = Math.max(0, Math.min(1, frame.lineProgress));
        if (rawTarget + 0.15 < smoothedProgress) {
          smoothedProgress = rawTarget;
        } else {
          const alpha = 1 - Math.exp(-16 * dtSec);
          smoothedProgress += (rawTarget - smoothedProgress) * alpha;
        }
      }

      // Visibility gating — each move owns the stage cleanly.
      const hasLine = frame.currentLine.trim().length > 0;
      const isHeroSweep = hasLine && dir.move === "hero-sweep";
      const isPosterBars = hasLine && dir.move === "poster-bars";
      const isPosterGrid = hasLine && dir.move === "poster-grid";
      const isPosterDiag = hasLine && dir.move === "poster-diagonal";
      const isEditorial = hasLine && presetId === "editorial-stack";
      const isNeonDrop = hasLine && dir.move === "neon-drop";
      const isNeonMicro = hasLine && dir.move === "neon-micro";

      featheredLine.setVisible(isHeroSweep);
      posterBars.setVisible(isPosterBars);
      posterGrid.setVisible(isPosterGrid);
      posterDiagonal.setVisible(isPosterDiag);
      editorialView.setVisible(isEditorial);
      neonDrop.setVisible(isNeonDrop);
      neonMicro.setVisible(isNeonMicro);

      const showCenterNext = isHeroSweep || isPosterBars || isNeonDrop;
      nextLineEl.style.display = showCenterNext && frame.nextLine.trim() ? "block" : "none";

      if (needsLayout) {
        lastMoveRendered = dir.move;
        lastPresetRendered = presetId;
        lastWrapWidth = viewportW;

        const split = splitMainAndAdlib(frame.currentLine);
        const fontSizePx = Math.max(30, Math.min(76, viewportW * 0.056));
        const activeFontStack =
          presetId === "editorial-stack"
            ? theme.swissStack
            : presetId === "neon-tunnel"
              ? theme.condensedStack
              : theme.fontStack;
        const displayMain = preset.uppercase ? split.main.toUpperCase() : split.main;
        const fontCss = `800 ${fontSizePx.toFixed(1)}px ${activeFontStack}`;
        const rows = displayMain ? wrapLineForWidth(displayMain, fontCss, maxTextW, 3) : [];

        if (isHeroSweep) {
          featheredLine.updateText(
            rows,
            fontSizePx,
            activeFontStack,
            preset.uppercase,
            preset.letterSpacing,
            preset.lineHeight
          );
        } else if (isPosterBars) {
          posterBars.updateText(
            rows,
            fontSizePx * 1.04,
            theme.fontStack,
            theme.accent,
            theme.accent2,
            dir.lineParity
          );
        } else if (isPosterGrid) {
          posterGrid.update(
            split.main,
            theme.fontStack,
            theme.accent,
            theme.accent2,
            dir.lineParity
          );
        } else if (isPosterDiag) {
          posterDiagonal.update(
            split.main.split(/\s+/).slice(0, 3).join(" "),
            theme.fontStack,
            theme.accent,
            theme.accent2,
            dir.diagonalSign * preset.diagonalAngleDeg
          );
        } else if (isEditorial) {
          const edMode: EditorialMode =
            dir.move === "editorial-split"
              ? "split"
              : dir.move === "editorial-perp"
                ? "perp"
                : "stack";
          editorialView.update(
            edMode,
            split.main,
            frame.nextLine,
            split.adlib,
            theme.swissStack,
            fgHex,
            theme.mutedAccent
          );
        } else if (isNeonDrop) {
          neonDrop.updateText(
            rows,
            fontSizePx,
            theme.condensedStack,
            theme.neonInk,
            hexToRgba(theme.neonAccent, 0.7)
          );
        } else if (isNeonMicro) {
          const microWord = frame.currentWord || split.main.split(/\s+/)[0] || "";
          neonMicro.update(microWord, theme.condensedStack, "#ffffff");
        }

        if (showCenterNext) {
          nextLineEl.textContent = preset.uppercase ? frame.nextLine.toUpperCase() : frame.nextLine;
          nextLineEl.style.fontFamily = activeFontStack;
          nextLineEl.style.color = hexToRgba(fgHex, 0.36);
        }
      }

      // Live updates (Rule 1: tiled & diagonal drifts use continuous `now`, NEVER `lineProgress`).
      if (isHeroSweep) {
        // Rule 2: feathered gradient sweep ONLY on plain minimal hero-sweep move.
        featheredLine.updateSweep(smoothedProgress, fgHex, hexToRgba(fgHex, 0.28));
      } else if (isPosterBars) {
        posterBars.updateWipe(smoothedProgress, beatFlash);
      } else if (isPosterGrid) {
        posterGrid.updateDrift(now, bands.bass, frame.isPlaying);
      } else if (isPosterDiag) {
        posterDiagonal.updateDrift(now, bands.bass, frame.isPlaying);
      } else if (isEditorial) {
        editorialView.updateProgress(smoothedProgress, fgHex, theme.mutedAccent);
      } else if (isNeonDrop) {
        neonDrop.updateWipe(smoothedProgress, beatFlash);
      } else if (isNeonMicro && frame.currentWord) {
        neonMicro.update(frame.currentWord, theme.condensedStack, "#ffffff");
      }

      // Tunnel canvas (Neon Tunnel preset or instrumental gap > 2s)
      tunnelOpacity.setTarget(dir.tunnelOpacityTarget);
      const tOp = tunnelOpacity.step(dtSec);
      tunnel.render(
        dtSec,
        tOp,
        bands,
        presetId === "neon-tunnel" ? theme.neonInk : theme.accent,
        presetId === "neon-tunnel" ? theme.neonAccent : theme.accent2,
        frame.isPlaying
      );

      // Zero sloppy tilts — exact 0° on centerLayer.
      const y = entryY.step(dtSec);
      const op = entryOpacity.step(dtSec);
      const sc = scaleSpring.step(dtSec);
      centerLayer.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(${sc.toFixed(3)})`;
      centerLayer.style.opacity = hasLine ? op.toFixed(3) : "0";
    },
    destroy(): void {
      tunnel.destroy();
    },
  };
}
