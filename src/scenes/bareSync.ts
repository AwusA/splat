import type { AudioBands, SyncFrame, ThemeProfile } from "../types/contracts";

export interface BareSyncHud {
  render(frame: SyncFrame, bands: AudioBands, theme: ThemeProfile, beatTriggered: boolean): void;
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
  const headerRight = document.createElement("span");
  headerRight.style.display = "flex";
  headerRight.style.alignItems = "center";
  headerRight.style.gap = "16px";

  const statusNoteEl = document.createElement("span");
  statusNoteEl.style.color = "#7a7a7a";
  const headerOffsetEl = document.createElement("span");
  headerOffsetEl.style.color = "#9a9a9a";

  headerRight.append(statusNoteEl, headerOffsetEl);
  header.append(trackTitleEl, headerRight);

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

  const bandsRow = document.createElement("div");
  bandsRow.style.display = "flex";
  bandsRow.style.alignItems = "center";
  bandsRow.style.gap = "14px";
  bandsRow.style.flexWrap = "wrap";

  function makeBandBar(label: string, color: string): HTMLDivElement {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.alignItems = "center";
    wrap.style.gap = "6px";
    wrap.style.minWidth = "110px";
    wrap.style.flex = "1";

    const lbl = document.createElement("span");
    lbl.textContent = label;
    lbl.style.color = "#666";
    lbl.style.width = "30px";
    lbl.style.fontSize = "11px";

    const track = document.createElement("div");
    track.style.flex = "1";
    track.style.height = "6px";
    track.style.background = "#1d1d1d";

    const fill = document.createElement("div");
    fill.style.height = "100%";
    fill.style.width = "0%";
    fill.style.background = color;
    track.appendChild(fill);

    wrap.append(lbl, track);
    bandsRow.appendChild(wrap);
    return fill;
  }

  const barBass = makeBandBar("bass", "#ff4d6d");
  const barMid = makeBandBar("mid", "#f9c74f");
  const barHigh = makeBandBar("high", "#4cc9f0");
  const barRms = makeBandBar("rms", "#e5e5e5");

  const beatDot = document.createElement("span");
  beatDot.textContent = "BEAT";
  beatDot.style.fontSize = "10px";
  beatDot.style.letterSpacing = "0.08em";
  beatDot.style.padding = "2px 6px";
  beatDot.style.border = "1px solid #333";
  beatDot.style.color = "#555";
  beatDot.style.background = "transparent";
  bandsRow.appendChild(beatDot);

  const metaRow = document.createElement("div");
  metaRow.style.display = "flex";
  metaRow.style.alignItems = "center";
  metaRow.style.justifyContent = "space-between";
  metaRow.style.gap = "16px";
  metaRow.style.flexWrap = "wrap";

  const swatchGroup = document.createElement("div");
  swatchGroup.style.display = "flex";
  swatchGroup.style.alignItems = "center";
  swatchGroup.style.gap = "10px";

  function makeSwatch(label: string): { box: HTMLSpanElement; hex: HTMLSpanElement } {
    const wrap = document.createElement("span");
    wrap.style.display = "inline-flex";
    wrap.style.alignItems = "center";
    wrap.style.gap = "5px";

    const box = document.createElement("span");
    box.style.width = "12px";
    box.style.height = "12px";
    box.style.border = "1px solid rgba(255,255,255,0.22)";
    box.style.display = "inline-block";

    const hex = document.createElement("span");
    hex.style.fontSize = "11px";
    hex.style.color = "#888";
    hex.title = label;

    wrap.append(box, hex);
    swatchGroup.appendChild(wrap);
    return { box, hex };
  }

  const swBg = makeSwatch("bg");
  const swFg = makeSwatch("fg");
  const swAccent = makeSwatch("accent");
  const swAccent2 = makeSwatch("accent2");

  const themeMetaEl = document.createElement("span");
  themeMetaEl.style.fontSize = "11px";
  themeMetaEl.style.color = "#666";
  swatchGroup.appendChild(themeMetaEl);

  const legend = document.createElement("span");
  legend.textContent = "[ / ] track ±50ms   Shift+[ / ] global ±50ms   R reload sample.lrc";
  legend.style.color = "#666";
  legend.style.whiteSpace = "nowrap";

  metaRow.append(swatchGroup, legend);
  footer.append(metricsEl, bandsRow, metaRow);

  root.append(header, center, footer);

  let pendingNote = "";
  let lastLineText = "";
  let smoothedProgress = 0;
  let lastRenderTime = performance.now();
  let transitionStart = 0;
  let beatFlash = 0;
  const TRANSITION_MS = 220;
  const FEATHER_HALF_PCT = 19; // ~38% soft transition band

  return {
    setStatusNote(note: string): void {
      pendingNote = note;
    },
    render(frame: SyncFrame, bands: AudioBands, theme: ThemeProfile, beatTriggered: boolean): void {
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
      const offsetFormatted = `${frame.offsetMs >= 0 ? "+" : ""}${Math.round(frame.offsetMs)}ms`;
      const headerOffsetText = `offset ${offsetFormatted}`;
      if (headerOffsetEl.textContent !== headerOffsetText) {
        headerOffsetEl.textContent = headerOffsetText;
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

      const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
      barBass.style.width = `${(clamp01(bands.bass) * 100).toFixed(1)}%`;
      barMid.style.width = `${(clamp01(bands.mid) * 100).toFixed(1)}%`;
      barHigh.style.width = `${(clamp01(bands.high) * 100).toFixed(1)}%`;
      barRms.style.width = `${(clamp01(Math.max(bands.rms, rmsClamped)) * 100).toFixed(1)}%`;

      if (beatTriggered) {
        beatFlash = 1.0;
      } else {
        beatFlash = Math.max(0, beatFlash - dt * 6.5);
      }
      if (beatFlash > 0.05) {
        beatDot.style.background = theme.accent;
        beatDot.style.borderColor = theme.accent;
        beatDot.style.color = "#0b0b0b";
        beatDot.style.opacity = (0.4 + beatFlash * 0.6).toFixed(2);
      } else {
        beatDot.style.background = "transparent";
        beatDot.style.borderColor = "#333";
        beatDot.style.color = "#555";
        beatDot.style.opacity = "1";
      }

      if (swBg.hex.textContent !== theme.bg) {
        swBg.box.style.background = theme.bg;
        swBg.hex.textContent = theme.bg;
      }
      if (swFg.hex.textContent !== theme.fg) {
        swFg.box.style.background = theme.fg;
        swFg.hex.textContent = theme.fg;
      }
      if (swAccent.hex.textContent !== theme.accent) {
        swAccent.box.style.background = theme.accent;
        swAccent.hex.textContent = theme.accent;
      }
      if (swAccent2.hex.textContent !== theme.accent2) {
        swAccent2.box.style.background = theme.accent2;
        swAccent2.hex.textContent = theme.accent2;
      }
      const themeMetaText = `${theme.fontFamily} · ${theme.energyPreset}`;
      if (themeMetaEl.textContent !== themeMetaText) {
        themeMetaEl.textContent = themeMetaText;
      }
    },
  };
}
