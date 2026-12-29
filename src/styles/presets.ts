export type PresetId = "poster-block" | "editorial-stack" | "high-contrast";
export type PresetMode = "auto" | PresetId;

export type LayoutMove =
  | "poster-clean"
  | "poster-knockout"
  | "editorial-flip"
  | "interlude";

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
    label: "Poster Clean",
    hotkey: "1",
    uppercase: false,
    letterSpacing: "-0.03em",
    lineHeight: "1.12",
    springOmega: 15,
    moves: ["poster-clean", "poster-knockout"],
  },
  "editorial-stack": {
    id: "editorial-stack",
    label: "Editorial Flip",
    hotkey: "2",
    uppercase: true,
    letterSpacing: "-0.035em",
    lineHeight: "1.06",
    springOmega: 14,
    moves: ["editorial-flip"],
  },
  "high-contrast": {
    id: "high-contrast",
    label: "Poster High-Contrast",
    hotkey: "3",
    uppercase: true,
    letterSpacing: "-0.03em",
    lineHeight: "1.08",
    springOmega: 15,
    moves: ["poster-knockout", "poster-clean"],
  },
};

export function mapEnergyPresetToId(energyPreset: string): PresetId {
  if (energyPreset === "editorial-stack") return "editorial-stack";
  return "poster-block";
}

export function nextPreset(current: PresetId): PresetId {
  return current === "editorial-stack" ? "poster-block" : "editorial-stack";
}
