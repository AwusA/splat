import { PRESETS, type LayoutMove, type PresetId, type TransitionKind } from "../styles/presets";
import type { AudioBands } from "../types/contracts";

const INSTRUMENTAL_DELAY_SEC = 1.5;
const INVERT_COOLDOWN_MS = 3_600;
const TRANSITIONS: readonly TransitionKind[] = [
  "shutter-wipe",
  "whip-pan",
  "slit-mask",
  "beat-invert",
];

export interface DirectorDecision {
  move: LayoutMove;
  transition: TransitionKind;
  surfaceInverted: boolean;
  showInterlude: boolean;
  instrumentalGapSec: number;
  lineParity: number;
}

/**
 * Selects across the 6 kinetic compositions and 4 transition kinds without
 * repeating either back-to-back. Detects instrumental breaks (> 1.5s).
 */
export class Director {
  private currentMove: LayoutMove = "knockout-bars";
  private lastTransition: TransitionKind = "shutter-wipe";
  private lastInvertAt = -INVERT_COOLDOWN_MS;
  private surfaceInverted = false;
  private lastPreset: PresetId = "poster-block";
  private lineCounter = 0;
  private instrumentalGapSec = 0;
  private energyAvg = 0;

  resetForPreset(presetId: PresetId): void {
    this.lastPreset = presetId;
    const moves = PRESETS[presetId].moves;
    if (!moves.includes(this.currentMove)) {
      this.currentMove = moves[0];
    }
  }

  sampleEnergy(bands: AudioBands, hasLine: boolean, dtSec: number): {
    showInterlude: boolean;
    instrumentalGapSec: number;
  } {
    this.energyAvg = this.energyAvg * 0.94 + bands.rms * 0.06;
    if (!hasLine) {
      this.instrumentalGapSec += Math.max(0, dtSec);
    } else {
      this.instrumentalGapSec = 0;
    }
    return {
      showInterlude: this.instrumentalGapSec > INSTRUMENTAL_DELAY_SEC,
      instrumentalGapSec: this.instrumentalGapSec,
    };
  }

  nextDecision(
    presetId: PresetId,
    bands: AudioBands,
    nowMs: number
  ): DirectorDecision {
    if (presetId !== this.lastPreset) {
      this.resetForPreset(presetId);
    }

    const preset = PRESETS[presetId];
    this.lineCounter += 1;

    const highEnergy = bands.rms > 0.30 || (bands.bass > 0.50 && this.energyAvg > 0.18);
    const quietVerse = this.energyAvg < 0.14 && bands.rms < 0.18;

    const candidates = preset.moves.filter((m) => m !== this.currentMove);
    let move: LayoutMove;
    if (highEnergy && candidates.includes("brick-bands")) {
      move = "brick-bands";
    } else if (quietVerse && candidates.includes("feathered-spotlight")) {
      move = "feathered-spotlight";
    } else {
      move = candidates[this.lineCounter % candidates.length] ?? preset.moves[0];
    }
    this.currentMove = move;

    const transCandidates = TRANSITIONS.filter((t) => t !== this.lastTransition);
    const transition =
      transCandidates[this.lineCounter % transCandidates.length] ?? "shutter-wipe";
    this.lastTransition = transition;

    if (
      (transition === "beat-invert" || bands.isBeat) &&
      nowMs - this.lastInvertAt >= INVERT_COOLDOWN_MS
    ) {
      this.surfaceInverted = !this.surfaceInverted;
      this.lastInvertAt = nowMs;
    }

    return {
      move,
      transition,
      surfaceInverted: this.surfaceInverted,
      showInterlude: this.instrumentalGapSec > INSTRUMENTAL_DELAY_SEC,
      instrumentalGapSec: this.instrumentalGapSec,
      lineParity: this.lineCounter,
    };
  }

  currentState(): DirectorDecision {
    return {
      move: this.currentMove,
      transition: this.lastTransition,
      surfaceInverted: this.surfaceInverted,
      showInterlude: this.instrumentalGapSec > INSTRUMENTAL_DELAY_SEC,
      instrumentalGapSec: this.instrumentalGapSec,
      lineParity: this.lineCounter,
    };
  }
}
