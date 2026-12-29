import type { SyncFrame } from "../types/contracts";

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

export function setFrame(frame: SyncFrame): void {
  latestFrame = frame;
}

export function getFrame(): SyncFrame {
  return latestFrame;
}
