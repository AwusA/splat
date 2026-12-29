export type PresetId = "poster-block" | "editorial-stack" | "high-contrast";
export type PresetMode = "auto" | PresetId;

export type LayoutMove =
  | "poster-knockout"
  | "staggered-cascade"
  | "inverted-impact"
  | "instrumental-poster";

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
];

export const PRESETS: Record<PresetId, PresetConfig> = {
  "poster-block": {
    id: "poster-block",
    label: "Poster Impact",
    hotkey: "1",
    uppercase: true,
    letterSpacing: "-0.04em",
    lineHeight: "0.92",
    springOmega: 20,
    moves: ["poster-knockout", "inverted-impact", "staggered-cascade"],
  },
  "editorial-stack": {
    id: "editorial-stack",
    label: "Swiss Editorial",
    hotkey: "2",
    uppercase: true,
    letterSpacing: "-0.04em",
    lineHeight: "0.92",
    springOmega: 18,
    moves: ["staggered-cascade", "poster-knockout"],
  },
  "high-contrast": {
    id: "high-contrast",
    label: "High-Contrast",
    hotkey: "3",
    uppercase: true,
    letterSpacing: "-0.04em",
    lineHeight: "0.92",
    springOmega: 22,
    moves: ["inverted-impact", "poster-knockout"],
  },
};

export function mapEnergyPresetToId(energyPreset: string): PresetId {
  if (energyPreset === "editorial-stack") return "editorial-stack";
  return "poster-block";
}

export function nextPreset(current: PresetId): PresetId {
  return current === "editorial-stack" ? "poster-block" : "editorial-stack";
}
