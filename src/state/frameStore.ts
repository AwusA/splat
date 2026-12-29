import type { AudioBands, SyncFrame, ThemeProfile } from "../types/contracts";

let latestFrame: SyncFrame = {
  trackTitle: "",
  artist: "",
  isPlaying: false,
  timeMs: 0,
  anchorDriftMs: 0,
  offsetMs: 0,
  currentWord: "",
  currentLine: "",
  nextLine: "",
  wordProgress: 0,
  lineProgress: 0,
  wordSource: "none",
  lyricSource: "none",
  alignerState: "idle",
  alignLatencyMs: 0,
  rms: 0,
};

let latestBands: AudioBands = {
  bass: 0,
  mid: 0,
  high: 0,
  rms: 0,
  isBeat: false,
};

let latestTheme: ThemeProfile = {
  bg: "#0b0b0b",
  fg: "#f2f2f2",
  accent: "#ff4d6d",
  accent2: "#4cc9f0",
  fontFamily: "grotesque",
  energyPreset: "poster-block",
};

let pendingBeat = false;

export function setFrame(frame: SyncFrame): void {
  latestFrame = frame;
}

export function getFrame(): SyncFrame {
  return latestFrame;
}

export function setBands(bands: AudioBands): void {
  latestBands = bands;
  if (bands.isBeat) {
    pendingBeat = true;
  }
}

export function getBands(): AudioBands {
  return latestBands;
}

export function consumeBeat(): boolean {
  if (pendingBeat) {
    pendingBeat = false;
    return true;
  }
  return false;
}

export function setTheme(theme: ThemeProfile): void {
  latestTheme = theme;
}

export function getTheme(): ThemeProfile {
  return latestTheme;
}
