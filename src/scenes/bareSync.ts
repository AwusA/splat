import type { AudioBands, SyncFrame, ThemeProfile } from "../types/contracts";
import type { KineticStageInfo } from "./kineticStage";

export interface DebugHud {
  setVisible(visible: boolean): void;
  isVisible(): boolean;
  toggle(): boolean;
  setStatusNote(note: string): void;
  setOverlayEnabled(enabled: boolean): void;
  setOverlayLocked(locked: boolean): void;
  render(
    frame: SyncFrame,
    bands: AudioBands,
    theme: ThemeProfile,
    beatTriggered: boolean,
    stageInfo: KineticStageInfo
  ): void;
}

export interface DebugHudCallbacks {
  onTogglePageWipe?: () => void;
  onToggleNsfw?: () => void;
  onToggleZoom?: () => void;
  onToggleOverlay?: () => void;
  onToggleOverlayLock?: () => void;
  onSnapOverlay?: (preset: "top" | "mid" | "bot") => void;
}

/**
 * Compact, translucent debug HUD overlay (hidden by default, toggled with `D`).
 * Preserves all Phase 0/1/2 metrics, FFT bars, beat indicator, and palette swatches.
 */
export function createDebugHud(root: HTMLElement, callbacks?: DebugHudCallbacks): DebugHud {
  const overlay = document.createElement("div");
  overlay.style.position = "fixed";
  overlay.style.inset = "0";
  overlay.style.zIndex = "50";
  overlay.style.pointerEvents = "none";
  overlay.style.display = "none";
  overlay.style.flexDirection = "column";
  overlay.style.justifyContent = "space-between";
  overlay.style.boxSizing = "border-box";
  overlay.style.padding = "20px 28px";
  overlay.style.fontFamily = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  overlay.style.fontSize = "12px";
  overlay.style.color = "#e5e5e5";

  const header = document.createElement("div");
  header.style.display = "flex";
  header.style.justifyContent = "space-between";
  header.style.alignItems = "center";
  header.style.background = "rgba(11, 11, 11, 0.72)";
  header.style.padding = "8px 14px";
  header.style.border = "1px solid rgba(255, 255, 255, 0.12)";

  const trackTitleEl = document.createElement("span");
  trackTitleEl.style.color = "#cfcfcf";

  const headerRight = document.createElement("span");
  headerRight.style.display = "flex";
  headerRight.style.flexWrap = "wrap";
  headerRight.style.justifyContent = "flex-end";
  headerRight.style.alignItems = "center";
  headerRight.style.gap = "8px 10px";

  const statusNoteEl = document.createElement("span");
  statusNoteEl.style.color = "#a8a8a8";
  const headerOffsetEl = document.createElement("span");
  headerOffsetEl.style.color = "#cfcfcf";

  const wipeBtn = document.createElement("button");
  wipeBtn.type = "button";
  wipeBtn.textContent = "wipe: OFF";
  wipeBtn.style.pointerEvents = "auto";
  wipeBtn.style.cursor = "pointer";
  wipeBtn.style.fontFamily = "inherit";
  wipeBtn.style.fontSize = "11px";
  wipeBtn.style.padding = "2px 8px";
  wipeBtn.style.borderRadius = "3px";
  wipeBtn.style.border = "1px solid rgba(255, 255, 255, 0.22)";
  wipeBtn.style.background = "rgba(255, 255, 255, 0.06)";
  wipeBtn.style.color = "#b8b8b8";
  wipeBtn.title = "Toggle full-screen side-wipe transition vs smooth fade-in";
  wipeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    wipeBtn.blur();
    callbacks?.onTogglePageWipe?.();
  });

  const nsfwBtn = document.createElement("button");
  nsfwBtn.type = "button";
  nsfwBtn.textContent = "nsfw: OFF";
  nsfwBtn.style.pointerEvents = "auto";
  nsfwBtn.style.cursor = "pointer";
  nsfwBtn.style.fontFamily = "inherit";
  nsfwBtn.style.fontSize = "11px";
  nsfwBtn.style.padding = "2px 8px";
  nsfwBtn.style.borderRadius = "3px";
  nsfwBtn.style.border = "1px solid rgba(255, 255, 255, 0.22)";
  nsfwBtn.style.background = "rgba(255, 255, 255, 0.06)";
  nsfwBtn.style.color = "#b8b8b8";
  nsfwBtn.title = "Toggle redacted paper bar (OFF) vs aggressive crimson styling (ON)";
  nsfwBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    nsfwBtn.blur();
    callbacks?.onToggleNsfw?.();
  });

  const zoomBtn = document.createElement("button");
  zoomBtn.type = "button";
  zoomBtn.textContent = "zoom: ON";
  zoomBtn.style.pointerEvents = "auto";
  zoomBtn.style.cursor = "pointer";
  zoomBtn.style.fontFamily = "inherit";
  zoomBtn.style.fontSize = "11px";
  zoomBtn.style.padding = "2px 8px";
  zoomBtn.style.borderRadius = "3px";
  zoomBtn.style.border = "1px solid rgba(255, 255, 255, 0.22)";
  zoomBtn.style.background = "rgba(255, 255, 255, 0.06)";
  zoomBtn.style.color = "#b8b8b8";
  zoomBtn.title = "Toggle word-focus camera zoom";
  zoomBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    zoomBtn.blur();
    callbacks?.onToggleZoom?.();
  });

  const overlayBtn = document.createElement("button");
  overlayBtn.type = "button";
  overlayBtn.textContent = "overlay: OFF";
  overlayBtn.style.pointerEvents = "auto";
  overlayBtn.style.cursor = "pointer";
  overlayBtn.style.fontFamily = "inherit";
  overlayBtn.style.fontSize = "11px";
  overlayBtn.style.padding = "2px 8px";
  overlayBtn.style.borderRadius = "3px";
  overlayBtn.style.border = "1px solid rgba(255, 255, 255, 0.22)";
  overlayBtn.style.background = "rgba(255, 255, 255, 0.06)";
  overlayBtn.style.color = "#b8b8b8";
  overlayBtn.title = "Toggle transparent click-through desktop overlay window";
  overlayBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    overlayBtn.blur();
    callbacks?.onToggleOverlay?.();
  });

  const dragBtn = document.createElement("button");
  dragBtn.type = "button";
  dragBtn.textContent = "overlay drag: LOCKED";
  dragBtn.style.pointerEvents = "auto";
  dragBtn.style.cursor = "pointer";
  dragBtn.style.fontFamily = "inherit";
  dragBtn.style.fontSize = "11px";
  dragBtn.style.padding = "2px 8px";
  dragBtn.style.borderRadius = "3px";
  dragBtn.style.border = "1px solid rgba(255, 255, 255, 0.22)";
  dragBtn.style.background = "rgba(255, 255, 255, 0.06)";
  dragBtn.style.color = "#b8b8b8";
  dragBtn.style.opacity = "0.45";
  dragBtn.title = "Unlock overlay to drag it into position, then lock for click-through";
  dragBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    dragBtn.blur();
    callbacks?.onToggleOverlayLock?.();
  });

  const makeSnapBtn = (label: string, preset: "top" | "mid" | "bot") => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.style.pointerEvents = "auto";
    b.style.cursor = "pointer";
    b.style.fontFamily = "inherit";
    b.style.fontSize = "10px";
    b.style.padding = "2px 6px";
    b.style.borderRadius = "3px";
    b.style.border = "1px solid rgba(255, 255, 255, 0.2)";
    b.style.background = "rgba(255, 255, 255, 0.05)";
    b.style.color = "#b8b8b8";
    b.style.opacity = "0.45";
    b.title = `Snap overlay to ${preset}`;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      b.blur();
      callbacks?.onSnapOverlay?.(preset);
    });
    return b;
  };
  const snapTopBtn = makeSnapBtn("Top", "top");
  const snapMidBtn = makeSnapBtn("Mid", "mid");
  const snapBotBtn = makeSnapBtn("Bot", "bot");

  headerRight.append(
    statusNoteEl,
    overlayBtn,
    dragBtn,
    snapTopBtn,
    snapMidBtn,
    snapBotBtn,
    zoomBtn,
    wipeBtn,
    nsfwBtn,
    headerOffsetEl
  );
  header.append(trackTitleEl, headerRight);

  const footer = document.createElement("div");
  footer.style.display = "flex";
  footer.style.flexDirection = "column";
  footer.style.gap = "8px";
  footer.style.background = "rgba(11, 11, 11, 0.78)";
  footer.style.padding = "12px 14px";
  footer.style.border = "1px solid rgba(255, 255, 255, 0.12)";

  const metricsEl = document.createElement("div");
  metricsEl.style.display = "flex";
  metricsEl.style.flexWrap = "wrap";
  metricsEl.style.gap = "8px 18px";

  function makeMetric(label: string, target: HTMLElement = metricsEl): HTMLSpanElement {
    const wrap = document.createElement("span");
    const key = document.createElement("span");
    key.textContent = `${label}: `;
    key.style.color = "#7a7a7a";
    const val = document.createElement("span");
    val.style.color = "#f0f0f0";
    wrap.append(key, val);
    target.appendChild(wrap);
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
  const mPreset = makeMetric("preset");
  const mMove = makeMetric("move");
  const mFont = makeMetric("font");

  const makeTelemetryRow = (): HTMLDivElement => {
    const row = document.createElement("div");
    row.style.display = "flex";
    row.style.flexWrap = "wrap";
    row.style.gap = "6px 18px";
    row.style.fontSize = "11px";
    row.style.borderTop = "1px solid rgba(255, 255, 255, 0.08)";
    row.style.paddingTop = "6px";
    return row;
  };

  const moodRow = makeTelemetryRow();
  const mMood = makeMetric("mood", moodRow);
  const mMoodScale = makeMetric("scale", moodRow);
  const mMoodSignals = makeMetric("signals", moodRow);
  const mGap = makeMetric("gap", moodRow);

  const semanticRow = makeTelemetryRow();
  const mIconWord = makeMetric("match", semanticRow);
  const mIconName = makeMetric("icon", semanticRow);
  const mIconScore = makeMetric("score", semanticRow);
  const mIconCat = makeMetric("category", semanticRow);
  const mIconStatus = makeMetric("status", semanticRow);
  const mZoom = makeMetric("zoom", semanticRow);
  const mDriftDir = makeMetric("drift", semanticRow);
  const mFx = makeMetric("fx", semanticRow);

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
    lbl.style.color = "#7a7a7a";
    lbl.style.width = "30px";
    lbl.style.fontSize = "11px";

    const track = document.createElement("div");
    track.style.flex = "1";
    track.style.height = "6px";
    track.style.background = "rgba(255, 255, 255, 0.1)";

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
  beatDot.style.border = "1px solid #444";
  beatDot.style.color = "#666";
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
    box.style.border = "1px solid rgba(255,255,255,0.28)";
    box.style.display = "inline-block";

    const hex = document.createElement("span");
    hex.style.fontSize = "11px";
    hex.style.color = "#a8a8a8";
    hex.title = label;

    wrap.append(box, hex);
    swatchGroup.appendChild(wrap);
    return { box, hex };
  }

  const swBg = makeSwatch("bg");
  const swFg = makeSwatch("fg");
  const swAccent = makeSwatch("accent");
  const swAccent2 = makeSwatch("accent2");

  const legend = document.createElement("span");
  legend.textContent = "1/2/3/Tab preset   D hud   [ / ] track ±50ms   Shift+[ / ] global ±50ms   R sample.lrc";
  legend.style.color = "#888";
  legend.style.fontSize = "11px";
  legend.style.whiteSpace = "nowrap";

  metaRow.append(swatchGroup, legend);
  footer.append(metricsEl, moodRow, semanticRow, bandsRow, metaRow);

  overlay.append(header, footer);
  root.appendChild(overlay);

  let visible = false;
  let overlayEnabled = false;
  let pendingNote = "";
  let beatFlash = 0;
  let lastTime = performance.now();

  const applyVisibility = () => {
    overlay.style.display = visible ? "flex" : "none";
  };

  return {
    setVisible(next: boolean): void {
      visible = next;
      applyVisibility();
    },
    isVisible(): boolean {
      return visible;
    },
    toggle(): boolean {
      visible = !visible;
      applyVisibility();
      return visible;
    },
    setStatusNote(note: string): void {
      pendingNote = note;
    },
    setOverlayEnabled(enabled: boolean): void {
      overlayEnabled = enabled;
      overlayBtn.textContent = `overlay: ${enabled ? "ON" : "OFF"}`;
      overlayBtn.style.color = enabled ? "#0b0b0b" : "#b8b8b8";
      overlayBtn.style.background = enabled ? "#e5e5e5" : "rgba(255, 255, 255, 0.06)";
      overlayBtn.style.borderColor = enabled ? "#e5e5e5" : "rgba(255, 255, 255, 0.22)";
      const op = enabled ? "1" : "0.45";
      dragBtn.style.opacity = op;
      snapTopBtn.style.opacity = op;
      snapMidBtn.style.opacity = op;
      snapBotBtn.style.opacity = op;
    },
    setOverlayLocked(locked: boolean): void {
      dragBtn.textContent = `overlay drag: ${locked ? "LOCKED" : "MOVE"}`;
      dragBtn.style.color = locked ? "#b8b8b8" : "#0b0b0b";
      dragBtn.style.background = locked ? "rgba(255, 255, 255, 0.06)" : "#f9c74f";
      dragBtn.style.borderColor = locked ? "rgba(255, 255, 255, 0.22)" : "#f9c74f";
    },
    render(frame, bands, theme, beatTriggered, stageInfo): void {
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (!visible) {
        return;
      }

      const titleText = frame.trackTitle
        ? frame.artist
          ? `${frame.artist} — ${frame.trackTitle}`
          : frame.trackTitle
        : "(no active track)";
      if (trackTitleEl.textContent !== titleText) trackTitleEl.textContent = titleText;
      if (statusNoteEl.textContent !== pendingNote) statusNoteEl.textContent = pendingNote;

      const offsetFormatted = `${frame.offsetMs >= 0 ? "+" : ""}${Math.round(frame.offsetMs)}ms`;
      const headerOffsetText = `offset ${offsetFormatted}`;
      if (headerOffsetEl.textContent !== headerOffsetText) headerOffsetEl.textContent = headerOffsetText;

      const wipeText = `wipe: ${stageInfo.pageWipeEnabled ? "ON" : "OFF"}`;
      if (wipeBtn.textContent !== wipeText) {
        wipeBtn.textContent = wipeText;
        wipeBtn.style.color = stageInfo.pageWipeEnabled ? "#0b0b0b" : "#b8b8b8";
        wipeBtn.style.background = stageInfo.pageWipeEnabled
          ? theme.accent
          : "rgba(255, 255, 255, 0.06)";
        wipeBtn.style.borderColor = stageInfo.pageWipeEnabled
          ? theme.accent
          : "rgba(255, 255, 255, 0.22)";
      }

      const nsfwText = `nsfw: ${stageInfo.nsfwEnabled ? "ON" : "OFF"}`;
      if (nsfwBtn.textContent !== nsfwText) {
        nsfwBtn.textContent = nsfwText;
        nsfwBtn.style.color = stageInfo.nsfwEnabled ? "#f4f1ea" : "#b8b8b8";
        nsfwBtn.style.background = stageInfo.nsfwEnabled
          ? "#8c2828"
          : "rgba(255, 255, 255, 0.06)";
        nsfwBtn.style.borderColor = stageInfo.nsfwEnabled
          ? "#c95d5d"
          : "rgba(255, 255, 255, 0.22)";
      }

      const zoomBtnText = `zoom: ${stageInfo.zoomEnabled ? "ON" : "OFF"}`;
      if (zoomBtn.textContent !== zoomBtnText) {
        zoomBtn.textContent = zoomBtnText;
        zoomBtn.style.color = stageInfo.zoomEnabled ? "#0b0b0b" : "#b8b8b8";
        zoomBtn.style.background = stageInfo.zoomEnabled
          ? theme.accent
          : "rgba(255, 255, 255, 0.06)";
        zoomBtn.style.borderColor = stageInfo.zoomEnabled
          ? theme.accent
          : "rgba(255, 255, 255, 0.22)";
      }

      if (overlayEnabled) {
        overlayBtn.style.background = theme.accent;
        overlayBtn.style.borderColor = theme.accent;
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
      if (mAlignerState.textContent !== frame.alignerState) mAlignerState.textContent = frame.alignerState;
      const alignLatencyText = `${Math.round(frame.alignLatencyMs)}ms`;
      if (mAlignLatency.textContent !== alignLatencyText) mAlignLatency.textContent = alignLatencyText;

      const rmsClamped = Math.max(0, Math.min(1, frame.rms));
      const rmsText = rmsClamped.toFixed(4);
      if (mRms.textContent !== rmsText) mRms.textContent = rmsText;

      if (mPreset.textContent !== stageInfo.presetLabel) mPreset.textContent = stageInfo.presetLabel;
      if (mMove.textContent !== stageInfo.move) mMove.textContent = stageInfo.move;
      if (mFont.textContent !== stageInfo.fontLabel) mFont.textContent = stageInfo.fontLabel;

      const fmtSigned = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}`;
      const moodText = `${fmtSigned(stageInfo.moodValence)} (tgt ${fmtSigned(stageInfo.moodTarget)})`;
      if (mMood.textContent !== moodText) mMood.textContent = moodText;
      const scaleText = `react=${stageInfo.reactivityScale.toFixed(2)}x  sat=${stageInfo.saturationScale.toFixed(2)}x`;
      if (mMoodScale.textContent !== scaleText) mMoodScale.textContent = scaleText;
      const signalsText = `lyr=${fmtSigned(stageInfo.lyricScore)}  nrg=${fmtSigned(stageInfo.energyScore)}  brt=${fmtSigned(stageInfo.brightnessScore)}  bt=${fmtSigned(stageInfo.beatScore)}  pac=${fmtSigned(stageInfo.pacingScore)}`;
      if (mMoodSignals.textContent !== signalsText) mMoodSignals.textContent = signalsText;
      const gapText = `${stageInfo.gapStage} (${Math.round(stageInfo.gapElapsedMs)}ms)`;
      if (mGap.textContent !== gapText) mGap.textContent = gapText;

      if (stageInfo.iconWord) {
        const cleanRaw = stageInfo.iconWord.toLowerCase().replace(/[^a-z]/g, "");
        const wordLabel =
          stageInfo.iconStem && stageInfo.iconStem !== cleanRaw
            ? `${stageInfo.iconWord} -> ${stageInfo.iconStem}`
            : stageInfo.iconWord;
        if (mIconWord.textContent !== wordLabel) mIconWord.textContent = wordLabel;
        if (mIconCat.textContent !== stageInfo.iconCategory) mIconCat.textContent = stageInfo.iconCategory;
        if (mIconName.textContent !== stageInfo.iconName) mIconName.textContent = stageInfo.iconName;
        const scoreText = stageInfo.iconScore.toFixed(2);
        if (mIconScore.textContent !== scoreText) mIconScore.textContent = scoreText;
        const statusText =
          stageInfo.iconStatus === "cooldown" && stageInfo.iconCooldownMs > 0
            ? `cooldown (${(stageInfo.iconCooldownMs / 1000).toFixed(1)}s)`
            : stageInfo.iconStatus;
        if (mIconStatus.textContent !== statusText) mIconStatus.textContent = statusText;
      } else {
        if (mIconWord.textContent !== "none") mIconWord.textContent = "none";
        if (mIconCat.textContent !== "-") mIconCat.textContent = "-";
        if (mIconName.textContent !== "-") mIconName.textContent = "-";
        if (mIconScore.textContent !== "-") mIconScore.textContent = "-";
        const idleStatus =
          stageInfo.iconCooldownMs > 0
            ? `cooldown (${(stageInfo.iconCooldownMs / 1000).toFixed(1)}s)`
            : "none";
        if (mIconStatus.textContent !== idleStatus) mIconStatus.textContent = idleStatus;
      }

      const zoomText = stageInfo.zoomWord
        ? `${stageInfo.zoomWord} (${stageInfo.zoomScale.toFixed(2)}x)`
        : "idle";
      if (mZoom.textContent !== zoomText) mZoom.textContent = zoomText;

      const driftDirText =
        stageInfo.driftDirection === "none"
          ? "none"
          : `${stageInfo.driftDirection} ("${stageInfo.driftPhrase}") [${stageInfo.driftStatus}]`;
      if (mDriftDir.textContent !== driftDirText) {
        mDriftDir.textContent = driftDirText;
      }

      const fxText = stageInfo.fxName
        ? `${stageInfo.fxName} ("${stageInfo.fxWord}")`
        : "none";
      if (mFx.textContent !== fxText) mFx.textContent = fxText;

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
        beatDot.style.borderColor = "#444";
        beatDot.style.color = "#666";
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
    },
  };
}
