import type { AudioBands, SyncFrame, ThemeProfile } from "../types/contracts";
import type { KineticStageInfo } from "./kineticStage";

export interface DebugHud {
  setVisible(visible: boolean): void;
  isVisible(): boolean;
  toggle(): boolean;
  setStatusNote(note: string): void;
  render(
    frame: SyncFrame,
    bands: AudioBands,
    theme: ThemeProfile,
    beatTriggered: boolean,
    stageInfo: KineticStageInfo,
    audioSensitivity?: number,
    artSource?: "ok" | "fallback" | "none",
    artDataUrl?: string | null
  ): void;
}

const GRAIN_SVG =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)' opacity='0.065'/%3E%3C/svg%3E";

const STYLE_ID = "data-splat-telemetry-css";

function injectTelemetryStyles(): void {
  if (typeof document === "undefined" || document.querySelector(`style[${STYLE_ID}]`)) {
    return;
  }
  const style = document.createElement("style");
  style.setAttribute(STYLE_ID, "true");
  style.textContent = `
.sp-tel-root {
  position: fixed;
  inset: 0;
  z-index: 50;
  pointer-events: none;
  display: none;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 11.5px;
  color: #f2f2f0;
  box-sizing: border-box;
}
.sp-tel-root.is-visible {
  display: block;
}

.sp-tel-topbar {
  position: fixed;
  top: 16px;
  left: 16px;
  max-width: calc(100vw - 128px);
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  box-sizing: border-box;
  border-radius: 10px;
  border: 1.5px solid rgba(242, 242, 240, 0.22);
  background-color: #161618;
  background-image: url("${GRAIN_SVG}");
  box-shadow: 4px 4px 0 rgba(0, 0, 0, 0.62);
}
.sp-tel-track {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: -0.005em;
  color: #f2f2f0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sp-tel-note {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10.5px;
  color: rgba(242, 242, 240, 0.62);
  padding-left: 10px;
  border-left: 1px solid rgba(242, 242, 240, 0.16);
  white-space: nowrap;
}
.sp-tel-note:empty {
  display: none;
}

.sp-tel-dock {
  position: fixed;
  left: 16px;
  right: 16px;
  bottom: 16px;
  max-width: 1440px;
  margin: 0 auto;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px 9px;
  border-radius: 12px;
  border: 1.5px solid rgba(242, 242, 240, 0.22);
  background-color: #161618;
  background-image: url("${GRAIN_SVG}");
  box-shadow: 5px 5px 0 rgba(0, 0, 0, 0.65);
}

.sp-tel-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0;
}
.sp-tel-col {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
  padding: 0 14px;
  border-left: 1px solid rgba(242, 242, 240, 0.1);
}
.sp-tel-col:first-child {
  padding-left: 0;
  border-left: none;
}
.sp-tel-col:last-child {
  padding-right: 0;
}

@media (max-width: 1040px) {
  .sp-tel-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px 0;
  }
  .sp-tel-col:nth-child(odd) {
    padding-left: 0;
    border-left: none;
  }
  .sp-tel-col:nth-child(even) {
    padding-right: 0;
  }
}

.sp-tel-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 18px;
}
.sp-tel-sec-title {
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(242, 242, 240, 0.48);
}

.sp-tel-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}

.sp-tel-status-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.sp-tel-play-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgba(242, 242, 240, 0.18);
  background: #0f0f11;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: rgba(242, 242, 240, 0.6);
}
.sp-tel-play-pill.is-playing {
  border-color: rgba(145, 224, 174, 0.42);
  color: #b9f0cc;
  background: rgba(145, 224, 174, 0.09);
}
.sp-tel-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgba(242, 242, 240, 0.36);
}
.sp-tel-play-pill.is-playing .sp-tel-dot {
  background: #7ee2a8;
  box-shadow: 0 0 0 2px rgba(126, 226, 168, 0.2);
}
.sp-tel-time {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  font-weight: 700;
  color: #f2f2f0;
}

.sp-tel-kv-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 12px;
}
.sp-tel-kv {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}
.sp-tel-k {
  font-size: 10px;
  font-weight: 500;
  color: rgba(242, 242, 240, 0.48);
  flex-shrink: 0;
}
.sp-tel-v {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 11px;
  font-weight: 600;
  color: #f2f2f0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sp-tel-badge-row {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 1px;
}
.sp-tel-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  padding: 2px 6px;
  border-radius: 5px;
  border: 1px solid rgba(242, 242, 240, 0.14);
  background: rgba(255, 255, 255, 0.035);
  font-size: 10px;
  line-height: 1.3;
  min-width: 0;
}
.sp-tel-pill-k {
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: rgba(242, 242, 240, 0.44);
  flex-shrink: 0;
}
.sp-tel-pill-v {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 10px;
  font-weight: 600;
  color: rgba(242, 242, 240, 0.88);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sp-tel-pill.is-active {
  border-color: rgba(242, 242, 240, 0.34);
  background: rgba(242, 242, 240, 0.1);
}
.sp-tel-pill.is-active .sp-tel-pill-v {
  color: #f2f2f0;
}
.sp-tel-pill.is-muted .sp-tel-pill-v {
  color: rgba(242, 242, 240, 0.42);
}

.sp-tel-icon-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 4px 7px;
  border-radius: 6px;
  border: 1px solid rgba(242, 242, 240, 0.1);
  background: #0f0f11;
  min-width: 0;
}
.sp-tel-icon-main {
  display: flex;
  align-items: baseline;
  gap: 5px;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}
.sp-tel-icon-word {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: #f2f2f0;
  flex-shrink: 0;
}
.sp-tel-icon-word.is-none {
  color: rgba(242, 242, 240, 0.4);
  font-weight: 600;
}
.sp-tel-icon-meta {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 9.5px;
  color: rgba(242, 242, 240, 0.56);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sp-tel-icon-status {
  flex-shrink: 0;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid rgba(242, 242, 240, 0.14);
  background: rgba(255, 255, 255, 0.03);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 9.5px;
  font-weight: 600;
  color: rgba(242, 242, 240, 0.56);
}
.sp-tel-icon-status.is-spawned {
  border-color: rgba(145, 224, 174, 0.36);
  background: rgba(145, 224, 174, 0.08);
  color: #b9f0cc;
}
.sp-tel-icon-status.is-waiting {
  border-color: rgba(240, 206, 122, 0.38);
  background: rgba(240, 206, 122, 0.08);
  color: #f3d88a;
}
.sp-tel-icon-status.is-cooldown {
  border-color: rgba(242, 242, 240, 0.22);
  color: rgba(242, 242, 240, 0.72);
}

.sp-tel-mood-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.sp-tel-mood-primary {
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.sp-tel-mood-val {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 18px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
  color: #f2f2f0;
}
.sp-tel-mood-tgt {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 10px;
  color: rgba(242, 242, 240, 0.48);
}
.sp-tel-mood-mults {
  display: flex;
  align-items: center;
  gap: 4px;
}

.sp-tel-sig-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 4px;
}
.sp-tel-sig-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 5px 2px;
  border-radius: 6px;
  border: 1px solid rgba(242, 242, 240, 0.11);
  background: #0f0f11;
}
.sp-tel-sig-lbl {
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(242, 242, 240, 0.44);
}
.sp-tel-sig-val {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 10.5px;
  font-weight: 600;
  color: rgba(242, 242, 240, 0.86);
}
.sp-tel-sig-val.is-pos {
  color: #f2d591;
}
.sp-tel-sig-val.is-neg {
  color: #9ec0e6;
}

.sp-tel-blob-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr)) auto;
  align-items: center;
  gap: 4px;
}
.sp-tel-blob-cell {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 3px;
  padding: 2px 3px;
  border-radius: 5px;
  border: 1px solid rgba(242, 242, 240, 0.09);
  background: rgba(255, 255, 255, 0.02);
}
.sp-tel-blob-lbl {
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: rgba(242, 242, 240, 0.38);
}
.sp-tel-blob-val {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 9.5px;
  font-weight: 600;
  color: rgba(242, 242, 240, 0.78);
}
.sp-tel-sens {
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid rgba(242, 242, 240, 0.14);
  background: #0f0f11;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 9px;
  font-weight: 600;
  color: rgba(242, 242, 240, 0.58);
}
.sp-tel-art.is-ok {
  border-color: rgba(145, 224, 174, 0.36);
  background: rgba(145, 224, 174, 0.08);
  color: #b9f0cc;
}
.sp-tel-art.is-fallback {
  border-color: rgba(240, 206, 122, 0.38);
  background: rgba(240, 206, 122, 0.08);
  color: #f3d88a;
}

.sp-tel-bars {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.sp-tel-bar-row {
  display: grid;
  grid-template-columns: 30px 1fr 30px;
  align-items: center;
  gap: 7px;
}
.sp-tel-bar-lbl {
  font-size: 9.5px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: rgba(242, 242, 240, 0.5);
}
.sp-tel-bar-track {
  height: 8px;
  border-radius: 999px;
  background: #0f0f11;
  border: 1px solid rgba(242, 242, 240, 0.1);
  overflow: hidden;
  box-sizing: border-box;
}
.sp-tel-bar-fill {
  height: 100%;
  width: 0%;
  border-radius: 999px;
}
.sp-tel-bar-num {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 9.5px;
  color: rgba(242, 242, 240, 0.54);
  text-align: right;
}

.sp-tel-head-pills {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.sp-tel-beat,
.sp-tel-drop {
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid rgba(242, 242, 240, 0.18);
  background: #0f0f11;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: rgba(242, 242, 240, 0.42);
}

.sp-tel-palette-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 2px;
}
.sp-tel-art-preview {
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: 6px;
  border: 1.5px solid rgba(242, 242, 240, 0.22);
  background: #0f0f11;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}
.sp-tel-art-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: none;
}
.sp-tel-art-preview.has-art .sp-tel-art-img {
  display: block;
}
.sp-tel-art-empty {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 8.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: rgba(242, 242, 240, 0.32);
  text-align: center;
  line-height: 1.1;
}
.sp-tel-art-preview.has-art .sp-tel-art-empty {
  display: none;
}

.sp-tel-swatches {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 10px;
  margin-top: 0;
}
.sp-tel-swatch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.sp-tel-swatch-box {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
  border-radius: 4px;
  border: 1.5px solid rgba(242, 242, 240, 0.28);
  box-sizing: border-box;
}
.sp-tel-swatch-role {
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: rgba(242, 242, 240, 0.42);
  width: 22px;
  flex-shrink: 0;
}
.sp-tel-swatch-hex {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 10.5px;
  font-weight: 600;
  color: rgba(242, 242, 240, 0.86);
  text-transform: uppercase;
}
.sp-tel-extra-swatches {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px 6px;
  margin-top: 2px;
}
.sp-tel-mini-swatch {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.sp-tel-mini-box {
  width: 11px;
  height: 11px;
  flex-shrink: 0;
  border-radius: 3px;
  border: 1px solid rgba(242, 242, 240, 0.28);
  box-sizing: border-box;
}
.sp-tel-mini-hex {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 9px;
  font-weight: 600;
  color: rgba(242, 242, 240, 0.68);
  text-transform: uppercase;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sp-tel-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 5px 14px;
  padding-top: 7px;
  border-top: 1px solid rgba(242, 242, 240, 0.11);
  font-size: 10.5px;
  color: rgba(242, 242, 240, 0.5);
}
.sp-tel-sc {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
.sp-tel-kbd {
  display: inline-flex;
  align-items: center;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid rgba(242, 242, 240, 0.24);
  background: #0f0f11;
  color: rgba(242, 242, 240, 0.8);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.35;
}
`;
  document.head.appendChild(style);
}

/**
 * Tactile 4-column cardstock Telemetry dock (hidden by default, toggled with `D` or Settings).
 * User controls live in `src/ui/settingsSidebar.ts`.
 */
export function createDebugHud(root: HTMLElement): DebugHud {
  injectTelemetryStyles();

  const overlay = document.createElement("div");
  overlay.className = "sp-tel-root";

  // Floating top-left track bar (leaves clearance for top-right Settings button)
  const topbar = document.createElement("div");
  topbar.className = "sp-tel-topbar";
  const trackTitleEl = document.createElement("span");
  trackTitleEl.className = "sp-tel-track";
  const statusNoteEl = document.createElement("span");
  statusNoteEl.className = "sp-tel-note";
  topbar.append(trackTitleEl, statusNoteEl);

  // Floating bottom dock
  const dock = document.createElement("div");
  dock.className = "sp-tel-dock";

  const grid = document.createElement("div");
  grid.className = "sp-tel-grid";

  const makeColumn = (title: string): { col: HTMLDivElement; head: HTMLDivElement } => {
    const col = document.createElement("div");
    col.className = "sp-tel-col";
    const head = document.createElement("div");
    head.className = "sp-tel-sec-head";
    const titleEl = document.createElement("span");
    titleEl.className = "sp-tel-sec-title";
    titleEl.textContent = title;
    head.appendChild(titleEl);
    col.appendChild(head);
    grid.appendChild(col);
    return { col, head };
  };

  const makeKv = (parent: HTMLElement, label: string): HTMLSpanElement => {
    const wrap = document.createElement("div");
    wrap.className = "sp-tel-kv";
    const k = document.createElement("span");
    k.className = "sp-tel-k";
    k.textContent = label;
    const v = document.createElement("span");
    v.className = "sp-tel-v";
    wrap.append(k, v);
    parent.appendChild(wrap);
    return v;
  };

  const makePill = (
    parent: HTMLElement,
    label: string
  ): { wrap: HTMLSpanElement; val: HTMLSpanElement } => {
    const wrap = document.createElement("span");
    wrap.className = "sp-tel-pill";
    const k = document.createElement("span");
    k.className = "sp-tel-pill-k";
    k.textContent = label;
    const val = document.createElement("span");
    val.className = "sp-tel-pill-v";
    wrap.append(k, val);
    parent.appendChild(wrap);
    return { wrap, val };
  };

  // ==================== COL 1: SYNC & PLAYBACK ====================
  const col1 = makeColumn("Sync & Playback");
  const statusRow = document.createElement("div");
  statusRow.className = "sp-tel-status-row";
  const playPill = document.createElement("span");
  playPill.className = "sp-tel-play-pill";
  const playDot = document.createElement("span");
  playDot.className = "sp-tel-dot";
  const playLabel = document.createElement("span");
  playLabel.textContent = "PAUSED";
  playPill.append(playDot, playLabel);
  const timeEl = document.createElement("span");
  timeEl.className = "sp-tel-time";
  statusRow.append(playPill, timeEl);

  const syncKv = document.createElement("div");
  syncKv.className = "sp-tel-kv-grid";
  const mDrift = makeKv(syncKv, "drift");
  const mOffset = makeKv(syncKv, "offset");
  const mLatency = makeKv(syncKv, "latency");
  const mRmsNum = makeKv(syncKv, "rms");

  const srcRow = document.createElement("div");
  srcRow.className = "sp-tel-badge-row";
  const pLyrics = makePill(srcRow, "lyrics");
  const pWords = makePill(srcRow, "words");
  const pAligner = makePill(srcRow, "aligner");

  col1.col.append(statusRow, syncKv, srcRow);

  // ==================== COL 2: STAGE & EFFECTS ====================
  const col2 = makeColumn("Stage & Effects");
  const stageKv = document.createElement("div");
  stageKv.className = "sp-tel-kv-grid";
  const mPreset = makeKv(stageKv, "preset");
  const mFont = makeKv(stageKv, "font");
  const mMove = makeKv(stageKv, "move");
  const mGap = makeKv(stageKv, "gap");

  const fxRow = document.createElement("div");
  fxRow.className = "sp-tel-badge-row";
  const pZoom = makePill(fxRow, "zoom");
  const pDriftDir = makePill(fxRow, "drift");
  const pFx = makePill(fxRow, "fx");
  const pMotif = makePill(fxRow, "motif");
  const pTrans = makePill(fxRow, "trans");
  const pMode = makePill(fxRow, "mode");

  const iconStrip = document.createElement("div");
  iconStrip.className = "sp-tel-icon-strip";
  const iconMain = document.createElement("div");
  iconMain.className = "sp-tel-icon-main";
  const iconWordEl = document.createElement("span");
  iconWordEl.className = "sp-tel-icon-word is-none";
  iconWordEl.textContent = "none";
  const iconMetaEl = document.createElement("span");
  iconMetaEl.className = "sp-tel-icon-meta";
  iconMain.append(iconWordEl, iconMetaEl);
  const iconStatusEl = document.createElement("span");
  iconStatusEl.className = "sp-tel-icon-status";
  iconStatusEl.textContent = "none";
  iconStrip.append(iconMain, iconStatusEl);

  col2.col.append(stageKv, fxRow, iconStrip);

  // ==================== COL 3: MOOD & SIGNALS ====================
  const col3 = makeColumn("Mood & Signals");
  const moodTop = document.createElement("div");
  moodTop.className = "sp-tel-mood-top";
  const moodPrimary = document.createElement("div");
  moodPrimary.className = "sp-tel-mood-primary";
  const mMoodVal = document.createElement("span");
  mMoodVal.className = "sp-tel-mood-val";
  mMoodVal.textContent = "+0.00";
  const mMoodTgt = document.createElement("span");
  mMoodTgt.className = "sp-tel-mood-tgt";
  mMoodTgt.textContent = "tgt +0.00";
  moodPrimary.append(mMoodVal, mMoodTgt);

  const moodMults = document.createElement("div");
  moodMults.className = "sp-tel-mood-mults";
  const pReact = makePill(moodMults, "react");
  const pSat = makePill(moodMults, "sat");
  moodTop.append(moodPrimary, moodMults);

  const sigGrid = document.createElement("div");
  sigGrid.className = "sp-tel-sig-grid";
  const makeSigCell = (label: string): HTMLSpanElement => {
    const cell = document.createElement("div");
    cell.className = "sp-tel-sig-cell";
    const lbl = document.createElement("span");
    lbl.className = "sp-tel-sig-lbl";
    lbl.textContent = label;
    const val = document.createElement("span");
    val.className = "sp-tel-sig-val";
    val.textContent = "+0.00";
    cell.append(lbl, val);
    sigGrid.appendChild(cell);
    return val;
  };
  const sLyr = makeSigCell("lyr");
  const sNrg = makeSigCell("nrg");
  const sBrt = makeSigCell("brt");
  const sBt = makeSigCell("bt");
  const sPac = makeSigCell("pac");

  const blobRow = document.createElement("div");
  blobRow.className = "sp-tel-blob-row";
  const makeBlobCell = (label: string): HTMLSpanElement => {
    const cell = document.createElement("div");
    cell.className = "sp-tel-blob-cell";
    const lbl = document.createElement("span");
    lbl.className = "sp-tel-blob-lbl";
    lbl.textContent = label;
    const val = document.createElement("span");
    val.className = "sp-tel-blob-val";
    val.textContent = "0%";
    cell.append(lbl, val);
    blobRow.appendChild(cell);
    return val;
  };
  const bPrs = makeBlobCell("prs");
  const bSwl = makeBlobCell("swl");
  const bGrt = makeBlobCell("grt");
  const bShm = makeBlobCell("shm");
  const bMix = document.createElement("span");
  bMix.className = "sp-tel-sens";
  bMix.title = "Blob interlude deformation weight";
  bMix.textContent = "mix 22%";
  blobRow.appendChild(bMix);

  col3.col.append(moodTop, sigGrid, blobRow);

  // ==================== COL 4: AUDIO & PALETTE ====================
  const col4 = makeColumn("Audio & Palette");
  const headPills = document.createElement("span");
  headPills.className = "sp-tel-head-pills";
  const artPill = document.createElement("span");
  artPill.className = "sp-tel-sens sp-tel-art";
  artPill.textContent = "ART none";
  artPill.title = "Album artwork palette source";
  const sensPill = document.createElement("span");
  sensPill.className = "sp-tel-sens";
  sensPill.textContent = "SENS 0.80x";
  sensPill.title = "Audio Sensitivity multiplier";
  const dropPill = document.createElement("span");
  dropPill.className = "sp-tel-drop";
  dropPill.textContent = "DROP";
  const beatPill = document.createElement("span");
  beatPill.className = "sp-tel-beat";
  beatPill.textContent = "BEAT";
  headPills.append(artPill, sensPill, dropPill, beatPill);
  col4.head.appendChild(headPills);

  const barsWrap = document.createElement("div");
  barsWrap.className = "sp-tel-bars";
  const makeBar = (label: string, color: string) => {
    const row = document.createElement("div");
    row.className = "sp-tel-bar-row";
    const lbl = document.createElement("span");
    lbl.className = "sp-tel-bar-lbl";
    lbl.textContent = label;
    const track = document.createElement("div");
    track.className = "sp-tel-bar-track";
    const fill = document.createElement("div");
    fill.className = "sp-tel-bar-fill";
    fill.style.background = color;
    track.appendChild(fill);
    const num = document.createElement("span");
    num.className = "sp-tel-bar-num";
    num.textContent = "0%";
    row.append(lbl, track, num);
    barsWrap.appendChild(row);
    return { fill, num };
  };
  const barBass = makeBar("bass", "#f06c85");
  const barMid = makeBar("mid", "#f0c969");
  const barHigh = makeBar("high", "#6bc7e8");
  const barRms = makeBar("rms", "#f2f2f0");

  const paletteRow = document.createElement("div");
  paletteRow.className = "sp-tel-palette-row";
  const artPreview = document.createElement("div");
  artPreview.className = "sp-tel-art-preview";
  artPreview.title = "Extracted album artwork (none)";
  const artImg = document.createElement("img");
  artImg.className = "sp-tel-art-img";
  artImg.alt = "Album artwork";
  const artEmpty = document.createElement("span");
  artEmpty.className = "sp-tel-art-empty";
  artEmpty.textContent = "no art";
  artPreview.append(artImg, artEmpty);

  const swatches = document.createElement("div");
  swatches.className = "sp-tel-swatches";
  const makeSwatch = (role: string) => {
    const wrap = document.createElement("div");
    wrap.className = "sp-tel-swatch";
    const box = document.createElement("span");
    box.className = "sp-tel-swatch-box";
    const roleEl = document.createElement("span");
    roleEl.className = "sp-tel-swatch-role";
    roleEl.textContent = role;
    const hex = document.createElement("span");
    hex.className = "sp-tel-swatch-hex";
    wrap.append(box, roleEl, hex);
    swatches.appendChild(wrap);
    return { box, hex };
  };
  const swBg = makeSwatch("bg");
  const swFg = makeSwatch("fg");
  const swAccent = makeSwatch("ac1");
  const swAccent2 = makeSwatch("ac2");

  paletteRow.append(artPreview, swatches);

  const extraSwatches = document.createElement("div");
  extraSwatches.className = "sp-tel-extra-swatches";
  const makeMiniSwatch = (role: string) => {
    const wrap = document.createElement("div");
    wrap.className = "sp-tel-mini-swatch";
    wrap.title = role.toUpperCase();
    const box = document.createElement("span");
    box.className = "sp-tel-mini-box";
    const hex = document.createElement("span");
    hex.className = "sp-tel-mini-hex";
    wrap.append(box, hex);
    extraSwatches.appendChild(wrap);
    return { wrap, box, hex, role: role.toUpperCase() };
  };
  const swAccent3 = makeMiniSwatch("ac3");
  const swAccent4 = makeMiniSwatch("ac4");
  const swAccent5 = makeMiniSwatch("ac5");

  col4.col.append(barsWrap, paletteRow, extraSwatches);

  // ==================== FOOTER SHORTCUT STRIP ====================
  const footer = document.createElement("div");
  footer.className = "sp-tel-footer";
  const shortcuts: readonly [string, string][] = [
    ["S", "settings"],
    ["D", "telemetry"],
    ["1/2/3/Tab", "preset"],
    ["F", "font"],
    ["T", "transition"],
    ["[ ]", "track ±50ms"],
    ["Shift+[ ]", "global ±50ms"],
    ["R", "sample.lrc"],
  ];
  for (const [key, desc] of shortcuts) {
    const item = document.createElement("span");
    item.className = "sp-tel-sc";
    const kbd = document.createElement("kbd");
    kbd.className = "sp-tel-kbd";
    kbd.textContent = key;
    const lbl = document.createElement("span");
    lbl.textContent = desc;
    item.append(kbd, lbl);
    footer.appendChild(item);
  }

  dock.append(grid, footer);
  overlay.append(topbar, dock);
  root.appendChild(overlay);

  let visible = false;
  let pendingNote = "";
  let beatFlash = 0;
  let lastTime = performance.now();

  // Cached DOM state to eliminate 60fps thrashing
  let prevPlaying: boolean | null = null;
  let prevBeatLit = false;
  let prevIconStatusCls = "";
  let prevBassW = "";
  let prevMidW = "";
  let prevHighW = "";
  let prevRmsW = "";
  let prevBeatStyleKey = "";
  let prevDropStyleKey = "";
  let prevArtDataUrl: string | null | undefined = undefined;
  let prevArtSource: string | undefined = undefined;

  const setText = (el: HTMLElement, next: string) => {
    if (el.textContent !== next) el.textContent = next;
  };

  const setPillState = (wrap: HTMLElement, val: HTMLElement, next: string, active: boolean) => {
    setText(val, next);
    wrap.classList.toggle("is-active", active);
    wrap.classList.toggle("is-muted", !active);
  };

  const setSignal = (el: HTMLSpanElement, value: number) => {
    const txt = `${value >= 0 ? "+" : ""}${value.toFixed(2)}`;
    setText(el, txt);
    el.classList.toggle("is-pos", value > 0.08);
    el.classList.toggle("is-neg", value < -0.08);
  };

  const applyVisibility = () => {
    overlay.classList.toggle("is-visible", visible);
  };

  const fmtSigned = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}`;
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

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
    render(
      frame,
      bands,
      theme,
      beatTriggered,
      stageInfo,
      audioSensitivity = 0.8,
      artSource = "none",
      artDataUrl = null
    ): void {
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (!visible) {
        return;
      }

      // Top bar (no duplicate offset readout — lives in Sync & Playback column)
      const titleText = frame.trackTitle
        ? frame.artist
          ? `${frame.artist} — ${frame.trackTitle}`
          : frame.trackTitle
        : "(no active track)";
      setText(trackTitleEl, titleText);
      setText(statusNoteEl, pendingNote);

      // Col 1: Sync & Playback
      if (prevPlaying !== frame.isPlaying) {
        prevPlaying = frame.isPlaying;
        playPill.classList.toggle("is-playing", frame.isPlaying);
        setText(playLabel, frame.isPlaying ? "PLAYING" : "PAUSED");
      }
      setText(timeEl, `${Math.round(frame.timeMs)}ms`);
      setText(mDrift, `${frame.anchorDriftMs >= 0 ? "+" : ""}${Math.round(frame.anchorDriftMs)}ms`);
      setText(mOffset, `${frame.offsetMs >= 0 ? "+" : ""}${Math.round(frame.offsetMs)}ms`);
      setText(mLatency, `${Math.round(frame.alignLatencyMs)}ms`);
      const rmsClamped = clamp01(frame.rms);
      setText(mRmsNum, rmsClamped.toFixed(4));

      const lyricSrcLabel = stageInfo.isYoutubeTranscript
        ? frame.lyricSource === "cache"
          ? "cache·yt"
          : "youtube"
        : frame.lyricSource;
      setPillState(pLyrics.wrap, pLyrics.val, lyricSrcLabel, frame.lyricSource !== "none");
      setPillState(pWords.wrap, pWords.val, frame.wordSource, frame.wordSource !== "none");
      setPillState(
        pAligner.wrap,
        pAligner.val,
        frame.alignerState,
        frame.alignerState !== "idle" && frame.alignerState !== "error"
      );

      // Col 2: Stage & Effects
      setText(mPreset, stageInfo.presetLabel);
      setText(mFont, stageInfo.fontLabel);
      setText(mMove, stageInfo.move);
      setText(mGap, `${stageInfo.gapStage} ${Math.round(stageInfo.gapElapsedMs)}ms`);

      const zoomText = stageInfo.zoomWord
        ? `${stageInfo.zoomWord} ${stageInfo.zoomScale.toFixed(2)}x`
        : "idle";
      setPillState(pZoom.wrap, pZoom.val, zoomText, Boolean(stageInfo.zoomWord));

      const driftText =
        stageInfo.driftDirection === "none"
          ? "none"
          : `${stageInfo.driftDirection} · ${stageInfo.driftStatus}`;
      setPillState(pDriftDir.wrap, pDriftDir.val, driftText, stageInfo.driftDirection !== "none");
      if (stageInfo.driftPhrase) {
        pDriftDir.wrap.title = `"${stageInfo.driftPhrase}"`;
      } else {
        pDriftDir.wrap.title = "";
      }

      const fxText = stageInfo.fxName ? `${stageInfo.fxName} "${stageInfo.fxWord}"` : "none";
      setPillState(pFx.wrap, pFx.val, fxText, Boolean(stageInfo.fxName));

      const motifText =
        stageInfo.motifCount > 0 && stageInfo.motifPhrase
          ? `"${stageInfo.motifPhrase}" ×${stageInfo.motifCount}`
          : "none";
      setPillState(pMotif.wrap, pMotif.val, motifText, stageInfo.motifCount > 0);
      pMotif.wrap.title =
        stageInfo.motifCount > 0
          ? `Underlined track motif (${stageInfo.motifCount}×)`
          : "No word/phrase repeated > 2× yet";

      const transShort =
        stageInfo.transitionMode === "blob-melt" ? "melt" : stageInfo.transitionMode;
      setPillState(pTrans.wrap, pTrans.val, transShort, true);

      const modeLabel = stageInfo.spokenWordActive
        ? "spoken"
        : stageInfo.isChorusRepeat
          ? "chorus"
          : "normal";
      setPillState(
        pMode.wrap,
        pMode.val,
        modeLabel,
        stageInfo.spokenWordActive || stageInfo.isChorusRepeat
      );

      if (stageInfo.iconWord) {
        const cleanRaw = stageInfo.iconWord.toLowerCase().replace(/[^a-z]/g, "");
        const stemHint =
          stageInfo.iconStem && stageInfo.iconStem !== cleanRaw
            ? `→${stageInfo.iconStem} `
            : "";
        setText(iconWordEl, stageInfo.iconWord);
        iconWordEl.classList.remove("is-none");
        const meta = `${stemHint}${stageInfo.iconName} · ${stageInfo.iconScore.toFixed(2)} · ${stageInfo.iconCategory}`;
        setText(iconMetaEl, meta);
        iconStrip.title = `${stageInfo.iconWord} (${stageInfo.iconCategory}) → ${stageInfo.iconName} [${stageInfo.iconScore.toFixed(2)}]`;
        const statusTxt =
          stageInfo.iconStatus === "cooldown" && stageInfo.iconCooldownMs > 0
            ? `cool ${(stageInfo.iconCooldownMs / 1000).toFixed(1)}s`
            : stageInfo.iconStatus;
        setText(iconStatusEl, statusTxt);
        const cls =
          stageInfo.iconStatus === "spawned"
            ? "sp-tel-icon-status is-spawned"
            : stageInfo.iconStatus === "waiting"
              ? "sp-tel-icon-status is-waiting"
              : "sp-tel-icon-status is-cooldown";
        if (prevIconStatusCls !== cls) {
          prevIconStatusCls = cls;
          iconStatusEl.className = cls;
        }
      } else {
        setText(iconWordEl, "none");
        iconWordEl.classList.add("is-none");
        setText(iconMetaEl, "no icon match");
        iconStrip.title = "";
        const idleTxt =
          stageInfo.iconCooldownMs > 0
            ? `cool ${(stageInfo.iconCooldownMs / 1000).toFixed(1)}s`
            : "idle";
        setText(iconStatusEl, idleTxt);
        const cls =
          stageInfo.iconCooldownMs > 0
            ? "sp-tel-icon-status is-cooldown"
            : "sp-tel-icon-status";
        if (prevIconStatusCls !== cls) {
          prevIconStatusCls = cls;
          iconStatusEl.className = cls;
        }
      }

      // Col 3: Mood & Signals
      setText(mMoodVal, fmtSigned(stageInfo.moodValence));
      mMoodVal.style.color =
        stageInfo.moodValence > 0.1
          ? "#f2d591"
          : stageInfo.moodValence < -0.1
            ? "#9ec0e6"
            : "#f2f2f0";
      setText(mMoodTgt, `tgt ${fmtSigned(stageInfo.moodTarget)}`);
      setPillState(
        pReact.wrap,
        pReact.val,
        `${stageInfo.reactivityScale.toFixed(2)}x`,
        Math.abs(stageInfo.reactivityScale - 1) > 0.03
      );
      setPillState(
        pSat.wrap,
        pSat.val,
        `${stageInfo.saturationScale.toFixed(2)}x`,
        Math.abs(stageInfo.saturationScale - 1) > 0.03
      );

      setSignal(sLyr, stageInfo.lyricScore);
      setSignal(sNrg, stageInfo.energyScore);
      setSignal(sBrt, stageInfo.brightnessScore);
      setSignal(sBt, stageInfo.beatScore);
      setSignal(sPac, stageInfo.pacingScore);

      setText(bPrs, `${Math.round((stageInfo.blobPress / 0.075) * 100)}%`);
      setText(bSwl, `${Math.round(stageInfo.blobSwell * 100)}%`);
      setText(bGrt, `${Math.round(stageInfo.blobGrit * 100)}%`);
      setText(bShm, `${Math.round(stageInfo.blobShimmer * 100)}%`);
      setText(bMix, `mix ${Math.round(stageInfo.blobInterludeMix * 100)}%`);

      setText(sensPill, `SENS ${audioSensitivity.toFixed(2)}x`);
      setText(artPill, `ART ${artSource}`);
      artPill.classList.toggle("is-ok", artSource === "ok");
      artPill.classList.toggle("is-fallback", artSource === "fallback");
      if (prevArtSource !== artSource) {
        prevArtSource = artSource;
        artPreview.title = `Extracted album artwork (${artSource})`;
      }
      if (prevArtDataUrl !== artDataUrl) {
        prevArtDataUrl = artDataUrl;
        if (artDataUrl) {
          artImg.src = artDataUrl;
          artPreview.classList.add("has-art");
        } else {
          artImg.removeAttribute("src");
          artPreview.classList.remove("has-art");
        }
      }

      // Col 4: Audio & Palette
      const bassP = clamp01(bands.bass) * 100;
      const midP = clamp01(bands.mid) * 100;
      const highP = clamp01(bands.high) * 100;
      const rmsP = clamp01(Math.max(bands.rms, rmsClamped)) * 100;

      const bassW = `${bassP.toFixed(1)}%`;
      const midW = `${midP.toFixed(1)}%`;
      const highW = `${highP.toFixed(1)}%`;
      const rmsW = `${rmsP.toFixed(1)}%`;
      if (prevBassW !== bassW) {
        prevBassW = bassW;
        barBass.fill.style.width = bassW;
        setText(barBass.num, `${Math.round(bassP)}%`);
      }
      if (prevMidW !== midW) {
        prevMidW = midW;
        barMid.fill.style.width = midW;
        setText(barMid.num, `${Math.round(midP)}%`);
      }
      if (prevHighW !== highW) {
        prevHighW = highW;
        barHigh.fill.style.width = highW;
        setText(barHigh.num, `${Math.round(highP)}%`);
      }
      if (prevRmsW !== rmsW) {
        prevRmsW = rmsW;
        barRms.fill.style.width = rmsW;
        setText(barRms.num, `${Math.round(rmsP)}%`);
      }

      if (beatTriggered) {
        beatFlash = 1.0;
      } else {
        beatFlash = Math.max(0, beatFlash - dt * 6.5);
      }
      if (beatFlash > 0.05) {
        prevBeatLit = true;
        const opacity = (0.45 + beatFlash * 0.55).toFixed(2);
        const key = `${opacity}`;
        if (prevBeatStyleKey !== key) {
          prevBeatStyleKey = key;
          beatPill.style.background = "#f3d88a";
          beatPill.style.borderColor = "#f3d88a";
          beatPill.style.color = "#141416";
          beatPill.style.opacity = opacity;
        }
      } else if (prevBeatLit) {
        prevBeatLit = false;
        prevBeatStyleKey = "";
        beatPill.style.background = "#0f0f11";
        beatPill.style.borderColor = "rgba(242, 242, 240, 0.18)";
        beatPill.style.color = "rgba(242, 242, 240, 0.42)";
        beatPill.style.opacity = "1";
      }

      if (stageInfo.dropFlash > 0.02) {
        const op = (0.5 + Math.min(1, stageInfo.dropFlash) * 0.5).toFixed(2);
        const key = `flash:${op}`;
        setText(dropPill, "DROP");
        if (prevDropStyleKey !== key) {
          prevDropStyleKey = key;
          dropPill.style.background = "#f2f2f0";
          dropPill.style.borderColor = "#f2f2f0";
          dropPill.style.color = "#141416";
          dropPill.style.opacity = op;
        }
      } else if (stageInfo.dropCooldownSec > 0.1) {
        setText(dropPill, `DROP ${Math.ceil(stageInfo.dropCooldownSec)}s`);
        if (prevDropStyleKey !== "cool") {
          prevDropStyleKey = "cool";
          dropPill.style.background = "#0f0f11";
          dropPill.style.borderColor = "rgba(242, 242, 240, 0.24)";
          dropPill.style.color = "rgba(242, 242, 240, 0.62)";
          dropPill.style.opacity = "1";
        }
      } else {
        setText(dropPill, "DROP");
        if (prevDropStyleKey !== "idle") {
          prevDropStyleKey = "idle";
          dropPill.style.background = "#0f0f11";
          dropPill.style.borderColor = "rgba(242, 242, 240, 0.18)";
          dropPill.style.color = "rgba(242, 242, 240, 0.42)";
          dropPill.style.opacity = "1";
        }
      }

      const dispBg = stageInfo.liveBg || theme.bg;
      const dispFg = stageInfo.liveFg || theme.fg;
      const dispAc1 = stageInfo.liveAc1 || theme.accent;
      const dispAc2 = stageInfo.liveAc2 || theme.accent2;
      if (swBg.hex.textContent !== dispBg) {
        swBg.box.style.background = dispBg;
        swBg.hex.textContent = dispBg;
      }
      if (swFg.hex.textContent !== dispFg) {
        swFg.box.style.background = dispFg;
        swFg.hex.textContent = dispFg;
      }
      if (swAccent.hex.textContent !== dispAc1) {
        swAccent.box.style.background = dispAc1;
        swAccent.hex.textContent = dispAc1;
      }
      if (swAccent2.hex.textContent !== dispAc2) {
        swAccent2.box.style.background = dispAc2;
        swAccent2.hex.textContent = dispAc2;
      }
      const dispAc3 = stageInfo.liveAc3 || dispAc1;
      const dispAc4 = stageInfo.liveAc4 || dispAc2;
      const dispAc5 = stageInfo.liveAc5 || dispAc1;
      for (const [sw, hex] of [
        [swAccent3, dispAc3],
        [swAccent4, dispAc4],
        [swAccent5, dispAc5],
      ] as const) {
        if (sw.hex.textContent !== hex) {
          sw.box.style.background = hex;
          sw.hex.textContent = hex;
          sw.wrap.title = `${sw.role} ${hex.toUpperCase()}`;
        }
      }
    },
  };
}
