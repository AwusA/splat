export type PresetId = "poster-block" | "editorial-stack" | "high-contrast";
export type PresetMode = "auto" | PresetId;

export type LayoutMove =
  | "knockout-bars"
  | "slit-rise"
  | "swiss-push"
  | "brick-bands"
  | "perp-lockup"
  | "feathered-spotlight";

export type TransitionKind = "shutter-wipe" | "whip-pan" | "slit-mask" | "beat-invert";

export interface PresetConfig {
  id: PresetId;
  label: string;
  hotkey: "1" | "2" | "3";
  uppercase: boolean;
  letterSpacing: string;
  lineHeight: string;
  springOmega: number;
  moves: readonly LayoutMove[];
}

export const PRESET_ORDER: readonly PresetId[] = [
  "poster-block",
  "editorial-stack",
  "high-contrast",
];

export const PRESET_MODES: readonly { id: PresetMode; label: string }[] = [
  { id: "auto", label: "Auto" },
  { id: "poster-block", label: "Poster" },
  { id: "editorial-stack", label: "Editorial" },
  { id: "high-contrast", label: "High-Contrast" },
];

export const PRESETS: Record<PresetId, PresetConfig> = {
  "poster-block": {
    id: "poster-block",
    label: "Poster Block",
    hotkey: "1",
    uppercase: true,
    letterSpacing: "-0.04em",
    lineHeight: "0.98",
    springOmega: 26,
    moves: ["knockout-bars", "slit-rise", "brick-bands", "perp-lockup"],
  },
  "editorial-stack": {
    id: "editorial-stack",
    label: "Editorial Stack",
    hotkey: "2",
    uppercase: true,
    letterSpacing: "-0.04em",
    lineHeight: "0.98",
    springOmega: 19,
    moves: ["swiss-push", "perp-lockup", "slit-rise", "feathered-spotlight"],
  },
  "high-contrast": {
    id: "high-contrast",
    label: "High-Contrast",
    hotkey: "3",
    uppercase: true,
    letterSpacing: "-0.03em",
    lineHeight: "1.02",
    springOmega: 24,
    moves: ["knockout-bars", "brick-bands", "swiss-push", "feathered-spotlight"],
  },
};

export function mapEnergyPresetToId(energyPreset: string): PresetId {
  if (energyPreset === "editorial-stack") return "editorial-stack";
  if (energyPreset === "neon-tunnel") return "high-contrast";
  return "poster-block";
}

export function nextPreset(current: PresetId): PresetId {
  const idx = PRESET_ORDER.indexOf(current);
  return PRESET_ORDER[(idx + 1) % PRESET_ORDER.length];
}
