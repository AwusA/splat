import { StageCamera } from "../engine/camera";
import { Director } from "../engine/director";
import { buildComposition, type CompositionInstance } from "../engine/primitives";
import { CriticallyDampedSpring } from "../engine/springs";
import {
  mapEnergyPresetToId,
  nextPreset,
  PRESETS,
  type LayoutMove,
  type PresetId,
  type PresetMode,
  type TransitionKind,
} from "../styles/presets";
import { resolveTheme } from "../styles/theme";
import type { AudioBands, SyncFrame, ThemeProfile } from "../types/contracts";
import { createGrainOverlay } from "./grainOverlay";
import { createTunnelCanvas } from "./tunnelCanvas";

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

const TRANSITION_MS = 340;

export function createKineticStage(root: HTMLElement): KineticStage {
  const stage = document.createElement("div");
  stage.style.position = "relative";
  stage.style.width = "100%";
  stage.style.height = "100%";
  stage.style.overflow = "hidden";
  stage.style.background = "#111111";

  const interlude = createTunnelCanvas();

  // Camera container wrapping dual outgoing / incoming composition layers.
  const cameraRig = document.createElement("div");
  cameraRig.style.position = "absolute";
  cameraRig.style.inset = "0";
  cameraRig.style.zIndex = "3";
  cameraRig.style.transformOrigin = "center center";
  cameraRig.style.willChange = "transform";

  const outgoingSlot = document.createElement("div");
  outgoingSlot.style.position = "absolute";
  outgoingSlot.style.inset = "0";
  outgoingSlot.style.zIndex = "1";
  outgoingSlot.style.pointerEvents = "none";

  const incomingSlot = document.createElement("div");
  incomingSlot.style.position = "absolute";
  incomingSlot.style.inset = "0";
  incomingSlot.style.zIndex = "2";
  incomingSlot.style.pointerEvents = "none";

  cameraRig.append(outgoingSlot, incomingSlot);

  // Full-bleed solid panel for geometric shutter wipe transitions.
  const shutterPanel = document.createElement("div");
  shutterPanel.style.position = "fixed";
  shutterPanel.style.inset = "0";
  shutterPanel.style.zIndex = "10";
  shutterPanel.style.pointerEvents = "none";
  shutterPanel.style.opacity = "0";
  shutterPanel.style.willChange = "transform, opacity, clip-path";

  const grain = createGrainOverlay(0.055);

  stage.append(interlude.el, cameraRig, shutterPanel, grain.el);
  root.appendChild(stage);

  const camera = new StageCamera();
  const director = new Director();
  const interludeOpacity = new CriticallyDampedSpring(0, 6);

  let presetMode: PresetMode = "auto";
  let presetId: PresetId = "poster-block";
  let lastTrackKey = "";
  let lastLineText = "";
  let lastRenderTime = performance.now();
  let smoothedProgress = 0;
  let beatFlash = 0;

  let activeComp: CompositionInstance | null = null;
  let outgoingComp: CompositionInstance | null = null;
  let transKind: TransitionKind = "shutter-wipe";
  let transStartMs = -TRANSITION_MS * 2;
  let transColor = "#111111";
  let lastGapSec = 0;
  let lastMove: LayoutMove = "knockout-bars";

  const applyMode = (mode: PresetMode, fallbackId?: PresetId) => {
    presetMode = mode;
    if (mode !== "auto") {
      presetId = mode;
      director.resetForPreset(presetId);
    } else if (fallbackId) {
      presetId = fallbackId;
      director.resetForPreset(presetId);
    }
  };

  return {
    setPreset(id: PresetId): void {
      applyMode(id);
    },
    setPresetMode(mode: PresetMode): void {
      applyMode(mode);
    },
    getPresetMode(): PresetMode {
      return presetMode;
    },
    cyclePreset(): PresetId {
      const next = nextPreset(presetId);
      applyMode(next);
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
        move: lastMove,
        instrumentalGapSec: lastGapSec,
      };
    },
    render(frame, bands, themeProfile, beatTriggered): void {
      const now = performance.now();
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastRenderTime) / 1000));
      lastRenderTime = now;

      const theme = resolveTheme(themeProfile);

      // Auto-select preset from ThemeProfile on track change when mode is "auto".
      const trackKey = `${frame.artist}|${frame.trackTitle}`;
      if (trackKey !== lastTrackKey && frame.trackTitle) {
        lastTrackKey = trackKey;
        if (presetMode === "auto") {
          presetId = mapEnergyPresetToId(themeProfile.energyPreset);
          director.resetForPreset(presetId);
        }
      }

      const hasLine = frame.currentLine.trim().length > 0 && frame.wordSource !== "none";
      const gapState = director.sampleEnergy(bands, hasLine, dtSec);
      lastGapSec = gapState.instrumentalGapSec;

      if (beatTriggered && frame.isPlaying) {
        beatFlash = 1.0;
        camera.beatPunch(presetId === "editorial-stack" ? 0.015 : 0.032);
      } else {
        beatFlash = Math.max(0, beatFlash - dtSec * 8.0);
      }

      // Line change -> build new composition and trigger dual-layer transition
      if (frame.currentLine !== lastLineText) {
        lastLineText = frame.currentLine;
        smoothedProgress = Math.max(0, Math.min(1, frame.lineProgress));

        if (activeComp) {
          outgoingSlot.innerHTML = "";
          outgoingSlot.appendChild(activeComp.el);
          outgoingComp = activeComp;
          activeComp = null;
        }
        incomingSlot.innerHTML = "";

        if (hasLine) {
          const decision = director.nextDecision(presetId, bands, now);
          lastMove = decision.move;
          transKind = decision.transition;
          transStartMs = now;
          transColor = decision.lineParity % 2 === 0 ? theme.accent : theme.charcoal;

          const comp = buildComposition({
            move: decision.move,
            currentLine: frame.currentLine,
            nextLine: frame.nextLine,
            theme,
            viewportW: window.innerWidth,
            viewportH: window.innerHeight,
            lineParity: decision.lineParity,
            surfaceInverted: decision.surfaceInverted,
            highContrast: presetId === "high-contrast",
          });

          activeComp = comp;
          incomingSlot.appendChild(comp.el);
          stage.style.background = comp.bgHex;

          if (decision.move === "perp-lockup") {
            camera.rotation.snap(decision.lineParity % 2 === 0 ? -90 : 90);
            camera.setRotation(0);
          } else {
            camera.setRotation(comp.cameraRotationDeg);
          }

          if (transKind === "whip-pan") {
            const dir = decision.lineParity % 2 === 0 ? 1 : -1;
            camera.whipPan(dir * window.innerWidth * 0.14, 0);
          }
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

      // Advance dual-layer transition (no cheap cross-fades)
      const transElapsed = now - transStartMs;
      const transT = Math.max(0, Math.min(1, transElapsed / TRANSITION_MS));
      const eased = 1 - Math.pow(1 - transT, 3);

      if (transT >= 1 && outgoingComp) {
        outgoingSlot.innerHTML = "";
        outgoingComp = null;
        shutterPanel.style.opacity = "0";
      } else if (outgoingComp) {
        if (transKind === "shutter-wipe") {
          // Solid panel sweeps across L->R revealing the new composition underneath.
          const panelX = (transT * 2 - 1) * 115;
          shutterPanel.style.background = transColor;
          shutterPanel.style.opacity = "1";
          shutterPanel.style.clipPath = "none";
          shutterPanel.style.transform = `translate3d(${panelX.toFixed(1)}%, 0, 0)`;
          incomingSlot.style.clipPath = `inset(0 ${((1 - eased) * 100).toFixed(1)}% 0 0)`;
          outgoingSlot.style.transform = "translate3d(0, 0, 0)";
        } else if (transKind === "whip-pan") {
          shutterPanel.style.opacity = "0";
          incomingSlot.style.clipPath = "none";
          incomingSlot.style.transform = `translate3d(${((1 - eased) * 100).toFixed(1)}%, 0, 0)`;
          outgoingSlot.style.transform = `translate3d(${(-eased * 100).toFixed(1)}%, 0, 0)`;
        } else if (transKind === "slit-mask") {
          shutterPanel.style.opacity = "0";
          incomingSlot.style.clipPath = `inset(${((1 - eased) * 100).toFixed(1)}% 0 0 0)`;
          incomingSlot.style.transform = `translate3d(0, ${((1 - eased) * 28).toFixed(1)}px, 0)`;
          outgoingSlot.style.transform = `translate3d(0, ${(-eased * 28).toFixed(1)}px, 0)`;
        } else {
          // beat-invert: crisp instantaneous cut with brief flash bar
          shutterPanel.style.opacity = transT < 0.16 ? "0.95" : "0";
          shutterPanel.style.background = theme.cream;
          shutterPanel.style.transform = "translate3d(0, 0, 0)";
          incomingSlot.style.clipPath = "none";
          incomingSlot.style.transform = "translate3d(0, 0, 0)";
          outgoingSlot.style.transform = "translate3d(0, 0, 0)";
        }
      } else {
        shutterPanel.style.opacity = "0";
        incomingSlot.style.clipPath = "none";
        incomingSlot.style.transform = "translate3d(0, 0, 0)";
      }

      // Keep both active and outgoing layers animating continuously (Rule 1: zero reset)
      if (activeComp) {
        activeComp.update(now, smoothedProgress, bands, frame.isPlaying, beatFlash);
      }
      if (outgoingComp) {
        outgoingComp.update(now, 1, bands, frame.isPlaying, beatFlash);
      }

      // Camera transform
      const cam = camera.step(dtSec);
      cameraRig.style.transform = cam.cssTransform;

      // Instrumental Geometric Shutter Interlude (> 1.5s gap)
      interludeOpacity.setTarget(gapState.showInterlude ? 1 : 0);
      const iOp = interludeOpacity.step(dtSec);
      interlude.render(
        now,
        iOp,
        bands,
        theme,
        frame.trackTitle,
        frame.artist,
        frame.isPlaying
      );
      cameraRig.style.opacity = (1 - Math.min(1, iOp * 1.15)).toFixed(3);

      // Tactile 16mm grain (~8 fps)
      grain.step(now);
    },
    destroy(): void {
      interlude.destroy();
    },
  };
}
