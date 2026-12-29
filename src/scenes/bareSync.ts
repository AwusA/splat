import type { SyncFrame } from "../types/contracts";

export interface BareSyncHud {
  render(frame: SyncFrame): void;
  setStatusNote(note: string): void;
}

export function createBareSyncHud(root: HTMLElement): BareSyncHud {
  root.innerHTML = "";
  root.style.background = "#0b0b0b";
  root.style.color = "#f0f0f0";
  root.style.display = "flex";
  root.style.flexDirection = "column";
  root.style.justifyContent = "space-between";
  root.style.boxSizing = "border-box";
  root.style.padding = "24px 32px";
  root.style.height = "100%";
  root.style.width = "100%";

  const header = document.createElement("div");
  header.style.display = "flex";
  header.style.justifyContent = "space-between";
  header.style.alignItems = "baseline";
  header.style.fontFamily = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  header.style.fontSize = "12px";
  header.style.color = "#9a9a9a";

  const trackTitleEl = document.createElement("span");
  const statusNoteEl = document.createElement("span");
  statusNoteEl.style.color = "#7a7a7a";
  header.append(trackTitleEl, statusNoteEl);

  const center = document.createElement("div");
  center.style.display = "flex";
  center.style.flexDirection = "column";
  center.style.alignItems = "center";
  center.style.justifyContent = "center";
  center.style.flex = "1";
  center.style.textAlign = "center";
  center.style.gap = "12px";

  const wordEl = document.createElement("div");
  wordEl.style.fontSize = "clamp(48px, 10vw, 128px)";
  wordEl.style.fontWeight = "700";
  wordEl.style.lineHeight = "1.05";
  wordEl.style.letterSpacing = "-0.02em";
  wordEl.style.minHeight = "1.1em";

  const lineEl = document.createElement("div");
  lineEl.style.fontSize = "16px";
  lineEl.style.color = "#b8b8b8";
  lineEl.style.minHeight = "1.3em";

  const nextLineEl = document.createElement("div");
  nextLineEl.style.fontSize = "13px";
  nextLineEl.style.color = "#5c5c5c";
  nextLineEl.style.minHeight = "1.2em";

  center.append(wordEl, lineEl, nextLineEl);

  const footer = document.createElement("div");
  footer.style.display = "flex";
  footer.style.flexDirection = "column";
  footer.style.gap = "8px";
  footer.style.fontFamily = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  footer.style.fontSize = "12px";
  footer.style.color = "#a8a8a8";

  const metricsEl = document.createElement("div");
  metricsEl.style.display = "flex";
  metricsEl.style.flexWrap = "wrap";
  metricsEl.style.gap = "12px 20px";

  function makeMetric(label: string): HTMLSpanElement {
    const wrap = document.createElement("span");
    const key = document.createElement("span");
    key.textContent = `${label}: `;
    key.style.color = "#666";
    const val = document.createElement("span");
    val.style.color = "#e5e5e5";
    wrap.append(key, val);
    metricsEl.appendChild(wrap);
    return val;
  }

  const mPlaying = makeMetric("isPlaying");
  const mTime = makeMetric("timeMs");
  const mDrift = makeMetric("anchorDriftMs");
  const mOffset = makeMetric("offsetMs");
  const mWordSrc = makeMetric("wordSource");
  const mLyricSrc = makeMetric("lyricSource");
  const mAlignerState = makeMetric("alignerState");
  const mAlignLatency = makeMetric("alignLatencyMs");
  const mRms = makeMetric("rms");

  const rmsRow = document.createElement("div");
  rmsRow.style.display = "flex";
  rmsRow.style.alignItems = "center";
  rmsRow.style.gap = "12px";

  const barTrack = document.createElement("div");
  barTrack.style.flex = "1";
  barTrack.style.height = "6px";
  barTrack.style.background = "#1d1d1d";

  const barFill = document.createElement("div");
  barFill.style.height = "100%";
  barFill.style.width = "0%";
  barFill.style.background = "#e5e5e5";
  barTrack.appendChild(barFill);

  const legend = document.createElement("span");
  legend.textContent = "[ / ] ±50ms   R reload sample.lrc";
  legend.style.color = "#666";
  legend.style.whiteSpace = "nowrap";

  rmsRow.append(barTrack, legend);
  footer.append(metricsEl, rmsRow);

  root.append(header, center, footer);

  let pendingNote = "";

  return {
    setStatusNote(note: string): void {
      pendingNote = note;
    },
    render(frame: SyncFrame): void {
      const titleText = frame.trackTitle
        ? frame.artist
          ? `${frame.artist} — ${frame.trackTitle}`
          : frame.trackTitle
        : "(no active track)";
      if (trackTitleEl.textContent !== titleText) {
        trackTitleEl.textContent = titleText;
      }
      if (statusNoteEl.textContent !== pendingNote) {
        statusNoteEl.textContent = pendingNote;
      }

      const displayWord = frame.currentWord || (frame.wordSource === "none" ? "·" : "");
      if (wordEl.textContent !== displayWord) {
        wordEl.textContent = displayWord;
      }
      if (lineEl.textContent !== frame.currentLine) {
        lineEl.textContent = frame.currentLine;
      }
      if (nextLineEl.textContent !== frame.nextLine) {
        nextLineEl.textContent = frame.nextLine;
      }

      const playingText = String(frame.isPlaying);
      if (mPlaying.textContent !== playingText) mPlaying.textContent = playingText;

      const timeText = String(Math.round(frame.timeMs));
      if (mTime.textContent !== timeText) mTime.textContent = timeText;

      const driftText = `${frame.anchorDriftMs >= 0 ? "+" : ""}${Math.round(frame.anchorDriftMs)}`;
      if (mDrift.textContent !== driftText) mDrift.textContent = driftText;

      const offsetText = `${frame.offsetMs >= 0 ? "+" : ""}${Math.round(frame.offsetMs)}`;
      if (mOffset.textContent !== offsetText) mOffset.textContent = offsetText;

      if (mWordSrc.textContent !== frame.wordSource) mWordSrc.textContent = frame.wordSource;
      if (mLyricSrc.textContent !== frame.lyricSource) mLyricSrc.textContent = frame.lyricSource;
      if (mAlignerState.textContent !== frame.alignerState) {
        mAlignerState.textContent = frame.alignerState;
      }

      const alignLatencyText = `${Math.round(frame.alignLatencyMs)}ms`;
      if (mAlignLatency.textContent !== alignLatencyText) {
        mAlignLatency.textContent = alignLatencyText;
      }

      const rmsClamped = Math.max(0, Math.min(1, frame.rms));
      const rmsText = rmsClamped.toFixed(4);
      if (mRms.textContent !== rmsText) mRms.textContent = rmsText;
      barFill.style.width = `${(rmsClamped * 100).toFixed(1)}%`;
    },
  };
}
