export type WordSource = "exact" | "aligned_live" | "estimated" | "none";
export type LyricSource = "cache" | "lrclib" | "local" | "none";

export interface SyncFrame {
  trackTitle: string;
  artist: string;
  isPlaying: boolean;
  timeMs: number;
  anchorDriftMs: number;
  offsetMs: number;
  currentWord: string;
  currentLine: string;
  nextLine: string;
  wordProgress: number;
  lineProgress: number;
  wordSource: WordSource;
  lyricSource: LyricSource;
  alignerState: "idle" | "warming" | "ready" | "aligning" | "error";
  alignLatencyMs: number;
  rms: number;
}
