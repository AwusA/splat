import { PRESETS, type LayoutMove, type PresetId } from "../styles/presets";
import type { AudioBands } from "../types/contracts";

const MOVE_COOLDOWN_MS = 1_800;
const EDITORIAL_FLIP_COOLDOWN_MS = 4_000;
const INSTRUMENTAL_TUNNEL_DELAY_SEC = 2.0;

export interface DirectorState {
  move: LayoutMove;
  editorialInverted: boolean;
  denseGrid: boolean;
  tunnelOpacityTarget: number;
  instrumentalGapSec: number;
  useAccent2: boolean;
}

/**
 * Selects kinetic layout moves with cooldown rules so the same move never
 * repeats twice in a row. Also tracks instrumental gaps (> 2s) for tunnel fade-in.
 */
export class Director {
  private currentMove: LayoutMove = "hero-sweep";
  private lastMoveAt = -MOVE_COOLDOWN_MS;
  private lastFlipAt = -EDITORIAL_FLIP_COOLDOWN_MS;
  private lastLineKey = "";
  private lineCounter = 0;
  private editorialInverted = false;
  private instrumentalGapSec = 0;
  private lastPreset: PresetId = "poster-block";
  private energyAvg = 0;

  resetForPreset(presetId: PresetId): void {
    this.lastPreset = presetId;
    const moves = PRESETS[presetId].moves;
    if (!moves.includes(this.currentMove)) {
      this.currentMove = moves[0];
    }
  }

  update(
    presetId: PresetId,
    currentLine: string,
    wordSource: string,
    bands: AudioBands,
    dtSec: number,
    nowMs: number
  ): DirectorState {
    if (presetId !== this.lastPreset) {
      this.resetForPreset(presetId);
    }

    const preset = PRESETS[presetId];
    this.energyAvg = this.energyAvg * 0.94 + bands.rms * 0.06;
    const highEnergy = bands.rms > 0.34 || (bands.bass > 0.55 && this.energyAvg > 0.22);

    const isInstrumental = !currentLine.trim() || wordSource === "none";
    if (isInstrumental) {
      this.instrumentalGapSec += Math.max(0, dtSec);
    } else {
      this.instrumentalGapSec = 0;
    }

    const lineChanged = currentLine !== this.lastLineKey;
    if (lineChanged) {
      this.lastLineKey = currentLine;
      if (currentLine.trim()) {
        this.lineCounter += 1;

        const cooldownReady = nowMs - this.lastMoveAt >= MOVE_COOLDOWN_MS;
        if (cooldownReady) {
          const candidates = preset.moves.filter((m) => m !== this.currentMove);
          if (candidates.length > 0) {
            let picked: LayoutMove;
            if (highEnergy && candidates.includes("tiled-grid")) {
              picked = "tiled-grid";
            } else if (
              presetId === "editorial-stack" &&
              candidates.includes("editorial-flip") &&
              nowMs - this.lastFlipAt >= EDITORIAL_FLIP_COOLDOWN_MS &&
              (this.energyAvg > 0.20 || this.lineCounter % 4 === 0)
            ) {
              picked = "editorial-flip";
              this.editorialInverted = !this.editorialInverted;
              this.lastFlipAt = nowMs;
            } else {
              picked = candidates[this.lineCounter % candidates.length];
            }
            this.currentMove = picked;
            this.lastMoveAt = nowMs;
          }
        }
      }
    }

    // Editorial Stack also flips on strong beat/energy section transitions after cooldown.
    if (
      presetId === "editorial-stack" &&
      bands.isBeat &&
      bands.rms > 0.44 &&
      nowMs - this.lastFlipAt >= EDITORIAL_FLIP_COOLDOWN_MS
    ) {
      this.editorialInverted = !this.editorialInverted;
      this.lastFlipAt = nowMs;
    }

    let tunnelOpacityTarget = preset.baseTunnelOpacity;
    if (this.instrumentalGapSec > INSTRUMENTAL_TUNNEL_DELAY_SEC) {
      tunnelOpacityTarget = Math.max(tunnelOpacityTarget, 0.92);
    } else if (presetId === "neon-tunnel" && highEnergy) {
      tunnelOpacityTarget = Math.min(0.85, preset.baseTunnelOpacity + 0.3);
    }

    return {
      move: this.currentMove,
      editorialInverted: this.editorialInverted,
      denseGrid: this.energyAvg > 0.34,
      tunnelOpacityTarget,
      instrumentalGapSec: this.instrumentalGapSec,
      useAccent2: this.lineCounter % 2 === 1,
    };
  }
}
