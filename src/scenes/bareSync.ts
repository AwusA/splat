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
  center.style.gap = "18px";
  center.style.padding = "0 24px";

  const lineWrap = document.createElement("div");
  lineWrap.style.display = "flex";
  lineWrap.style.flexDirection = "column";
  lineWrap.style.alignItems = "center";
  lineWrap.style.gap = "18px";
  lineWrap.style.willChange = "transform, opacity";

  const lineEl = document.createElement("div");
  lineEl.style.fontSize = "clamp(30px, 5vw, 68px)";
  lineEl.style.fontWeight = "700";
  lineEl.style.lineHeight = "1.2";
  lineEl.style.letterSpacing = "-0.02em";
  lineEl.style.maxWidth = "82vw";
  lineEl.style.minHeight = "1.25em";
  lineEl.style.backgroundClip = "text";
  lineEl.style.setProperty("-webkit-background-clip", "text");
  lineEl.style.color = "transparent";
  lineEl.style.setProperty("-webkit-text-fill-color", "transparent");
  lineEl.style.willChange = "background-image";

  const nextLineEl = document.createElement("div");
  nextLineEl.style.fontSize = "clamp(18px, 2.4vw, 28px)";
  nextLineEl.style.fontWeight = "500";
  nextLineEl.style.lineHeight = "1.3";
  nextLineEl.style.maxWidth = "78vw";
  nextLineEl.style.color = "rgba(240, 240, 240, 0.34)";
  nextLineEl.style.minHeight = "1.3em";

  lineWrap.append(lineEl, nextLineEl);
  center.append(lineWrap);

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
  let lastLineText = "";
  let smoothedProgress = 0;
  let lastRenderTime = performance.now();
  let transitionStart = 0;
  const TRANSITION_MS = 220;
  const FEATHER_HALF_PCT = 19; // ~38% soft transition band

  return {
    setStatusNote(note: string): void {
      pendingNote = note;
    },
    render(frame: SyncFrame): void {
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0, (now - lastRenderTime) / 1000));
      lastRenderTime = now;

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

      const rawTarget = Math.max(0, Math.min(1, frame.lineProgress));
      const lineChanged = frame.currentLine !== lastLineText;

      if (lineChanged) {
        lastLineText = frame.currentLine;
        smoothedProgress = rawTarget;
        if (frame.currentLine) {
          transitionStart = now;
        }
      } else if (frame.isPlaying) {
        if (rawTarget + 0.15 < smoothedProgress) {
          // Seek backward within the same line -> snap immediately.
          smoothedProgress = rawTarget;
        } else {
          const alpha = 1 - Math.exp(-14 * dt);
          smoothedProgress += (rawTarget - smoothedProgress) * alpha;
        }
      }

      const displayLine = frame.currentLine || (frame.wordSource === "none" ? "·" : "");
      if (lineEl.textContent !== displayLine) {
        lineEl.textContent = displayLine;
      }

      if (frame.currentLine) {
        // Sweep center from -15% to 115% with ~38% feathered transition zone.
        const centerPct = -15 + smoothedProgress * 130;
        const startStop = centerPct - FEATHER_HALF_PCT;
        const endStop = centerPct + FEATHER_HALF_PCT;
        lineEl.style.backgroundImage = `linear-gradient(90deg, #ffffff ${startStop.toFixed(1)}%, rgba(255, 255, 255, 0.26) ${endStop.toFixed(1)}%)`;
      } else {
        lineEl.style.backgroundImage =
          "linear-gradient(90deg, rgba(255, 255, 255, 0.28) 0%, rgba(255, 255, 255, 0.28) 100%)";
      }

      if (nextLineEl.textContent !== frame.nextLine) {
        nextLineEl.textContent = frame.nextLine;
      }

      // Subtle vertical/opacity entrance transition when advancing to a new line.
      if (transitionStart > 0 && now - transitionStart < TRANSITION_MS) {
        const t = Math.max(0, Math.min(1, (now - transitionStart) / TRANSITION_MS));
        const eased = 1 - Math.pow(1 - t, 3);
        const yPx = (1 - eased) * 14;
        lineWrap.style.transform = `translate3d(0, ${yPx.toFixed(2)}px, 0)`;
        lineWrap.style.opacity = (0.35 + eased * 0.65).toFixed(3);
      } else {
        lineWrap.style.transform = "translate3d(0, 0, 0)";
        lineWrap.style.opacity = "1";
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
