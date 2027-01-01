import { DEFAULT_SETTINGS } from "../config/defaultSettings";
import type { SpokenWordMode, TransitionMode } from "../scenes/kineticStage";
import { DISPLAY_FONTS, type DisplayFontId } from "../styles/fonts";
import type { PresetMode } from "../styles/presets";

export type OverlaySnapPreset = "top" | "mid" | "bot";
export type OffsetScope = "track" | "global";
export type SourceMode = "live" | "youtube";
type SettingsTab = "display" | "source" | "camera" | "overlay" | "timing";

export interface YtTrackView {
  videoId: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
}

export interface YoutubeSidebarState {
  mode: SourceMode;
  loading: boolean;
  status: string;
  playlistTitle: string | null;
  tracks: YtTrackView[];
  activeIndex: number;
  isPlaying: boolean;
  timeMs: number;
  durationMs: number;
}

export interface SettingsSidebarCallbacks {
  onToggleOverlay(): void;
  onToggleOverlayLock(): void;
  onToggleStartInOverlay(): void;
  onToggleOverlayTextBacking(): void;
  onChangeOverlayScale(scale: number): void;
  onChangeOverlayInkOpacity(opacity: number): void;
  onSnapOverlay(preset: OverlaySnapPreset): void;
  onNudgeOffset(scope: OffsetScope, deltaMs: number): void;
  onSetOffsetAbsolute(scope: OffsetScope, targetMs: number): void;
  onClearTrackOffset(): void;
  onToggleNsfw(): void;
  onToggleZoom(): void;
  onToggleCameraOnThrees(): void;
  onChangeCameraZoomDepth(depth: number): void;
  onChangeCameraTiltStrength(strength: number): void;
  onChangeCameraFollowX(mult: number): void;
  onChangeCameraFollowY(mult: number): void;
  onSelectTransitionMode(mode: TransitionMode): void;
  onToggleInk(): void;
  onChangeBlobSize(size: number): void;
  onChangeAudioSensitivity(sensitivity: number): void;
  onToggleIcons(): void;
  onChangeMaxEffectsPerLine(value: number): void;
  onToggleHighRefreshFps(): void;
  onSelectPresetMode(mode: PresetMode): void;
  onSelectSpokenWordMode(mode: SpokenWordMode): void;
  onSelectFont(id: DisplayFontId): void;
  onCycleFont(step: 1 | -1): void;
  onToggleTelemetry(): void;
  onReloadSample(): void;
  onToggleShowcase(): void;
  onCheckOrInstallUpdate(): void;
  onResetAllSettings(): void;
  onSelectSourceMode(mode: SourceMode): void;
  onLoadYoutubeUrl(url: string): void;
  onYtTogglePlay(): void;
  onYtPrev(): void;
  onYtNext(): void;
  onYtSeek(timeMs: number): void;
  onYtSelectTrack(index: number): void;
}

export interface SettingsSidebarState {
  overlayEnabled: boolean;
  overlayLocked: boolean;
  startInOverlay: boolean;
  overlayTextBacking: boolean;
  overlayScale: number;
  overlayInkOpacity: number;
  offsetMs: number;
  hasTrackOffsetOverride: boolean;
  nsfwEnabled: boolean;
  zoomEnabled: boolean;
  cameraOnThrees: boolean;
  cameraZoomDepth: number;
  cameraTiltStrength: number;
  cameraFollowX: number;
  cameraFollowY: number;
  transitionMode: TransitionMode;
  inkEnabled: boolean;
  blobSize: number;
  audioSensitivity: number;
  iconsEnabled: boolean;
  maxEffectsPerLine: number;
  highRefreshFps: boolean;
  presetMode: PresetMode;
  spokenWordMode: SpokenWordMode;
  fontId: DisplayFontId;
  fontLabel: string;
  telemetryEnabled: boolean;
  showcaseActive: boolean;
}

export interface SettingsSidebar {
  isOpen(): boolean;
  setOpen(open: boolean): void;
  toggle(): boolean;
  setStatusNote(note: string): void;
  setUpdateStatus(text: string, hasUpdate?: boolean, busy?: boolean): void;
  setCompanionUrl(url: string | null): void;
  setYoutubeState(state: YoutubeSidebarState): void;
  updateState(state: SettingsSidebarState): void;
}

const PRESET_OPTIONS: readonly { id: PresetMode; label: string; tip: string }[] = [
  { id: "auto", label: "Auto", tip: "Picks style from album art and energy." },
  { id: "poster-block", label: "Poster", tip: "Bold full-frame dark poster typography." },
  { id: "editorial-stack", label: "Editorial", tip: "Alternating warm-paper and slate stack." },
  { id: "high-contrast", label: "Contrast", tip: "High-contrast yellow and black impact." },
];

const TRANSITION_OPTIONS: readonly { id: TransitionMode; label: string; tip: string }[] = [
  { id: "blob-melt", label: "Melt", tip: "Letters melt into liquid ink (hotkey T)." },
  { id: "fade", label: "Fade", tip: "Smooth opacity dissolve (hotkey T)." },
  { id: "wipe", label: "Wipe", tip: "Geometric shutter wipe (hotkey T)." },
];

const GRAIN_SVG =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)' opacity='0.065'/%3E%3C/svg%3E";

const STYLE_ID = "data-splat-settings-css";

function injectSettingsStyles(): void {
  if (typeof document === "undefined" || document.querySelector(`style[${STYLE_ID}]`)) {
    return;
  }
  const style = document.createElement("style");
  style.setAttribute(STYLE_ID, "true");
  style.textContent = `
.sp-settings-trigger {
  position: fixed;
  top: calc(14px + env(safe-area-inset-top, 0px));
  right: calc(14px + env(safe-area-inset-right, 0px));
  z-index: 75;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1.5px solid rgba(242, 242, 240, 0.28);
  background: #161618;
  color: #f2f2f0;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  box-shadow: 3px 3px 0 rgba(0, 0, 0, 0.65);
  cursor: pointer;
  opacity: 0.62;
  transition: opacity 150ms ease, transform 80ms ease, border-color 140ms ease, box-shadow 80ms ease;
}
.sp-settings-trigger:hover {
  opacity: 1;
  border-color: #f2f2f0;
}
.sp-settings-trigger:active {
  transform: translate(1px, 1px);
  box-shadow: 2px 2px 0 rgba(0, 0, 0, 0.65);
}

.sp-showcase-stop {
  position: fixed;
  top: calc(14px + env(safe-area-inset-top, 0px));
  right: calc(98px + env(safe-area-inset-right, 0px));
  z-index: 75;
  display: none;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1.5px solid rgba(240, 206, 122, 0.55);
  background: #241f14;
  color: #f3d88a;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  box-shadow: 3px 3px 0 rgba(0, 0, 0, 0.65);
  cursor: pointer;
}
.sp-showcase-stop.is-visible {
  display: inline-flex;
}
.sp-showcase-stop:hover {
  border-color: #f3d88a;
  background: #2e2616;
}

.sp-showcase-btn {
  width: 100%;
  justify-content: center;
  padding: 7px 10px;
  font-size: 11.5px;
  font-weight: 600;
}

.sp-settings-card {
  position: fixed;
  top: calc(14px + env(safe-area-inset-top, 0px));
  right: calc(14px + env(safe-area-inset-right, 0px));
  z-index: 70;
  width: 344px;
  max-width: calc(100vw - 28px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px));
  max-height: calc(100dvh - 28px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
  overflow-y: auto;
  overscroll-behavior: contain;
  touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 15px 12px;
  border-radius: 12px;
  border: 2px solid rgba(242, 242, 240, 0.24);
  background-color: #161618;
  background-image: url("${GRAIN_SVG}");
  box-shadow: 6px 6px 0 rgba(0, 0, 0, 0.68);
  color: #f2f2f0;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 12.5px;
  transform-origin: top right;
  transform: translate3d(0, -8px, 0) scale(0.98);
  opacity: 0;
  pointer-events: none;
  transition: opacity 160ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.sp-settings-card.is-open {
  transform: translate3d(0, 0, 0) scale(1);
  opacity: 1;
  pointer-events: auto;
}

.sp-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.sp-title {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: #f2f2f0;
}
.sp-icon-btn {
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  border: 1.5px solid rgba(242, 242, 240, 0.18);
  background: rgba(242, 242, 240, 0.04);
  color: #f2f2f0;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, transform 70ms ease;
}
.sp-icon-btn:hover {
  background: rgba(242, 242, 240, 0.12);
  border-color: rgba(242, 242, 240, 0.42);
}
.sp-icon-btn:active {
  transform: translate(1px, 1px);
}

.sp-tabs {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 3px;
  padding: 3px;
  border-radius: 8px;
  border: 1.5px solid rgba(242, 242, 240, 0.14);
  background: #0f0f11;
}
.sp-tab {
  padding: 5px 2px;
  border-radius: 5px;
  border: none;
  background: transparent;
  color: rgba(242, 242, 240, 0.62);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease, transform 70ms ease;
}
.sp-tab:hover {
  color: #f2f2f0;
}
.sp-tab.is-active {
  background: #f2f2f0;
  color: #141416;
  box-shadow: 2px 2px 0 rgba(0, 0, 0, 0.5);
}
.sp-tab:active {
  transform: translate(1px, 1px);
}

.sp-pane {
  display: none;
  flex-direction: column;
  gap: 10px;
}
.sp-pane.is-active {
  display: flex;
}

.sp-group {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 9px 10px;
  border-radius: 8px;
  border: 1.5px solid rgba(242, 242, 240, 0.12);
  background: rgba(255, 255, 255, 0.025);
}
.sp-group.is-disabled {
  opacity: 0.42;
}

.sp-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.sp-label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: rgba(242, 242, 240, 0.58);
}
.sp-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 28px;
}
.sp-row-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 500;
  color: rgba(242, 242, 240, 0.92);
}

.sp-seg-4 {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
}
.sp-seg-3 {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}
.sp-seg-2 {
  display: inline-grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 3px;
  padding: 2px;
  border-radius: 6px;
  border: 1.5px solid rgba(242, 242, 240, 0.16);
  background: #0f0f11;
}

.sp-btn {
  padding: 5px 8px;
  border-radius: 6px;
  border: 1.5px solid rgba(242, 242, 240, 0.18);
  background: rgba(242, 242, 240, 0.05);
  color: rgba(242, 242, 240, 0.88);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background 110ms ease, color 110ms ease, border-color 110ms ease, transform 70ms ease, box-shadow 70ms ease;
}
.sp-btn:hover:not(:disabled) {
  background: rgba(242, 242, 240, 0.12);
  border-color: rgba(242, 242, 240, 0.42);
}
.sp-btn:active:not(:disabled) {
  transform: translate(1px, 1px);
}
.sp-btn:focus-visible,
.sp-select:focus-visible,
.sp-tab:focus-visible,
.sp-icon-btn:focus-visible,
.sp-range:focus-visible {
  outline: 2px solid #f2f2f0;
  outline-offset: 2px;
}
.sp-btn.is-active {
  background: #f2f2f0;
  color: #141416;
  border-color: #f2f2f0;
  box-shadow: 2px 2px 0 rgba(0, 0, 0, 0.45);
}
.sp-btn.is-warn {
  background: #e0b861;
  color: #141416;
  border-color: #e0b861;
  box-shadow: 2px 2px 0 rgba(0, 0, 0, 0.45);
}
.sp-btn.is-crimson {
  background: #8f4747;
  color: #f2f2f0;
  border-color: #b87070;
  box-shadow: 2px 2px 0 rgba(0, 0, 0, 0.45);
}
.sp-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.sp-toggle-btn {
  min-width: 58px;
  padding: 4px 10px;
  text-align: center;
  font-size: 11px;
  letter-spacing: 0.04em;
}

.sp-hero-overlay {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-radius: 9px;
  border: 1.5px solid rgba(242, 242, 240, 0.24);
  background: #1d1d21;
  box-shadow: 3px 3px 0 rgba(0, 0, 0, 0.55);
}
.sp-hero-title {
  font-size: 13px;
  font-weight: 700;
  color: #f2f2f0;
}

.sp-font-row {
  display: grid;
  grid-template-columns: 30px 1fr 30px;
  gap: 5px;
  align-items: center;
}
.sp-select {
  width: 100%;
  height: 29px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1.5px solid rgba(242, 242, 240, 0.18);
  background: #0f0f11;
  color: #f2f2f0;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
.sp-select option {
  background: #161618;
  color: #f2f2f0;
}

.sp-slider-wrap {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.sp-slider-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  color: rgba(242, 242, 240, 0.78);
}
.sp-mono-num {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 11.5px;
  font-weight: 600;
  color: #f2f2f0;
}

.sp-range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 4px;
  border-radius: 999px;
  background: rgba(242, 242, 240, 0.22);
  border: 1px solid rgba(0, 0, 0, 0.45);
  cursor: pointer;
  margin: 5px 0;
}
.sp-range:disabled {
  cursor: not-allowed;
}
.sp-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 4px;
  background: #f2f2f0;
  border: 1.5px solid #141416;
  box-shadow: 2px 2px 0 rgba(0, 0, 0, 0.55);
  cursor: pointer;
  transition: transform 80ms ease;
}
.sp-range::-webkit-slider-thumb:hover {
  transform: scale(1.08);
}
.sp-range::-webkit-slider-thumb:active {
  transform: scale(0.96) translate(1px, 1px);
}
.sp-range::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border-radius: 4px;
  background: #f2f2f0;
  border: 1.5px solid #141416;
  box-shadow: 2px 2px 0 rgba(0, 0, 0, 0.55);
  cursor: pointer;
}

.sp-offset-hero {
  text-align: center;
  padding: 6px 0 2px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 30px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: #f2f2f0;
}
.sp-caption {
  text-align: center;
  font-size: 11px;
  color: rgba(242, 242, 240, 0.52);
  margin-top: 2px;
}

.sp-kbd {
  display: inline-flex;
  align-items: center;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid rgba(242, 242, 240, 0.24);
  background: #0f0f11;
  color: rgba(242, 242, 240, 0.78);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.01em;
}

.sp-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(242, 242, 240, 0.12);
  font-size: 11px;
  color: rgba(242, 242, 240, 0.56);
}
.sp-status {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sp-keys {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
`;
  document.head.appendChild(style);
}

/**
 * Tactile, printed-card floating Settings panel with 3 zero-scroll tabs
 * (Display / Overlay / Timing) matching Splat's cardstock-and-ink aesthetic.
 * Never mounted inside the transparent overlay window.
 */
export function createSettingsSidebar(
  root: HTMLElement,
  cb: SettingsSidebarCallbacks
): SettingsSidebar {
  injectSettingsStyles();

  let open = false;
  let activeTab: SettingsTab = "display";
  let lastNote = "";
  let cachedKey = "";
  let offsetScope: OffsetScope = "track";
  let isDraggingOffset = false;
  let lastRenderedOffset = Number.NaN;

  // Compact top-right trigger button
  const triggerBtn = document.createElement("button");
  triggerBtn.type = "button";
  triggerBtn.className = "sp-settings-trigger";
  triggerBtn.setAttribute("aria-label", "Toggle settings");
  triggerBtn.setAttribute("aria-expanded", "false");
  triggerBtn.title = "Open settings (S)";
  triggerBtn.textContent = "Settings";
  triggerBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    triggerBtn.blur();
    setOpen(!open);
  });

  const stopShowcaseBtn = document.createElement("button");
  stopShowcaseBtn.type = "button";
  stopShowcaseBtn.className = "sp-showcase-stop";
  stopShowcaseBtn.textContent = "Stop Showcase";
  stopShowcaseBtn.title = "Stop Effects Showcase and return to live playback (Esc)";
  stopShowcaseBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    stopShowcaseBtn.blur();
    cb.onToggleShowcase();
  });

  // Floating cardstock card
  const card = document.createElement("aside");
  card.className = "sp-settings-card";
  card.setAttribute("aria-label", "Settings");
  card.addEventListener("click", (e) => e.stopPropagation());

  // Header
  const header = document.createElement("div");
  header.className = "sp-header";
  const titleEl = document.createElement("span");
  titleEl.className = "sp-title";
  titleEl.textContent = "Settings";
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "sp-icon-btn";
  closeBtn.textContent = "×";
  closeBtn.title = "Close (S or Esc)";
  closeBtn.setAttribute("aria-label", "Close settings");
  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    closeBtn.blur();
    setOpen(false);
  });
  header.append(titleEl, closeBtn);

  // Helpers
  const makeBtn = (label: string, onClick: () => void, cls = "sp-btn"): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = label;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      b.blur();
      onClick();
    });
    return b;
  };

  const makeKbd = (text: string): HTMLElement => {
    const k = document.createElement("kbd");
    k.className = "sp-kbd";
    k.textContent = text;
    return k;
  };

  const makeToggleRow = (
    label: string,
    onClick: () => void,
    tooltip: string,
    extraBadge?: HTMLElement
  ) => {
    const row = document.createElement("div");
    row.className = "sp-row";
    row.title = tooltip;
    const left = document.createElement("span");
    left.className = "sp-row-label";
    left.textContent = label;
    if (extraBadge) left.appendChild(extraBadge);
    const btn = makeBtn("OFF", onClick, "sp-btn sp-toggle-btn");
    btn.title = tooltip;
    row.append(left, btn);
    return { row, btn };
  };

  const setToggleVisual = (
    btn: HTMLButtonElement,
    active: boolean,
    label: string,
    variant: "cream" | "warn" | "crimson" = "cream"
  ) => {
    btn.textContent = label;
    btn.classList.remove("is-active", "is-warn", "is-crimson");
    if (active) {
      btn.classList.add(variant === "warn" ? "is-warn" : variant === "crimson" ? "is-crimson" : "is-active");
    }
  };

  const makeSlider = (
    label: string,
    min: number,
    max: number,
    step: number,
    initial: number,
    fmt: (v: number) => string,
    tooltip: string,
    onChange: (v: number) => void
  ) => {
    const wrap = document.createElement("div");
    wrap.className = "sp-slider-wrap";
    wrap.title = tooltip;

    const top = document.createElement("div");
    top.className = "sp-slider-top";
    const lbl = document.createElement("span");
    lbl.textContent = label;
    const val = document.createElement("span");
    val.className = "sp-mono-num";
    val.textContent = fmt(initial);
    top.append(lbl, val);

    const slider = document.createElement("input");
    slider.type = "range";
    slider.className = "sp-range";
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(initial);
    slider.addEventListener("input", () => {
      const parsed = Number.parseFloat(slider.value);
      if (!Number.isNaN(parsed)) {
        val.textContent = fmt(parsed);
        onChange(parsed);
      }
    });

    wrap.append(top, slider);
    return { wrap, slider, val, fmt };
  };

  // 3-tab segmented switcher
  const tabBar = document.createElement("div");
  tabBar.className = "sp-tabs";
  const tabBtns = new Map<SettingsTab, HTMLButtonElement>();
  const panes = new Map<SettingsTab, HTMLDivElement>();

  const setActiveTab = (next: SettingsTab) => {
    activeTab = next;
    tabBtns.forEach((btn, id) => btn.classList.toggle("is-active", id === next));
    panes.forEach((pane, id) => pane.classList.toggle("is-active", id === next));
  };

  for (const [id, label] of [
    ["display", "Display"],
    ["source", "Source"],
    ["camera", "Camera"],
    ["overlay", "Overlay"],
    ["timing", "Timing"],
  ] as const) {
    const b = makeBtn(label, () => setActiveTab(id), "sp-tab");
    if (id === activeTab) b.classList.add("is-active");
    tabBtns.set(id, b);
    tabBar.appendChild(b);

    const pane = document.createElement("div");
    pane.className = id === activeTab ? "sp-pane is-active" : "sp-pane";
    panes.set(id, pane);
  }

  // ==================== TAB 1: DISPLAY ====================
  const displayPane = panes.get("display")!;

  // Preset 4-up
  const presetField = document.createElement("div");
  presetField.className = "sp-field";
  const presetLbl = document.createElement("span");
  presetLbl.className = "sp-label";
  presetLbl.textContent = "Preset";
  const presetRow = document.createElement("div");
  presetRow.className = "sp-seg-4";
  const presetBtns = new Map<PresetMode, HTMLButtonElement>();
  for (const opt of PRESET_OPTIONS) {
    const b = makeBtn(opt.label, () => cb.onSelectPresetMode(opt.id));
    b.title = opt.tip;
    b.style.padding = "5px 4px";
    b.style.fontSize = "11px";
    presetBtns.set(opt.id, b);
    presetRow.appendChild(b);
  }
  presetField.append(presetLbl, presetRow);

  // Display Font selector
  const fontField = document.createElement("div");
  fontField.className = "sp-field";
  const fontLbl = document.createElement("span");
  fontLbl.className = "sp-label";
  fontLbl.textContent = "Display Font";
  const fontRow = document.createElement("div");
  fontRow.className = "sp-font-row";
  const fontPrev = makeBtn("‹", () => cb.onCycleFont(-1), "sp-btn");
  fontPrev.style.padding = "4px 0";
  fontPrev.style.fontSize = "15px";
  fontPrev.title = "Previous font (Shift+F)";
  const fontSelect = document.createElement("select");
  fontSelect.className = "sp-select";
  fontSelect.setAttribute("aria-label", "Display font");
  fontSelect.title = "Caprasimo bundled; others load from Google Fonts (hotkey F).";
  for (const f of DISPLAY_FONTS) {
    const opt = document.createElement("option");
    opt.value = f.id;
    opt.textContent = f.label;
    fontSelect.appendChild(opt);
  }
  fontSelect.addEventListener("change", (e) => {
    e.stopPropagation();
    const id = fontSelect.value as DisplayFontId;
    fontSelect.blur();
    cb.onSelectFont(id);
  });
  const fontNext = makeBtn("›", () => cb.onCycleFont(1), "sp-btn");
  fontNext.style.padding = "4px 0";
  fontNext.style.fontSize = "15px";
  fontNext.title = "Next font (F)";
  fontRow.append(fontPrev, fontSelect, fontNext);
  fontField.append(fontLbl, fontRow);

  // Transition 3-up
  const transField = document.createElement("div");
  transField.className = "sp-field";
  const transLbl = document.createElement("span");
  transLbl.className = "sp-label";
  transLbl.textContent = "Transition";
  const transRow = document.createElement("div");
  transRow.className = "sp-seg-3";
  const transBtns = new Map<TransitionMode, HTMLButtonElement>();
  for (const opt of TRANSITION_OPTIONS) {
    const b = makeBtn(opt.label, () => cb.onSelectTransitionMode(opt.id));
    b.title = opt.tip;
    transBtns.set(opt.id, b);
    transRow.appendChild(b);
  }
  transField.append(transLbl, transRow);

  // Grouped Ink Blob + Blob Size
  const inkGroup = document.createElement("div");
  inkGroup.className = "sp-group";
  const inkRow = makeToggleRow(
    "Ink Blob",
    cb.onToggleInk,
    "Audio-reactive liquid ink shape behind lyrics."
  );
  const blobSizeCtrl = makeSlider(
    "Blob Size",
    0.5,
    1.3,
    0.05,
    DEFAULT_SETTINGS.blobSize,
    (v) => `${v.toFixed(2)}x`,
    "Scale the liquid ink blobs up or down.",
    cb.onChangeBlobSize
  );
  const audioSensCtrl = makeSlider(
    "Audio Sensitivity",
    0.35,
    2.0,
    0.05,
    DEFAULT_SETTINGS.audioSensitivity,
    (v) => `${v.toFixed(2)}x`,
    "Adjust how strongly visuals and meters react to audio.",
    cb.onChangeAudioSensitivity
  );
  inkGroup.append(inkRow.row, blobSizeCtrl.wrap, audioSensCtrl.wrap);

  // Clean toggle rows group
  const extrasGroup = document.createElement("div");
  extrasGroup.className = "sp-group";
  const iconsRow = makeToggleRow(
    "Paper Icons",
    cb.onToggleIcons,
    "Falling cardstock cutout icons matched to lyrics."
  );
  const MAX_EFFECT_LABELS = ["0 — Off", "1 — Subtle", "2 — Balanced", "3 — Dense"] as const;
  const maxEffectsCtrl = makeSlider(
    "Max Effects Per Line",
    0,
    3,
    1,
    DEFAULT_SETTINGS.maxEffectsPerLine,
    (v) => MAX_EFFECT_LABELS[Math.max(0, Math.min(3, Math.round(v)))] ?? `${Math.round(v)}`,
    "Cap simultaneous semantic word effects per line (0 disables word effects).",
    cb.onChangeMaxEffectsPerLine
  );
  const fpsRow = makeToggleRow(
    "Frame Rate",
    cb.onToggleHighRefreshFps,
    "60 FPS (default, lower GPU use) or 120 FPS on high-refresh displays."
  );
  const zoomRow = makeToggleRow(
    "Word Zoom",
    cb.onToggleZoom,
    "Gentle emphasis zoom toward key lyric words."
  );
  const cameraStepRow = makeToggleRow(
    "Camera Motion",
    cb.onToggleCameraOnThrees,
    "Normal: smooth 60fps camera. On 3s: 8fps stop-motion camera cadence."
  );
  const zoomDepthCtrl = makeSlider(
    "Zoom Closeness",
    0.4,
    2.0,
    0.05,
    DEFAULT_SETTINGS.cameraZoomDepth,
    (v) => `${v.toFixed(2)}x`,
    "Adjust how close the camera zooms in on key lyric words.",
    cb.onChangeCameraZoomDepth
  );
  const tiltStrengthCtrl = makeSlider(
    "Tilt Aggressiveness",
    0.0,
    2.5,
    0.05,
    DEFAULT_SETTINGS.cameraTiltStrength,
    (v) => `${v.toFixed(2)}x`,
    "Adjust how aggressively the camera tilts and banks during zooms (0x disables tilt).",
    cb.onChangeCameraTiltStrength
  );
  const followXCtrl = makeSlider(
    "Follow X",
    0.0,
    2.0,
    0.05,
    DEFAULT_SETTINGS.cameraFollowX,
    (v) => `${v.toFixed(2)}x`,
    "Multiplier for how strongly the camera follows the lyric wipe horizontally.",
    cb.onChangeCameraFollowX
  );
  const followYCtrl = makeSlider(
    "Follow Y",
    0.0,
    2.0,
    0.05,
    DEFAULT_SETTINGS.cameraFollowY,
    (v) => `${v.toFixed(2)}x`,
    "Multiplier for how strongly the camera follows the lyric wipe vertically.",
    cb.onChangeCameraFollowY
  );
  const nsfwRow = makeToggleRow(
    "NSFW Mode",
    cb.onToggleNsfw,
    "OFF censors explicit words with a cardstock sticker; ON shows them uncensored."
  );
  const spokenRow = document.createElement("div");
  spokenRow.className = "sp-row";
  spokenRow.title = "Group 2–3 sentences per slide for podcasts and transcripts (auto on YouTube).";
  const spokenLbl = document.createElement("span");
  spokenLbl.className = "sp-row-label";
  spokenLbl.textContent = "Spoken Word";
  const spokenSeg = document.createElement("div");
  spokenSeg.className = "sp-seg-3";
  const spokenBtns = new Map<SpokenWordMode, HTMLButtonElement>();
  for (const [id, label] of [
    ["auto", "Auto"],
    ["on", "ON"],
    ["off", "OFF"],
  ] as const) {
    const b = makeBtn(label, () => cb.onSelectSpokenWordMode(id));
    b.style.padding = "3px 7px";
    b.style.fontSize = "10.5px";
    spokenBtns.set(id, b);
    spokenSeg.appendChild(b);
  }
  spokenRow.append(spokenLbl, spokenSeg);
  extrasGroup.append(iconsRow.row, maxEffectsCtrl.wrap, fpsRow.row, nsfwRow.row, spokenRow);

  const showcaseBtn = makeBtn(
    "Play Effects Showcase",
    cb.onToggleShowcase,
    "sp-btn sp-showcase-btn"
  );
  showcaseBtn.title = "Preview all semantic word effects back-to-back without playing a track.";

  const phoneRow = document.createElement("div");
  phoneRow.style.display = "none";
  phoneRow.style.alignItems = "center";
  phoneRow.style.justifyContent = "space-between";
  phoneRow.style.gap = "8px";
  phoneRow.style.marginTop = "2px";
  const phoneLabel = document.createElement("span");
  phoneLabel.className = "sp-label";
  phoneLabel.textContent = "Phone";
  const phoneRight = document.createElement("div");
  phoneRight.style.display = "inline-flex";
  phoneRight.style.alignItems = "center";
  phoneRight.style.gap = "6px";
  const phoneUrlEl = document.createElement("span");
  phoneUrlEl.style.fontSize = "10.5px";
  phoneUrlEl.style.opacity = "0.78";
  phoneUrlEl.style.fontFamily = "ui-monospace, SFMono-Regular, Menlo, monospace";
  let currentCompanionUrl = "";
  const phoneCopyBtn = makeBtn(
    "Copy",
    () => {
      if (!currentCompanionUrl) return;
      void navigator.clipboard?.writeText(currentCompanionUrl).then(() => {
        phoneCopyBtn.textContent = "Copied";
        window.setTimeout(() => {
          phoneCopyBtn.textContent = "Copy";
        }, 1200);
      });
    },
    "sp-btn"
  );
  phoneCopyBtn.style.padding = "3px 8px";
  phoneCopyBtn.style.fontSize = "10.5px";
  phoneRight.append(phoneUrlEl, phoneCopyBtn);
  phoneRow.append(phoneLabel, phoneRight);
  phoneRow.title = "Open this URL on your phone (same Wi-Fi) for live synced lyrics & visuals.";

  const updateRow = document.createElement("div");
  updateRow.style.display = "flex";
  updateRow.style.alignItems = "center";
  updateRow.style.justifyContent = "space-between";
  updateRow.style.gap = "8px";
  updateRow.style.marginTop = "2px";
  const updateLabel = document.createElement("span");
  updateLabel.className = "sp-label";
  updateLabel.textContent = "Updates";
  const updateBtn = makeBtn("Check for Updates", cb.onCheckOrInstallUpdate, "sp-btn");
  updateBtn.style.padding = "4px 10px";
  updateBtn.style.fontSize = "11px";
  updateBtn.title = "Check GitHub Releases for a newer version of Splat.";
  updateRow.append(updateLabel, updateBtn);

  const resetAllBtn = makeBtn("Reset All Settings", cb.onResetAllSettings, "sp-btn");
  resetAllBtn.style.width = "100%";
  resetAllBtn.style.padding = "6px 10px";
  resetAllBtn.style.fontSize = "11px";
  resetAllBtn.style.opacity = "0.86";
  resetAllBtn.title = "Reset all settings back to Splat's default configuration.";

  displayPane.append(
    presetField,
    fontField,
    transField,
    inkGroup,
    extrasGroup,
    showcaseBtn,
    phoneRow,
    updateRow,
    resetAllBtn
  );

  // ==================== TAB 2: SOURCE ====================
  const sourcePane = panes.get("source")!;
  const formatClock = (ms: number): string => {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const modeField = document.createElement("div");
  modeField.className = "sp-field";
  const modeLbl = document.createElement("span");
  modeLbl.className = "sp-label";
  modeLbl.textContent = "Audio Source";
  const modeSeg = document.createElement("div");
  modeSeg.className = "sp-seg-2";
  const modeBtns = new Map<SourceMode, HTMLButtonElement>();
  for (const [id, label] of [
    ["live", "Live Audio"],
    ["youtube", "YouTube"],
  ] as const) {
    const b = makeBtn(label, () => cb.onSelectSourceMode(id));
    if (id === "live") b.classList.add("is-active");
    modeBtns.set(id, b);
    modeSeg.appendChild(b);
  }
  modeField.append(modeLbl, modeSeg);

  const ytGroup = document.createElement("div");
  ytGroup.className = "sp-group";

  const ytInputRow = document.createElement("div");
  ytInputRow.style.display = "flex";
  ytInputRow.style.gap = "6px";
  const ytUrlInput = document.createElement("input");
  ytUrlInput.type = "text";
  ytUrlInput.placeholder = "Paste YouTube or YT Music URL...";
  ytUrlInput.style.flex = "1";
  ytUrlInput.style.minWidth = "0";
  ytUrlInput.style.padding = "6px 8px";
  ytUrlInput.style.borderRadius = "6px";
  ytUrlInput.style.border = "1.5px solid rgba(242, 242, 240, 0.2)";
  ytUrlInput.style.background = "#0f0f11";
  ytUrlInput.style.color = "#f2f2f0";
  ytUrlInput.style.fontSize = "11px";
  ytUrlInput.style.fontFamily = "inherit";
  const ytLoadBtn = makeBtn("Load", () => {
    const val = ytUrlInput.value.trim();
    if (val) cb.onLoadYoutubeUrl(val);
  });
  ytLoadBtn.style.padding = "6px 10px";
  ytLoadBtn.style.fontSize = "11px";
  ytUrlInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const val = ytUrlInput.value.trim();
      if (val) cb.onLoadYoutubeUrl(val);
    }
  });
  ytInputRow.append(ytUrlInput, ytLoadBtn);

  const ytStatusEl = document.createElement("div");
  ytStatusEl.style.fontSize = "10.5px";
  ytStatusEl.style.opacity = "0.72";
  ytStatusEl.style.lineHeight = "1.35";
  ytStatusEl.textContent = "Paste any YouTube video or YT Music album URL.";

  const ytNowPlaying = document.createElement("div");
  ytNowPlaying.style.display = "none";
  ytNowPlaying.style.flexDirection = "column";
  ytNowPlaying.style.gap = "2px";
  ytNowPlaying.style.padding = "6px 8px";
  ytNowPlaying.style.borderRadius = "6px";
  ytNowPlaying.style.background = "rgba(242, 242, 240, 0.05)";
  const ytTrackTitle = document.createElement("div");
  ytTrackTitle.style.fontSize = "11.5px";
  ytTrackTitle.style.fontWeight = "600";
  ytTrackTitle.style.whiteSpace = "nowrap";
  ytTrackTitle.style.overflow = "hidden";
  ytTrackTitle.style.textOverflow = "ellipsis";
  const ytTrackSub = document.createElement("div");
  ytTrackSub.style.fontSize = "10.5px";
  ytTrackSub.style.opacity = "0.68";
  ytTrackSub.style.whiteSpace = "nowrap";
  ytTrackSub.style.overflow = "hidden";
  ytTrackSub.style.textOverflow = "ellipsis";
  ytNowPlaying.append(ytTrackTitle, ytTrackSub);

  const ytControls = document.createElement("div");
  ytControls.className = "sp-seg-3";
  ytControls.style.display = "none";
  const ytPrevBtn = makeBtn("Prev", cb.onYtPrev);
  const ytPlayBtn = makeBtn("Play", cb.onYtTogglePlay);
  const ytNextBtn = makeBtn("Next", cb.onYtNext);
  for (const b of [ytPrevBtn, ytPlayBtn, ytNextBtn]) {
    b.style.padding = "5px 6px";
    b.style.fontSize = "11px";
  }
  ytControls.append(ytPrevBtn, ytPlayBtn, ytNextBtn);

  const ytSeekWrap = document.createElement("div");
  ytSeekWrap.style.display = "none";
  ytSeekWrap.style.flexDirection = "column";
  ytSeekWrap.style.gap = "4px";
  let isSeekingYt = false;
  const ytSeekSlider = document.createElement("input");
  ytSeekSlider.type = "range";
  ytSeekSlider.className = "sp-range";
  ytSeekSlider.min = "0";
  ytSeekSlider.max = "1000";
  ytSeekSlider.step = "1";
  ytSeekSlider.value = "0";
  const ytTimeRow = document.createElement("div");
  ytTimeRow.style.display = "flex";
  ytTimeRow.style.justifyContent = "space-between";
  ytTimeRow.style.fontSize = "10px";
  ytTimeRow.style.opacity = "0.65";
  const ytCurTime = document.createElement("span");
  ytCurTime.textContent = "0:00";
  const ytDurTime = document.createElement("span");
  ytDurTime.textContent = "0:00";
  ytTimeRow.append(ytCurTime, ytDurTime);
  ytSeekSlider.addEventListener("pointerdown", () => {
    isSeekingYt = true;
  });
  const endYtSeek = () => {
    isSeekingYt = false;
  };
  ytSeekSlider.addEventListener("pointerup", () => {
    isSeekingYt = false;
    cb.onYtSeek(Number.parseInt(ytSeekSlider.value, 10) || 0);
  });
  ytSeekSlider.addEventListener("pointercancel", endYtSeek);
  ytSeekSlider.addEventListener("input", () => {
    ytCurTime.textContent = formatClock(Number.parseInt(ytSeekSlider.value, 10) || 0);
  });
  ytSeekWrap.append(ytSeekSlider, ytTimeRow);

  const ytQueueList = document.createElement("div");
  ytQueueList.style.display = "none";
  ytQueueList.style.flexDirection = "column";
  ytQueueList.style.gap = "3px";
  ytQueueList.style.maxHeight = "150px";
  ytQueueList.style.overflowY = "auto";
  ytQueueList.style.paddingRight = "2px";
  let lastQueueSig = "";

  ytGroup.append(ytInputRow, ytStatusEl, ytNowPlaying, ytControls, ytSeekWrap, ytQueueList);
  sourcePane.append(modeField, ytGroup);

  // ==================== TAB 3: CAMERA ====================
  const cameraPane = panes.get("camera")!;
  const cameraGroup = document.createElement("div");
  cameraGroup.className = "sp-group";
  cameraGroup.append(
    zoomRow.row,
    cameraStepRow.row,
    zoomDepthCtrl.wrap,
    tiltStrengthCtrl.wrap,
    followXCtrl.wrap,
    followYCtrl.wrap
  );
  cameraPane.append(cameraGroup);

  // ==================== TAB 3: OVERLAY ====================
  const overlayPane = panes.get("overlay")!;

  const heroOverlay = document.createElement("div");
  heroOverlay.className = "sp-hero-overlay";
  heroOverlay.title = "Open or close the transparent always-on-top desktop overlay.";
  const heroTitle = document.createElement("span");
  heroTitle.className = "sp-hero-title";
  heroTitle.textContent = "Overlay";
  const overlayBtn = makeBtn("OFF", cb.onToggleOverlay, "sp-btn sp-toggle-btn");
  overlayBtn.style.minWidth = "64px";
  heroOverlay.append(heroTitle, overlayBtn);

  const overlayControlsGroup = document.createElement("div");
  overlayControlsGroup.className = "sp-group";

  const dragRow = makeToggleRow(
    "Overlay Drag",
    cb.onToggleOverlayLock,
    "Unlock to drag or resize edges · Lock for click-through.",
    makeKbd("Ctrl+Shift+M")
  );
  dragRow.btn.style.minWidth = "68px";

  const snapRow = document.createElement("div");
  snapRow.className = "sp-row";
  const snapLbl = document.createElement("span");
  snapLbl.className = "sp-row-label";
  snapLbl.textContent = "Snap";
  const snapGroup = document.createElement("div");
  snapGroup.style.display = "inline-flex";
  snapGroup.style.gap = "4px";
  const snapTop = makeBtn("Top", () => cb.onSnapOverlay("top"));
  const snapMid = makeBtn("Mid", () => cb.onSnapOverlay("mid"));
  const snapBot = makeBtn("Bot", () => cb.onSnapOverlay("bot"));
  for (const sb of [snapTop, snapMid, snapBot]) {
    sb.style.padding = "4px 9px";
    sb.style.fontSize = "11px";
    snapGroup.appendChild(sb);
  }
  snapRow.append(snapLbl, snapGroup);

  const startOverlayRow = makeToggleRow(
    "Start in Overlay",
    cb.onToggleStartInOverlay,
    "Automatically open Overlay Mode when Splat launches."
  );

  overlayControlsGroup.append(dragRow.row, snapRow, startOverlayRow.row);

  const overlayAppearanceGroup = document.createElement("div");
  overlayAppearanceGroup.className = "sp-group";
  const textBackingRow = makeToggleRow(
    "Text Backing",
    cb.onToggleOverlayTextBacking,
    "Feathered scrim, soft halo, and subtle outline behind overlay lyrics."
  );
  const textScaleCtrl = makeSlider(
    "Text Scale",
    0.7,
    1.4,
    0.05,
    DEFAULT_SETTINGS.overlayScale,
    (v) => `${v.toFixed(2)}x`,
    "Scale lyric size inside the overlay window.",
    cb.onChangeOverlayScale
  );
  const inkOpCtrl = makeSlider(
    "Ink Opacity",
    0,
    1,
    0.05,
    DEFAULT_SETTINGS.overlayInkOpacity,
    (v) => `${Math.round(v * 100)}%`,
    "Transparency of the liquid ink behind overlay lyrics.",
    cb.onChangeOverlayInkOpacity
  );
  overlayAppearanceGroup.append(textBackingRow.row, textScaleCtrl.wrap, inkOpCtrl.wrap);

  overlayPane.append(heroOverlay, overlayControlsGroup, overlayAppearanceGroup);

  // ==================== TAB 3: TIMING ====================
  const timingPane = panes.get("timing")!;

  const scopeRow = document.createElement("div");
  scopeRow.className = "sp-row";
  const scopeSeg = document.createElement("div");
  scopeSeg.className = "sp-seg-2";
  const scopeTrackBtn = makeBtn("Track", () => {
    offsetScope = "track";
    scopeTrackBtn.classList.add("is-active");
    scopeGlobalBtn.classList.remove("is-active");
  });
  const scopeGlobalBtn = makeBtn("Global", () => {
    offsetScope = "global";
    scopeGlobalBtn.classList.add("is-active");
    scopeTrackBtn.classList.remove("is-active");
  });
  scopeTrackBtn.style.border = "none";
  scopeGlobalBtn.style.border = "none";
  scopeTrackBtn.style.padding = "4px 10px";
  scopeGlobalBtn.style.padding = "4px 10px";
  scopeTrackBtn.title = "Apply timing offset to the current track only.";
  scopeGlobalBtn.title = "Apply timing offset globally to all tracks.";
  scopeTrackBtn.classList.add("is-active");
  scopeSeg.append(scopeTrackBtn, scopeGlobalBtn);

  const DEFAULT_OFFSET_MS = 0;
  const resetBtn = makeBtn("Reset", () => {
    offsetHero.textContent = `${DEFAULT_OFFSET_MS >= 0 ? "+" : ""}${DEFAULT_OFFSET_MS}ms`;
    offsetSlider.value = String(DEFAULT_OFFSET_MS);
    lastRenderedOffset = DEFAULT_OFFSET_MS;
    cb.onSetOffsetAbsolute(offsetScope, DEFAULT_OFFSET_MS);
  });
  resetBtn.title = "Reset offset to default (0ms).";
  resetBtn.style.padding = "4px 10px";
  scopeRow.append(scopeSeg, resetBtn);

  const timingCard = document.createElement("div");
  timingCard.className = "sp-group";

  const offsetHero = document.createElement("div");
  offsetHero.className = "sp-offset-hero";
  offsetHero.textContent = `${DEFAULT_OFFSET_MS >= 0 ? "+" : ""}${DEFAULT_OFFSET_MS}ms`;

  const offsetMetaRow = document.createElement("div");
  offsetMetaRow.style.display = "flex";
  offsetMetaRow.style.alignItems = "center";
  offsetMetaRow.style.justifyContent = "space-between";
  offsetMetaRow.style.gap = "8px";
  const offsetModeLabel = document.createElement("span");
  offsetModeLabel.className = "sp-caption";
  offsetModeLabel.style.margin = "0";
  offsetModeLabel.textContent = "Global default";
  const clearTrackOffsetBtn = makeBtn("Reset track offset", () => {
    cb.onClearTrackOffset();
  });
  clearTrackOffsetBtn.style.padding = "2px 8px";
  clearTrackOffsetBtn.style.fontSize = "10.5px";
  clearTrackOffsetBtn.style.display = "none";
  clearTrackOffsetBtn.title = "Clear saved offset for this track and fall back to Global default.";
  offsetMetaRow.append(offsetModeLabel, clearTrackOffsetBtn);

  const offsetSlider = document.createElement("input");
  offsetSlider.type = "range";
  offsetSlider.className = "sp-range";
  offsetSlider.min = "-2000";
  offsetSlider.max = "2000";
  offsetSlider.step = "10";
  offsetSlider.value = "0";
  offsetSlider.addEventListener("pointerdown", () => {
    isDraggingOffset = true;
  });
  const endOffsetDrag = () => {
    isDraggingOffset = false;
  };
  offsetSlider.addEventListener("pointerup", endOffsetDrag);
  offsetSlider.addEventListener("pointercancel", endOffsetDrag);
  offsetSlider.addEventListener("blur", endOffsetDrag);
  offsetSlider.addEventListener("input", () => {
    const target = Number.parseInt(offsetSlider.value, 10);
    if (!Number.isNaN(target)) {
      offsetHero.textContent = `${target >= 0 ? "+" : ""}${target}ms`;
      lastRenderedOffset = target;
      cb.onSetOffsetAbsolute(offsetScope, target);
    }
  });

  const nudgeRow = document.createElement("div");
  nudgeRow.className = "sp-seg-4";
  for (const delta of [-100, -50, 50, 100]) {
    const b = makeBtn(delta > 0 ? `+${delta}` : String(delta), () => {
      cb.onNudgeOffset(offsetScope, delta);
    });
    b.classList.add("sp-mono-num");
    b.style.padding = "5px 2px";
    nudgeRow.appendChild(b);
  }

  const caption = document.createElement("div");
  caption.className = "sp-caption";
  caption.textContent = "Early: −  ·  Late: +";

  timingCard.append(offsetHero, offsetMetaRow, offsetSlider, nudgeRow, caption);
  timingPane.append(scopeRow, timingCard);

  // Quiet footer
  const footer = document.createElement("div");
  footer.className = "sp-footer";
  const statusEl = document.createElement("span");
  statusEl.className = "sp-status";
  statusEl.textContent = "Ready";
  const keys = document.createElement("span");
  keys.className = "sp-keys";
  keys.append(makeKbd("S"), makeKbd("Esc"));
  footer.append(statusEl, keys);

  card.append(header, tabBar, displayPane, sourcePane, cameraPane, overlayPane, timingPane, footer);
  root.append(card, triggerBtn, stopShowcaseBtn);

  let lastShowcaseActive = false;

  const syncShowcaseStopPill = () => {
    stopShowcaseBtn.classList.toggle("is-visible", lastShowcaseActive && !open);
  };

  const setOpen = (next: boolean) => {
    open = next;
    triggerBtn.setAttribute("aria-expanded", String(open));
    triggerBtn.style.display = open ? "none" : "inline-flex";
    card.classList.toggle("is-open", open);
    syncShowcaseStopPill();
  };

  return {
    isOpen(): boolean {
      return open;
    },
    setOpen,
    toggle(): boolean {
      setOpen(!open);
      return open;
    },
    setStatusNote(note: string): void {
      if (note !== lastNote) {
        lastNote = note;
        statusEl.textContent = note || "Ready";
      }
    },
    setUpdateStatus(text: string, hasUpdate = false, busy = false): void {
      updateBtn.textContent = text;
      updateBtn.disabled = busy;
      updateBtn.classList.toggle("is-active", hasUpdate);
      triggerBtn.style.boxShadow = hasUpdate ? "0 0 0 1.5px rgba(255, 196, 84, 0.9)" : "";
    },
    setCompanionUrl(url: string | null): void {
      currentCompanionUrl = url ?? "";
      if (url) {
        phoneUrlEl.textContent = url.replace(/^https?:\/\//, "");
        phoneRow.style.display = "flex";
      } else {
        phoneRow.style.display = "none";
      }
    },
    setYoutubeState(ys: YoutubeSidebarState): void {
      modeBtns.forEach((btn, id) => {
        btn.classList.toggle("is-active", id === ys.mode);
      });
      ytLoadBtn.disabled = ys.loading;
      ytLoadBtn.textContent = ys.loading ? "..." : "Load";
      ytStatusEl.textContent =
        ys.status ||
        (ys.playlistTitle
          ? `${ys.playlistTitle} (${ys.tracks.length} tracks)`
          : "Paste any YouTube video or YT Music album URL.");

      const activeTrack =
        ys.activeIndex >= 0 && ys.activeIndex < ys.tracks.length
          ? ys.tracks[ys.activeIndex]
          : null;
      if (activeTrack) {
        ytNowPlaying.style.display = "flex";
        ytControls.style.display = "grid";
        ytSeekWrap.style.display = "flex";
        ytTrackTitle.textContent = activeTrack.title;
        const posLabel = ys.tracks.length > 1 ? ` · ${ys.activeIndex + 1}/${ys.tracks.length}` : "";
        ytTrackSub.textContent = `${activeTrack.artist || "YouTube"}${posLabel}`;
        ytPlayBtn.textContent = ys.isPlaying ? "Pause" : "Play";
        ytPrevBtn.disabled = ys.activeIndex <= 0;
        ytNextBtn.disabled = ys.activeIndex >= ys.tracks.length - 1;
        const maxMs = Math.max(1000, ys.durationMs || activeTrack.durationMs || 1000);
        if (!isSeekingYt) {
          ytSeekSlider.max = String(maxMs);
          ytSeekSlider.value = String(Math.min(maxMs, Math.max(0, Math.round(ys.timeMs))));
          ytCurTime.textContent = formatClock(ys.timeMs);
        }
        ytDurTime.textContent = formatClock(maxMs);
      } else {
        ytNowPlaying.style.display = "none";
        ytControls.style.display = "none";
        ytSeekWrap.style.display = "none";
      }

      const queueSig = `${ys.activeIndex}|${ys.tracks.map((t) => t.videoId).join(",")}`;
      if (queueSig !== lastQueueSig) {
        lastQueueSig = queueSig;
        ytQueueList.replaceChildren();
        if (ys.tracks.length > 1) {
          ytQueueList.style.display = "flex";
          ys.tracks.forEach((track, i) => {
            const item = document.createElement("button");
            item.type = "button";
            item.className = i === ys.activeIndex ? "sp-btn is-active" : "sp-btn";
            item.style.justifyContent = "space-between";
            item.style.padding = "4px 7px";
            item.style.fontSize = "10.5px";
            item.style.textAlign = "left";
            const nameSpan = document.createElement("span");
            nameSpan.style.overflow = "hidden";
            nameSpan.style.textOverflow = "ellipsis";
            nameSpan.style.whiteSpace = "nowrap";
            nameSpan.textContent = `${i + 1}. ${track.title}`;
            const durSpan = document.createElement("span");
            durSpan.style.opacity = "0.6";
            durSpan.style.flexShrink = "0";
            durSpan.style.marginLeft = "6px";
            durSpan.textContent = track.durationMs > 0 ? formatClock(track.durationMs) : "";
            item.append(nameSpan, durSpan);
            item.addEventListener("click", () => cb.onYtSelectTrack(i));
            ytQueueList.appendChild(item);
          });
        } else {
          ytQueueList.style.display = "none";
        }
      }
    },
    updateState(s: SettingsSidebarState): void {
      if (!isDraggingOffset) {
        const rounded = Math.round(s.offsetMs);
        if (rounded !== lastRenderedOffset) {
          lastRenderedOffset = rounded;
          const clamped = Math.max(-2000, Math.min(2000, rounded));
          offsetSlider.value = String(clamped);
          offsetHero.textContent = `${rounded >= 0 ? "+" : ""}${rounded}ms`;
        }
      }

      const nextKey = [
        s.overlayEnabled ? 1 : 0,
        s.overlayLocked ? 1 : 0,
        s.startInOverlay ? 1 : 0,
        s.overlayTextBacking ? 1 : 0,
        s.overlayScale.toFixed(2),
        s.overlayInkOpacity.toFixed(2),
        s.nsfwEnabled ? 1 : 0,
        s.zoomEnabled ? 1 : 0,
        s.cameraOnThrees ? 1 : 0,
        s.cameraZoomDepth.toFixed(2),
        s.cameraTiltStrength.toFixed(2),
        s.cameraFollowX.toFixed(2),
        s.cameraFollowY.toFixed(2),
        s.transitionMode,
        s.inkEnabled ? 1 : 0,
        s.blobSize.toFixed(2),
        s.audioSensitivity.toFixed(2),
        s.iconsEnabled ? 1 : 0,
        s.maxEffectsPerLine,
        s.highRefreshFps ? 1 : 0,
        s.presetMode,
        s.spokenWordMode,
        s.fontId,
        s.telemetryEnabled ? 1 : 0,
        s.showcaseActive ? 1 : 0,
        s.hasTrackOffsetOverride ? 1 : 0,
      ].join("|");
      if (nextKey === cachedKey) return;
      cachedKey = nextKey;

      offsetModeLabel.textContent = s.hasTrackOffsetOverride ? "Track offset" : "Global default";
      clearTrackOffsetBtn.style.display = s.hasTrackOffsetOverride ? "inline-flex" : "none";

      // Display tab
      presetBtns.forEach((btn, id) => {
        btn.classList.toggle("is-active", id === s.presetMode);
      });
      if (fontSelect.value !== s.fontId) {
        fontSelect.value = s.fontId;
      }
      fontSelect.title = s.fontLabel;
      transBtns.forEach((btn, id) => {
        btn.classList.toggle("is-active", id === s.transitionMode);
      });

      setToggleVisual(inkRow.btn, s.inkEnabled, s.inkEnabled ? "ON" : "OFF");
      blobSizeCtrl.slider.disabled = !s.inkEnabled;
      blobSizeCtrl.wrap.style.opacity = s.inkEnabled ? "1" : "0.4";
      blobSizeCtrl.slider.value = s.blobSize.toFixed(2);
      blobSizeCtrl.val.textContent = blobSizeCtrl.fmt(s.blobSize);
      audioSensCtrl.slider.value = s.audioSensitivity.toFixed(2);
      audioSensCtrl.val.textContent = audioSensCtrl.fmt(s.audioSensitivity);

      setToggleVisual(iconsRow.btn, s.iconsEnabled, s.iconsEnabled ? "ON" : "OFF");
      if (document.activeElement !== maxEffectsCtrl.slider) {
        const clampedMax = Math.max(0, Math.min(3, Math.round(s.maxEffectsPerLine)));
        maxEffectsCtrl.slider.value = String(clampedMax);
        maxEffectsCtrl.val.textContent = MAX_EFFECT_LABELS[clampedMax] ?? String(clampedMax);
      }
      setToggleVisual(fpsRow.btn, s.highRefreshFps, s.highRefreshFps ? "120 FPS" : "60 FPS");
      setToggleVisual(zoomRow.btn, s.zoomEnabled, s.zoomEnabled ? "ON" : "OFF");
      setToggleVisual(cameraStepRow.btn, s.cameraOnThrees, s.cameraOnThrees ? "On 3s" : "Normal");
      cameraStepRow.btn.disabled = !s.zoomEnabled;
      cameraStepRow.row.style.opacity = s.zoomEnabled ? "1" : "0.45";
      zoomDepthCtrl.slider.disabled = !s.zoomEnabled;
      zoomDepthCtrl.wrap.style.opacity = s.zoomEnabled ? "1" : "0.45";
      zoomDepthCtrl.slider.value = s.cameraZoomDepth.toFixed(2);
      zoomDepthCtrl.val.textContent = zoomDepthCtrl.fmt(s.cameraZoomDepth);
      tiltStrengthCtrl.slider.disabled = !s.zoomEnabled;
      tiltStrengthCtrl.wrap.style.opacity = s.zoomEnabled ? "1" : "0.45";
      tiltStrengthCtrl.slider.value = s.cameraTiltStrength.toFixed(2);
      tiltStrengthCtrl.val.textContent = tiltStrengthCtrl.fmt(s.cameraTiltStrength);
      followXCtrl.slider.disabled = !s.zoomEnabled;
      followXCtrl.wrap.style.opacity = s.zoomEnabled ? "1" : "0.45";
      followXCtrl.slider.value = s.cameraFollowX.toFixed(2);
      followXCtrl.val.textContent = followXCtrl.fmt(s.cameraFollowX);
      followYCtrl.slider.disabled = !s.zoomEnabled;
      followYCtrl.wrap.style.opacity = s.zoomEnabled ? "1" : "0.45";
      followYCtrl.slider.value = s.cameraFollowY.toFixed(2);
      followYCtrl.val.textContent = followYCtrl.fmt(s.cameraFollowY);
      setToggleVisual(nsfwRow.btn, s.nsfwEnabled, s.nsfwEnabled ? "ON" : "OFF", "crimson");
      lastShowcaseActive = s.showcaseActive;
      setToggleVisual(
        showcaseBtn,
        s.showcaseActive,
        s.showcaseActive ? "Stop Showcase" : "Play Effects Showcase",
        "warn"
      );
      syncShowcaseStopPill();
      spokenBtns.forEach((btn, id) => {
        btn.classList.toggle("is-active", id === s.spokenWordMode);
      });

      // Overlay tab
      setToggleVisual(overlayBtn, s.overlayEnabled, s.overlayEnabled ? "ON" : "OFF");
      const moveMode = s.overlayEnabled && !s.overlayLocked;
      setToggleVisual(dragRow.btn, moveMode, moveMode ? "MOVE" : "LOCKED", "warn");
      dragRow.btn.disabled = !s.overlayEnabled;
      dragRow.row.style.opacity = s.overlayEnabled ? "1" : "0.45";
      for (const sb of [snapTop, snapMid, snapBot]) {
        sb.disabled = !s.overlayEnabled;
      }
      snapRow.style.opacity = s.overlayEnabled ? "1" : "0.45";
      setToggleVisual(startOverlayRow.btn, s.startInOverlay, s.startInOverlay ? "ON" : "OFF");
      setToggleVisual(textBackingRow.btn, s.overlayTextBacking, s.overlayTextBacking ? "ON" : "OFF");
      textBackingRow.btn.disabled = !s.overlayEnabled;
      textBackingRow.row.style.opacity = s.overlayEnabled ? "1" : "0.45";

      textScaleCtrl.slider.value = s.overlayScale.toFixed(2);
      textScaleCtrl.val.textContent = textScaleCtrl.fmt(s.overlayScale);
      inkOpCtrl.slider.value = s.overlayInkOpacity.toFixed(2);
      inkOpCtrl.val.textContent = inkOpCtrl.fmt(s.overlayInkOpacity);
    },
  };
}
