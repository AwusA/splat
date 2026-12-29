export type PresetId = "poster-block" | "editorial-stack" | "neon-tunnel";

export type LayoutMove =
  | "hero-sweep"
  | "block-mask"
  | "stacked-echo"
  | "tiled-grid"
  | "editorial-flip";

export interface PresetConfig {
  id: PresetId;
  label: string;
  hotkey: "1" | "2" | "3";
  uppercase: boolean;
  letterSpacing: string;
  lineHeight: string;
  springOmega: number;
  tiltMaxDeg: number;
  baseTunnelOpacity: number;
  glowStrength: number;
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
    lineHeight: "1.08",
    springOmega: 24,
    tiltMaxDeg: 3.5,
    baseTunnelOpacity: 0,
    glowStrength: 0,
    moves: ["block-mask", "hero-sweep", "tiled-grid"],
  },
  "editorial-stack": {
    id: "editorial-stack",
    label: "Editorial Stack",
    hotkey: "2",
    uppercase: true,
    letterSpacing: "-0.04em",
    lineHeight: "1.04",
    springOmega: 17,
    tiltMaxDeg: 0.8,
    baseTunnelOpacity: 0,
    glowStrength: 0,
    moves: ["editorial-flip", "stacked-echo", "hero-sweep"],
  },
  "neon-tunnel": {
    id: "neon-tunnel",
    label: "Neon Tunnel",
    hotkey: "3",
    uppercase: false,
    letterSpacing: "-0.02em",
    lineHeight: "1.14",
    springOmega: 20,
    tiltMaxDeg: 1.5,
    baseTunnelOpacity: 0.42,
    glowStrength: 1,
    moves: ["hero-sweep", "stacked-echo", "tiled-grid"],
  },
};

export function nextPreset(current: PresetId): PresetId {
  const idx = PRESET_ORDER.indexOf(current);
  return PRESET_ORDER[(idx + 1) % PRESET_ORDER.length];
}
