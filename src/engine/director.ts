import { PRESETS, type LayoutMove, type PresetId } from "../styles/presets";
import type { AudioBands } from "../types/contracts";

const MOVE_COOLDOWN_MS = 1_800;
const EDITORIAL_FLIP_COOLDOWN_MS = 4_000;
const INSTRUMENTAL_TUNNEL_DELAY_SEC = 2.0;

export interface DirectorState {
  move: LayoutMove;
  editorialInverted: boolean;
  neonAltBackdrop: boolean;
  diagonalSign: 1 | -1;
  tunnelOpacityTarget: number;
  instrumentalGapSec: number;
  lineParity: number;
}

/**
 * Cooldown-enforced layout director: never repeats the same move twice in a row.
 */
export class Director {
  private currentMove: LayoutMove = "poster-bars";
  private lastMoveAt = -MOVE_COOLDOWN_MS;
  private lastFlipAt = -EDITORIAL_FLIP_COOLDOWN_MS;
  private lastLineKey = "";
  private lineCounter = 0;
  private editorialInverted = false;
  private neonAltBackdrop = false;
  private instrumentalGapSec = 0;
  private lastPreset: PresetId = "poster-block";
  private energyAvg = 0;

  resetForPreset(presetId: PresetId): void {
    this.lastPreset = presetId;
    const moves = PRESETS[presetId].moves;
    if (!moves.includes(this.currentMove)) {
      this.currentMove = moves[0];
    }
    this.lastMoveAt = -MOVE_COOLDOWN_MS;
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
    const highEnergy = bands.rms > 0.32 || (bands.bass > 0.52 && this.energyAvg > 0.2);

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
          let picked: LayoutMove = candidates[0] ?? preset.moves[0];

          if (presetId === "poster-block") {
            if (highEnergy && candidates.includes("poster-grid")) {
              picked = "poster-grid";
            } else if (
              this.energyAvg > 0.24 &&
              this.lineCounter % 3 === 0 &&
              candidates.includes("poster-diagonal")
            ) {
              picked = "poster-diagonal";
            } else {
              picked = candidates[this.lineCounter % candidates.length];
            }
          } else if (presetId === "editorial-stack") {
            if (
              candidates.includes("editorial-flip") &&
              nowMs - this.lastFlipAt >= EDITORIAL_FLIP_COOLDOWN_MS &&
              (this.energyAvg > 0.2 || this.lineCounter % 4 === 0)
            ) {
              picked = "editorial-flip";
              this.editorialInverted = !this.editorialInverted;
              this.lastFlipAt = nowMs;
            } else {
              picked = candidates[this.lineCounter % candidates.length];
            }
          } else if (presetId === "neon-tunnel") {
            if (this.lineCounter % 4 === 0 && candidates.includes("neon-micro")) {
              picked = "neon-micro";
              this.neonAltBackdrop = !this.neonAltBackdrop;
            } else if (candidates.includes("neon-drop")) {
              picked = "neon-drop";
            } else {
              picked = candidates[this.lineCounter % candidates.length];
            }
          }

          this.currentMove = picked;
          this.lastMoveAt = nowMs;
        }
      }
    }

    // Editorial Stack also flips warm off-white <-> deep slate on strong section kicks.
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
      tunnelOpacityTarget = 0.94;
    } else if (presetId === "neon-tunnel" && this.currentMove === "neon-micro") {
      // Negative-space drop: strip away busy tunnel so tiny word owns the frame.
      tunnelOpacityTarget = 0.08;
    } else if (presetId === "neon-tunnel" && highEnergy) {
      tunnelOpacityTarget = 0.92;
    }

    return {
      move: this.currentMove,
      editorialInverted: this.editorialInverted,
      neonAltBackdrop: this.neonAltBackdrop,
      diagonalSign: this.lineCounter % 2 === 0 ? -1 : 1,
      tunnelOpacityTarget,
      instrumentalGapSec: this.instrumentalGapSec,
      lineParity: this.lineCounter,
    };
  }
}
