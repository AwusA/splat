export type PresetId = "poster-block" | "editorial-stack" | "neon-tunnel";

export type LayoutMove =
  | "hero-sweep"
  | "poster-bars"
  | "poster-grid"
  | "poster-diagonal"
  | "editorial-stack"
  | "editorial-split"
  | "editorial-perp"
  | "editorial-flip"
  | "neon-drop"
  | "neon-micro";

export interface PresetConfig {
  id: PresetId;
  label: string;
  hotkey: "1" | "2" | "3";
  uppercase: boolean;
  letterSpacing: string;
  lineHeight: string;
  springOmega: number;
  diagonalAngleDeg: number;
  baseTunnelOpacity: number;
  moves: readonly LayoutMove[];
}

export const PRESET_ORDER: readonly PresetId[] = [
  "poster-block",
  "editorial-stack",
  "neon-tunnel",
];

export const PRESETS: Record<PresetId, PresetConfig> = {
  "poster-block": {
    id: "poster-block",
    label: "Poster Block",
    hotkey: "1",
    uppercase: true,
    letterSpacing: "-0.03em",
    lineHeight: "1.02",
    springOmega: 28,
    diagonalAngleDeg: 18,
    baseTunnelOpacity: 0,
    moves: ["poster-bars", "poster-grid", "poster-diagonal", "hero-sweep"],
  },
  "editorial-stack": {
    id: "editorial-stack",
    label: "Editorial Stack",
    hotkey: "2",
    uppercase: true,
    letterSpacing: "-0.04em",
    lineHeight: "0.98",
    springOmega: 20,
    diagonalAngleDeg: 0,
    baseTunnelOpacity: 0,
    moves: ["editorial-stack", "editorial-split", "editorial-perp", "editorial-flip"],
  },
  "neon-tunnel": {
    id: "neon-tunnel",
    label: "Neon Tunnel",
    hotkey: "3",
    uppercase: true,
    letterSpacing: "0.02em",
    lineHeight: "1.04",
    springOmega: 24,
    diagonalAngleDeg: 0,
    baseTunnelOpacity: 0.72,
    moves: ["neon-drop", "neon-micro", "hero-sweep"],
  },
};

export function nextPreset(current: PresetId): PresetId {
  const idx = PRESET_ORDER.indexOf(current);
  return PRESET_ORDER[(idx + 1) % PRESET_ORDER.length];
}
