import { DEFAULT_SETTINGS } from "../config/defaultSettings";
import type { SpokenWordMode, TransitionMode } from "../scenes/kineticStage";
import { DISPLAY_FONTS, type DisplayFontId } from "../styles/fonts";
import type { PresetMode } from "../styles/presets";

export type OverlaySnapPreset = "top" | "mid" | "bot";
export type OffsetScope = "track" | "global";
export type SourceMode = "live" | "youtube";
type SettingsTab = "look" | "effects" | "source" | "camera-timing" | "overlay" | "system";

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
  onTogglePolaroids(): void;
  onTogglePolaroidSource(): void;
  onChangePolaroidInterval(sec: number): void;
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
  polaroidsEnabled: boolean;
  polaroidSource: "album" | "video";
  polaroidIntervalSec: number;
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

const NAV_ITEMS: readonly { id: SettingsTab; label: string; subtitle: string }[] = [
  { id: "look", label: "Look", subtitle: "Preset, typography, and line transitions." },
  { id: "effects", label: "Effects", subtitle: "Ink blobs, cutouts, Polaroids, and word styling." },
  { id: "source", label: "Source", subtitle: "Switch between live system audio and YouTube." },
  { id: "camera-timing", label: "Camera & Timing", subtitle: "Motion choreography and sync offset." },
  { id: "overlay", label: "Overlay", subtitle: "Always-on-top transparent desktop window." },
  { id: "system", label: "System", subtitle: "Performance, companion link, updates, and reset." },
];

const GRAIN_SVG =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)' opacity='0.055'/%3E%3C/svg%3E";

const STYLE_ID = "data-splat-settings-css";

function parseRgbLuma(color: string): number | null {
  const m = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!m) return null;
  const r = Number(m[1]) / 255;
  const g = Number(m[2]) / 255;
  const b = Number(m[3]) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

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
  padding: 6px 13px;
  border-radius: 10px;
  border: 1.5px solid rgba(241, 235, 224, 0.28);
  background: #171618;
  color: #f1ebe0;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  box-shadow: 3px 3px 0 rgba(0, 0, 0, 0.62);
  cursor: pointer;
  opacity: 0.64;
  transition: opacity 150ms ease, transform 80ms ease, border-color 140ms ease, box-shadow 80ms ease;
}
.sp-settings-trigger:hover {
  opacity: 1;
  border-color: rgba(241, 235, 224, 0.72);
}
.sp-settings-trigger:active {
  transform: translate(1px, 1px);
  box-shadow: 2px 2px 0 rgba(0, 0, 0, 0.62);
}

.sp-showcase-stop {
  position: fixed;
  top: calc(14px + env(safe-area-inset-top, 0px));
  right: calc(102px + env(safe-area-inset-right, 0px));
  z-index: 75;
  display: none;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 10px;
  border: 1.5px solid rgba(240, 206, 122, 0.55);
  background: #241f14;
  color: #f3d88a;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  box-shadow: 3px 3px 0 rgba(0, 0, 0, 0.62);
  cursor: pointer;
}
.sp-showcase-stop.is-visible {
  display: inline-flex;
}
.sp-showcase-stop:hover {
  border-color: #f3d88a;
  background: #2e2616;
}

/* Backdrop overlay */
.sp-settings-backdrop {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  box-sizing: border-box;
  background: rgba(8, 8, 10, 0.44);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  opacity: 0;
  pointer-events: none;
  transition: opacity 180ms ease;
}
.sp-settings-backdrop.is-open {
  opacity: 1;
  pointer-events: auto;
}
.sp-settings-backdrop.is-light {
  background: rgba(24, 21, 18, 0.28);
}

/* Tactile Two-Column Modal */
.sp-settings-modal {
  --sp-bg: #151416;
  --sp-rail: #100f11;
  --sp-card: rgba(241, 235, 224, 0.038);
  --sp-card-nested: rgba(241, 235, 224, 0.028);
  --sp-border: rgba(241, 235, 224, 0.14);
  --sp-border-strong: rgba(241, 235, 224, 0.26);
  --sp-fg: #f1ebe0;
  --sp-fg-muted: rgba(241, 235, 224, 0.58);
  --sp-fg-soft: rgba(241, 235, 224, 0.78);
  --sp-btn-bg: rgba(241, 235, 224, 0.055);
  --sp-btn-hover: rgba(241, 235, 224, 0.11);
  --sp-active-bg: #e7dfd0;
  --sp-active-fg: #181614;
  --sp-track: rgba(241, 235, 224, 0.18);
  --sp-thumb: #e7dfd0;
  --sp-shadow: 8px 10px 0 rgba(0, 0, 0, 0.56);
  --sp-warn-bg: #d9b86c;
  --sp-warn-fg: #1c1608;
  --sp-danger: #e28d86;
  --sp-danger-border: rgba(226, 141, 134, 0.34);
  --sp-danger-bg: rgba(226, 141, 134, 0.08);
  --sp-input-bg: rgba(0, 0, 0, 0.3);
  --sp-scrollbar: rgba(241, 235, 224, 0.18);
  --sp-scrollbar-hover: rgba(241, 235, 224, 0.32);

  position: relative;
  display: flex;
  flex-direction: row;
  width: min(820px, calc(100vw - 32px));
  max-height: min(80vh, 650px);
  height: min(560px, 80vh);
  border-radius: 14px;
  border: 1.5px solid var(--sp-border-strong);
  background-color: var(--sp-bg);
  background-image: url("${GRAIN_SVG}");
  box-shadow: var(--sp-shadow);
  color: var(--sp-fg);
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 13px;
  overflow: hidden;
  transform: translate3d(0, 10px, 0) scale(0.985);
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), background-color 220ms ease, color 220ms ease, border-color 220ms ease;
}
.sp-settings-backdrop.is-open .sp-settings-modal {
  transform: translate3d(0, 0, 0) scale(1);
}

.sp-settings-modal.is-light {
  --sp-bg: #f1ebe0;
  --sp-rail: #e7dfd1;
  --sp-card: rgba(24, 22, 20, 0.038);
  --sp-card-nested: rgba(24, 22, 20, 0.032);
  --sp-border: rgba(24, 22, 20, 0.14);
  --sp-border-strong: rgba(24, 22, 20, 0.28);
  --sp-fg: #181614;
  --sp-fg-muted: rgba(24, 22, 20, 0.56);
  --sp-fg-soft: rgba(24, 22, 20, 0.78);
  --sp-btn-bg: rgba(24, 22, 20, 0.055);
  --sp-btn-hover: rgba(24, 22, 20, 0.11);
  --sp-active-bg: #1e1b18;
  --sp-active-fg: #f1ebe0;
  --sp-track: rgba(24, 22, 20, 0.2);
  --sp-thumb: #1e1b18;
  --sp-shadow: 8px 10px 0 rgba(24, 20, 16, 0.24);
  --sp-warn-bg: #9f6f12;
  --sp-warn-fg: #f9f4e8;
  --sp-danger: #a43b33;
  --sp-danger-border: rgba(164, 59, 51, 0.32);
  --sp-danger-bg: rgba(164, 59, 51, 0.07);
  --sp-input-bg: rgba(255, 255, 255, 0.45);
  --sp-scrollbar: rgba(24, 22, 20, 0.2);
  --sp-scrollbar-hover: rgba(24, 22, 20, 0.34);
}

/* Left Navigation Rail */
.sp-rail {
  flex: 0 0 184px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 20px 14px 16px;
  border-right: 1px solid var(--sp-border);
  background-color: var(--sp-rail);
  background-image: url("${GRAIN_SVG}");
  box-sizing: border-box;
}
.sp-rail-top {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.sp-brand {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 0 8px;
}
.sp-title {
  font-family: "Caprasimo", Georgia, serif;
  font-size: 24px;
  font-weight: 400;
  letter-spacing: 0.01em;
  line-height: 1.05;
  color: var(--sp-fg);
}
.sp-subtitle {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--sp-fg-muted);
}

.sp-nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.sp-nav-btn {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 9px 11px;
  border-radius: 9px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--sp-fg-soft);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
}
.sp-nav-btn:hover {
  background: var(--sp-btn-bg);
  color: var(--sp-fg);
}
.sp-nav-btn.is-active {
  background: var(--sp-active-bg);
  color: var(--sp-active-fg);
  border-color: transparent;
}

.sp-rail-hints {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 8px 0;
  border-top: 1px solid var(--sp-border);
  font-size: 11px;
  color: var(--sp-fg-muted);
}
.sp-hint-pair {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

/* Right Content Pane */
.sp-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.sp-main-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 20px 26px 14px;
  border-bottom: 1px solid var(--sp-border);
}
.sp-pane-heading {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.sp-pane-title {
  font-family: "Caprasimo", Georgia, serif;
  font-size: 20px;
  font-weight: 400;
  line-height: 1.1;
  color: var(--sp-fg);
}
.sp-pane-desc {
  font-size: 12px;
  color: var(--sp-fg-muted);
}

.sp-close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid var(--sp-border);
  background: var(--sp-btn-bg);
  color: var(--sp-fg-soft);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
}
.sp-close-btn:hover {
  background: var(--sp-btn-hover);
  border-color: var(--sp-border-strong);
  color: var(--sp-fg);
}

.sp-scroll {
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  padding: 20px 26px 26px;
  scrollbar-width: thin;
  scrollbar-color: var(--sp-scrollbar) transparent;
}
.sp-scroll::-webkit-scrollbar {
  width: 6px;
}
.sp-scroll::-webkit-scrollbar-track {
  background: transparent;
}
.sp-scroll::-webkit-scrollbar-thumb {
  background: var(--sp-scrollbar);
  border-radius: 999px;
}
.sp-scroll::-webkit-scrollbar-thumb:hover {
  background: var(--sp-scrollbar-hover);
}

.sp-pane {
  display: none;
  flex-direction: column;
  gap: 14px;
}
.sp-pane.is-active {
  display: flex;
}

/* Cards & Grids */
.sp-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 15px 16px;
  border-radius: 11px;
  border: 1px solid var(--sp-border);
  background: var(--sp-card);
}
.sp-card-label {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--sp-fg-muted);
}
.sp-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 18px;
}
.sp-nested {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid var(--sp-border);
  background: var(--sp-card-nested);
  margin-top: 2px;
}
.sp-nested.is-collapsed {
  display: none;
}

/* Rows & Controls */
.sp-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  min-height: 30px;
}
.sp-row-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.sp-row-label {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  font-weight: 600;
  color: var(--sp-fg);
}
.sp-row-sub {
  font-size: 11.5px;
  color: var(--sp-fg-muted);
  line-height: 1.3;
}
.sp-divider {
  height: 1px;
  background: var(--sp-border);
  margin: 0;
}

.sp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--sp-border);
  background: var(--sp-btn-bg);
  color: var(--sp-fg-soft);
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 110ms ease, color 110ms ease, border-color 110ms ease, transform 60ms ease;
}
.sp-btn:hover:not(:disabled) {
  background: var(--sp-btn-hover);
  border-color: var(--sp-border-strong);
  color: var(--sp-fg);
}
.sp-btn:active:not(:disabled) {
  transform: translateY(1px);
}
.sp-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.sp-btn.is-active {
  background: var(--sp-active-bg);
  color: var(--sp-active-fg);
  border-color: var(--sp-active-bg);
}
.sp-btn.is-warn {
  background: var(--sp-warn-bg);
  color: var(--sp-warn-fg);
  border-color: var(--sp-warn-bg);
}
.sp-btn.is-crimson {
  background: var(--sp-danger-bg);
  color: var(--sp-danger);
  border-color: var(--sp-danger-border);
}
.sp-btn-danger {
  color: var(--sp-danger);
  border-color: var(--sp-danger-border);
  background: var(--sp-danger-bg);
}
.sp-btn-danger:hover:not(:disabled) {
  background: var(--sp-danger);
  color: #161010;
  border-color: var(--sp-danger);
}

.sp-toggle-btn {
  min-width: 64px;
  padding: 5px 11px;
  font-size: 11.5px;
  letter-spacing: 0.02em;
  flex-shrink: 0;
}

.sp-seg-2,
.sp-seg-3,
.sp-seg-4 {
  display: grid;
  gap: 5px;
}
.sp-seg-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.sp-seg-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.sp-seg-4 {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.sp-font-row {
  display: grid;
  grid-template-columns: 36px 1fr 36px;
  gap: 6px;
}
.sp-select,
.sp-input {
  width: 100%;
  box-sizing: border-box;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--sp-border);
  background: var(--sp-input-bg);
  color: var(--sp-fg);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  outline: none;
  transition: border-color 120ms ease;
}
.sp-select:focus,
.sp-input:focus {
  border-color: var(--sp-border-strong);
}

/* Sliders */
.sp-slider-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sp-slider-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  font-weight: 500;
  color: var(--sp-fg-soft);
}
.sp-mono-num {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: var(--sp-fg-muted);
}
.sp-range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 4px;
  border-radius: 999px;
  background: var(--sp-track);
  outline: none;
  cursor: pointer;
}
.sp-range:disabled {
  cursor: not-allowed;
}
.sp-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1.5px solid var(--sp-bg);
  background: var(--sp-thumb);
  cursor: pointer;
  transition: transform 90ms ease;
}
.sp-range::-webkit-slider-thumb:hover {
  transform: scale(1.12);
}
.sp-range::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1.5px solid var(--sp-bg);
  background: var(--sp-thumb);
  cursor: pointer;
}

.sp-kbd {
  display: inline-flex;
  align-items: center;
  padding: 2px 5px;
  border-radius: 5px;
  border: 1px solid var(--sp-border);
  background: var(--sp-btn-bg);
  color: var(--sp-fg-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.1;
}

.sp-offset-hero {
  font-family: "Caprasimo", Georgia, serif;
  font-size: 32px;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  color: var(--sp-fg);
}
.sp-caption {
  font-size: 11px;
  color: var(--sp-fg-muted);
}

.sp-queue-list {
  display: none;
  flex-direction: column;
  gap: 4px;
  max-height: 160px;
  overflow-y: auto;
  padding-right: 4px;
  scrollbar-width: thin;
  scrollbar-color: var(--sp-scrollbar) transparent;
}

.sp-settings-modal button:focus-visible,
.sp-settings-modal select:focus-visible,
.sp-settings-modal input:focus-visible {
  outline: 2px solid var(--sp-fg);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .sp-settings-backdrop {
    padding: 10px;
  }
  .sp-settings-modal {
    flex-direction: column;
    width: calc(100vw - 20px);
    height: min(88dvh, 700px);
    max-height: 88dvh;
  }
  .sp-rail {
    flex: 0 0 auto;
    padding: 12px 12px 10px;
    border-right: none;
    border-bottom: 1px solid var(--sp-border);
  }
  .sp-rail-top {
    gap: 10px;
  }
  .sp-brand {
    flex-direction: row;
    align-items: baseline;
    gap: 8px;
  }
  .sp-title {
    font-size: 20px;
  }
  .sp-nav {
    flex-direction: row;
    overflow-x: auto;
    gap: 4px;
  }
  .sp-nav-btn {
    width: auto;
    white-space: nowrap;
    padding: 6px 10px;
    font-size: 12px;
  }
  .sp-rail-hints {
    display: none;
  }
  .sp-main-header {
    padding: 14px 16px 10px;
  }
  .sp-scroll {
    padding: 14px 16px 20px;
  }
  .sp-grid-2 {
    grid-template-columns: 1fr;
  }
}
`;
  document.head.appendChild(style);
}

export function createSettingsSidebar(
  root: HTMLElement,
  cb: SettingsSidebarCallbacks
): SettingsSidebar {
  injectSettingsStyles();

  let open = false;
  let cachedKey = "";
  let offsetScope: OffsetScope = "track";
  let isDraggingOffset = false;
  let lastRenderedOffset = Number.NaN;
  let lastIsLight = false;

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

  // Backdrop + Centered Two-Column Modal
  const backdrop = document.createElement("div");
  backdrop.className = "sp-settings-backdrop";
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) {
      setOpen(false);
    }
  });

  const modal = document.createElement("aside");
  modal.className = "sp-settings-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Settings");
  modal.addEventListener("click", (e) => e.stopPropagation());

  const syncPolarity = () => {
    if (typeof document === "undefined") return;
    const luma = parseRgbLuma(window.getComputedStyle(document.body).backgroundColor);
    const isLight = luma !== null && luma > 0.52;
    if (isLight !== lastIsLight) {
      lastIsLight = isLight;
      modal.classList.toggle("is-light", isLight);
      backdrop.classList.toggle("is-light", isLight);
    }
  };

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

  const makeCard = (heading?: string): HTMLDivElement => {
    const c = document.createElement("div");
    c.className = "sp-card";
    if (heading) {
      const h = document.createElement("div");
      h.className = "sp-card-label";
      h.textContent = heading;
      c.appendChild(h);
    }
    return c;
  };

  const makeDivider = (): HTMLDivElement => {
    const d = document.createElement("div");
    d.className = "sp-divider";
    return d;
  };

  const makeToggleRow = (
    label: string,
    onClick: () => void,
    subtitle: string,
    extraBadge?: HTMLElement
  ) => {
    const row = document.createElement("div");
    row.className = "sp-row";
    const info = document.createElement("div");
    info.className = "sp-row-info";
    const lbl = document.createElement("span");
    lbl.className = "sp-row-label";
    lbl.textContent = label;
    if (extraBadge) lbl.appendChild(extraBadge);
    const sub = document.createElement("span");
    sub.className = "sp-row-sub";
    sub.textContent = subtitle;
    info.append(lbl, sub);
    const btn = makeBtn("OFF", onClick, "sp-btn sp-toggle-btn");
    row.append(info, btn);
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
      btn.classList.add(
        variant === "warn" ? "is-warn" : variant === "crimson" ? "is-crimson" : "is-active"
      );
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

  // ==================== LEFT RAIL ====================
  const rail = document.createElement("nav");
  rail.className = "sp-rail";
  rail.setAttribute("aria-label", "Settings categories");

  const railTop = document.createElement("div");
  railTop.className = "sp-rail-top";

  const brand = document.createElement("div");
  brand.className = "sp-brand";
  const titleEl = document.createElement("span");
  titleEl.className = "sp-title";
  titleEl.textContent = "Settings";
  const subEl = document.createElement("span");
  subEl.className = "sp-subtitle";
  subEl.textContent = "Splat";
  brand.append(titleEl, subEl);

  const navList = document.createElement("div");
  navList.className = "sp-nav";
  const navBtns = new Map<SettingsTab, HTMLButtonElement>();
  const panes = new Map<SettingsTab, HTMLDivElement>();

  // ==================== RIGHT PANE ====================
  const main = document.createElement("div");
  main.className = "sp-main";

  const mainHeader = document.createElement("div");
  mainHeader.className = "sp-main-header";
  const paneHeading = document.createElement("div");
  paneHeading.className = "sp-pane-heading";
  const paneTitle = document.createElement("div");
  paneTitle.className = "sp-pane-title";
  const paneDesc = document.createElement("div");
  paneDesc.className = "sp-pane-desc";
  paneHeading.append(paneTitle, paneDesc);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "sp-close-btn";
  closeBtn.textContent = "×";
  closeBtn.title = "Close (S or Esc)";
  closeBtn.setAttribute("aria-label", "Close settings");
  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    closeBtn.blur();
    setOpen(false);
  });
  mainHeader.append(paneHeading, closeBtn);

  const scrollArea = document.createElement("div");
  scrollArea.className = "sp-scroll";

  const setActiveTab = (next: SettingsTab) => {
    navBtns.forEach((btn, id) => btn.classList.toggle("is-active", id === next));
    panes.forEach((pane, id) => pane.classList.toggle("is-active", id === next));
    const meta = NAV_ITEMS.find((n) => n.id === next);
    if (meta) {
      paneTitle.textContent = meta.label;
      paneDesc.textContent = meta.subtitle;
    }
    scrollArea.scrollTop = 0;
  };

  for (const item of NAV_ITEMS) {
    const b = makeBtn(item.label, () => setActiveTab(item.id), "sp-nav-btn");
    navBtns.set(item.id, b);
    navList.appendChild(b);

    const pane = document.createElement("div");
    pane.className = "sp-pane";
    panes.set(item.id, pane);
  }

  const railHints = document.createElement("div");
  railHints.className = "sp-rail-hints";
  const hintToggle = document.createElement("span");
  hintToggle.className = "sp-hint-pair";
  hintToggle.append(makeKbd("S"), document.createTextNode("Toggle"));
  const hintClose = document.createElement("span");
  hintClose.className = "sp-hint-pair";
  hintClose.append(makeKbd("Esc"), document.createTextNode("Close"));
  railHints.append(hintToggle, hintClose);

  railTop.append(brand, navList);
  rail.append(railTop, railHints);

  // ==================== PANE 1: LOOK ====================
  const lookPane = panes.get("look")!;

  const presetCard = makeCard("Style Preset");
  const presetRow = document.createElement("div");
  presetRow.className = "sp-seg-4";
  const presetBtns = new Map<PresetMode, HTMLButtonElement>();
  for (const opt of PRESET_OPTIONS) {
    const b = makeBtn(opt.label, () => cb.onSelectPresetMode(opt.id));
    b.title = opt.tip;
    presetBtns.set(opt.id, b);
    presetRow.appendChild(b);
  }
  presetCard.appendChild(presetRow);

  const fontCard = makeCard("Display Font");
  const fontRow = document.createElement("div");
  fontRow.className = "sp-font-row";
  const fontPrev = makeBtn("‹", () => cb.onCycleFont(-1), "sp-btn");
  fontPrev.style.fontSize = "16px";
  fontPrev.style.padding = "0";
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
  fontNext.style.fontSize = "16px";
  fontNext.style.padding = "0";
  fontNext.title = "Next font (F)";
  fontRow.append(fontPrev, fontSelect, fontNext);
  fontCard.appendChild(fontRow);

  const transCard = makeCard("Line Transition");
  const transRow = document.createElement("div");
  transRow.className = "sp-seg-3";
  const transBtns = new Map<TransitionMode, HTMLButtonElement>();
  for (const opt of TRANSITION_OPTIONS) {
    const b = makeBtn(opt.label, () => cb.onSelectTransitionMode(opt.id));
    b.title = opt.tip;
    transBtns.set(opt.id, b);
    transRow.appendChild(b);
  }
  transCard.appendChild(transRow);

  lookPane.append(presetCard, fontCard, transCard);

  // ==================== PANE 2: EFFECTS ====================
  const effectsPane = panes.get("effects")!;

  const inkCard = makeCard();
  const inkRow = makeToggleRow(
    "Ink Blob",
    cb.onToggleInk,
    "Audio-reactive liquid ink shape behind lyrics."
  );
  const inkNested = document.createElement("div");
  inkNested.className = "sp-nested";
  const inkGrid = document.createElement("div");
  inkGrid.className = "sp-grid-2";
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
  inkGrid.append(blobSizeCtrl.wrap, audioSensCtrl.wrap);
  inkNested.appendChild(inkGrid);
  inkCard.append(inkRow.row, inkNested);

  const polaroidsCard = makeCard();
  const polaroidsRow = makeToggleRow(
    "Falling Polaroids",
    cb.onTogglePolaroids,
    "Instant-film prints drifting behind and across lyrics."
  );
  const polaroidsNested = document.createElement("div");
  polaroidsNested.className = "sp-nested";
  const polaroidSourceRow = makeToggleRow(
    "Polaroid Source",
    cb.onTogglePolaroidSource,
    "Album Art (cover crops & B&W artist photo) or Music Video frames."
  );
  const polaroidIntervalCtrl = makeSlider(
    "Polaroid Frequency",
    5,
    30,
    1,
    DEFAULT_SETTINGS.polaroidIntervalSec,
    (v) => `Every ${Math.round(v)}s`,
    "Average interval between falling Polaroids (5–30 seconds).",
    cb.onChangePolaroidInterval
  );
  polaroidsNested.append(polaroidSourceRow.row, makeDivider(), polaroidIntervalCtrl.wrap);
  polaroidsCard.append(polaroidsRow.row, polaroidsNested);

  const detailsCard = makeCard("Typography & Extras");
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
  const nsfwRow = makeToggleRow(
    "NSFW Mode",
    cb.onToggleNsfw,
    "OFF censors explicit words with a cardstock sticker."
  );
  const spokenRow = document.createElement("div");
  spokenRow.className = "sp-row";
  const spokenInfo = document.createElement("div");
  spokenInfo.className = "sp-row-info";
  const spokenLbl = document.createElement("span");
  spokenLbl.className = "sp-row-label";
  spokenLbl.textContent = "Spoken Word";
  const spokenSub = document.createElement("span");
  spokenSub.className = "sp-row-sub";
  spokenSub.textContent = "Group 2–3 sentences per slide for podcasts and transcripts.";
  spokenInfo.append(spokenLbl, spokenSub);
  const spokenSeg = document.createElement("div");
  spokenSeg.className = "sp-seg-3";
  spokenSeg.style.minWidth = "172px";
  const spokenBtns = new Map<SpokenWordMode, HTMLButtonElement>();
  for (const [id, label] of [
    ["auto", "Auto"],
    ["on", "ON"],
    ["off", "OFF"],
  ] as const) {
    const b = makeBtn(label, () => cb.onSelectSpokenWordMode(id));
    b.style.padding = "5px 8px";
    b.style.fontSize = "11.5px";
    spokenBtns.set(id, b);
    spokenSeg.appendChild(b);
  }
  spokenRow.append(spokenInfo, spokenSeg);

  detailsCard.append(
    iconsRow.row,
    makeDivider(),
    maxEffectsCtrl.wrap,
    makeDivider(),
    nsfwRow.row,
    makeDivider(),
    spokenRow
  );

  effectsPane.append(inkCard, polaroidsCard, detailsCard);

  // ==================== PANE 3: SOURCE ====================
  const sourcePane = panes.get("source")!;
  const formatClock = (ms: number): string => {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const modeCard = makeCard("Audio Source");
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
  modeCard.appendChild(modeSeg);

  const ytCard = makeCard("YouTube / YT Music");
  const ytInputRow = document.createElement("div");
  ytInputRow.style.display = "flex";
  ytInputRow.style.gap = "8px";
  const ytUrlInput = document.createElement("input");
  ytUrlInput.type = "text";
  ytUrlInput.className = "sp-input";
  ytUrlInput.placeholder = "Paste YouTube or YT Music URL...";
  const ytLoadBtn = makeBtn("Load", () => {
    const val = ytUrlInput.value.trim();
    if (val) cb.onLoadYoutubeUrl(val);
  });
  ytLoadBtn.style.minWidth = "72px";
  ytUrlInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const val = ytUrlInput.value.trim();
      if (val) cb.onLoadYoutubeUrl(val);
    }
  });
  ytInputRow.append(ytUrlInput, ytLoadBtn);

  const ytStatusEl = document.createElement("div");
  ytStatusEl.className = "sp-caption";
  ytStatusEl.textContent = "Paste any YouTube video or YT Music album URL.";

  const ytNowPlaying = document.createElement("div");
  ytNowPlaying.style.display = "none";
  ytNowPlaying.style.flexDirection = "column";
  ytNowPlaying.style.gap = "2px";
  ytNowPlaying.style.padding = "10px 12px";
  ytNowPlaying.style.borderRadius = "8px";
  ytNowPlaying.style.background = "var(--sp-card-nested)";
  ytNowPlaying.style.border = "1px solid var(--sp-border)";
  const ytTrackTitle = document.createElement("div");
  ytTrackTitle.style.fontSize = "13px";
  ytTrackTitle.style.fontWeight = "600";
  ytTrackTitle.style.whiteSpace = "nowrap";
  ytTrackTitle.style.overflow = "hidden";
  ytTrackTitle.style.textOverflow = "ellipsis";
  const ytTrackSub = document.createElement("div");
  ytTrackSub.className = "sp-caption";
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
  ytControls.append(ytPrevBtn, ytPlayBtn, ytNextBtn);

  const ytSeekWrap = document.createElement("div");
  ytSeekWrap.style.display = "none";
  ytSeekWrap.style.flexDirection = "column";
  ytSeekWrap.style.gap = "5px";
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
  const ytCurTime = document.createElement("span");
  ytCurTime.className = "sp-mono-num";
  ytCurTime.textContent = "0:00";
  const ytDurTime = document.createElement("span");
  ytDurTime.className = "sp-mono-num";
  ytDurTime.textContent = "0:00";
  ytTimeRow.append(ytCurTime, ytDurTime);
  ytSeekSlider.addEventListener("pointerdown", () => {
    isSeekingYt = true;
  });
  ytSeekSlider.addEventListener("pointerup", () => {
    isSeekingYt = false;
    cb.onYtSeek(Number.parseInt(ytSeekSlider.value, 10) || 0);
  });
  ytSeekSlider.addEventListener("pointercancel", () => {
    isSeekingYt = false;
  });
  ytSeekSlider.addEventListener("input", () => {
    ytCurTime.textContent = formatClock(Number.parseInt(ytSeekSlider.value, 10) || 0);
  });
  ytSeekWrap.append(ytSeekSlider, ytTimeRow);

  const ytQueueList = document.createElement("div");
  ytQueueList.className = "sp-queue-list";
  let lastQueueSig = "";

  ytCard.append(ytInputRow, ytStatusEl, ytNowPlaying, ytControls, ytSeekWrap, ytQueueList);
  sourcePane.append(modeCard, ytCard);

  // ==================== PANE 4: CAMERA & TIMING ====================
  const cameraTimingPane = panes.get("camera-timing")!;

  const cameraCard = makeCard("Camera");
  const zoomRow = makeToggleRow(
    "Word Zoom",
    cb.onToggleZoom,
    "Gentle emphasis zoom toward key lyric words."
  );
  const cameraNested = document.createElement("div");
  cameraNested.className = "sp-nested";
  const cameraStepRow = makeToggleRow(
    "Camera Motion",
    cb.onToggleCameraOnThrees,
    "Smooth 60fps or 8fps stop-motion camera cadence (On 3s)."
  );
  const cameraGrid = document.createElement("div");
  cameraGrid.className = "sp-grid-2";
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
  cameraGrid.append(
    zoomDepthCtrl.wrap,
    tiltStrengthCtrl.wrap,
    followXCtrl.wrap,
    followYCtrl.wrap
  );
  cameraNested.append(cameraStepRow.row, makeDivider(), cameraGrid);
  cameraCard.append(zoomRow.row, cameraNested);

  const timingCard = makeCard("Sync Timing");
  const scopeRow = document.createElement("div");
  scopeRow.className = "sp-row";
  const scopeSeg = document.createElement("div");
  scopeSeg.className = "sp-seg-2";
  scopeSeg.style.minWidth = "168px";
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
  scopeTrackBtn.title = "Apply timing offset to the current track only.";
  scopeGlobalBtn.title = "Apply timing offset globally to all tracks.";
  scopeTrackBtn.classList.add("is-active");
  scopeSeg.append(scopeTrackBtn, scopeGlobalBtn);

  const DEFAULT_OFFSET_MS = 0;
  const resetOffsetBtn = makeBtn("Reset 0ms", () => {
    offsetHero.textContent = `${DEFAULT_OFFSET_MS >= 0 ? "+" : ""}${DEFAULT_OFFSET_MS}ms`;
    offsetSlider.value = String(DEFAULT_OFFSET_MS);
    lastRenderedOffset = DEFAULT_OFFSET_MS;
    cb.onSetOffsetAbsolute(offsetScope, DEFAULT_OFFSET_MS);
  });
  resetOffsetBtn.title = "Reset offset to default (0ms).";
  scopeRow.append(scopeSeg, resetOffsetBtn);

  const heroRow = document.createElement("div");
  heroRow.className = "sp-row";
  const offsetHero = document.createElement("div");
  offsetHero.className = "sp-offset-hero";
  offsetHero.textContent = "+0ms";
  const offsetMetaRight = document.createElement("div");
  offsetMetaRight.style.display = "inline-flex";
  offsetMetaRight.style.alignItems = "center";
  offsetMetaRight.style.gap = "8px";
  const offsetModeLabel = document.createElement("span");
  offsetModeLabel.className = "sp-caption";
  offsetModeLabel.textContent = "Global default";
  const clearTrackOffsetBtn = makeBtn("Clear override", () => {
    cb.onClearTrackOffset();
  });
  clearTrackOffsetBtn.style.padding = "4px 9px";
  clearTrackOffsetBtn.style.fontSize = "11px";
  clearTrackOffsetBtn.style.display = "none";
  clearTrackOffsetBtn.title = "Clear saved offset for this track and fall back to Global default.";
  offsetMetaRight.append(offsetModeLabel, clearTrackOffsetBtn);
  heroRow.append(offsetHero, offsetMetaRight);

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
    const b = makeBtn(delta > 0 ? `+${delta}ms` : `${delta}ms`, () => {
      cb.onNudgeOffset(offsetScope, delta);
    });
    b.classList.add("sp-mono-num");
    nudgeRow.appendChild(b);
  }

  const caption = document.createElement("div");
  caption.className = "sp-caption";
  caption.textContent = "Early: −  ·  Late: +";

  timingCard.append(scopeRow, makeDivider(), heroRow, offsetSlider, nudgeRow, caption);
  cameraTimingPane.append(cameraCard, timingCard);

  // ==================== PANE 5: OVERLAY ====================
  const overlayPane = panes.get("overlay")!;

  const overlayCard = makeCard("Desktop Overlay");
  const overlayHeroRow = makeToggleRow(
    "Overlay Mode",
    cb.onToggleOverlay,
    "Open or close the transparent always-on-top desktop overlay."
  );
  const overlayBtn = overlayHeroRow.btn;

  const dragRow = makeToggleRow(
    "Overlay Drag",
    cb.onToggleOverlayLock,
    "Unlock to drag or resize edges · Lock for click-through.",
    makeKbd("Ctrl+Shift+M")
  );
  dragRow.btn.style.minWidth = "74px";

  const snapRow = document.createElement("div");
  snapRow.className = "sp-row";
  const snapInfo = document.createElement("div");
  snapInfo.className = "sp-row-info";
  const snapLbl = document.createElement("span");
  snapLbl.className = "sp-row-label";
  snapLbl.textContent = "Position Snap";
  const snapSub = document.createElement("span");
  snapSub.className = "sp-row-sub";
  snapSub.textContent = "Snap overlay window to a screen third.";
  snapInfo.append(snapLbl, snapSub);
  const snapGroup = document.createElement("div");
  snapGroup.className = "sp-seg-3";
  snapGroup.style.minWidth = "172px";
  const snapTop = makeBtn("Top", () => cb.onSnapOverlay("top"));
  const snapMid = makeBtn("Mid", () => cb.onSnapOverlay("mid"));
  const snapBot = makeBtn("Bot", () => cb.onSnapOverlay("bot"));
  snapGroup.append(snapTop, snapMid, snapBot);
  snapRow.append(snapInfo, snapGroup);

  const startOverlayRow = makeToggleRow(
    "Start in Overlay",
    cb.onToggleStartInOverlay,
    "Automatically open Overlay Mode when Splat launches."
  );

  overlayCard.append(
    overlayHeroRow.row,
    makeDivider(),
    dragRow.row,
    makeDivider(),
    snapRow,
    makeDivider(),
    startOverlayRow.row
  );

  const overlayLookCard = makeCard("Appearance");
  const textBackingRow = makeToggleRow(
    "Text Backing",
    cb.onToggleOverlayTextBacking,
    "Feathered scrim, soft halo, and subtle outline behind overlay lyrics."
  );
  const overlayGrid = document.createElement("div");
  overlayGrid.className = "sp-grid-2";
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
  overlayGrid.append(textScaleCtrl.wrap, inkOpCtrl.wrap);
  overlayLookCard.append(textBackingRow.row, makeDivider(), overlayGrid);

  overlayPane.append(overlayCard, overlayLookCard);

  // ==================== PANE 6: SYSTEM ====================
  const systemPane = panes.get("system")!;

  const perfCard = makeCard("Performance & Companion");
  const fpsRow = makeToggleRow(
    "Frame Rate",
    cb.onToggleHighRefreshFps,
    "60 FPS lowers GPU usage; 120 FPS targets high-refresh displays."
  );

  const phoneRow = document.createElement("div");
  phoneRow.className = "sp-row";
  phoneRow.style.display = "none";
  const phoneInfo = document.createElement("div");
  phoneInfo.className = "sp-row-info";
  const phoneLabel = document.createElement("span");
  phoneLabel.className = "sp-row-label";
  phoneLabel.textContent = "Phone Companion";
  const phoneUrlEl = document.createElement("span");
  phoneUrlEl.className = "sp-mono-num";
  phoneInfo.append(phoneLabel, phoneUrlEl);
  let currentCompanionUrl = "";
  const phoneCopyBtn = makeBtn("Copy IP", () => {
    if (!currentCompanionUrl) return;
    void navigator.clipboard?.writeText(currentCompanionUrl).then(() => {
      phoneCopyBtn.textContent = "Copied";
      window.setTimeout(() => {
        phoneCopyBtn.textContent = "Copy IP";
      }, 1200);
    });
  });
  phoneRow.append(phoneInfo, phoneCopyBtn);

  const phoneDivider = makeDivider();
  phoneDivider.style.display = "none";

  perfCard.append(fpsRow.row, phoneDivider, phoneRow);

  const toolsCard = makeCard("Tools & Updates");
  const showcaseRow = document.createElement("div");
  showcaseRow.className = "sp-row";
  const showcaseInfo = document.createElement("div");
  showcaseInfo.className = "sp-row-info";
  const showcaseLbl = document.createElement("span");
  showcaseLbl.className = "sp-row-label";
  showcaseLbl.textContent = "Effects Showcase";
  const showcaseSub = document.createElement("span");
  showcaseSub.className = "sp-row-sub";
  showcaseSub.textContent = "Preview all semantic word effects without playing a track.";
  showcaseInfo.append(showcaseLbl, showcaseSub);
  const showcaseBtn = makeBtn("Play Showcase", cb.onToggleShowcase);
  showcaseRow.append(showcaseInfo, showcaseBtn);

  const updateRow = document.createElement("div");
  updateRow.className = "sp-row";
  const updateInfo = document.createElement("div");
  updateInfo.className = "sp-row-info";
  const updateLabel = document.createElement("span");
  updateLabel.className = "sp-row-label";
  updateLabel.textContent = "Updates";
  const updateSub = document.createElement("span");
  updateSub.className = "sp-row-sub";
  updateSub.textContent = "Check GitHub Releases for a newer version of Splat.";
  updateInfo.append(updateLabel, updateSub);
  const updateBtn = makeBtn("Check for Updates", cb.onCheckOrInstallUpdate);
  updateRow.append(updateInfo, updateBtn);

  toolsCard.append(showcaseRow, makeDivider(), updateRow);

  const dangerCard = makeCard("Reset");
  const resetRow = document.createElement("div");
  resetRow.className = "sp-row";
  const resetInfo = document.createElement("div");
  resetInfo.className = "sp-row-info";
  const resetLbl = document.createElement("span");
  resetLbl.className = "sp-row-label";
  resetLbl.textContent = "Reset All Settings";
  const resetSub = document.createElement("span");
  resetSub.className = "sp-row-sub";
  resetSub.textContent = "Restore Splat's default appearance, effects, and sync offsets.";
  resetInfo.append(resetLbl, resetSub);
  const resetAllBtn = makeBtn("Reset Defaults", cb.onResetAllSettings, "sp-btn sp-btn-danger");
  resetRow.append(resetInfo, resetAllBtn);
  dangerCard.appendChild(resetRow);

  systemPane.append(perfCard, toolsCard, dangerCard);

  scrollArea.append(lookPane, effectsPane, sourcePane, cameraTimingPane, overlayPane, systemPane);
  main.append(mainHeader, scrollArea);
  modal.append(rail, main);
  backdrop.appendChild(modal);
  root.append(backdrop, triggerBtn, stopShowcaseBtn);

  setActiveTab("look");

  let lastShowcaseActive = false;

  const syncShowcaseStopPill = () => {
    stopShowcaseBtn.classList.toggle("is-visible", lastShowcaseActive && !open);
  };

  const setOpen = (next: boolean) => {
    open = next;
    triggerBtn.setAttribute("aria-expanded", String(open));
    triggerBtn.style.display = open ? "none" : "inline-flex";
    backdrop.classList.toggle("is-open", open);
    if (open) {
      syncPolarity();
    }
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
    setStatusNote(_note: string): void {
      // Intentionally kept as a no-op; debug status footer removed in modal redesign.
    },
    setUpdateStatus(text: string, hasUpdate = false, busy = false): void {
      updateBtn.textContent = text;
      updateBtn.disabled = busy;
      updateBtn.classList.toggle("is-active", hasUpdate);
      triggerBtn.style.boxShadow = hasUpdate
        ? "0 0 0 1.5px rgba(240, 206, 122, 0.9)"
        : "";
    },
    setCompanionUrl(url: string | null): void {
      currentCompanionUrl = url ?? "";
      if (url) {
        phoneUrlEl.textContent = url.replace(/^https?:\/\//, "");
        phoneRow.style.display = "flex";
        phoneDivider.style.display = "block";
      } else {
        phoneRow.style.display = "none";
        phoneDivider.style.display = "none";
      }
    },
    setYoutubeState(ys: YoutubeSidebarState): void {
      modeBtns.forEach((btn, id) => {
        btn.classList.toggle("is-active", id === ys.mode);
      });
      ytLoadBtn.disabled = ys.loading;
      ytLoadBtn.textContent = ys.loading ? "Loading..." : "Load";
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
        const posLabel =
          ys.tracks.length > 1 ? ` · ${ys.activeIndex + 1}/${ys.tracks.length}` : "";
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
            item.style.padding = "6px 9px";
            item.style.fontSize = "11.5px";
            item.style.textAlign = "left";
            const nameSpan = document.createElement("span");
            nameSpan.style.overflow = "hidden";
            nameSpan.style.textOverflow = "ellipsis";
            nameSpan.style.whiteSpace = "nowrap";
            nameSpan.textContent = `${i + 1}. ${track.title}`;
            const durSpan = document.createElement("span");
            durSpan.className = "sp-mono-num";
            durSpan.style.flexShrink = "0";
            durSpan.style.marginLeft = "8px";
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
      if (open) {
        syncPolarity();
      }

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
        s.polaroidsEnabled ? 1 : 0,
        s.polaroidSource,
        s.polaroidIntervalSec,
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

      // Look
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

      // Effects
      setToggleVisual(inkRow.btn, s.inkEnabled, s.inkEnabled ? "ON" : "OFF");
      inkNested.classList.toggle("is-collapsed", !s.inkEnabled);
      if (document.activeElement !== blobSizeCtrl.slider) {
        blobSizeCtrl.slider.value = s.blobSize.toFixed(2);
        blobSizeCtrl.val.textContent = blobSizeCtrl.fmt(s.blobSize);
      }
      if (document.activeElement !== audioSensCtrl.slider) {
        audioSensCtrl.slider.value = s.audioSensitivity.toFixed(2);
        audioSensCtrl.val.textContent = audioSensCtrl.fmt(s.audioSensitivity);
      }

      setToggleVisual(polaroidsRow.btn, s.polaroidsEnabled, s.polaroidsEnabled ? "ON" : "OFF");
      polaroidsNested.classList.toggle("is-collapsed", !s.polaroidsEnabled);
      setToggleVisual(
        polaroidSourceRow.btn,
        s.polaroidSource === "album",
        s.polaroidSource === "album" ? "Album Art" : "Music Video"
      );
      if (document.activeElement !== polaroidIntervalCtrl.slider) {
        const clampedInt = Math.max(5, Math.min(30, Math.round(s.polaroidIntervalSec)));
        polaroidIntervalCtrl.slider.value = String(clampedInt);
        polaroidIntervalCtrl.val.textContent = polaroidIntervalCtrl.fmt(clampedInt);
      }

      setToggleVisual(iconsRow.btn, s.iconsEnabled, s.iconsEnabled ? "ON" : "OFF");
      if (document.activeElement !== maxEffectsCtrl.slider) {
        const clampedMax = Math.max(0, Math.min(3, Math.round(s.maxEffectsPerLine)));
        maxEffectsCtrl.slider.value = String(clampedMax);
        maxEffectsCtrl.val.textContent = MAX_EFFECT_LABELS[clampedMax] ?? String(clampedMax);
      }
      setToggleVisual(nsfwRow.btn, s.nsfwEnabled, s.nsfwEnabled ? "ON" : "OFF", "crimson");
      spokenBtns.forEach((btn, id) => {
        btn.classList.toggle("is-active", id === s.spokenWordMode);
      });

      // Camera & Timing
      setToggleVisual(zoomRow.btn, s.zoomEnabled, s.zoomEnabled ? "ON" : "OFF");
      cameraNested.classList.toggle("is-collapsed", !s.zoomEnabled);
      setToggleVisual(cameraStepRow.btn, s.cameraOnThrees, s.cameraOnThrees ? "On 3s" : "Normal");
      if (document.activeElement !== zoomDepthCtrl.slider) {
        zoomDepthCtrl.slider.value = s.cameraZoomDepth.toFixed(2);
        zoomDepthCtrl.val.textContent = zoomDepthCtrl.fmt(s.cameraZoomDepth);
      }
      if (document.activeElement !== tiltStrengthCtrl.slider) {
        tiltStrengthCtrl.slider.value = s.cameraTiltStrength.toFixed(2);
        tiltStrengthCtrl.val.textContent = tiltStrengthCtrl.fmt(s.cameraTiltStrength);
      }
      if (document.activeElement !== followXCtrl.slider) {
        followXCtrl.slider.value = s.cameraFollowX.toFixed(2);
        followXCtrl.val.textContent = followXCtrl.fmt(s.cameraFollowX);
      }
      if (document.activeElement !== followYCtrl.slider) {
        followYCtrl.slider.value = s.cameraFollowY.toFixed(2);
        followYCtrl.val.textContent = followYCtrl.fmt(s.cameraFollowY);
      }

      // Overlay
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
      if (document.activeElement !== textScaleCtrl.slider) {
        textScaleCtrl.slider.value = s.overlayScale.toFixed(2);
        textScaleCtrl.val.textContent = textScaleCtrl.fmt(s.overlayScale);
      }
      if (document.activeElement !== inkOpCtrl.slider) {
        inkOpCtrl.slider.value = s.overlayInkOpacity.toFixed(2);
        inkOpCtrl.val.textContent = inkOpCtrl.fmt(s.overlayInkOpacity);
      }

      // System
      setToggleVisual(fpsRow.btn, s.highRefreshFps, s.highRefreshFps ? "120 FPS" : "60 FPS");
      lastShowcaseActive = s.showcaseActive;
      setToggleVisual(
        showcaseBtn,
        s.showcaseActive,
        s.showcaseActive ? "Stop Showcase" : "Play Showcase",
        "warn"
      );
      syncShowcaseStopPill();
    },
  };
}
