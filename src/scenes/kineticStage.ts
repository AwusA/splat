import { DEFAULT_SETTINGS } from "../config/defaultSettings";
import {
  matchColorWord,
  resolveColorWordTint,
  type ColorWordSpec,
} from "../engine/colorWords";
import {
  detectLineDrift,
  type DriftDirection,
} from "../engine/directionWords";
import { matchBestWordInLayout, type IconWordMatch } from "../engine/iconMatcher";
import { MoodEngine, type MoodSnapshot } from "../engine/moodEngine";
import {
  drawGraphiteUnderline,
  findMotifSpanOnRow,
  MotifTracker,
  type MotifSpan,
} from "../engine/motifTracker";
import {
  buildTornBarPolygon,
  isNsfwWord,
  nsfwSeed,
  tornBarPadX,
} from "../engine/nsfwWords";
import { getCardstockPattern, isDarkHex, PaperIconSystem } from "../engine/paperIcons";
import { scoreWordSentiment } from "../engine/sentiment";
import { isFunctionWord, remapEstimatedLineProgress } from "../engine/syllableTiming";
import {
  advanceWordEffect,
  blendHex,
  buildDeckledTearPoints,
  drawWordEffectCrumbs,
  matchLineWordEffects,
  stepOnThrees,
  type WordEffectState,
} from "../engine/wordEffects";
import {
  buildPackFontSpec,
  detectLanguagePack,
  ensureLanguageFontsLoaded,
  isConnectedScript,
  segmentLine,
  type LanguagePack,
  type LanguageScript,
} from "../engine/languages";
import {
  getSavedDisplayFont,
  loadDisplayFont,
  nextDisplayFont,
  saveDisplayFont,
  selectDisplayFont,
  type DisplayFont,
  type DisplayFontId,
} from "../styles/fonts";
import {
  mapEnergyPresetToId,
  nextPreset,
  PRESETS,
  type LayoutMove,
  type PresetId,
  type PresetMode,
} from "../styles/presets";
import {
  hexToOklab,
  hexToRgba,
  lerpOklab,
  oklabToHex,
  pickInkForBg,
  resolveTheme,
  scaleHexSaturation,
  type OklabColor,
  type ResolvedTheme,
} from "../styles/theme";
import type { AudioBands, SyncFrame, ThemeProfile } from "../types/contracts";
import {
  ART_ABSORB_TOTAL_SEC,
  ART_INTRO_MAX_TRACK_MS,
  computeBlobAbsorbState,
  createArtAbsorb,
} from "./artAbsorb";
import {
  TITLE_ABSORB_DELAY_SEC,
  TITLE_ABSORB_TOTAL_SEC,
  computeTitleAbsorbSwell,
  createTitleAbsorb,
} from "./titleAbsorb";
import { createBlobMelt } from "./blobMelt";
import { createDropBacklight, createDropDetector } from "./dropBacklight";
import { createInkBlob } from "./inkBlob";
import { createPolaroidFall, type PolaroidSource } from "./polaroidFall";
import { createWordBurn } from "./wordBurn";
import { createWordMaterials } from "./wordMaterials";

export type GapStage = "active" | "hold" | "exit" | "interlude";
export type IconSpawnStatus = "none" | "waiting" | "spawned" | "cooldown";
export type TransitionMode = "blob-melt" | "fade" | "wipe";
export type SpokenWordMode = "auto" | "on" | "off";

export interface KineticStageInfo {
  presetId: PresetId;
  presetMode: PresetMode;
  presetLabel: string;
  move: LayoutMove;
  fontLabel: string;
  instrumentalGapSec: number;
  moodTarget: number;
  moodValence: number;
  reactivityScale: number;
  saturationScale: number;
  lyricScore: number;
  energyScore: number;
  brightnessScore: number;
  beatScore: number;
  pacingScore: number;
  gapStage: GapStage;
  gapElapsedMs: number;
  iconWord: string;
  iconStem: string;
  iconCategory: string;
  iconName: string;
  iconScore: number;
  iconStatus: IconSpawnStatus;
  iconCooldownMs: number;
  zoomWord: string;
  zoomScale: number;
  transitionMode: TransitionMode;
  nsfwEnabled: boolean;
  zoomEnabled: boolean;
  cameraOnThrees: boolean;
  cameraZoomDepth: number;
  cameraTiltStrength: number;
  cameraFollowX: number;
  cameraFollowY: number;
  driftDirection: DriftDirection;
  driftPhrase: string;
  driftStatus: "none" | "armed" | "active";
  fxName: string;
  fxWord: string;
  dropFlash: number;
  dropCooldownSec: number;
  spokenWordActive: boolean;
  motifPhrase: string;
  motifCount: number;
  isYoutubeTranscript: boolean;
  isChorusRepeat: boolean;
  blobInterludeMix: number;
  blobPress: number;
  blobSwell: number;
  blobGrit: number;
  blobShimmer: number;
  liveBg: string;
  liveFg: string;
  liveAc1: string;
  liveAc2: string;
  liveAc3: string;
  liveAc4: string;
  liveAc5: string;
}

export interface KineticStage {
  setPreset(presetId: PresetId): void;
  setPresetMode(mode: PresetMode): void;
  getPresetMode(): PresetMode;
  cyclePreset(): PresetId;
  getPreset(): PresetId;
  toggleInk(): boolean;
  isInkEnabled(): boolean;
  toggleIcons(): boolean;
  isIconsEnabled(): boolean;
  togglePolaroids(): boolean;
  isPolaroidsEnabled(): boolean;
  togglePolaroidSource(): PolaroidSource;
  getPolaroidSource(): PolaroidSource;
  setPolaroidIntervalSec(sec: number): number;
  getPolaroidIntervalSec(): number;
  setMaxEffectsPerLine(val: number): 0 | 1 | 2 | 3;
  getMaxEffectsPerLine(): 0 | 1 | 2 | 3;
  setTransitionMode(mode: TransitionMode): void;
  cycleTransitionMode(): TransitionMode;
  getTransitionMode(): TransitionMode;
  toggleNsfw(): boolean;
  isNsfwEnabled(): boolean;
  toggleZoom(): boolean;
  isZoomEnabled(): boolean;
  toggleCameraOnThrees(): boolean;
  isCameraOnThrees(): boolean;
  setCameraZoomDepth(depth: number): void;
  getCameraZoomDepth(): number;
  setCameraTiltStrength(strength: number): void;
  getCameraTiltStrength(): number;
  setCameraFollowX(mult: number): void;
  getCameraFollowX(): number;
  setCameraFollowY(mult: number): void;
  getCameraFollowY(): number;
  resetSettingsToDefaults(): void;
  setOverlayBackdropBright(isBright: boolean): void;
  setOverlayPrefs(scale: number, inkOpacity: number): void;
  toggleOverlayTextBacking(): boolean;
  isOverlayTextBackingEnabled(): boolean;
  setBlobSize(size: number): void;
  getBlobSize(): number;
  setFont(id: DisplayFontId): DisplayFont;
  cycleFont(step?: 1 | -1): DisplayFont;
  getActiveFont(): DisplayFont;
  setSpokenWordMode(mode: SpokenWordMode): void;
  getSpokenWordMode(): SpokenWordMode;
  setIsYoutubeTranscript(isYt: boolean): void;
  setBlobPalette(palette: string[] | null): void;
  setArtwork(artDataUrl: string | null, artSource: "ok" | "fallback" | "none"): Promise<void>;
  replayArtworkIntro(): boolean;
  getInfo(): KineticStageInfo;
  render(frame: SyncFrame, bands: AudioBands, themeProfile: ThemeProfile, beatTriggered: boolean): void;
  destroy(): void;
}

type WipeDir = "ltr" | "rtl" | "ttb" | "btt";

interface AirQuotePart {
  ch: string;
  xOffset: number;
  width: number;
  pairIdx: number;
  isOpen: boolean;
}

interface WordMetric {
  text: string;
  xOffset: number;
  width: number;
  colorSpec: ColorWordSpec | null;
  isNsfw: boolean;
  isParen: boolean;
  openQuote?: AirQuotePart;
  closeQuote?: AirQuotePart;
  afterCloseQuote?: { text: string; xOffset: number };
  coreText?: string;
  coreXOffset?: number;
  coreWidth?: number;
}

type TrailingPunctKind = "question" | "exclamation" | "ellipsis";

interface TrailingPunctMetric {
  kind: TrailingPunctKind;
  wordIdx: number;
  stem: string;
  punctText: string;
  punctOffset: number;
  punctWidth: number;
  bottomOffset: number;
  suffix: string;
  suffixOffset: number;
  dotOffsets: number[];
}

interface RowMetric {
  text: string;
  width: number;
  charStart: number;
  charEnd: number;
  words: WordMetric[];
  hasColorWord: boolean;
  hasNsfwWord: boolean;
  hasParenWord: boolean;
  hasAirQuote: boolean;
  trailingPunct: TrailingPunctMetric | null;
}

interface FullFrameLayout {
  rows: RowMetric[];
  fontSize: number;
  lineHeightPx: number;
  totalHeight: number;
  totalChars: number;
  fontCss: string;
  parenFontCss: string;
  letterSpacingCss: string;
  punctTriggerProgress: number | null;
  airQuotePairs: { triggerProgress: number }[];
  pack: LanguagePack;
  script: LanguageScript;
  isRtl: boolean;
  connectedScript: boolean;
  maxAscent: number;
  maxDescent: number;
}

interface SceneSnapshot {
  move: Exclude<LayoutMove, "instrumental-poster">;
  layout: FullFrameLayout;
  bgHex: string;
  fgHex: string;
  accentHex: string;
  barColor: string;
  barInk: string;
  progress: number;
  enteredAtSec: number;
  playAgeSec: number;
  rowParity: number;
  driftDir: DriftDirection;
  driftPhrase: string;
  driftTriggerProgress: number;
  driftTriggered: boolean;
  driftAgeSec: number;
  driftDist: number;
  punctTriggerProgress: number | null;
  punctPhase: "idle" | "windup" | "snap" | "done";
  punctWindupSec: number;
  punctVal: number;
  punctVel: number;
  ellipsisAgeSec: number;
  ellipsisTriggered: boolean;
  airQuotes: { triggered: boolean; elapsedSec: number }[];
  wordEffects: WordEffectState[];
}

const DISPLAY_FONT_STACK =
  '"Bahnschrift Condensed", "Impact", "Arial Black", "Helvetica Neue", sans-serif';
const LINE_HEIGHT_RATIO = 0.92;
const SHUTTER_WIPE_SEC = 0.26;
const CHUNK_RISE_SEC = 0.22;
const LINE_FADE_IN_SEC = 0.28;
export const PALETTE_TRANSITION_SEC = 0.25;
const TRANSITION_MODE_STORAGE_KEY = "splat.transitionMode";
const TRANSITION_ORDER: readonly TransitionMode[] = ["blob-melt", "fade", "wipe"];
const BLOB_MELT_DUR_SEC = 0.58;
const NSFW_STORAGE_KEY = "lyrics.nsfwEnabled";
const ZOOM_STORAGE_KEY = "lyrics.zoomEnabled";
const CAMERA_ON_THREES_STORAGE_KEY = "splat.cameraOnThrees";
const CAMERA_ZOOM_DEPTH_STORAGE_KEY = "splat.cameraZoomDepth";
const CAMERA_TILT_STRENGTH_STORAGE_KEY = "splat.cameraTiltStrength";
const CAMERA_FOLLOW_X_STORAGE_KEY = "splat.cameraFollowX";
const CAMERA_FOLLOW_Y_STORAGE_KEY = "splat.cameraFollowY";
const INK_STORAGE_KEY = "splat.inkEnabled";
const BLOB_SIZE_STORAGE_KEY = "splat.blobSize";
const ICONS_STORAGE_KEY = "splat.iconsEnabled";
const POLAROIDS_STORAGE_KEY = "splat.polaroidsEnabled";
const POLAROID_SOURCE_STORAGE_KEY = "splat.polaroidSource";
const POLAROID_INTERVAL_STORAGE_KEY = "splat.polaroidIntervalSec";

function loadPolaroidSource(): PolaroidSource {
  try {
    const raw = window.localStorage.getItem(POLAROID_SOURCE_STORAGE_KEY);
    if (raw === "video" || raw === "album") {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SETTINGS.polaroidSource;
}

function savePolaroidSource(source: PolaroidSource): void {
  try {
    window.localStorage.setItem(POLAROID_SOURCE_STORAGE_KEY, source);
  } catch {
    // ignore storage errors
  }
}
const MAX_EFFECTS_STORAGE_KEY = "splat.maxEffectsPerLine";

function loadPolaroidIntervalSec(): number {
  try {
    const raw = window.localStorage.getItem(POLAROID_INTERVAL_STORAGE_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isFinite(n)) {
        return Math.max(5, Math.min(30, Math.round(n)));
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SETTINGS.polaroidIntervalSec;
}

function savePolaroidIntervalSec(sec: number): void {
  try {
    window.localStorage.setItem(
      POLAROID_INTERVAL_STORAGE_KEY,
      String(Math.max(5, Math.min(30, Math.round(sec))))
    );
  } catch {
    // ignore storage errors
  }
}

function loadMaxEffectsPerLine(): 0 | 1 | 2 | 3 {
  try {
    const raw = window.localStorage.getItem(MAX_EFFECTS_STORAGE_KEY);
    if (raw === null) return DEFAULT_SETTINGS.maxEffectsPerLine;
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_SETTINGS.maxEffectsPerLine;
    return Math.max(0, Math.min(3, Math.round(parsed))) as 0 | 1 | 2 | 3;
  } catch {
    return DEFAULT_SETTINGS.maxEffectsPerLine;
  }
}

function saveMaxEffectsPerLine(val: 0 | 1 | 2 | 3): void {
  try {
    window.localStorage.setItem(MAX_EFFECTS_STORAGE_KEY, String(val));
  } catch {
    // Ignore storage errors
  }
}
const PRESET_MODE_STORAGE_KEY = "splat.presetMode";
const SPOKEN_WORD_MODE_STORAGE_KEY = "splat.spokenWordMode";
const OVERLAY_TEXT_BACKING_STORAGE_KEY = "splat.overlayTextBacking";

// Overlay legibility backing tuning constants (Overlay Mode only)
export const OVERLAY_SCRIM_DARK_PEAK = 0.46;
export const OVERLAY_SCRIM_LIGHT_PEAK = 0.42;
export const OVERLAY_HALO_DARK_ALPHA = 0.78;
export const OVERLAY_HALO_DARK_BLUR = 18;
export const OVERLAY_HALO_LIGHT_ALPHA = 0.72;
export const OVERLAY_HALO_LIGHT_BLUR = 16;
export const OVERLAY_STROKE_DARK_ALPHA = 0.62;
export const OVERLAY_STROKE_LIGHT_ALPHA = 0.52;
export const OVERLAY_STROKE_UNLIT_MULT = 0.30;

const SPOKEN_SLIDE_MAX_CHARS = 190;
const SPOKEN_ROW_TARGET_CHARS = 42;
const SPOKEN_MAX_ROWS = 5;

// Polarity flip cooldown (prevents rapid charcoal <-> cream <-> yellow strobing on slow verses)
export const POLARITY_MIN_HOLD_SEC = 13.5;
export const POLARITY_MIN_LINES = 3;
export const POLARITY_DROP_BYPASS_SEC = 3.5;

// Title card safe framing & metadata split
export const TITLE_CARD_MAX_WIDTH_RATIO = 0.80;
export const TITLE_CARD_MIN_FONT_PX = 28;

const TITLE_PARENS_META_RE =
  /\s*(\((?:feat\.?|ft\.?|featuring|with|remaster(?:ed)?|live|deluxe|radio edit|remix|acoustic|version|bonus|explicit|clean|from|ost|original|mono|stereo|edit|mix|extended|instrumental|single)[^)]*\)|\[(?:feat\.?|ft\.?|featuring|with|remaster(?:ed)?|live|deluxe|radio edit|remix|acoustic|version|bonus|explicit|clean|from|ost|original|mono|stereo|edit|mix|extended|instrumental|single)[^\]]*\])\s*$/i;
const TITLE_DASH_META_RE =
  /\s+[-–—]\s+((?:\d{4}\s+)?(?:remaster(?:ed)?|radio edit|live|single version|deluxe|acoustic|remix|original|bonus|clean|explicit|instrumental|extended|mono|stereo).*)$/i;

function splitTitleMetadata(rawTitle: string): { main: string; subtitle: string } {
  let main = rawTitle.trim();
  const parts: string[] = [];

  for (let i = 0; i < 3; i++) {
    const pm = TITLE_PARENS_META_RE.exec(main);
    if (pm) {
      const stripped = main.slice(0, pm.index).trim();
      if (stripped.length > 0) {
        parts.unshift(pm[1].trim());
        main = stripped;
        continue;
      }
    }
    const dm = TITLE_DASH_META_RE.exec(main);
    if (dm) {
      const stripped = main.slice(0, dm.index).trim();
      if (stripped.length > 0) {
        parts.unshift(dm[1].trim());
        main = stripped;
        continue;
      }
    }
    break;
  }

  return { main: main || rawTitle.trim(), subtitle: parts.join(" · ") };
}
const GAP_HOLD_MS = 3_200;
const GAP_FADE_EXIT_MS = 480;
const GAP_INTERLUDE_MS = 6_500;
const INTRO_TITLE_DELAY_MS = 1_500;
const ICON_COOLDOWN_SEC = 3.0;
const FOCAL_ZOOM_COOLDOWN_SEC = 8.0;
const FOCAL_SENTIMENT_THRESHOLD = 0.45;
const FOCAL_ANTICIPATION_SEC = 0.24;
const FOCAL_ATTACK_SEC = 0.55;
const FOCAL_MAX_START_PROGRESS = 0.72;
const FOCAL_MAX_ACTIVE_SEC = 2.89;
const DRIFT_SPEED_PX_PER_SEC = 18;
const DRIFT_EASE_IN_SEC = 0.3;
const DRIFT_SWAY_AMP_PX = 3.0;
const DRIFT_SWAY_FREQ_RAD = 1.5;
const Q_MAX_ANGLE_RAD = 0.35; // ~20 deg clockwise stretch
const Q_WINDUP_SEC = 0.42;
const Q_SPRING_OMEGA = 26.0;
const Q_SPRING_ZETA = 0.26;
const ELLIPSIS_DOT_STEP_SEC = 0.14;
const ATTACK_PER_FRAME = 0.22;
const RELEASE_PER_FRAME = 0.06;
const WIPE_DIRS: readonly WipeDir[] = ["ltr", "ttb", "rtl", "btt"];

const PAREN_SCALE = 0.5;
const PAREN_ALPHA = 0.33;

type CameraTiltStyle = "dutch-rock" | "lean-and-level" | "whip-counter" | "s-wave";
const CAMERA_TILT_STYLES: readonly CameraTiltStyle[] = [
  "dutch-rock",
  "lean-and-level",
  "whip-counter",
  "s-wave",
];

function evalCameraTiltProfile(style: CameraTiltStyle, t: number, bias: number): number {
  if (style === "dutch-rock") {
    const enter = smoothstepRange(0.2, 0.85, t);
    const rock = smoothstepRange(1.05, 2.25, t);
    return bias * (enter - 1.72 * rock);
  }
  if (style === "lean-and-level") {
    const enter = smoothstepRange(0.2, 0.8, t);
    const relax = smoothstepRange(1.35, 2.35, t);
    return bias * (1.05 * enter - 0.85 * relax);
  }
  if (style === "whip-counter") {
    const dip = smoothstepRange(0.0, 0.36, t) * (1 - smoothstepRange(0.36, 0.72, t));
    const main = smoothstepRange(0.42, 1.35, t);
    const easeBack = smoothstepRange(1.8, 2.5, t);
    return bias * (-0.42 * dip + main - 0.45 * easeBack);
  }
  // s-wave: smooth lyrical weave crossing both directions during the hover
  const env = smoothstepRange(0.18, 0.75, t);
  const u = Math.max(0, Math.min(1, t / FOCAL_MAX_ACTIVE_SEC));
  return bias * env * 0.9 * Math.sin(u * Math.PI * 2.15);
}

interface FocalZoomTarget {
  scene: SceneSnapshot;
  word: string;
  wx: number;
  wy: number;
  wStart: number;
  wEnd: number;
  maxScale: number;
  tiltBias: number;
  tiltStyle: CameraTiltStyle;
  handPhaseX: number;
  handPhaseY: number;
  handPhaseTilt: number;
  triggered: boolean;
  elapsedSec: number;
}

function smoothstepRange(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 2-substep semi-implicit Euler damped spring for smooth velocity-preserving camera motion. */
function stepSpringScalar(
  val: number,
  vel: number,
  target: number,
  omega: number,
  zeta: number,
  dt: number
): [number, number] {
  const clampedDt = Math.max(0, Math.min(0.05, dt));
  const subDt = clampedDt * 0.5;
  let x = val;
  let v = vel;
  const k = omega * omega;
  const c = 2 * zeta * omega;
  for (let i = 0; i < 2; i++) {
    const accel = -k * (x - target) - c * v;
    v += accel * subDt;
    x += v * subDt;
  }
  return [x, v];
}

/** Samples the live screen-space center of the feathered sweep edge across the active layout. */
function sampleSweepPosition(
  layout: FullFrameLayout,
  move: Exclude<LayoutMove, "instrumental-poster">,
  progress: number,
  canvasWidth: number,
  canvasHeight: number
): { x: number; y: number } {
  const rows = layout.rows;
  if (rows.length === 0) {
    return { x: canvasWidth * 0.5, y: canvasHeight * 0.5 };
  }
  const p = Math.max(0, Math.min(1, progress));
  const totalChars = Math.max(1, layout.totalChars);
  const topY = canvasHeight * 0.5 - layout.totalHeight * 0.5;
  const isCascade = move === "staggered-cascade";

  let rowIdx = rows.length - 1;
  for (let i = 0; i < rows.length; i++) {
    const rEnd = rows[i].charEnd / totalChars;
    if (p <= rEnd || i === rows.length - 1) {
      rowIdx = i;
      break;
    }
  }
  const row = rows[rowIdx];
  const rStart = row.charStart / totalChars;
  const rEnd = row.charEnd / totalChars;
  const localP = Math.max(0, Math.min(1, (p - rStart) / Math.max(1e-4, rEnd - rStart)));
  const rowLeft = isCascade
    ? computeCascadeRowLeft(rowIdx, rows, canvasWidth)
    : canvasWidth * 0.5 - row.width * 0.5;
  const rowY = topY + rowIdx * layout.lineHeightPx + layout.lineHeightPx * 0.5;
  const x = layout.isRtl
    ? rowLeft + row.width * (1 - localP)
    : rowLeft + row.width * localP;
  return { x, y: rowY };
}

function computeCascadeRowLeft(
  rowIdx: number,
  rows: readonly RowMetric[],
  canvasWidth: number
): number {
  const rowCount = rows.length;
  const rowWidth = rows[rowIdx]?.width ?? 0;
  const marginX = Math.max(36, canvasWidth * 0.06);
  const maxLeft = Math.max(marginX, canvasWidth - marginX - rowWidth);
  if (rowCount <= 1) {
    return (canvasWidth - rowWidth) * 0.5;
  }
  const stepPx = canvasWidth * (rowCount === 2 ? 0.08 : 0.06);
  let maxRight = 0;
  for (let i = 0; i < rowCount; i++) {
    maxRight = Math.max(maxRight, i * stepPx + rows[i].width);
  }
  // Center the entire staggered block around canvasWidth * 0.5
  const groupLeft = (canvasWidth - maxRight) * 0.5;
  const rawLeft = groupLeft + rowIdx * stepPx;
  return Math.max(marginX, Math.min(maxLeft, rawLeft));
}

function easeOutExpo(t: number): number {
  if (t >= 1) return 1;
  if (t <= 0) return 0;
  return 1 - Math.pow(2, -10 * t);
}

function easeOutCubic(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - Math.pow(1 - t, 3);
}

function loadTransitionMode(): TransitionMode {
  try {
    const v = window.localStorage.getItem(TRANSITION_MODE_STORAGE_KEY);
    if (v === "blob-melt" || v === "fade" || v === "wipe") return v;
    return DEFAULT_SETTINGS.transitionMode;
  } catch {
    return DEFAULT_SETTINGS.transitionMode;
  }
}

function saveTransitionMode(mode: TransitionMode): void {
  try {
    window.localStorage.setItem(TRANSITION_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

function loadNsfwEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(NSFW_STORAGE_KEY);
    return raw === null ? DEFAULT_SETTINGS.nsfwEnabled : raw === "true";
  } catch {
    return DEFAULT_SETTINGS.nsfwEnabled;
  }
}

function saveNsfwEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(NSFW_STORAGE_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
}

function loadZoomEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(ZOOM_STORAGE_KEY);
    return raw === null ? DEFAULT_SETTINGS.zoomEnabled : raw !== "false";
  } catch {
    return DEFAULT_SETTINGS.zoomEnabled;
  }
}

function saveZoomEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(ZOOM_STORAGE_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
}

function loadCameraOnThrees(): boolean {
  try {
    const raw = window.localStorage.getItem(CAMERA_ON_THREES_STORAGE_KEY);
    return raw === null ? DEFAULT_SETTINGS.cameraOnThrees : raw === "1";
  } catch {
    return DEFAULT_SETTINGS.cameraOnThrees;
  }
}

function saveCameraOnThrees(enabled: boolean): void {
  try {
    window.localStorage.setItem(CAMERA_ON_THREES_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // ignore storage errors
  }
}

function loadCameraZoomDepth(): number {
  try {
    const raw = window.localStorage.getItem(CAMERA_ZOOM_DEPTH_STORAGE_KEY);
    if (raw === null) return DEFAULT_SETTINGS.cameraZoomDepth;
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_SETTINGS.cameraZoomDepth;
    return Math.max(0.4, Math.min(2.0, parsed));
  } catch {
    return DEFAULT_SETTINGS.cameraZoomDepth;
  }
}

function saveCameraZoomDepth(depth: number): void {
  try {
    window.localStorage.setItem(CAMERA_ZOOM_DEPTH_STORAGE_KEY, depth.toFixed(2));
  } catch {
    // ignore storage errors
  }
}

function loadCameraTiltStrength(): number {
  try {
    const raw = window.localStorage.getItem(CAMERA_TILT_STRENGTH_STORAGE_KEY);
    if (raw === null) return DEFAULT_SETTINGS.cameraTiltStrength;
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_SETTINGS.cameraTiltStrength;
    return Math.max(0.0, Math.min(2.5, parsed));
  } catch {
    return DEFAULT_SETTINGS.cameraTiltStrength;
  }
}

function saveCameraTiltStrength(strength: number): void {
  try {
    window.localStorage.setItem(CAMERA_TILT_STRENGTH_STORAGE_KEY, strength.toFixed(2));
  } catch {
    // ignore storage errors
  }
}

function loadCameraFollow(key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(0.0, Math.min(2.0, parsed));
  } catch {
    return fallback;
  }
}

function saveCameraFollow(key: string, val: number): void {
  try {
    window.localStorage.setItem(key, val.toFixed(2));
  } catch {
    // ignore storage errors
  }
}

function loadBoolPref(key: string, fallback: boolean): boolean {
  try {
    const v = window.localStorage.getItem(key);
    if (v === "true") return true;
    if (v === "false") return false;
    return fallback;
  } catch {
    return fallback;
  }
}

function saveBoolPref(key: string, value: boolean): void {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // ignore storage errors
  }
}

function loadBlobSize(): number {
  try {
    const raw = window.localStorage.getItem(BLOB_SIZE_STORAGE_KEY);
    if (raw === null) return DEFAULT_SETTINGS.blobSize;
    const parsed = Number.parseFloat(raw);
    if (Number.isNaN(parsed)) return DEFAULT_SETTINGS.blobSize;
    return Math.max(0.5, Math.min(1.3, parsed));
  } catch {
    return DEFAULT_SETTINGS.blobSize;
  }
}

function saveBlobSize(size: number): void {
  try {
    window.localStorage.setItem(BLOB_SIZE_STORAGE_KEY, size.toFixed(2));
  } catch {
    // ignore storage errors
  }
}

function loadPresetMode(): PresetMode {
  try {
    const v = window.localStorage.getItem(PRESET_MODE_STORAGE_KEY);
    if (v === "auto" || v === "poster-block" || v === "editorial-stack" || v === "high-contrast") {
      return v;
    }
    return DEFAULT_SETTINGS.presetMode;
  } catch {
    return DEFAULT_SETTINGS.presetMode;
  }
}

function savePresetMode(mode: PresetMode): void {
  try {
    window.localStorage.setItem(PRESET_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

function loadSpokenWordMode(): SpokenWordMode {
  try {
    const v = window.localStorage.getItem(SPOKEN_WORD_MODE_STORAGE_KEY);
    if (v === "auto" || v === "on" || v === "off") return v;
    return DEFAULT_SETTINGS.spokenWordMode;
  } catch {
    return DEFAULT_SETTINGS.spokenWordMode;
  }
}

function saveSpokenWordMode(mode: SpokenWordMode): void {
  try {
    window.localStorage.setItem(SPOKEN_WORD_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

function splitIntoSpokenRows(words: string[]): string[] {
  if (words.length === 0) return [];
  const totalLen = words.join(" ").length;
  const target = Math.max(24, Math.min(SPOKEN_ROW_TARGET_CHARS, Math.ceil(totalLen / Math.min(SPOKEN_MAX_ROWS, Math.max(2, Math.ceil(totalLen / SPOKEN_ROW_TARGET_CHARS))))));
  const rows: string[] = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const next = cur ? `${cur} ${w}` : w;
    if (cur && next.length > target && rows.length < SPOKEN_MAX_ROWS - 1) {
      rows.push(cur);
      cur = w;
    } else {
      cur = next;
    }
  }
  if (cur) rows.push(cur);
  return rows;
}

function normalizeForRepeatCheck(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Splits long/rapid-verse lines into 2 sequential display segments so poster scale stays bold
 * without shrinking into 4 cramped rows.
 */
interface MeasuredWordBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
  ascent: number;
  descent: number;
}

/** Measures real glyph ink bounds so overlays/effects stay font- and script-agnostic. */
function measureWordBox(
  c: CanvasRenderingContext2D,
  text: string,
  fallbackWidth: number,
  baseDrawX: number,
  drawY: number,
  fontSize: number
): MeasuredWordBox {
  const m = c.measureText(text);
  const left = baseDrawX - (m.actualBoundingBoxLeft || 0);
  const right = baseDrawX + (m.actualBoundingBoxRight || fallbackWidth);
  const ascent = m.actualBoundingBoxAscent > 0 ? m.actualBoundingBoxAscent : fontSize * 0.42;
  const descent = m.actualBoundingBoxDescent > 0 ? m.actualBoundingBoxDescent : fontSize * 0.28;
  const top = drawY - ascent;
  const bottom = drawY + descent;
  return {
    left,
    right,
    top,
    bottom,
    width: Math.max(8, right - left),
    height: Math.max(fontSize * 0.45, ascent + descent),
    cx: (left + right) * 0.5,
    cy: (top + bottom) * 0.5,
    ascent,
    descent,
  };
}

function resolveDisplayedSegment(
  rawLine: string,
  progress: number
): { text: string; progress: number; partIdx: number } {
  const trimmed = rawLine.trim();
  const pack = detectLanguagePack(trimmed);
  const script = pack.script;
  const words = segmentLine(trimmed, pack);

  const needsSplit =
    script === "cjk"
      ? trimmed.length >= 42
      : words.length >= 16 || trimmed.length >= 92;

  if (!needsSplit) {
    return { text: trimmed, progress: Math.max(0, Math.min(1, progress)), partIdx: 0 };
  }

  let partA = "";
  let partB = "";

  if (script === "cjk" && words.length > 2) {
    const mid = Math.floor(words.length / 2);
    let splitAt = mid;
    for (let offset = 0; offset <= 3; offset++) {
      const rightIdx = mid + offset;
      const leftIdx = mid - offset;
      if (rightIdx > 2 && rightIdx < words.length - 1 && /[，。！？、；,.!?]$/.test(words[rightIdx - 1])) {
        splitAt = rightIdx;
        break;
      }
      if (leftIdx > 2 && leftIdx < words.length - 1 && /[，。！？、；,.!?]$/.test(words[leftIdx - 1])) {
        splitAt = leftIdx;
        break;
      }
    }
    partA = words.slice(0, splitAt).join("").trim();
    partB = words.slice(splitAt).join("").trim();
  } else if (script === "cjk") {
    const mid = Math.floor(trimmed.length / 2);
    let splitAt = mid;
    for (let offset = 0; offset <= 6; offset++) {
      if (/[，。！？、；,\.!\?]/.test(trimmed[mid + offset] ?? "")) {
        splitAt = mid + offset + 1;
        break;
      }
      if (/[，。！？、；,\.!\?]/.test(trimmed[mid - offset] ?? "")) {
        splitAt = mid - offset + 1;
        break;
      }
    }
    partA = trimmed.slice(0, splitAt).trim();
    partB = trimmed.slice(splitAt).trim();
  } else {
    const mid = Math.floor(words.length / 2);
    let splitAt = mid;
    for (let offset = 0; offset <= 2; offset++) {
      const rightIdx = mid + offset;
      const leftIdx = mid - offset;
      if (rightIdx > 2 && rightIdx < words.length - 1 && /[,.;:!?—–،؟।]$/.test(words[rightIdx - 1])) {
        splitAt = rightIdx;
        break;
      }
      if (leftIdx > 2 && leftIdx < words.length - 1 && /[,.;:!?—–،؟।]$/.test(words[leftIdx - 1])) {
        splitAt = leftIdx;
        break;
      }
    }
    partA = words.slice(0, splitAt).join(" ");
    partB = words.slice(splitAt).join(" ");
  }

  if (!partA || !partB) {
    return { text: trimmed, progress: Math.max(0, Math.min(1, progress)), partIdx: 0 };
  }

  const p = Math.max(0, Math.min(1, progress));
  if (p < 0.5) {
    return { text: partA, progress: Math.min(1, p / 0.5), partIdx: 0 };
  }
  return { text: partB, progress: Math.min(1, (p - 0.5) / 0.5), partIdx: 1 };
}

function splitCjkSegmentsIntoRows(segments: string[], rawText: string): string[] {
  const totalLen = rawText.trim().length;
  if (totalLen <= 10 || segments.length <= 1) return [rawText.trim()];
  const rowCount = totalLen <= 20 ? 2 : 3;
  const target = totalLen / rowCount;
  const rows: string[] = [];
  let cursor = 0;
  for (let r = 0; r < rowCount - 1 && cursor < segments.length; r++) {
    let acc = segments[cursor];
    cursor += 1;
    while (cursor < segments.length - (rowCount - 1 - r)) {
      const candidate = acc + segments[cursor];
      if (acc.length >= target * 0.72 && Math.abs(candidate.length - target) > Math.abs(acc.length - target)) {
        break;
      }
      acc = candidate;
      cursor += 1;
    }
    rows.push(acc);
  }
  const rest = segments.slice(cursor).join("");
  if (rest) rows.push(rest);
  return rows.length > 0 ? rows : [rawText.trim()];
}

function setLetterSpacing(ctx: CanvasRenderingContext2D, value: string): void {
  if ("letterSpacing" in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = value;
  }
}

function createStaticGrainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const size = 128;
  const tile = document.createElement("canvas");
  tile.width = size;
  tile.height = size;
  const tctx = tile.getContext("2d");
  if (!tctx) return null;

  const img = tctx.createImageData(size, size);
  const data = img.data;
  let seed = 0x4b7f2d19;
  for (let i = 0; i < data.length; i += 4) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const v = (seed >>> 24) & 0xff;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  tctx.putImageData(img, 0, 0);
  return ctx.createPattern(tile, "repeat");
}

/**
 * Splits 100% of `rawText` into 1–3 balanced rhythmic phrase rows (zero truncation).
 */
function splitIntoRhythmicRows(words: string[]): string[] {
  const n = words.length;
  if (n <= 2) {
    return [words.join(" ")];
  }
  if (n <= 6) {
    // Balanced 2-row poster split
    let bestSplit = Math.ceil(n / 2);
    let bestDiff = Number.POSITIVE_INFINITY;
    for (let i = 1; i < n; i++) {
      const a = words.slice(0, i).join(" ").length;
      const b = words.slice(i).join(" ").length;
      const diff = Math.abs(a - b);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestSplit = i;
      }
    }
    return [words.slice(0, bestSplit).join(" "), words.slice(bestSplit).join(" ")];
  }
  // Balanced 3-row poster split
  const totalLen = words.join(" ").length;
  const target = totalLen / 3;
  const rows: string[] = [];
  let cursor = 0;
  for (let r = 0; r < 2; r++) {
    let acc = words[cursor];
    cursor += 1;
    while (cursor < n - (2 - r)) {
      const candidate = `${acc} ${words[cursor]}`;
      if (acc.length >= target * 0.72 && Math.abs(candidate.length - target) > Math.abs(acc.length - target)) {
        break;
      }
      acc = candidate;
      cursor += 1;
    }
    rows.push(acc);
  }
  rows.push(words.slice(cursor).join(" "));
  return rows;
}

/**
 * Dynamically scales condensed display typography so the widest row fills
 * 78–85% of canvas width across 1–3 tight stacked rows (lineHeight: 0.92).
 */
function buildFullFrameLayout(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  targetWidth: number,
  maxHeight: number,
  font: DisplayFont,
  spokenWord = false
): FullFrameLayout {
  const pack = detectLanguagePack(rawText);
  const script = pack.script;
  const isRtl = pack.direction === "rtl";
  const connectedScript = Boolean(pack.connectedScript || isConnectedScript(script));
  const preserveCase = script !== "latin";
  const clean = preserveCase ? rawText.trim() : rawText.trim().toUpperCase();
  const fontSpec = buildPackFontSpec(pack, font);
  const effectiveStack = fontSpec.fontStack;
  const effectiveWeight = fontSpec.weight;
  // Never add letter-spacing to connected/cursive scripts (breaks ligatures!) or CJK.
  const effectiveTracking = connectedScript || script === "cjk" ? "0px" : fontSpec.letterSpacing;
  const isSegmentedCjk = pack.segmenter === "intl-segmenter";
  const words = isSegmentedCjk
    ? segmentLine(clean, pack)
    : clean.split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return {
      rows: [],
      fontSize: 64,
      lineHeightPx: 64 * Math.max(LINE_HEIGHT_RATIO, pack.lineHeightMultiplier),
      totalHeight: 0,
      totalChars: 1,
      fontCss: `${effectiveWeight} 64px ${effectiveStack}`,
      parenFontCss: `${effectiveWeight} 32px ${effectiveStack}`,
      letterSpacingCss: effectiveTracking,
      punctTriggerProgress: null,
      airQuotePairs: [],
      pack,
      script,
      isRtl,
      connectedScript,
      maxAscent: 64 * 0.42,
      maxDescent: 64 * 0.28,
    };
  }

  const rowStrings = spokenWord
    ? isSegmentedCjk
      ? splitCjkSegmentsIntoRows(words, clean)
      : splitIntoSpokenRows(words)
    : isSegmentedCjk
      ? splitCjkSegmentsIntoRows(words, clean)
      : splitIntoRhythmicRows(words);

  // Measure at reference size 100px (accounting for 50% size parenthetical ad-libs)
  const refSize = 100;
  const refMainCss = `${effectiveWeight} ${refSize}px ${effectiveStack}`;
  const refParenCss = `${effectiveWeight} ${(refSize * PAREN_SCALE).toFixed(1)}px ${effectiveStack}`;
  ctx.font = refMainCss;
  setLetterSpacing(ctx, effectiveTracking);
  const refSpaceW = ctx.measureText(" ").width;

  let refParenDepth = 0;
  let maxRefW = 1;
  for (const r of rowStrings) {
    if (isRtl || connectedScript || isSegmentedCjk) {
      ctx.font = refMainCss;
      maxRefW = Math.max(maxRefW, ctx.measureText(r).width);
      continue;
    }
    const tokens = r.split(/\s+/).filter(Boolean);
    let rw = 0;
    for (let ti = 0; ti < tokens.length; ti++) {
      const tok = tokens[ti];
      const opens = (tok.match(/\(/g) || []).length;
      const closes = (tok.match(/\)/g) || []).length;
      const isP = refParenDepth > 0 || opens > 0 || closes > 0;
      refParenDepth = Math.max(0, refParenDepth + opens - closes);
      ctx.font = isP ? refParenCss : refMainCss;
      rw += ctx.measureText(tok).width;
      if (ti < tokens.length - 1) rw += refSpaceW * (isP ? 0.78 : 1.0);
    }
    maxRefW = Math.max(maxRefW, rw);
  }

  const lineRatio = spokenWord
    ? Math.max(pack.lineHeightMultiplier, 1.18)
    : pack.lineHeightMultiplier;
  const widthScale = targetWidth / maxRefW;
  const heightCapSize = maxHeight / (rowStrings.length * lineRatio);
  const rawFit = Math.min(refSize * widthScale, heightCapSize);
  let fontSize = spokenWord
    ? Math.max(22, Math.min(Math.min(72, targetWidth * 0.068), rawFit))
    : Math.max(36, Math.min(260, rawFit));

  const measureVerticalMetrics = (sz: number) => {
    const css = `${effectiveWeight} ${sz.toFixed(1)}px ${effectiveStack}`;
    ctx.font = css;
    setLetterSpacing(ctx, effectiveTracking);
    ctx.textBaseline = "middle";
    let maxA = 0;
    let maxD = 0;
    for (const r of rowStrings) {
      const m = ctx.measureText(r);
      maxA = Math.max(maxA, m.actualBoundingBoxAscent || sz * 0.42);
      maxD = Math.max(maxD, m.actualBoundingBoxDescent || sz * 0.28);
    }
    const vPad = Math.max(6, sz * (connectedScript ? 0.18 : 0.10));
    const lh = Math.max(sz * lineRatio, maxA + maxD + vPad);
    return { css, maxA, maxD, lh };
  };

  let vMetrics = measureVerticalMetrics(fontSize);
  // If real measured ascenders/descenders (e.g. Nastaliq Urdu, Devanagari, Bengali, Arabic tashkeel)
  // push stacked rows past maxHeight, shrink fontSize once proportionally so lines never clip.
  const estTotalH = rowStrings.length * vMetrics.lh;
  if (estTotalH > maxHeight && estTotalH > 1) {
    const minFont = spokenWord ? 20 : 28;
    fontSize = Math.max(minFont, fontSize * (maxHeight / estTotalH));
    vMetrics = measureVerticalMetrics(fontSize);
  }

  const fontCss = vMetrics.css;
  const parenFontCss = `${effectiveWeight} ${(fontSize * PAREN_SCALE).toFixed(1)}px ${effectiveStack}`;
  const lineHeightPx = vMetrics.lh;
  const maxAscent = vMetrics.maxA;
  const maxDescent = vMetrics.maxD;
  ctx.font = fontCss;
  setLetterSpacing(ctx, effectiveTracking);
  ctx.textBaseline = "middle";
  if ("direction" in ctx) {
    (ctx as CanvasRenderingContext2D & { direction: string }).direction = isRtl ? "rtl" : "ltr";
  }
  const mainSpaceW = ctx.measureText(" ").width;

  const rows: RowMetric[] = [];
  let charCursor = 0;
  let parenDepth = 0;

  for (let rIdx = 0; rIdx < rowStrings.length; rIdx++) {
    const r = rowStrings[rIdx];
    const isLastRow = rIdx === rowStrings.length - 1;
    const wList = isSegmentedCjk
      ? segmentLine(r, pack)
      : r.split(/\s+/).filter(Boolean);
    const wordFlags: boolean[] = [];
    let hasParenWord = false;
    for (const wt of wList) {
      const opens = (wt.match(/\(/g) || []).length;
      const closes = (wt.match(/\)/g) || []).length;
      const isP = parenDepth > 0 || opens > 0 || closes > 0;
      if (isP) hasParenWord = true;
      wordFlags.push(isP);
      parenDepth = Math.max(0, parenDepth + opens - closes);
    }

    const wholeRowW = hasParenWord && !isRtl ? 0 : ctx.measureText(r).width;
    const wordMetrics: WordMetric[] = [];
    let searchIdx = 0;
    let mixedCursorX = 0;
    let hasColorWord = false;
    let hasNsfwWord = false;
    let trailingPunct: TrailingPunctMetric | null = null;
    for (let wi = 0; wi < wList.length; wi++) {
      const wt = wList[wi];
      const isParen = isRtl ? false : wordFlags[wi];
      const idxInRow = r.indexOf(wt, searchIdx);
      const prefix = idxInRow > 0 ? r.slice(0, idxInRow) : "";

      ctx.font = isParen ? parenFontCss : fontCss;
      const ww = ctx.measureText(wt).width;
      const prefixW = prefix ? ctx.measureText(prefix).width : 0;
      const xOffset = isRtl
        ? Math.max(0, wholeRowW - prefixW - ww)
        : hasParenWord
          ? mixedCursorX
          : prefixW;
      if (hasParenWord && !isRtl) {
        mixedCursorX += ww + (wi < wList.length - 1 ? mainSpaceW * (isParen ? 0.78 : 1.0) : 0);
      }

      const colorSpec = isParen ? null : matchColorWord(wt, pack);
      if (colorSpec) hasColorWord = true;
      const nsfw = isParen ? false : isNsfwWord(wt, pack);
      if (nsfw) hasNsfwWord = true;
      wordMetrics.push({ text: wt, xOffset, width: ww, colorSpec, isNsfw: nsfw, isParen });

      // Detect trailing `?`, `!`, or `...`/`…` on the final word of the final row (skip inside ad-libs / RTL)
      if (!isRtl && !isParen && isLastRow && wi === wList.length - 1) {
        let kind: TrailingPunctKind | null = null;
        let stem = "";
        let punctText = "";
        let suffix = "";

        const em = /^(.*?)(\.{3}|…)(["”'’)\]]*)$/.exec(wt);
        const qm = /^(.*?)(\?+)(["”'’)\]]*)$/.exec(wt);
        const xm = /^(.*?)(!+)(["”'’)\]]*)$/.exec(wt);
        if (em) {
          kind = "ellipsis";
          [, stem, punctText, suffix] = em;
        } else if (qm) {
          kind = "question";
          [, stem, punctText, suffix] = qm;
        } else if (xm) {
          kind = "exclamation";
          [, stem, punctText, suffix] = xm;
        }

        if (kind) {
          ctx.font = fontCss;
          const punctOffset = xOffset + (stem ? ctx.measureText(stem).width : 0);
          const pMetrics = ctx.measureText(punctText);
          const punctWidth = pMetrics.width;
          const bottomOffset =
            pMetrics.actualBoundingBoxDescent > 0
              ? pMetrics.actualBoundingBoxDescent
              : fontSize * 0.34;
          const suffixOffset = punctOffset + punctWidth;
          const dotOffsets: number[] = [];
          if (kind === "ellipsis") {
            const count = punctText === "…" ? 1 : punctText.length;
            for (let di = 0; di < count; di++) {
              const dPre = punctText.slice(0, di);
              dotOffsets.push(punctOffset + (dPre ? ctx.measureText(dPre).width : 0));
            }
          }
          trailingPunct = {
            kind,
            wordIdx: wi,
            stem,
            punctText,
            punctOffset,
            punctWidth,
            bottomOffset,
            suffix,
            suffixOffset,
            dotOffsets,
          };
        }
      }

      searchIdx = (idxInRow >= 0 ? idxInRow : searchIdx) + wt.length;
    }
    ctx.font = fontCss;
    const rw = hasParenWord && !isRtl ? Math.max(1, mixedCursorX) : wholeRowW;
    const rLen = Math.max(1, r.length);
    rows.push({
      text: r,
      width: rw,
      charStart: charCursor,
      charEnd: charCursor + rLen,
      words: wordMetrics,
      hasColorWord,
      hasNsfwWord,
      hasParenWord,
      hasAirQuote: false,
      trailingPunct,
    });
    charCursor += rLen;
  }

  const totalChars = Math.max(1, charCursor);
  let punctTriggerProgress: number | null = null;
  if (rows.length > 0) {
    const lastRow = rows[rows.length - 1];
    if (lastRow.trailingPunct) {
      const tp = lastRow.trailingPunct;
      const rStart = lastRow.charStart / totalChars;
      const rEnd = lastRow.charEnd / totalChars;
      const rSpan = Math.max(1e-4, rEnd - rStart);
      const safeRowW = Math.max(1, lastRow.width);

      if (tp.kind === "ellipsis") {
        // Reveal dots sequentially after the last word finishes sweeping.
        punctTriggerProgress = Math.max(
          0,
          Math.min(0.84, rStart + rSpan * Math.max(0, Math.min(1, tp.punctOffset / safeRowW)))
        );
      } else {
        // Question fires 2 more words earlier than before; Exclamation keeps word-before trigger.
        let triggerRowIdx = rows.length - 1;
        let triggerWordIdx = tp.wordIdx;
        let stepsBack = tp.stem ? 0 : 1;
        if (tp.kind === "question") {
          stepsBack += 2;
        }
        while (stepsBack > 0) {
          if (triggerWordIdx > 0) {
            triggerWordIdx -= 1;
          } else if (triggerRowIdx > 0) {
            triggerRowIdx -= 1;
            triggerWordIdx = Math.max(0, rows[triggerRowIdx].words.length - 1);
          } else {
            break;
          }
          stepsBack -= 1;
        }
        const triggerRow = rows[triggerRowIdx];
        const triggerX = triggerRow.words[triggerWordIdx]?.xOffset ?? 0;
        if (triggerRow !== lastRow) {
          const prStart = triggerRow.charStart / totalChars;
          const prEnd = triggerRow.charEnd / totalChars;
          const prSpan = Math.max(1e-4, prEnd - prStart);
          punctTriggerProgress = Math.max(
            0,
            Math.min(0.96, prStart + prSpan * Math.max(0, Math.min(1, triggerX / Math.max(1, triggerRow.width))))
          );
        } else {
          punctTriggerProgress = Math.max(
            0,
            Math.min(0.96, rStart + rSpan * Math.max(0, Math.min(1, triggerX / safeRowW)))
          );
        }
      }
    }
  }

  // Pair double quotation marks ("..." and “...”), strictly ignoring single apostrophes (' / ’)
  const airQuotePairs: { triggerProgress: number }[] = [];
  if (!isRtl && rows.length > 0) {
    ctx.font = fontCss;
    setLetterSpacing(ctx, effectiveTracking);
    type PendingOpen = {
      rowIdx: number;
      wordIdx: number;
      ch: string;
      xOffset: number;
      width: number;
      triggerProgress: number;
    };
    const openStack: PendingOpen[] = [];

    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const row = rows[rIdx];
      const rStart = row.charStart / totalChars;
      const rEnd = row.charEnd / totalChars;
      const rSpan = Math.max(1e-4, rEnd - rStart);
      const safeRowW = Math.max(1, row.width);

      for (let wi = 0; wi < row.words.length; wi++) {
        const wm = row.words[wi];
        if (wm.isParen) continue;
        // Skip closing-quote pairing on a word that already has trailing animated punctuation attached
        const hasTpOnWord = row.trailingPunct !== null && row.trailingPunct.wordIdx === wi;
        const txt = wm.text;

        const openMatch = /^([“"])/.exec(txt);
        const closeMatch = !hasTpOnWord ? /^(.*?)([”"])([,.;:!?)\]]*)$/.exec(txt) : null;

        // Determine whether this quote acts as closing (when an opener is waiting) or opening
        const canClose =
          openStack.length > 0 &&
          closeMatch !== null &&
          !(openMatch !== null && closeMatch[1] === "" && txt.length === 1 && txt === '"');

        const wordHasStandaloneOpenAndClose =
          openMatch !== null &&
          txt.length >= 2 &&
          /^([“"])(.+?)([”"])([,.;:!?)\]]*)$/.test(txt);

        if (wordHasStandaloneOpenAndClose) {
          const m = /^([“"])(.+?)([”"])([,.;:!?)\]]*)$/.exec(txt)!;
          const oCh = m[1];
          const core = m[2];
          const cCh = m[3];
          const after = m[4];
          const oW = ctx.measureText(oCh).width;
          const cX = wm.xOffset + ctx.measureText(oCh + core).width;
          const cW = ctx.measureText(cCh).width;
          const pairIdx = airQuotePairs.length;
          const trig = Math.max(
            0,
            Math.min(0.95, rStart + rSpan * Math.max(0, Math.min(1, wm.xOffset / safeRowW)))
          );
          airQuotePairs.push({ triggerProgress: trig });
          wm.openQuote = { ch: oCh, xOffset: wm.xOffset, width: oW, pairIdx, isOpen: true };
          wm.closeQuote = { ch: cCh, xOffset: cX, width: cW, pairIdx, isOpen: false };
          wm.coreText = core;
          wm.coreXOffset = wm.xOffset + oW;
          wm.coreWidth = Math.max(1, ctx.measureText(core).width);
          if (after) {
            wm.afterCloseQuote = { text: after, xOffset: cX + cW };
          }
          row.hasAirQuote = true;
          continue;
        }

        if (canClose && closeMatch) {
          const opener = openStack.pop()!;
          const cCh = closeMatch[2];
          const after = closeMatch[3];
          const core = closeMatch[1];
          const cX = wm.xOffset + (core ? ctx.measureText(core).width : 0);
          const cW = ctx.measureText(cCh).width;
          const pairIdx = airQuotePairs.length;
          airQuotePairs.push({ triggerProgress: opener.triggerProgress });

          const openWm = rows[opener.rowIdx].words[opener.wordIdx];
          openWm.openQuote = {
            ch: opener.ch,
            xOffset: opener.xOffset,
            width: opener.width,
            pairIdx,
            isOpen: true,
          };
          const oBase = openWm.coreText ?? openWm.text;
          const oCore = oBase.slice(1);
          openWm.coreText = oCore;
          openWm.coreXOffset = opener.xOffset + opener.width;
          openWm.coreWidth = Math.max(1, ctx.measureText(oCore).width);
          rows[opener.rowIdx].hasAirQuote = true;

          wm.closeQuote = { ch: cCh, xOffset: cX, width: cW, pairIdx, isOpen: false };
          wm.coreText = core;
          wm.coreXOffset = wm.xOffset;
          wm.coreWidth = Math.max(1, ctx.measureText(core).width);
          if (after) {
            wm.afterCloseQuote = { text: after, xOffset: cX + cW };
          }
          row.hasAirQuote = true;
          continue;
        }

        if (openMatch && !hasTpOnWord) {
          const oCh = openMatch[1];
          const oW = ctx.measureText(oCh).width;
          const trig = Math.max(
            0,
            Math.min(0.95, rStart + rSpan * Math.max(0, Math.min(1, wm.xOffset / safeRowW)))
          );
          openStack.push({
            rowIdx: rIdx,
            wordIdx: wi,
            ch: oCh,
            xOffset: wm.xOffset,
            width: oW,
            triggerProgress: trig,
          });
        }
      }
    }
  }

  if ("direction" in ctx) {
    (ctx as CanvasRenderingContext2D & { direction: string }).direction = "ltr";
  }
  return {
    rows,
    fontSize,
    lineHeightPx,
    totalHeight: rows.length * lineHeightPx,
    totalChars,
    fontCss,
    parenFontCss,
    letterSpacingCss: effectiveTracking,
    punctTriggerProgress,
    airQuotePairs,
    pack,
    script,
    isRtl,
    connectedScript,
    maxAscent,
    maxDescent,
  };
}

const FEATHER_RATIO_EXACT = 0.22;
const FEATHER_RATIO_ESTIMATED = 0.42;

function makeRowSweepGradient(
  ctx: CanvasRenderingContext2D,
  rowLeft: number,
  rowWidth: number,
  localP: number,
  fgHex: string,
  accentHex: string,
  dimHex: string,
  isRtl = false,
  featherRatio = FEATHER_RATIO_ESTIMATED
): string | CanvasGradient {
  if (localP <= 0) return dimHex;
  if (localP >= 1) return fgHex;

  // Adaptive feather width: tighter for exact/aligned word timing, wider for estimated sweeps.
  // For RTL scripts (Arabic/Hebrew), sweep Right-to-Left cleanly.
  const minPx = featherRatio <= 0.28 ? 32 : 52;
  const feather = Math.max(minPx, rowWidth * featherRatio);
  const margin = featherRatio * 0.4;
  const center = isRtl
    ? rowLeft + (1 + margin - localP * (1 + 2 * margin)) * rowWidth
    : rowLeft + (-margin + localP * (1 + 2 * margin)) * rowWidth;
  const gStart = center - feather * 0.5;
  const gEnd = center + feather * 0.5;

  const grad = ctx.createLinearGradient(gStart, 0, gEnd, 0);
  if (isRtl) {
    grad.addColorStop(0.0, dimHex);
    grad.addColorStop(0.45, accentHex);
    grad.addColorStop(1.0, fgHex);
  } else {
    grad.addColorStop(0.0, fgHex);
    grad.addColorStop(0.55, accentHex);
    grad.addColorStop(1.0, dimHex);
  }
  return grad;
}

function makeRowOutlineStyle(
  ctx: CanvasRenderingContext2D,
  rowLeft: number,
  rowWidth: number,
  localP: number,
  scrimBright: number,
  isRtl = false,
  featherRatio = FEATHER_RATIO_ESTIMATED
): string | CanvasGradient {
  const b = Math.max(0, Math.min(1, scrimBright));
  const peakA = OVERLAY_STROKE_DARK_ALPHA + (OVERLAY_STROKE_LIGHT_ALPHA - OVERLAY_STROKE_DARK_ALPHA) * b;
  const dimA = peakA * OVERLAY_STROKE_UNLIT_MULT;
  const r = Math.round(10 + (248 - 10) * b);
  const g = Math.round(10 + (246 - 10) * b);
  const bl = Math.round(14 + (240 - 14) * b);
  const lit = `rgba(${r}, ${g}, ${bl}, ${peakA.toFixed(3)})`;
  const unlit = `rgba(${r}, ${g}, ${bl}, ${dimA.toFixed(3)})`;

  if (localP <= 0) return unlit;
  if (localP >= 1) return lit;

  const minPx = featherRatio <= 0.28 ? 32 : 52;
  const feather = Math.max(minPx, rowWidth * featherRatio);
  const margin = featherRatio * 0.4;
  const center = isRtl
    ? rowLeft + (1 + margin - localP * (1 + 2 * margin)) * rowWidth
    : rowLeft + (-margin + localP * (1 + 2 * margin)) * rowWidth;
  const grad = ctx.createLinearGradient(center - feather * 0.5, 0, center + feather * 0.5, 0);
  if (isRtl) {
    grad.addColorStop(0.0, unlit);
    grad.addColorStop(1.0, lit);
  } else {
    grad.addColorStop(0.0, lit);
    grad.addColorStop(1.0, unlit);
  }
  return grad;
}

export interface KineticStageOptions {
  overlayMode?: boolean;
}

/**
 * Single High-DPI Canvas 2D renderer — full-frame kinetic poster typography.
 * Zero karaoke stack, zero lingering prev/next lines, zero DOM text jitter.
 */
export function createKineticStage(
  root: HTMLElement,
  options?: KineticStageOptions
): KineticStage {
  const isOverlay = Boolean(options?.overlayMode);
  const canvas = document.createElement("canvas");
  canvas.style.position = "fixed";
  canvas.style.inset = "0";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.background = isOverlay ? "transparent" : "";
  root.appendChild(canvas);

  const ctx = canvas.getContext("2d", { alpha: isOverlay });
  const grainPattern = !isOverlay && ctx ? createStaticGrainPattern(ctx) : null;
  const inkBlob = createInkBlob();
  const artAbsorb = createArtAbsorb();
  const titleAbsorb = createTitleAbsorb();
  const polaroidFall = createPolaroidFall();
  const titleSnapCanvas = document.createElement("canvas");
  const titleSnapCtx = titleSnapCanvas.getContext("2d");
  const shapedTextCanvas = document.createElement("canvas");
  const shapedTextCtx = shapedTextCanvas.getContext("2d");
  const blobMelt = createBlobMelt();
  const wordBurn = createWordBurn();
  const wordMaterials = createWordMaterials();
  const dropDetector = createDropDetector();
  const dropBacklight = createDropBacklight();
  const paperIcons = new PaperIconSystem();
  const moodEngine = new MoodEngine();
  const motifTracker = new MotifTracker();
  const motifUnderlineLatch = new WeakMap<
    SceneSnapshot,
    Map<number, { tick: number; drawP: number }>
  >();

  let width = 1;
  let height = 1;
  let dpr = 1;
  let layoutDirty = true;

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, Math.floor(window.innerWidth));
    height = Math.max(1, Math.floor(window.innerHeight));
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    layoutDirty = true;
  };

  resize();
  window.addEventListener("resize", resize);

  // Sync settings changes live across the main window and secondary overlay window
  const onStorage = (e: StorageEvent) => {
    if (!e.key) return;
    if (e.key === TRANSITION_MODE_STORAGE_KEY) {
      const next = loadTransitionMode();
      transitionMode = next;
      if (next !== "wipe") outgoingScene = null;
      if (next !== "blob-melt") meltActive = false;
    } else if (e.key === NSFW_STORAGE_KEY) {
      nsfwEnabled = loadNsfwEnabled();
    } else if (e.key === ZOOM_STORAGE_KEY) {
      zoomEnabled = loadZoomEnabled();
      if (!zoomEnabled) startCameraRelease();
    } else if (e.key === CAMERA_ON_THREES_STORAGE_KEY) {
      cameraOnThrees = loadCameraOnThrees();
      syncRenderCameraPose();
      lastCamStepTick = -1;
    } else if (e.key === CAMERA_ZOOM_DEPTH_STORAGE_KEY) {
      cameraZoomDepth = loadCameraZoomDepth();
    } else if (e.key === CAMERA_TILT_STRENGTH_STORAGE_KEY) {
      cameraTiltStrength = loadCameraTiltStrength();
    } else if (e.key === CAMERA_FOLLOW_X_STORAGE_KEY) {
      cameraFollowX = loadCameraFollow(CAMERA_FOLLOW_X_STORAGE_KEY, DEFAULT_SETTINGS.cameraFollowX);
    } else if (e.key === CAMERA_FOLLOW_Y_STORAGE_KEY) {
      cameraFollowY = loadCameraFollow(CAMERA_FOLLOW_Y_STORAGE_KEY, DEFAULT_SETTINGS.cameraFollowY);
    } else if (e.key === INK_STORAGE_KEY) {
      inkEnabled = loadBoolPref(INK_STORAGE_KEY, DEFAULT_SETTINGS.inkEnabled);
    } else if (e.key === BLOB_SIZE_STORAGE_KEY) {
      blobSize = loadBlobSize();
    } else if (e.key === ICONS_STORAGE_KEY) {
      iconsEnabled = loadBoolPref(ICONS_STORAGE_KEY, DEFAULT_SETTINGS.iconsEnabled);
      if (!iconsEnabled) paperIcons.clear();
    } else if (e.key === POLAROIDS_STORAGE_KEY) {
      polaroidsEnabled = loadBoolPref(POLAROIDS_STORAGE_KEY, DEFAULT_SETTINGS.polaroidsEnabled);
      polaroidFall.setEnabled(polaroidsEnabled);
    } else if (e.key === POLAROID_SOURCE_STORAGE_KEY) {
      polaroidSource = loadPolaroidSource();
      polaroidFall.setSource(polaroidSource);
    } else if (e.key === POLAROID_INTERVAL_STORAGE_KEY) {
      polaroidIntervalSec = loadPolaroidIntervalSec();
      polaroidFall.setIntervalSec(polaroidIntervalSec);
    } else if (e.key === MAX_EFFECTS_STORAGE_KEY) {
      maxEffectsPerLine = loadMaxEffectsPerLine();
      if (activeScene) {
        activeScene.wordEffects = matchLineWordEffects(
          activeScene.layout.rows,
          activeScene.layout.totalChars,
          maxEffectsPerLine,
          activeScene.layout.pack,
          activeScene.layout.isRtl
        );
      }
      if (outgoingScene) outgoingScene.wordEffects = [];
    } else if (e.key === PRESET_MODE_STORAGE_KEY) {
      presetMode = loadPresetMode();
      if (presetMode !== "auto") {
        presetId = presetMode;
        layoutDirty = true;
      }
    } else if (e.key === SPOKEN_WORD_MODE_STORAGE_KEY) {
      spokenWordMode = loadSpokenWordMode();
      spokenSlide = null;
      layoutDirty = true;
    } else if (e.key === OVERLAY_TEXT_BACKING_STORAGE_KEY) {
      overlayTextBacking = loadBoolPref(OVERLAY_TEXT_BACKING_STORAGE_KEY, DEFAULT_SETTINGS.overlayTextBacking);
    } else if (e.key === "splat:display-font") {
      const next = getSavedDisplayFont();
      activeFont = next;
      layoutDirty = true;
      void loadDisplayFont(next).then(() => {
        if (activeFont.id === next.id) layoutDirty = true;
      });
    }
  };
  window.addEventListener("storage", onStorage);

  // Smoothed audio envelopes (attack ~0.22, release ~0.06 per frame)
  let sBass = 0;
  let sMid = 0;
  let sHigh = 0;
  let sRms = 0;
  let inkEnabled = loadBoolPref(INK_STORAGE_KEY, DEFAULT_SETTINGS.inkEnabled);
  let iconsEnabled = loadBoolPref(ICONS_STORAGE_KEY, DEFAULT_SETTINGS.iconsEnabled);
  let polaroidsEnabled = loadBoolPref(POLAROIDS_STORAGE_KEY, DEFAULT_SETTINGS.polaroidsEnabled);
  let polaroidSource: PolaroidSource = loadPolaroidSource();
  let polaroidIntervalSec = loadPolaroidIntervalSec();
  polaroidFall.setEnabled(polaroidsEnabled);
  polaroidFall.setSource(polaroidSource);
  polaroidFall.setIntervalSec(polaroidIntervalSec);
  let maxEffectsPerLine: 0 | 1 | 2 | 3 = loadMaxEffectsPerLine();
  let transitionMode: TransitionMode = loadTransitionMode();
  let meltActive = false;
  let meltStartSec = -BLOB_MELT_DUR_SEC * 2;
  let gapExitStarted = false;
  let nsfwEnabled = loadNsfwEnabled();
  let zoomEnabled = loadZoomEnabled();
  let cameraOnThrees = loadCameraOnThrees();
  let cameraZoomDepth = loadCameraZoomDepth();
  let cameraTiltStrength = loadCameraTiltStrength();
  let cameraFollowX = loadCameraFollow(CAMERA_FOLLOW_X_STORAGE_KEY, DEFAULT_SETTINGS.cameraFollowX);
  let cameraFollowY = loadCameraFollow(CAMERA_FOLLOW_Y_STORAGE_KEY, DEFAULT_SETTINGS.cameraFollowY);
  let overlayBackdropBright = false;
  let overlayTextScale = DEFAULT_SETTINGS.overlayScale;
  let overlayInkOpacity = DEFAULT_SETTINGS.overlayInkOpacity;
  let overlayTextBacking = loadBoolPref(OVERLAY_TEXT_BACKING_STORAGE_KEY, DEFAULT_SETTINGS.overlayTextBacking);
  let blobSize = loadBlobSize();
  let pendingIcon: (IconWordMatch & { spawned: boolean; blockedByCooldown: boolean }) | null = null;
  let lastSpawnSuccessSec = -ICON_COOLDOWN_SEC * 2;
  let lastNowSec = performance.now() * 0.001;
  let blobScale = 0.85;
  let blobAlpha = 0.3;
  let blobReactivityBoost = 1.0;
  let chorusBloom = 0;
  let isChorusRepeat = false;
  let trackHasHadLyrics = false;
  let seenLinesInTrack = new Set<string>();
  let lastSegmentKey = "";

  let presetMode: PresetMode = loadPresetMode();
  let presetId: PresetId = presetMode === "auto" ? "poster-block" : presetMode;
  let spokenWordMode: SpokenWordMode = loadSpokenWordMode();
  let isYoutubeTranscript = false;
  let spokenSlide: {
    lines: string[];
    fullText: string;
    charStarts: number[];
    charEnds: number[];
    totalChars: number;
    key: string;
  } | null = null;
  let spokenSegIdx = 0;

  // Viscous ink blob deformation & per-satellite band envelopes (zero rubbery oscillation)
  let interludeMix = 0.22;
  let bassPress = 0;
  let midSwell = 0;
  let midHighBase = 0;
  let gritEnv = 0;
  let shimmerEnv = 0;
  let satHighEnv = 0;
  let satMidEnv = 0;
  let satBassEnv = 0;

  // Reusable pixel-mask probe for glyph-anchored wet-drip runners (zero floating gap stems)
  interface DripAnchor {
    relX: number;
    relY: number;
    maxLen: number;
    baseW: number;
    delaySec: number;
    durSec: number;
    phase: number;
  }
  const dripProbeCanvas = document.createElement("canvas");
  const dripProbeCtx = dripProbeCanvas.getContext("2d", { willReadFrequently: true });
  let dripAnchorKey = "";
  let dripAnchors: DripAnchor[] = [];

  const getDripAnchors = (
    text: string,
    wordW: number,
    fontCss: string,
    letterSpacingCss: string,
    fontSize: number,
    rowParity: number,
    wordIdx: number
  ): DripAnchor[] => {
    const key = `${text}|${fontCss}|${letterSpacingCss}|${rowParity}|${wordIdx}`;
    if (key === dripAnchorKey) return dripAnchors;
    dripAnchorKey = key;
    dripAnchors = [];
    if (!dripProbeCtx || !text.trim()) return dripAnchors;

    const padX = 10;
    const probeW = Math.max(16, Math.ceil(wordW + padX * 2));
    const probeH = Math.max(24, Math.ceil(fontSize * 1.5));
    if (dripProbeCanvas.width !== probeW || dripProbeCanvas.height !== probeH) {
      dripProbeCanvas.width = probeW;
      dripProbeCanvas.height = probeH;
    }
    const midY = probeH * 0.5;
    dripProbeCtx.clearRect(0, 0, probeW, probeH);
    dripProbeCtx.font = fontCss;
    setLetterSpacing(dripProbeCtx, letterSpacingCss);
    dripProbeCtx.textAlign = "left";
    dripProbeCtx.textBaseline = "middle";
    dripProbeCtx.fillStyle = "#ffffff";
    dripProbeCtx.fillText(text, padX, midY);

    let imgData: ImageData;
    try {
      imgData = dripProbeCtx.getImageData(0, 0, probeW, probeH);
    } catch {
      return dripAnchors;
    }
    const data = imgData.data;
    const alphaAt = (x: number, y: number): number => {
      if (x < 0 || x >= probeW || y < 0 || y >= probeH) return 0;
      return data[(y * probeW + x) * 4 + 3];
    };

    const colBottom = new Int16Array(probeW);
    colBottom.fill(-1);
    for (let x = 0; x < probeW; x += 1) {
      for (let y = probeH - 1; y >= 3; y -= 1) {
        if (
          alphaAt(x, y) >= 180 &&
          alphaAt(x, y - 1) >= 140 &&
          alphaAt(x, y - 2) >= 140 &&
          alphaAt(x, y - 3) >= 140
        ) {
          colBottom[x] = y;
          break;
        }
      }
    }

    const minRunW = Math.max(4, Math.round(fontSize * 0.055));
    const runs: { cx: number; bottomY: number; width: number }[] = [];
    let x = 0;
    while (x < probeW) {
      if (colBottom[x] < 0) {
        x += 1;
        continue;
      }
      const start = x;
      let maxB = colBottom[x];
      while (x < probeW && colBottom[x] >= 0) {
        if (colBottom[x] > maxB) maxB = colBottom[x];
        x += 1;
      }
      const runW = x - start;
      if (runW >= minRunW) {
        const cx = Math.floor((start + x - 1) * 0.5);
        const by = colBottom[cx];
        const checkY = Math.max(0, by - 2);
        if (
          by >= 0 &&
          alphaAt(cx - 2, checkY) >= 140 &&
          alphaAt(cx + 2, checkY) >= 140
        ) {
          runs.push({ cx, bottomY: by, width: runW });
        }
      }
    }

    if (runs.length === 0) return dripAnchors;

    const minSpacing = Math.max(18, wordW * 0.22);
    const maxCount = wordW > 120 ? 3 : 2;
    const chosen: { cx: number; bottomY: number; width: number }[] = [];
    const targetFracs = maxCount === 3 ? [0.18, 0.52, 0.84] : [0.28, 0.72];

    for (const frac of targetFracs) {
      const targetX = padX + wordW * frac;
      let best: { cx: number; bottomY: number; width: number } | null = null;
      let bestDist = Infinity;
      for (const r of runs) {
        if (chosen.some((c) => Math.abs(c.cx - r.cx) < minSpacing)) continue;
        const d = Math.abs(r.cx - targetX);
        if (d < bestDist) {
          bestDist = d;
          best = r;
        }
      }
      if (best) chosen.push(best);
    }

    const seed = (rowParity * 37 + wordIdx * 53) & 127;
    chosen.forEach((r, idx) => {
      const h1 = Math.abs(Math.sin(seed * 1.7 + idx * 4.3));
      const h2 = Math.abs(Math.cos(seed * 2.1 + idx * 3.1));
      dripAnchors.push({
        relX: r.cx - padX,
        relY: r.bottomY - midY,
        maxLen: Math.max(14, Math.min(28, fontSize * (0.22 + h1 * 0.14))),
        baseW: Math.max(3.6, Math.min(5.8, fontSize * 0.056)),
        delaySec: idx * 0.125,
        durSec: 0.75 + h2 * 0.25,
        phase: idx * 2.1 + (seed % 7) * 0.4,
      });
    });

    return dripAnchors;
  };

  const isSpokenWordActive = (): boolean =>
    spokenWordMode === "on" || (spokenWordMode === "auto" && isYoutubeTranscript);

  // Lockstep Oklab palette & polarity interpolator (snaps on first frame, eases over PALETTE_TRANSITION_SEC)
  let paletteInitialized = false;
  let palElapsed = PALETTE_TRANSITION_SEC;
  let palFromBg: OklabColor = [0, 0, 0];
  let palFromFg: OklabColor = [1, 0, 0];
  let palFromAc1: OklabColor = [0.6, 0, 0];
  let palFromAc2: OklabColor = [0.6, 0, 0];
  let palFromAc3: OklabColor = [0.6, 0, 0];
  let palFromAc4: OklabColor = [0.6, 0, 0];
  let palFromAc5: OklabColor = [0.6, 0, 0];
  let palFromScrim = 0;

  let palTargetBgHex = "#0e0e0e";
  let palTargetFgHex = "#f4f2ee";
  let palTargetAc1Hex = "#f4f2ee";
  let palTargetAc2Hex = "#f4f2ee";
  let palTargetAc3Hex = "#f4f2ee";
  let palTargetAc4Hex = "#f4f2ee";
  let palTargetAc5Hex = "#f4f2ee";
  let palTargetScrim = 0;
  let palTargetBg: OklabColor = [0, 0, 0];
  let palTargetFg: OklabColor = [1, 0, 0];
  let palTargetAc1: OklabColor = [0.6, 0, 0];
  let palTargetAc2: OklabColor = [0.6, 0, 0];
  let palTargetAc3: OklabColor = [0.6, 0, 0];
  let palTargetAc4: OklabColor = [0.6, 0, 0];
  let palTargetAc5: OklabColor = [0.6, 0, 0];

  let curBgOklab: OklabColor = [0, 0, 0];
  let curFgOklab: OklabColor = [1, 0, 0];
  let curAc1Oklab: OklabColor = [0.6, 0, 0];
  let curAc2Oklab: OklabColor = [0.6, 0, 0];
  let curAc3Oklab: OklabColor = [0.6, 0, 0];
  let curAc4Oklab: OklabColor = [0.6, 0, 0];
  let curAc5Oklab: OklabColor = [0.6, 0, 0];
  let curBgHex = "#0e0e0e";
  let curFgHex = "#f4f2ee";
  let curAc1Hex = "#f4f2ee";
  let curAc2Hex = "#f4f2ee";
  let curAc3Hex = "#f4f2ee";
  let curAc4Hex = "#f4f2ee";
  let curAc5Hex = "#f4f2ee";
  let curScrimBright = 0;
  let lastBodyBg = "";
  let customBlobPalette: [string, string, string, string, string] | null = null;

  const applyPaletteTarget = (
    targetBg: string,
    targetFg: string,
    targetAc1: string,
    targetAc2: string,
    targetAc3: string,
    targetAc4: string,
    targetAc5: string,
    targetScrim: number
  ) => {
    const safeBg = targetBg === "transparent" ? "#0e0e0e" : targetBg;
    if (!paletteInitialized) {
      paletteInitialized = true;
      palTargetBgHex = safeBg;
      palTargetFgHex = targetFg;
      palTargetAc1Hex = targetAc1;
      palTargetAc2Hex = targetAc2;
      palTargetAc3Hex = targetAc3;
      palTargetAc4Hex = targetAc4;
      palTargetAc5Hex = targetAc5;
      palTargetScrim = targetScrim;
      palTargetBg = hexToOklab(safeBg);
      palTargetFg = hexToOklab(targetFg);
      palTargetAc1 = hexToOklab(targetAc1);
      palTargetAc2 = hexToOklab(targetAc2);
      palTargetAc3 = hexToOklab(targetAc3);
      palTargetAc4 = hexToOklab(targetAc4);
      palTargetAc5 = hexToOklab(targetAc5);
      curBgOklab = palTargetBg;
      curFgOklab = palTargetFg;
      curAc1Oklab = palTargetAc1;
      curAc2Oklab = palTargetAc2;
      curAc3Oklab = palTargetAc3;
      curAc4Oklab = palTargetAc4;
      curAc5Oklab = palTargetAc5;
      curBgHex = safeBg;
      curFgHex = targetFg;
      curAc1Hex = targetAc1;
      curAc2Hex = targetAc2;
      curAc3Hex = targetAc3;
      curAc4Hex = targetAc4;
      curAc5Hex = targetAc5;
      curScrimBright = targetScrim;
      palElapsed = PALETTE_TRANSITION_SEC;
      return;
    }

    if (
      safeBg !== palTargetBgHex ||
      targetFg !== palTargetFgHex ||
      targetAc1 !== palTargetAc1Hex ||
      targetAc2 !== palTargetAc2Hex ||
      targetAc3 !== palTargetAc3Hex ||
      targetAc4 !== palTargetAc4Hex ||
      targetAc5 !== palTargetAc5Hex ||
      targetScrim !== palTargetScrim
    ) {
      palFromBg = curBgOklab;
      palFromFg = curFgOklab;
      palFromAc1 = curAc1Oklab;
      palFromAc2 = curAc2Oklab;
      palFromAc3 = curAc3Oklab;
      palFromAc4 = curAc4Oklab;
      palFromAc5 = curAc5Oklab;
      palFromScrim = curScrimBright;

      palTargetBgHex = safeBg;
      palTargetFgHex = targetFg;
      palTargetAc1Hex = targetAc1;
      palTargetAc2Hex = targetAc2;
      palTargetAc3Hex = targetAc3;
      palTargetAc4Hex = targetAc4;
      palTargetAc5Hex = targetAc5;
      palTargetScrim = targetScrim;
      palTargetBg = hexToOklab(safeBg);
      palTargetFg = hexToOklab(targetFg);
      palTargetAc1 = hexToOklab(targetAc1);
      palTargetAc2 = hexToOklab(targetAc2);
      palTargetAc3 = hexToOklab(targetAc3);
      palTargetAc4 = hexToOklab(targetAc4);
      palTargetAc5 = hexToOklab(targetAc5);
      palElapsed = 0;
    }
  };

  const stepSurfacePalette = (
    dt: number,
    targetBg: string,
    targetFg: string,
    targetAc1: string,
    targetAc2: string,
    targetAc3: string,
    targetAc4: string,
    targetAc5: string,
    targetScrim: number
  ) => {
    applyPaletteTarget(
      targetBg,
      targetFg,
      targetAc1,
      targetAc2,
      targetAc3,
      targetAc4,
      targetAc5,
      targetScrim
    );

    if (palElapsed < PALETTE_TRANSITION_SEC) {
      palElapsed = Math.min(PALETTE_TRANSITION_SEC, palElapsed + dt);
      const u = easeOutCubic(palElapsed / PALETTE_TRANSITION_SEC);
      if (palElapsed >= PALETTE_TRANSITION_SEC) {
        curBgOklab = palTargetBg;
        curFgOklab = palTargetFg;
        curAc1Oklab = palTargetAc1;
        curAc2Oklab = palTargetAc2;
        curAc3Oklab = palTargetAc3;
        curAc4Oklab = palTargetAc4;
        curAc5Oklab = palTargetAc5;
        curBgHex = palTargetBgHex;
        curFgHex = palTargetFgHex;
        curAc1Hex = palTargetAc1Hex;
        curAc2Hex = palTargetAc2Hex;
        curAc3Hex = palTargetAc3Hex;
        curAc4Hex = palTargetAc4Hex;
        curAc5Hex = palTargetAc5Hex;
        curScrimBright = palTargetScrim;
      } else {
        curBgOklab = lerpOklab(palFromBg, palTargetBg, u);
        curFgOklab = lerpOklab(palFromFg, palTargetFg, u);
        curAc1Oklab = lerpOklab(palFromAc1, palTargetAc1, u);
        curAc2Oklab = lerpOklab(palFromAc2, palTargetAc2, u);
        curAc3Oklab = lerpOklab(palFromAc3, palTargetAc3, u);
        curAc4Oklab = lerpOklab(palFromAc4, palTargetAc4, u);
        curAc5Oklab = lerpOklab(palFromAc5, palTargetAc5, u);
        curBgHex = oklabToHex(curBgOklab);
        curFgHex = oklabToHex(curFgOklab);
        curAc1Hex = oklabToHex(curAc1Oklab);
        curAc2Hex = oklabToHex(curAc2Oklab);
        curAc3Hex = oklabToHex(curAc3Oklab);
        curAc4Hex = oklabToHex(curAc4Oklab);
        curAc5Hex = oklabToHex(curAc5Oklab);
        curScrimBright = palFromScrim + (palTargetScrim - palFromScrim) * u;
      }
    }

    if (!isOverlay && typeof document !== "undefined" && curBgHex !== lastBodyBg) {
      lastBodyBg = curBgHex;
      document.body.style.background = curBgHex;
    }
  };

  let activeFont: DisplayFont = getSavedDisplayFont();
  let lastTrackKey = "";
  let artSourceState: "ok" | "fallback" | "none" = "none";
  let artUrlState: string | null = null;
  let artLoadSeq = 0;
  let artIntroTriggeredForTrack = false;
  let artIntroActive = false;
  let artIntroElapsedSec = 0;
  let artIntroSide: 1 | -1 = 1;
  let introInstrumentalSec = 0;
  let titleAbsorbTriggeredForTrack = false;
  let titleAbsorbActive = false;
  let titleAbsorbElapsedSec = 0;
  let titleAbsorbSide: 1 | -1 = 1;

  if (activeFont.family) {
    void loadDisplayFont(activeFont).then(() => {
      layoutDirty = true;
    });
  }
  let lastLineText = "";
  let lastRenderMs = performance.now();
  let smoothedProgress = 0;
  let lineCounter = 0;
  let lastMove: LayoutMove = "poster-knockout";
  let instrumentalGapSec = 0;
  let gapElapsedMs = 0;
  let titleCardAlpha = 0;
  let camScale = 1.0;
  let camOffsetX = 0;
  let camOffsetY = 0;
  let camTilt = 0;
  let camScaleVel = 0;
  let camVelX = 0;
  let camVelY = 0;
  let camTiltVel = 0;
  let camHandTime = 0;
  let camMotionBlurAmt = 0;
  let camAimX = 0;
  let camAimY = 0;
  let camAimInit = false;
  let renderCamScale = 1.0;
  let renderCamOffsetX = 0;
  let renderCamOffsetY = 0;
  let renderCamTilt = 0;
  let renderCamScaleVel = 0;
  let renderCamVelX = 0;
  let renderCamVelY = 0;
  let renderCamTiltVel = 0;
  let renderCamMotionBlurAmt = 0;
  let camStepClockSec = 0;
  let lastCamStepTick = -1;
  let lastFocalZoomSec = -FOCAL_ZOOM_COOLDOWN_SEC * 2;
  let focalTarget: FocalZoomTarget | null = null;
  let lastZoomWord = "";
  let lastTiltDir: 1 | -1 = 1;
  let tiltStyleIdx = 0;

  const pickNextCameraTilt = (): { tiltBias: number; tiltStyle: CameraTiltStyle } => {
    lastTiltDir = lastTiltDir === 1 ? -1 : 1;
    tiltStyleIdx = (tiltStyleIdx + (Math.random() < 0.35 ? 2 : 1)) % CAMERA_TILT_STYLES.length;
    return {
      tiltBias: lastTiltDir * (0.018 + Math.random() * 0.016),
      tiltStyle: CAMERA_TILT_STYLES[tiltStyleIdx],
    };
  };

  const syncRenderCameraPose = () => {
    renderCamScale = camScale;
    renderCamOffsetX = camOffsetX;
    renderCamOffsetY = camOffsetY;
    renderCamTilt = camTilt;
    renderCamScaleVel = camScaleVel;
    renderCamVelX = camVelX;
    renderCamVelY = camVelY;
    renderCamTiltVel = camTiltVel;
    renderCamMotionBlurAmt = camMotionBlurAmt;
  };

  const camBlurCanvas = document.createElement("canvas");
  const camBlurCtx = camBlurCanvas.getContext("2d");

  const startCameraRelease = () => {
    // Keep live camera position, tilt & velocities so springs glide smoothly back to neutral.
    focalTarget = null;
    camAimInit = false;
  };

  const applyRenderCameraTransform = (c: CanvasRenderingContext2D) => {
    if (
      Math.abs(renderCamScale - 1) > 0.0005 ||
      Math.abs(renderCamOffsetX) > 0.05 ||
      Math.abs(renderCamOffsetY) > 0.05 ||
      Math.abs(renderCamTilt) > 0.0002
    ) {
      c.translate(width * 0.5 + renderCamOffsetX, height * 0.5 + renderCamOffsetY);
      c.rotate(renderCamTilt);
      c.scale(renderCamScale, renderCamScale);
      c.translate(-width * 0.5, -height * 0.5);
    }
  };

  const stepCamera = (
    dt: number,
    isPlaying: boolean,
    sceneForFollow: SceneSnapshot | null
  ): void => {
    if (focalTarget && focalTarget.triggered) {
      if (isPlaying) {
        focalTarget.elapsedSec += dt;
        camHandTime += dt;
      }
      // Let every shot linger for its full hover & tilt beat before drifting back out
      if (focalTarget.elapsedSec >= FOCAL_MAX_ACTIVE_SEC) {
        startCameraRelease();
      }
    }

    if (focalTarget && focalTarget.triggered) {
      const sameScene = sceneForFollow !== null && focalTarget.scene === sceneForFollow;
      const t = focalTarget.elapsedSec;
      // Act 0: subtle anticipation pull-back before diving into the focal word
      const antU = Math.max(0, Math.min(1, t / FOCAL_ANTICIPATION_SEC));
      const antDip = t < FOCAL_ANTICIPATION_SEC ? Math.sin(antU * Math.PI) : 0;
      const moveT = Math.max(0, t - FOCAL_ANTICIPATION_SEC);
      // Act 1: silky dolly-in (smooth acceleration & gentle deceleration onto mark)
      const env = moveT < FOCAL_ATTACK_SEC ? smoothstepRange(0, FOCAL_ATTACK_SEC, moveT) : 1.0;
      // Act 2: staggered Dutch tilt variety & gentle handheld hover breathing
      const hoverEnv = smoothstepRange(0.35, 0.85, moveT);

      if (!camAimInit) {
        camAimX = focalTarget.wx;
        camAimY = focalTarget.wy;
        camAimInit = true;
      }
      let followBlend = 0;
      let baseAimX = focalTarget.wx;
      let baseAimY = focalTarget.wy;
      if (sameScene) {
        // Scale wipe-follow span slightly when follow multiplier exceeds 1x
        const followSpan = 0.22 * Math.max(1, cameraFollowX, cameraFollowY);
        const followCap = Math.min(sceneForFollow.progress, focalTarget.wEnd + followSpan);
        followBlend = smoothstepRange(
          focalTarget.wEnd,
          Math.min(1, focalTarget.wEnd + followSpan),
          followCap
        );
        const sweepPt = sampleSweepPosition(
          sceneForFollow.layout,
          sceneForFollow.move,
          followCap,
          width,
          height
        );
        baseAimX = focalTarget.wx + (sweepPt.x - focalTarget.wx) * followBlend * cameraFollowX;
        baseAimY = focalTarget.wy + (sweepPt.y - focalTarget.wy) * followBlend * cameraFollowY;
      }

      // Smooth opposite-side counter-pan before pulling out (zoom right -> drift left, and vice versa)
      const dxFromCenter = focalTarget.wx - width * 0.5;
      const zoomDir =
        Math.abs(dxFromCenter) >= width * 0.04
          ? dxFromCenter > 0
            ? 1
            : -1
          : focalTarget.tiltBias >= 0
            ? 1
            : -1;
      const counterPanEnv = smoothstepRange(1.25, 2.55, moveT);
      const counterTargetX = width * 0.5 - zoomDir * width * 0.14;
      const desiredAimX = baseAimX + (counterTargetX - baseAimX) * counterPanEnv;
      const aimAlpha = 1 - Math.exp(-2.8 * dt);
      camAimX += (desiredAimX - camAimX) * aimAlpha;
      camAimY += (baseAimY - camAimY) * aimAlpha;

      const lensBreath = 0.014 * Math.sin(camHandTime * 1.35) * hoverEnv;
      const trackScaleMul = 1 - 0.06 * followBlend;
      const scaledDelta = (focalTarget.maxScale - 1.0) * cameraZoomDepth;
      const pullBackScale = -0.042 * antDip * Math.min(1.25, 0.65 + 0.35 * cameraZoomDepth);
      const targetScale =
        1.0 +
        pullBackScale +
        scaledDelta * env * trackScaleMul +
        lensBreath * Math.min(1.4, cameraZoomDepth);
      const panFactor = Math.min(0.72, 0.48 * (0.65 + 0.35 * cameraZoomDepth)) * env;
      const maxX =
        width *
        Math.min(
          0.32,
          0.16 * (0.7 + 0.3 * cameraZoomDepth) * Math.max(1, 0.65 + 0.35 * cameraFollowX)
        );
      const maxY =
        height *
        Math.min(
          0.28,
          0.14 * (0.7 + 0.3 * cameraZoomDepth) * Math.max(1, 0.65 + 0.35 * cameraFollowY)
        );

      const zoomIntensity = Math.max(0, Math.min(1, (camScale - 1.0) / 0.14));
      const hoverWeight = zoomIntensity * (0.45 + 0.55 * hoverEnv);
      const handX =
        (Math.sin(camHandTime * 0.85 + focalTarget.handPhaseX) * 4.2 +
          Math.sin(camHandTime * 1.15 + focalTarget.handPhaseX * 1.7) * 1.6) *
        hoverWeight;
      const handY =
        (Math.cos(camHandTime * 0.65 + focalTarget.handPhaseY) * 3.0 +
          Math.sin(camHandTime * 1.05 + focalTarget.handPhaseY * 1.3) * 1.2) *
        hoverWeight;
      const profileTilt = evalCameraTiltProfile(focalTarget.tiltStyle, moveT, focalTarget.tiltBias);
      const handTilt =
        (Math.sin(camHandTime * 0.78 + focalTarget.handPhaseTilt) * 0.0065 +
          Math.sin(camHandTime * 1.42 + focalTarget.handPhaseTilt * 1.7) * 0.0032) *
        hoverWeight;
      const panBank = Math.max(-0.008, Math.min(0.008, -camVelX * 0.00001));
      const antShiftX = zoomDir * width * 0.016 * antDip;

      const targetOffX =
        Math.max(-maxX, Math.min(maxX, (width * 0.5 - camAimX) * panFactor)) + handX + antShiftX;
      const targetOffY =
        Math.max(-maxY, Math.min(maxY, (height * 0.5 - camAimY) * panFactor)) + handY;
      const targetTilt = (profileTilt + handTilt + panBank) * cameraTiltStrength;

      const scaleOmega = t < FOCAL_ANTICIPATION_SEC ? 7.8 : 5.6;
      const panOmega = 4.4 - 1.2 * followBlend;
      [camScale, camScaleVel] = stepSpringScalar(camScale, camScaleVel, targetScale, scaleOmega, 0.96, dt);
      [camOffsetX, camVelX] = stepSpringScalar(camOffsetX, camVelX, targetOffX, panOmega, 1.0, dt);
      [camOffsetY, camVelY] = stepSpringScalar(camOffsetY, camVelY, targetOffY, panOmega, 1.0, dt);
      [camTilt, camTiltVel] = stepSpringScalar(camTilt, camTiltVel, targetTilt, 3.6, 0.94, dt);
    } else {
      // Act 3: unhurried, staggered pull-out with fading handheld breath & delayed horizon level
      const zoomIntensity = Math.max(0, Math.min(1, (camScale - 1.0) / 0.14));
      if (isPlaying && zoomIntensity > 0.01) {
        camHandTime += dt;
      }
      const retX = Math.sin(camHandTime * 0.75) * 2.2 * zoomIntensity;
      const retY = Math.cos(camHandTime * 0.62) * 1.6 * zoomIntensity;

      [camScale, camScaleVel] = stepSpringScalar(camScale, camScaleVel, 1.0, 1.55, 1.0, dt);
      [camOffsetX, camVelX] = stepSpringScalar(camOffsetX, camVelX, retX, 1.65, 1.0, dt);
      [camOffsetY, camVelY] = stepSpringScalar(camOffsetY, camVelY, retY, 1.65, 1.0, dt);
      [camTilt, camTiltVel] = stepSpringScalar(camTilt, camTiltVel, 0, 1.35, 1.0, dt);

      if (
        Math.abs(camScale - 1) < 0.0004 &&
        Math.abs(camScaleVel) < 0.002 &&
        Math.abs(camOffsetX) < 0.15 &&
        Math.abs(camOffsetY) < 0.15 &&
        Math.abs(camVelX) < 0.5 &&
        Math.abs(camVelY) < 0.5 &&
        Math.abs(camTilt) < 0.0003
      ) {
        camScale = 1.0;
        camScaleVel = 0;
        camOffsetX = 0;
        camOffsetY = 0;
        camVelX = 0;
        camVelY = 0;
        camTilt = 0;
        camTiltVel = 0;
        lastZoomWord = "";
      }
    }

    const refDim = Math.min(width, height);
    const motionSpeed =
      Math.hypot(camVelX, camVelY) +
      Math.abs(camScaleVel) * refDim * 0.55 +
      Math.abs(camTiltVel) * refDim * 0.35;
    camMotionBlurAmt = Math.max(0, Math.min(1, (motionSpeed - 55) / 420));

    camStepClockSec += dt;
    if (!cameraOnThrees) {
      syncRenderCameraPose();
    } else {
      const camTick = Math.floor(camStepClockSec * 8);
      const settledNeutral =
        camScale === 1.0 &&
        camOffsetX === 0 &&
        camOffsetY === 0 &&
        camTilt === 0 &&
        camMotionBlurAmt === 0;
      if (camTick !== lastCamStepTick || settledNeutral) {
        lastCamStepTick = camTick;
        syncRenderCameraPose();
      }
    }
  };
  let moodSnapshot: MoodSnapshot = {
    moodTarget: 0,
    moodValence: 0,
    reactivityScale: 1.0,
    saturationScale: 1.0,
    lyricScore: 0,
    energyScore: 0,
    brightnessScore: 0,
    beatScore: 0,
    pacingScore: 0,
  };
  let currentGapStage: GapStage = "active";

  // Polarity hold cooldown state (reset on track change)
  let activeSurfaceBg: string | null = null;
  let activeSurfaceFg: string | null = null;
  let lastPolarityFlipSec = -POLARITY_MIN_HOLD_SEC * 2;
  let linesSincePolarityFlip = 0;
  let dropBypassArmed = false;
  let prevDropFlash = 0;

  let activeScene: SceneSnapshot | null = null;
  let outgoingScene: SceneSnapshot | null = null;
  let wipeStartSec = -SHUTTER_WIPE_SEC * 2;
  let wipeDir: WipeDir = "ltr";
  let wipeColor = "#f4f2ee";

  const smoothBand = (curr: number, target: number, dtScale: number): number => {
    const k = target > curr ? ATTACK_PER_FRAME : RELEASE_PER_FRAME;
    const alpha = 1 - Math.pow(1 - k, dtScale);
    return Math.max(0, Math.min(1, curr + (target - curr) * alpha));
  };

  const pickNextMove = (
    currentPreset: PresetId,
    prevMove: LayoutMove,
    highEnergy: boolean,
    spokenWord = false
  ): Exclude<LayoutMove, "instrumental-poster"> => {
    if (spokenWord) {
      return "poster-knockout";
    }
    if (isOverlay) {
      return prevMove === "poster-knockout" ? "staggered-cascade" : "poster-knockout";
    }
    const allowed: readonly LayoutMove[] = PRESETS[currentPreset].moves;
    const candidates = allowed.filter(
      (m): m is Exclude<LayoutMove, "instrumental-poster"> =>
        m !== "instrumental-poster" && m !== prevMove
    );
    if (highEnergy && candidates.includes("inverted-impact")) {
      return "inverted-impact";
    }
    return (
      candidates[lineCounter % candidates.length] ??
      (currentPreset === "editorial-stack" ? "staggered-cascade" : "poster-knockout")
    );
  };

  const makeScene = (
    c: CanvasRenderingContext2D,
    move: Exclude<LayoutMove, "instrumental-poster">,
    rawLine: string,
    theme: ResolvedTheme,
    nowSec: number,
    initialProgress: number,
    spokenWord = false
  ): SceneSnapshot => {
    const isCascade = !spokenWord && move === "staggered-cascade";
    const scaleMult = isOverlay ? overlayTextScale : 1.0;
    const targetW = spokenWord
      ? isOverlay
        ? Math.min(width * 0.90, width * 0.84 * scaleMult)
        : width * 0.78
      : isOverlay
        ? Math.min(width * 0.88, width * 0.80 * scaleMult)
        : width * (isCascade ? 0.72 : 0.84);
    const maxH = spokenWord
      ? isOverlay
        ? Math.min(height * 0.78, height * 0.72 * scaleMult)
        : height * 0.70
      : isOverlay
        ? Math.min(height * 0.72, height * 0.66 * scaleMult)
        : height * 0.74;
    const detectedPack = detectLanguagePack(rawLine);
    if (detectedPack.script !== "latin") {
      void ensureLanguageFontsLoaded(detectedPack).then(() => {
        layoutDirty = true;
      });
    }
    const layout = buildFullFrameLayout(c, rawLine, targetW, maxH, activeFont, spokenWord);

    const accent = presetId === "high-contrast" ? "#ffe600" : theme.accent;
    const useAltBar = lineCounter % 2 === 1;

    let bgHex = "#0e0e0e";
    let fgHex = "#f4f2ee";
    let barColor = useAltBar ? accent : "#f4f2ee";
    let barInk: string = pickInkForBg(barColor);

    if (isOverlay) {
      // Never flip to light/inverted cards in transparent overlay mode; keep cream text crisp
      bgHex = "transparent";
      fgHex = "#f4f2ee";
      barColor = accent;
      barInk = "#111111";
    } else if (move === "staggered-cascade") {
      const lightSurface = lineCounter % 2 === 0;
      bgHex = lightSurface ? "#ebe5dc" : "#111519";
      fgHex = lightSurface ? "#111519" : "#ebe5dc";
      barColor = theme.mutedAccent;
      barInk = pickInkForBg(barColor);
    } else if (move === "inverted-impact") {
      bgHex = useAltBar ? accent : "#f4f2ee";
      fgHex = "#0e0e0e";
      barColor = "#0e0e0e";
      barInk = bgHex;
    } else if (!theme.isLightBg && presetId !== "high-contrast") {
      bgHex = theme.bg;
    }

    if (!isOverlay) {
      if (activeSurfaceBg === null || activeSurfaceFg === null) {
        activeSurfaceBg = bgHex;
        activeSurfaceFg = fgHex;
        lastPolarityFlipSec = nowSec;
        linesSincePolarityFlip = 0;
        dropBypassArmed = false;
      } else {
        linesSincePolarityFlip += 1;
        if (bgHex !== activeSurfaceBg) {
          const elapsed = nowSec - lastPolarityFlipSec;
          const stdReady =
            elapsed >= POLARITY_MIN_HOLD_SEC &&
            linesSincePolarityFlip >= POLARITY_MIN_LINES;
          const dropReady =
            dropBypassArmed && elapsed >= POLARITY_DROP_BYPASS_SEC;
          if (stdReady || dropReady) {
            activeSurfaceBg = bgHex;
            activeSurfaceFg = fgHex;
            lastPolarityFlipSec = nowSec;
            linesSincePolarityFlip = 0;
            dropBypassArmed = false;
          } else {
            bgHex = activeSurfaceBg;
            fgHex = activeSurfaceFg;
          }
        }
      }
    }

    const driftMatch = detectLineDrift(rawLine, detectedPack);

    return {
      move,
      layout,
      bgHex,
      fgHex,
      accentHex: move === "staggered-cascade" ? theme.mutedAccent : accent,
      barColor,
      barInk,
      progress: initialProgress,
      enteredAtSec: nowSec,
      playAgeSec: 0,
      rowParity: lineCounter,
      driftDir: driftMatch ? driftMatch.direction : "none",
      driftPhrase: driftMatch ? driftMatch.phrase : "",
      driftTriggerProgress: driftMatch ? driftMatch.triggerProgress : 1,
      driftTriggered: false,
      driftAgeSec: 0,
      driftDist: 0,
      punctTriggerProgress: layout.punctTriggerProgress,
      punctPhase: "idle",
      punctWindupSec: 0,
      punctVal: 0,
      punctVel: 0,
      ellipsisAgeSec: 0,
      ellipsisTriggered: false,
      airQuotes: layout.airQuotePairs.map(() => ({ triggered: false, elapsedSec: 0 })),
      wordEffects: matchLineWordEffects(
        layout.rows,
        layout.totalChars,
        maxEffectsPerLine,
        layout.pack,
        layout.isRtl
      ),
    };
  };

  const drawInkBackdrop = (c: CanvasRenderingContext2D, alpha: number) => {
    const canDrawInk = inkEnabled && inkBlob.isAvailable() && alpha > 0.005;
    const effectiveAlpha = canDrawInk ? (isOverlay ? alpha * overlayInkOpacity : alpha) : 0;
    if (!isOverlay) {
      polaroidFall.drawBehindBlobs(
        c,
        canDrawInk && effectiveAlpha > 0.005 ? inkBlob.canvas : null,
        curBgHex
      );
    }
    if (!canDrawInk || effectiveAlpha <= 0.005) return;
    c.save();
    c.globalAlpha = Math.max(0, Math.min(1, effectiveAlpha));
    c.drawImage(inkBlob.canvas, 0, 0, width, height);
    c.restore();
    if (!isOverlay && artIntroActive && artAbsorb.isAvailable() && artAbsorb.hasTexture()) {
      c.save();
      c.drawImage(artAbsorb.canvas, 0, 0, width, height);
      c.restore();
    }
    if (!isOverlay && titleAbsorbActive && titleAbsorb.isAvailable() && titleAbsorb.hasTexture()) {
      c.save();
      c.drawImage(titleAbsorb.canvas, 0, 0, width, height);
      c.restore();
    }
    if (!isOverlay) {
      polaroidFall.drawBehind(c);
    }
  };

  let dropFlashIntensity = 0;

  const drawDropBacklight = (
    c: CanvasRenderingContext2D,
    accentHex: string,
    bgHex: string
  ) => {
    if (dropFlashIntensity <= 0.0005) return;

    let flashColor: string;
    let peakAlpha: number;
    if (isOverlay) {
      if (overlayBackdropBright) {
        flashColor = blendHex(accentHex, "#22242a", 0.45);
        peakAlpha = 0.18;
      } else {
        flashColor = blendHex("#f4f2ee", accentHex, 0.28);
        peakAlpha = 0.20;
      }
    } else if (!isDarkHex(bgHex)) {
      flashColor = blendHex("#f4f2ee", accentHex, 0.35);
      peakAlpha = 0.22;
    } else {
      flashColor = blendHex("#f4f2ee", accentHex, 0.24);
      peakAlpha = 0.32;
    }

    const endTaper = Math.min(1, dropFlashIntensity / 0.025);
    const flashAlpha = peakAlpha * dropFlashIntensity * endTaper;
    if (flashAlpha <= 0.0005) return;

    if (dropBacklight.render(width, height, flashColor, flashAlpha, isOverlay)) {
      c.save();
      c.drawImage(dropBacklight.canvas, 0, 0, width, height);
      c.restore();
    } else {
      dropBacklight.drawFallback(c, width, height, flashColor, flashAlpha, isOverlay);
    }
  };

  const drawScene = (
    c: CanvasRenderingContext2D,
    s: SceneSnapshot,
    nowSec: number,
    holdSettleY = 0,
    holdScale = 1,
    exitT = 0,
    applyCamera = false,
    textOnly = false,
    alphaOverride = 1,
    featherRatio = FEATHER_RATIO_ESTIMATED,
    suppressCamBlur = false
  ) => {
    const { layout, progress } = s;
    const bgHex = curBgHex;
    const fgHex = curFgHex;
    const accentHex = s.move === "staggered-cascade" ? curAc2Hex : curAc1Hex;

    if (!textOnly) {
      // Crisp full-bleed solid surface (or transparent clear in desktop overlay mode)
      if (isOverlay) {
        c.clearRect(0, 0, width, height);
      } else {
        c.fillStyle = bgHex;
        c.fillRect(0, 0, width, height);
      }

      // Subtle swirling liquid ink blob behind active typography (keeps contrast crisp)
      drawDropBacklight(c, accentHex, bgHex);
      drawInkBackdrop(c, s.move === "inverted-impact" ? blobAlpha * 0.65 : blobAlpha);

      // Falling monochrome vector icons render behind lyric text & over ink blob
      if (iconsEnabled) {
        paperIcons.draw(c, fgHex);
      }
    }

    if (layout.rows.length === 0 || exitT >= 1) return;

    const exitEase = exitT > 0 ? 1 - Math.pow(1 - exitT, 3) : 0;
    const textAlpha = Math.max(0, 1 - exitEase) * alphaOverride;
    if (textAlpha <= 0.005) return;

    const ageSec = Math.max(0, nowSec - s.enteredAtSec);
    const useCalmFade = transitionMode === "fade";
    const fadeEase = textOnly
      ? 1
      : useCalmFade
        ? easeOutCubic(Math.min(1, ageSec / LINE_FADE_IN_SEC))
        : 1;
    const fadeSettleY = 0;
    c.save();
    c.globalAlpha = textAlpha * fadeEase;
    const useOverlayBacking = isOverlay && !textOnly && overlayTextBacking;
    // Back-to-front shutter motion blur (continuous opacity at blurMix = 0, zero highlight flash)
    if (applyCamera && !suppressCamBlur && renderCamMotionBlurAmt > 0.04 && camBlurCtx) {
      const bw = Math.max(1, Math.round(width * dpr));
      const bh = Math.max(1, Math.round(height * dpr));
      if (camBlurCanvas.width !== bw || camBlurCanvas.height !== bh) {
        camBlurCanvas.width = bw;
        camBlurCanvas.height = bh;
      }
      camBlurCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      camBlurCtx.clearRect(0, 0, width, height);
      drawScene(
        camBlurCtx,
        s,
        nowSec,
        holdSettleY,
        holdScale,
        exitT,
        false,
        true,
        alphaOverride,
        featherRatio,
        true
      );
      const blurMix = Math.max(0, Math.min(1, (renderCamMotionBlurAmt - 0.04) / 0.96));
      const shutterSec = 0.036 * renderCamMotionBlurAmt;
      const ghostAlphas = [0.3, 0.22, 0.15, 0.1];
      for (let k = ghostAlphas.length; k >= 1; k--) {
        const dtTap = (k / ghostAlphas.length) * shutterSec;
        const tScale = Math.max(0.85, renderCamScale - renderCamScaleVel * dtTap);
        const tOffX = renderCamOffsetX - renderCamVelX * dtTap;
        const tOffY = renderCamOffsetY - renderCamVelY * dtTap;
        const tTilt = renderCamTilt - renderCamTiltVel * dtTap;
        c.save();
        c.globalAlpha = ghostAlphas[k - 1] * blurMix * textAlpha * fadeEase;
        c.translate(width * 0.5 + tOffX, height * 0.5 + tOffY);
        c.rotate(tTilt);
        c.scale(tScale, tScale);
        c.translate(-width * 0.5, -height * 0.5);
        c.drawImage(camBlurCanvas, 0, 0, width, height);
        c.restore();
      }
      c.save();
      c.globalAlpha = (1.0 - 0.12 * blurMix) * textAlpha * fadeEase;
      c.translate(width * 0.5 + renderCamOffsetX, height * 0.5 + renderCamOffsetY);
      c.rotate(renderCamTilt);
      c.scale(renderCamScale, renderCamScale);
      c.translate(-width * 0.5, -height * 0.5);
      c.drawImage(camBlurCanvas, 0, 0, width, height);
      c.restore();
      c.restore();
      return;
    }
    if (applyCamera) {
      applyRenderCameraTransform(c);
    }
    if (Math.abs(holdScale - 1) > 0.0005) {
      c.translate(width * 0.5, height * 0.5);
      c.scale(holdScale, holdScale);
      c.translate(-width * 0.5, -height * 0.5);
    }
    const primaryFx = s.wordEffects[0] ?? null;
    if (primaryFx && Math.abs(primaryFx.verseLift) > 0.0004) {
      const vs = 1 + primaryFx.verseLift;
      c.translate(width * 0.5, height * 0.5);
      c.scale(vs, vs);
      c.translate(-width * 0.5, -height * 0.5);
    }
    if (s.driftDir !== "none" && s.driftDist > 0.05) {
      const swayT = Math.min(1, s.driftAgeSec / DRIFT_EASE_IN_SEC);
      const sway = Math.sin(s.driftAgeSec * DRIFT_SWAY_FREQ_RAD) * DRIFT_SWAY_AMP_PX * swayT;
      let dx = 0;
      let dy = 0;
      if (s.driftDir === "down") {
        dx = sway;
        dy = s.driftDist;
      } else if (s.driftDir === "up") {
        dx = sway;
        dy = -s.driftDist;
      } else if (s.driftDir === "left") {
        dx = -s.driftDist;
        dy = sway;
      } else if (s.driftDir === "right") {
        dx = s.driftDist;
        dy = sway;
      }
      c.translate(dx, dy);
    }
    c.font = layout.fontCss;
    setLetterSpacing(c, layout.letterSpacingCss);
    c.textBaseline = "middle";

    // Text-hugging feathered elliptical scrim (Overlay Mode only, when Text Backing is ON)
    if (useOverlayBacking && layout.rows.length > 0) {
      const topY = height * 0.5 - layout.totalHeight * 0.5 + holdSettleY;
      let minX = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      const isCascade = s.move === "staggered-cascade";
      for (let i = 0; i < layout.rows.length; i++) {
        const r = layout.rows[i];
        const rLeft = isCascade
          ? computeCascadeRowLeft(i, layout.rows, width)
          : width * 0.5 - r.width * 0.5;
        minX = Math.min(minX, rLeft);
        maxX = Math.max(maxX, rLeft + r.width);
      }
      if (Number.isFinite(minX) && Number.isFinite(maxX)) {
        const cx = (minX + maxX) * 0.5;
        const cy = topY + layout.totalHeight * 0.5;
        const rawRx = Math.max(80, (maxX - minX) * 0.5 + layout.fontSize * 1.15);
        const rawRy = Math.max(54, layout.totalHeight * 0.5 + layout.fontSize * 0.95);
        const rx = Math.max(40, Math.min(rawRx, cx - 4, width - cx - 4));
        const ry = Math.max(36, Math.min(rawRy, cy - 4, height - cy - 4));

        const inkScale = 0.55 + 0.45 * overlayInkOpacity;
        const sb = Math.max(0, Math.min(1, curScrimBright));
        const peak =
          (OVERLAY_SCRIM_DARK_PEAK + (OVERLAY_SCRIM_LIGHT_PEAK - OVERLAY_SCRIM_DARK_PEAK) * sb) *
          inkScale;
        const sr = Math.round(10 + (246 - 10) * sb);
        const sg = Math.round(10 + (244 - 10) * sb);
        const sbl = Math.round(13 + (238 - 13) * sb);
        const rgb = `${sr}, ${sg}, ${sbl}`;

        c.save();
        c.translate(cx, cy);
        c.scale(rx, ry);
        const scrim = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        scrim.addColorStop(0.0, `rgba(${rgb}, ${peak.toFixed(3)})`);
        scrim.addColorStop(0.35, `rgba(${rgb}, ${(peak * 0.72).toFixed(3)})`);
        scrim.addColorStop(0.62, `rgba(${rgb}, ${(peak * 0.32).toFixed(3)})`);
        scrim.addColorStop(0.82, `rgba(${rgb}, ${(peak * 0.08).toFixed(3)})`);
        scrim.addColorStop(1.0, `rgba(${rgb}, 0)`);
        c.fillStyle = scrim;
        c.fillRect(-1, -1, 2, 2);
        c.restore();
      }
    }

    // Soft glyph halo behind fills when Overlay Text Backing is ON (raw transparent when OFF)
    if (useOverlayBacking) {
      const sb = Math.max(0, Math.min(1, curScrimBright));
      const hr = Math.round(8 + (248 - 8) * sb);
      const hg = Math.round(8 + (246 - 8) * sb);
      const hb = Math.round(12 + (240 - 12) * sb);
      const ha = OVERLAY_HALO_DARK_ALPHA + (OVERLAY_HALO_LIGHT_ALPHA - OVERLAY_HALO_DARK_ALPHA) * sb;
      const hBlur = OVERLAY_HALO_DARK_BLUR + (OVERLAY_HALO_LIGHT_BLUR - OVERLAY_HALO_DARK_BLUR) * sb;
      c.shadowColor = `rgba(${hr}, ${hg}, ${hb}, ${ha.toFixed(3)})`;
      c.shadowBlur = hBlur;
      c.shadowOffsetX = 0;
      c.shadowOffsetY = 2 - sb;
    }

    const overlayStrokeW = useOverlayBacking
      ? Math.max(1.6, Math.min(2.4, layout.fontSize * 0.032))
      : 0;
    const paintFlattenedConnectedText = (
      text: string,
      x: number,
      y: number,
      fillStyle: string | CanvasGradient,
      align: CanvasTextAlign,
      boxLeft: number,
      boxWidth: number
    ) => {
      if (!shapedTextCtx) {
        c.fillStyle = fillStyle;
        c.fillText(text, x, y);
        return;
      }
      const padX = Math.max(24, Math.ceil(layout.fontSize * 0.35));
      const padY = Math.max(
        24,
        Math.ceil(Math.max(layout.maxAscent, layout.maxDescent) + layout.fontSize * 0.35)
      );
      const bufOriginX = Math.floor(boxLeft - padX);
      const bufOriginY = Math.floor(y - padY);
      const rawBufW = Math.max(16, Math.ceil(boxWidth + padX * 2));
      const rawBufH = Math.max(16, Math.ceil(padY * 2));
      const pw = Math.ceil(rawBufW * dpr);
      const ph = Math.ceil(rawBufH * dpr);
      const bufW = pw / dpr;
      const bufH = ph / dpr;

      if (shapedTextCanvas.width < pw || shapedTextCanvas.height < ph) {
        shapedTextCanvas.width = Math.max(shapedTextCanvas.width, pw);
        shapedTextCanvas.height = Math.max(shapedTextCanvas.height, ph);
      }

      // Clear only the active region at physical pixel scale.
      shapedTextCtx.setTransform(1, 0, 0, 1, 0, 0);
      shapedTextCtx.globalCompositeOperation = "source-over";
      shapedTextCtx.globalAlpha = 1;
      shapedTextCtx.clearRect(0, 0, pw, ph);

      // Translate into main-canvas logical coordinates so CanvasGradients align pixel-for-pixel.
      shapedTextCtx.setTransform(dpr, 0, 0, dpr, -bufOriginX * dpr, -bufOriginY * dpr);
      shapedTextCtx.font = c.font;
      setLetterSpacing(shapedTextCtx, "0px");
      if ("direction" in shapedTextCtx) {
        (shapedTextCtx as CanvasRenderingContext2D & { direction: string }).direction =
          layout.isRtl ? "rtl" : "ltr";
      }
      shapedTextCtx.textAlign = align;
      shapedTextCtx.textBaseline = "middle";

      // Pass 1: opaque white silhouette flattens overlapping Arabic/Urdu/Indic letter joins to alpha 1.0.
      shapedTextCtx.fillStyle = "#ffffff";
      shapedTextCtx.fillText(text, x, y);

      // Pass 2: composite target color/gradient uniformly through the unified silhouette (zero dark/bright seams).
      shapedTextCtx.globalCompositeOperation = "source-in";
      shapedTextCtx.fillStyle = fillStyle;
      shapedTextCtx.fillRect(bufOriginX, bufOriginY, bufW, bufH);
      shapedTextCtx.globalCompositeOperation = "source-over";

      c.drawImage(shapedTextCanvas, 0, 0, pw, ph, bufOriginX, bufOriginY, bufW, bufH);
    };

    const paintGlyph = (
      text: string,
      x: number,
      y: number,
      fillStyle: string | CanvasGradient,
      outlineStyle: string | CanvasGradient | null,
      boxLeftOverride?: number,
      boxWidthOverride?: number
    ) => {
      if (outlineStyle && overlayStrokeW > 0) {
        c.save();
        c.shadowColor = "transparent";
        c.shadowBlur = 0;
        c.shadowOffsetX = 0;
        c.shadowOffsetY = 0;
        c.strokeStyle = outlineStyle;
        c.lineWidth = overlayStrokeW;
        c.lineJoin = "round";
        c.miterLimit = 2;
        c.strokeText(text, x, y);
        c.restore();
      }
      if (layout.connectedScript) {
        const align = c.textAlign;
        const measuredW =
          boxWidthOverride !== undefined ? boxWidthOverride : c.measureText(text).width;
        const boxLeft =
          boxLeftOverride !== undefined
            ? boxLeftOverride
            : align === "right"
              ? x - measuredW
              : align === "center"
                ? x - measuredW * 0.5
                : x;
        paintFlattenedConnectedText(text, x, y, fillStyle, align, boxLeft, measuredW);
        return;
      }
      c.fillStyle = fillStyle;
      c.fillText(text, x, y);
    };

    const dimHex = hexToRgba(fgHex, s.move === "inverted-impact" ? 0.32 : 0.28);
    const moodAccent = scaleHexSaturation(accentHex, moodSnapshot.saturationScale);
    const leadingTint =
      s.move === "inverted-impact"
        ? hexToRgba(fgHex, 0.72)
        : moodAccent;

    const drawWordWithFx = (
      row: RowMetric,
      rowIdx: number,
      wi: number,
      wm: WordMetric,
      rowLeft: number,
      drawY: number,
      wordStyle: string | CanvasGradient,
      localP: number,
      outlineStyle: string | CanvasGradient | null
    ) => {
      const fx =
        s.wordEffects.find((e) => e.rowIdx === rowIdx && e.wordIdx === wi) ?? null;
      const isFxWord = fx !== null;
      const baseDrawX = rowLeft + wm.xOffset;

      if (!isFxWord || !fx || !fx.triggered) {
        // Subtle stepped "on 3s" base micro-motion on active words, damped to ~0.30x on function words
        if (!wm.colorSpec && localP > 0 && localP < 1 && row.width > 0) {
          const safeRowW = Math.max(1, row.width);
          const wStart = layout.isRtl
            ? 1 - (wm.xOffset + wm.width) / safeRowW
            : wm.xOffset / safeRowW;
          const wEnd = layout.isRtl
            ? 1 - wm.xOffset / safeRowW
            : (wm.xOffset + wm.width) / safeRowW;
          const wSpan = Math.max(0.04, wEnd - wStart);
          const rawCross = (localP - wStart) / wSpan;
          if (rawCross > 0 && rawCross < 1) {
            const crossQ = stepOnThrees(rawCross * 0.5) / 0.5;
            const bump = Math.sin(Math.max(0, Math.min(1, crossQ)) * Math.PI);
            const damp = isFunctionWord(wm.text, layout.pack) ? 0.3 : 1.0;
            const scale = 1 + 0.032 * bump * damp;
            const liftY = -2.0 * bump * damp;
            const tilt = (wi % 2 === 0 ? 1 : -1) * 0.012 * bump * damp;
            const cx = baseDrawX + wm.width * 0.5;
            c.save();
            c.translate(cx, drawY + liftY);
            c.rotate(tilt);
            c.scale(scale, scale);
            c.translate(-cx, -drawY);
            paintGlyph(wm.text, baseDrawX, drawY, wordStyle, outlineStyle);
            c.restore();
            return;
          }
        }
        paintGlyph(wm.text, baseDrawX, drawY, wordStyle, outlineStyle);
        return;
      }

      const renderShaderMaterial = (
        kind:
          | "wet-drip"
          | "fade-ghost"
          | "freeze"
          | "soft-blur"
          | "echo-plate"
          | "metallic-foil"
          | "crystal-facet"
          | "wood-block"
          | "chalk-dust",
        progressVal: number,
        overrideFillStyle?: string | CanvasGradient,
        drawAtX = baseDrawX,
        drawAtY = drawY,
        keepBufferOnly = false
      ): { padX: number; padW: number; padH: number } | null => {
        if (!wordMaterials.isAvailable() || progressVal <= 0.001) return null;
        const padX = Math.max(14, Math.ceil(layout.fontSize * 0.22));
        const padW = Math.max(16, Math.ceil(wm.width + padX * 2));
        const padH = Math.max(
          24,
          Math.ceil(Math.max(layout.fontSize * 1.65, (layout.maxAscent + layout.maxDescent) * 1.35 + 16))
        );
        const seedX = (s.rowParity * 41 + wi * 59) & 127;
        const seedY = (s.rowParity * 73 + wi * 31) & 127;
        const mCtx = wordMaterials.beginWord(padW, padH, dpr);
        if (!mCtx) return null;
        mCtx.font = layout.fontCss;
        setLetterSpacing(mCtx, layout.letterSpacingCss);
        mCtx.textAlign = "left";
        mCtx.textBaseline = "middle";
        const activeStyle = overrideFillStyle ?? wordStyle;
        // Align gradient fill cleanly inside offscreen buffer
        if (typeof activeStyle === "string") {
          mCtx.fillStyle = activeStyle;
          mCtx.fillText(wm.text, padX, padH * 0.5);
        } else {
          mCtx.save();
          mCtx.translate(-(baseDrawX - padX), 0);
          mCtx.fillStyle = activeStyle;
          mCtx.fillText(wm.text, baseDrawX, padH * 0.5);
          mCtx.restore();
        }
        wordMaterials.uploadWord();
        const ok = wordMaterials.render(
          kind,
          progressVal,
          stepOnThrees(fx.elapsedSec),
          padW,
          padH,
          dpr,
          seedX,
          seedY,
          isDarkHex(fgHex)
        );
        if (!ok) return null;
        if (!keepBufferOnly) {
          c.drawImage(wordMaterials.canvas, drawAtX - padX, drawAtY - padH * 0.5, padW, padH);
        }
        return { padX, padW, padH };
      };

      // Slipping risograph overprint stack (3 stepped plates on 3s with halftone/grain stipple)
      if (fx.kind === "echo" && fx.echoAlpha > 0.005) {
        let ux = 0;
        let uy = 0;
        if (fx.echoDir === "left") ux = -1;
        else if (fx.echoDir === "right") ux = 1;
        else if (fx.echoDir === "up") uy = -1;
        else uy = 1;
        // Slight perpendicular press-sheet slip
        const px = -uy * 0.22;
        const py = ux * 0.22;
        const tQ = stepOnThrees(fx.elapsedSec);
        const useDark = isDarkHex(fgHex);

        const plates: {
          minT: number;
          mult: number;
          color: string;
          alpha: number;
          stipple: number;
        }[] = [
          { minT: 0.25, mult: 2.85, color: fgHex, alpha: (useDark ? 0.16 : 0.2) * fx.echoAlpha, stipple: 0.82 },
          { minT: 0.125, mult: 1.9, color: curAc2Hex, alpha: (useDark ? 0.26 : 0.32) * fx.echoAlpha, stipple: 0.54 },
          { minT: 0.0, mult: 1.0, color: curAc1Hex, alpha: (useDark ? 0.36 : 0.42) * fx.echoAlpha, stipple: 0.26 },
        ];

        for (const pl of plates) {
          if (tQ < pl.minT) continue;
          const ox = (ux + px) * fx.echoOffsetPx * pl.mult;
          const oy = (uy + py) * fx.echoOffsetPx * pl.mult;
          c.save();
          c.globalAlpha *= pl.alpha;
          const rendered = renderShaderMaterial(
            "echo-plate",
            pl.stipple,
            pl.color,
            baseDrawX + ox,
            drawY + oy
          );
          if (!rendered) {
            c.fillStyle = pl.color;
            c.fillText(wm.text, baseDrawX + ox, drawY + oy);
          }
          c.restore();
        }
      }

      // Organic multi-lobe watercolor / highlighter wash behind word (stepped on 3s)
      if (fx.kind === "warm-glow" && fx.glowAlpha > 0.01) {
        const useDark = isDarkHex(fgHex);
        const washHex = blendHex(curAc1Hex, useDark ? "#e6b64c" : "#e0a43b", 0.58);
        const rimHex = blendHex(washHex, useDark ? "#8b5c22" : "#6e471a", 0.42);
        const seed = ((s.rowParity * 97 + wi * 53) & 0xffff) || 17;
        const hashLobe = (k: number) => {
          const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
          return x - Math.floor(x);
        };
        const wBox = measureWordBox(c, wm.text, wm.width, baseDrawX, drawY, layout.fontSize);
        const scale = 0.86 + 0.14 * fx.glowAlpha;
        const rx = (wBox.width * 0.5 + layout.fontSize * 0.24) * scale;
        const ry = (wBox.height * 0.5 + layout.fontSize * 0.22) * scale;
        const cx = wBox.cx;
        const washCy = wBox.cy;
        const buildWashPath = (offX: number, offY: number, phase: number, squashY: number) => {
          const pts: [number, number][] = [];
          const count = 14;
          for (let i = 0; i < count; i += 1) {
            const ang = (i / count) * Math.PI * 2;
            const n = hashLobe(i + phase * 17);
            const rMod = 0.86 + n * 0.26;
            const sx = cx + offX + Math.cos(ang) * rx * rMod;
            const sy = washCy + offY + Math.sin(ang) * ry * squashY * rMod;
            pts.push([sx, sy]);
          }
          c.beginPath();
          for (let i = 0; i < count; i += 1) {
            const p0 = pts[(i + count - 1) % count];
            const p1 = pts[i];
            const p2 = pts[(i + 1) % count];
            const mx1 = (p0[0] + p1[0]) * 0.5;
            const my1 = (p0[1] + p1[1]) * 0.5;
            const mx2 = (p1[0] + p2[0]) * 0.5;
            const my2 = (p1[1] + p2[1]) * 0.5;
            if (i === 0) c.moveTo(mx1, my1);
            c.quadraticCurveTo(p1[0], p1[1], mx2, my2);
          }
          c.closePath();
        };

        c.save();
        // Lobe 1: broader soft bleed
        buildWashPath(0, 0, 1, 1.0);
        c.fillStyle = washHex;
        c.globalAlpha *= (useDark ? 0.26 : 0.24) * fx.glowAlpha;
        c.fill();

        // Subtle cardstock grain overlay clipped inside wash
        const pat = getCardstockPattern(c, useDark);
        if (pat) {
          c.save();
          c.clip();
          c.globalAlpha = 0.14 * fx.glowAlpha;
          c.fillStyle = pat;
          c.fillRect(cx - rx * 1.4, washCy - ry * 1.4, rx * 2.8, ry * 2.8);
          c.restore();
        }

        // Lobe 2: slightly offset inner pigment pool
        buildWashPath(rx * 0.06, -ry * 0.05, 2, 0.88);
        c.fillStyle = washHex;
        c.globalAlpha = (useDark ? 0.18 : 0.17) * fx.glowAlpha;
        c.fill();

        // Darker drying rim along outer lobe
        buildWashPath(0, 0, 1, 1.0);
        c.strokeStyle = rimHex;
        c.lineWidth = 1.6;
        c.globalAlpha = (useDark ? 0.24 : 0.22) * fx.glowAlpha;
        c.stroke();
        c.restore();
      }

      // Spin / Dizzy: slow, cinematic vertical-axis (Y-axis / pole) 360 deg turn with faint trails
      if (fx.kind === "spin-dizzy") {
        const cx = baseDrawX + wm.width * 0.5;
        const clampEdge = (cosVal: number) =>
          Math.abs(cosVal) < 0.04 ? (cosVal < 0 ? -0.04 : 0.04) : cosVal;

        if (fx.spinSpeed > 0.02) {
          const ghosts = 2;
          for (let g = ghosts; g >= 1; g--) {
            const lagAngle = fx.spinAngleRad - g * 0.11 * fx.spinSpeed;
            const gSx = clampEdge(Math.cos(lagAngle));
            c.save();
            c.globalAlpha *= (0.14 / g) * fx.spinSpeed;
            c.translate(cx, drawY);
            c.scale(gSx, 1);
            c.translate(-cx, -drawY);
            c.fillStyle = wordStyle;
            c.fillText(wm.text, baseDrawX, drawY);
            c.restore();
          }
        }

        const cosA = Math.cos(fx.spinAngleRad);
        const mainSx = clampEdge(cosA);
        const shade = 0.82 + 0.18 * Math.abs(cosA);
        const lift = fx.spinSpeed;
        c.save();
        c.globalAlpha *= shade;
        c.translate(cx, drawY);
        c.scale(mainSx, 1);
        c.translate(-cx, -drawY);
        if (lift > 0.01) {
          c.shadowColor = `rgba(0, 0, 0, ${(0.14 + 0.24 * lift).toFixed(3)})`;
          c.shadowOffsetX = 1.5 + 5.5 * lift;
          c.shadowOffsetY = 2.0 + 7.5 * lift;
          c.shadowBlur = 2 + 8 * lift;
        }
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }

      // Sharp / Cut: surgical X-Acto slice with cast seam drop-shadow & stepped blade glint
      if (fx.kind === "sharp-cut") {
        const wBox = measureWordBox(c, wm.text, wm.width, baseDrawX, drawY, layout.fontSize);
        const cx = wBox.cx;
        const padX = Math.max(24, wBox.width * 0.65);
        const padY = Math.max(layout.fontSize * 0.85, Math.max(wBox.ascent, wBox.descent) + layout.fontSize * 0.28);
        const dy = Math.round(wBox.width * 0.14);
        const x1 = cx - padX;
        const y1 = wBox.cy + dy;
        const x2 = cx + padX;
        const y2 = wBox.cy - dy;
        const shiftY = fx.cutShiftPx * 0.25;

        // Lower half shifted down-left
        c.save();
        c.translate(-fx.cutShiftPx, shiftY);
        c.beginPath();
        c.moveTo(x1 - 8, y1);
        c.lineTo(x2 + 8, y2);
        c.lineTo(x2 + 8, drawY + padY);
        c.lineTo(x1 - 8, drawY + padY);
        c.closePath();
        c.clip();
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();

        // Upper half shifted up-right with subtle cast paper drop-shadow along the seam
        c.save();
        c.translate(fx.cutShiftPx, -shiftY);
        c.beginPath();
        c.moveTo(x1 - 8, drawY - padY);
        c.lineTo(x2 + 8, drawY - padY);
        c.lineTo(x2 + 8, y2);
        c.lineTo(x1 - 8, y1);
        c.closePath();
        c.clip();
        c.shadowColor = "rgba(0, 0, 0, 0.34)";
        c.shadowBlur = 3;
        c.shadowOffsetX = -1;
        c.shadowOffsetY = 2.5;
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();

        // Stepped razor blade glint flash
        if (fx.cutFlashAlpha > 0.01) {
          c.save();
          c.globalAlpha *= fx.cutFlashAlpha;
          c.strokeStyle = isDarkHex(fgHex) ? "#3a3630" : "#f7f4ec";
          c.lineWidth = 1.5;
          c.beginPath();
          c.moveTo(cx - wm.width * 0.56, drawY + dy * 0.80);
          c.lineTo(cx + wm.width * 0.56, drawY - dy * 0.80);
          c.stroke();
          c.restore();
        }
        return;
      }

      // Snap-split: jagged fibrous deckled cardstock rip with raw paper-pulp rim
      if (fx.kind === "snap-split") {
        const wBox = measureWordBox(c, wm.text, wm.width, baseDrawX, drawY, layout.fontSize);
        const midX = wBox.cx;
        const padY = Math.max(layout.fontSize * 0.9, Math.max(wBox.ascent, wBox.descent) + layout.fontSize * 0.30);
        const tearPts = buildDeckledTearPoints(
          wBox.left - 14,
          wBox.right + 14,
          wBox.cy,
          wBox.width * 0.08,
          nsfwSeed(s.rowParity, wi)
        );
        const darkInk = isDarkHex(fgHex);
        const pulpRim = darkInk ? "#f7f4ec" : "#ece6d8";
        const pulpStrokeW = Math.max(1.8, Math.min(3.2, layout.fontSize * 0.032));

        const strokeTearEdge = () => {
          c.beginPath();
          tearPts.forEach(([px, py], idx) => {
            if (idx === 0) c.moveTo(px, py);
            else c.lineTo(px, py);
          });
          c.stroke();
        };

        // Upper half recoils up-left
        c.save();
        c.translate(midX - fx.splitOffsetPx * 0.65, drawY - fx.splitOffsetPx * 0.55);
        c.rotate(-fx.splitAngleRad);
        c.translate(-midX, -drawY);
        c.beginPath();
        c.moveTo(tearPts[0][0], drawY - padY);
        c.lineTo(tearPts[tearPts.length - 1][0], drawY - padY);
        for (let i = tearPts.length - 1; i >= 0; i -= 1) {
          c.lineTo(tearPts[i][0], tearPts[i][1]);
        }
        c.closePath();
        c.clip();
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        if (fx.splitOffsetPx > 0.4) {
          c.strokeStyle = pulpRim;
          c.lineWidth = pulpStrokeW;
          c.lineJoin = "bevel";
          strokeTearEdge();
          if (darkInk) {
            c.strokeStyle = "#bfb7a8";
            c.lineWidth = 0.9;
            strokeTearEdge();
          }
        }
        c.restore();

        // Lower half recoils down-right
        c.save();
        c.translate(midX + fx.splitOffsetPx * 0.65, drawY + fx.splitOffsetPx * 0.55);
        c.rotate(fx.splitAngleRad);
        c.translate(-midX, -drawY);
        c.beginPath();
        c.moveTo(tearPts[0][0], tearPts[0][1]);
        for (let i = 1; i < tearPts.length; i += 1) {
          c.lineTo(tearPts[i][0], tearPts[i][1]);
        }
        c.lineTo(tearPts[tearPts.length - 1][0], drawY + padY);
        c.lineTo(tearPts[0][0], drawY + padY);
        c.closePath();
        c.clip();
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        if (fx.splitOffsetPx > 0.4) {
          c.strokeStyle = pulpRim;
          c.lineWidth = pulpStrokeW;
          c.lineJoin = "bevel";
          strokeTearEdge();
          if (darkInk) {
            c.strokeStyle = "#bfb7a8";
            c.lineWidth = 0.9;
            strokeTearEdge();
          }
        }
        c.restore();
        return;
      }

      // Stretch / Squeeze / Float: kerning-safe transform pivoted around the word's exact center & baseline
      if (fx.kind === "spacing-expand" || fx.kind === "spacing-tighten") {
        const rawSx = Number.isFinite(fx.scaleX) ? fx.scaleX : 1;
        const rawSy = Number.isFinite(fx.scaleY) ? fx.scaleY : 1;
        let sx = Math.max(0.78, Math.min(1.26, rawSx));
        const sy = Math.max(0.90, Math.min(1.10, rawSy));

        if (fx.kind === "spacing-expand" && wm.width > 0) {
          const prevWm = wi > 0 ? row.words[wi - 1] : null;
          const nextWm = wi < row.words.length - 1 ? row.words[wi + 1] : null;
          const leftGap = prevWm
            ? Math.max(0, (wm.xOffset - (prevWm.xOffset + prevWm.width)) * 0.45)
            : Math.max(0, baseDrawX - 18);
          const rightGap = nextWm
            ? Math.max(0, (nextWm.xOffset - (wm.xOffset + wm.width)) * 0.45)
            : Math.max(0, width - (baseDrawX + wm.width) - 18);
          const safeHalfExtra = Math.max(0, Math.min(leftGap, rightGap));
          const maxScaleX = Math.max(1.06, Math.min(1.24, 1 + (safeHalfExtra * 2) / Math.max(1, wm.width)));
          sx = Math.min(sx, maxScaleX);
        }

        const cx = baseDrawX + wm.width * 0.5;
        c.save();
        c.translate(cx, drawY);
        c.scale(sx, sy);
        c.translate(-cx, -drawY);
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }

      if (fx.kind === "float-drift") {
        const cx = baseDrawX + wm.width * 0.5;
        const gentleSx = 1 + Math.min(0.05, Math.max(0, fx.floatSpacingPx * 0.018));
        const liftMag = Math.max(0, -fx.floatLiftPx);
        c.save();
        c.translate(cx, drawY + fx.floatLiftPx);
        c.scale(gentleSx, 1);
        c.translate(-cx, -drawY);
        c.shadowColor = `rgba(0, 0, 0, ${isDarkHex(fgHex) ? "0.22" : "0.36"})`;
        c.shadowOffsetX = 1.5 + liftMag * 0.65;
        c.shadowOffsetY = 2.0 + liftMag * 1.15;
        c.shadowBlur = 3 + liftMag * 0.9;
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }

      if (fx.kind === "elastic-bounce") {
        const useDark = isDarkHex(fgHex);
        const wBox = measureWordBox(c, wm.text, wm.width, baseDrawX, drawY, layout.fontSize);
        const cx = wBox.cx;
        const baselineY = drawY + wBox.descent;
        let sx = Number.isFinite(fx.scaleX) ? fx.scaleX : 1;
        const sy = Number.isFinite(fx.scaleY) ? fx.scaleY : 1;
        if (sx > 1 && wm.width > 0) {
          const prevWm = wi > 0 ? row.words[wi - 1] : null;
          const nextWm = wi < row.words.length - 1 ? row.words[wi + 1] : null;
          const leftGap = prevWm
            ? Math.max(0, (wm.xOffset - (prevWm.xOffset + prevWm.width)) * 0.45)
            : Math.max(0, baseDrawX - 18);
          const rightGap = nextWm
            ? Math.max(0, (nextWm.xOffset - (wm.xOffset + wm.width)) * 0.45)
            : Math.max(0, width - (baseDrawX + wm.width) - 18);
          const safeHalfExtra = Math.max(0, Math.min(leftGap, rightGap));
          const maxScaleX = Math.max(1.04, Math.min(1.16, 1 + (safeHalfExtra * 2) / Math.max(1, wm.width)));
          sx = Math.min(sx, maxScaleX);
        }
        const liftMag = Math.max(0, -fx.floatLiftPx);
        c.save();
        c.translate(cx, baselineY + fx.floatLiftPx);
        c.scale(sx, sy);
        c.translate(-cx, -baselineY);
        if (liftMag > 0.5) {
          c.shadowColor = `rgba(0, 0, 0, ${useDark ? "0.24" : "0.40"})`;
          c.shadowOffsetX = 1.2 + liftMag * 0.48;
          c.shadowOffsetY = 2.0 + liftMag * 0.95;
          c.shadowBlur = 2.5 + liftMag * 0.75;
        }
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }

      if (fx.kind === "quake-rumble") {
        c.save();
        c.translate(fx.electricJitterX, fx.electricJitterY);
        if (fx.tempBlend > 0.6) {
          c.save();
          c.globalAlpha *= 0.18;
          c.fillStyle = wordStyle;
          c.fillText(wm.text, baseDrawX - fx.electricJitterX * 0.45, drawY - fx.electricJitterY * 0.45);
          c.restore();
        }
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }

      if (fx.kind === "rewind-tape") {
        const stepIdx = Math.floor(stepOnThrees(fx.elapsedSec) * 8);
        if (stepIdx < 4) {
          const notch = [0.14, 0.22, 0.10, 0.04][Math.max(0, stepIdx)];
          const rewoundP = Math.max(0, localP - notch);
          const rewoundStyle = makeRowSweepGradient(
            c,
            rowLeft,
            row.width,
            rewoundP,
            fgHex,
            leadingTint,
            dimHex,
            layout.isRtl,
            featherRatio
          );
          const wBox = measureWordBox(c, wm.text, wm.width, baseDrawX, drawY, layout.fontSize);
          const halfBand = Math.max(
            layout.fontSize * 0.72,
            Math.max(wBox.ascent, wBox.descent) + layout.fontSize * 0.22
          );
          const bandTop = wBox.cy - halfBand;
          const totalH = halfBand * 2;
          const bandHeights = [0.22, 0.14, 0.28, 0.14, 0.22];
          const tearShifts = [0, -6.8, 5.4, -4.6, 0];
          let cursorY = bandTop;
          for (let bi = 0; bi < bandHeights.length; bi += 1) {
            const bh = totalH * bandHeights[bi];
            const shiftX = tearShifts[bi] * fx.tempBlend;
            c.save();
            c.beginPath();
            c.rect(wBox.left - 30, cursorY, wBox.width + 60, bh + 0.5);
            c.clip();
            paintGlyph(wm.text, baseDrawX + shiftX, drawY, rewoundStyle, outlineStyle);
            c.restore();
            if (bi === 1 || bi === 3) {
              c.save();
              c.globalAlpha *= 0.55 * fx.tempBlend;
              c.fillStyle = bi === 1 ? curAc1Hex : fgHex;
              c.fillRect(wBox.left - 10 + shiftX * 0.6, cursorY, wBox.width * 0.62, 1.4);
              c.fillRect(wBox.left + wBox.width * 0.68 - shiftX * 0.4, cursorY + bh - 1.4, wBox.width * 0.36, 1.4);
              c.restore();
            }
            cursorY += bh;
          }
          return;
        }
        paintGlyph(wm.text, baseDrawX, drawY, wordStyle, outlineStyle);
        return;
      }

      if (fx.kind === "redact-stamp") {
        c.save();
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);

        if (fx.tempBlend > 0.01) {
          const useDark = isDarkHex(fgHex);
          const wBox = measureWordBox(c, wm.text, wm.width, baseDrawX, drawY, layout.fontSize);
          const padX = Math.max(10, layout.fontSize * 0.18);
          const padY = Math.max(8, layout.fontSize * 0.16);
          const totalW = wBox.width + padX * 2;
          const clipW = totalW * fx.tempBlend;
          const clipX = layout.isRtl ? wBox.right + padX - clipW : wBox.left - padX;
          const seed = (s.rowParity * 31 + wi * 57) & 127;
          const midY = wBox.cy;
          const slopeY = -0.04 * wBox.width;
          const strikeBase = Math.max(layout.fontSize * 0.22, wBox.height * 0.34);

          c.beginPath();
          c.rect(clipX, wBox.top - padY, clipW, wBox.height + padY * 2);
          c.clip();

          c.lineCap = "round";
          c.lineJoin = "round";
          const xStart = wBox.left - padX;
          const xEnd = wBox.right + padX;
          const ctrlX = wBox.left + wBox.width * (0.42 + ((seed % 11) - 5) * 0.02);
          const ctrlY = midY + ((seed % 7) - 3) * 1.1;

          // Thick dry-ink marker core slash
          c.save();
          c.strokeStyle = useDark ? "#181716" : "#121112";
          c.globalAlpha *= useDark ? 0.76 : 0.72;
          c.lineWidth = strikeBase;
          c.beginPath();
          c.moveTo(xStart, midY - slopeY * 0.5);
          c.quadraticCurveTo(ctrlX, ctrlY, xEnd, midY + slopeY * 0.5);
          c.stroke();
          c.restore();

          // Rough dry-bristle edge streaks
          const bristleOff = strikeBase * 0.46;
          c.save();
          c.strokeStyle = useDark ? "#181716" : blendHex(curAc1Hex, "#d84339", 0.45);
          c.globalAlpha *= useDark ? 0.48 : 0.62;
          c.lineWidth = Math.max(2, strikeBase * 0.32);
          c.beginPath();
          c.moveTo(xStart + 3, midY - slopeY * 0.5 - bristleOff);
          c.quadraticCurveTo(ctrlX - 6, ctrlY - bristleOff * 0.85, xEnd - 4, midY + slopeY * 0.5 - bristleOff * 1.05);
          c.stroke();
          c.beginPath();
          c.moveTo(xStart + 2, midY - slopeY * 0.5 + bristleOff);
          c.quadraticCurveTo(ctrlX + 8, ctrlY + bristleOff * 0.9, xEnd - 2, midY + slopeY * 0.5 + bristleOff * 0.85);
          c.stroke();
          c.restore();
        }
        c.restore();
        return;
      }

      if (fx.kind === "bloom-grow") {
        const wBox = measureWordBox(c, wm.text, wm.width, baseDrawX, drawY, layout.fontSize);
        const cx = wBox.cx;
        const baselineY = drawY + wBox.descent;
        let sx = Number.isFinite(fx.scaleX) ? fx.scaleX : 1;
        const sy = Number.isFinite(fx.scaleY) ? fx.scaleY : 1;
        if (sx > 1 && wm.width > 0) {
          const prevWm = wi > 0 ? row.words[wi - 1] : null;
          const nextWm = wi < row.words.length - 1 ? row.words[wi + 1] : null;
          const leftGap = prevWm
            ? Math.max(0, (wm.xOffset - (prevWm.xOffset + prevWm.width)) * 0.45)
            : Math.max(0, baseDrawX - 18);
          const rightGap = nextWm
            ? Math.max(0, (nextWm.xOffset - (wm.xOffset + wm.width)) * 0.45)
            : Math.max(0, width - (baseDrawX + wm.width) - 18);
          const safeHalfExtra = Math.max(0, Math.min(leftGap, rightGap));
          const maxScaleX = Math.max(1.04, Math.min(1.12, 1 + (safeHalfExtra * 2) / Math.max(1, wm.width)));
          sx = Math.min(sx, maxScaleX);
        }
        c.save();
        c.translate(cx, baselineY);
        c.scale(sx, sy);
        c.translate(-cx, -baselineY);
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }

      if (fx.kind === "tangle-scribble") {
        const useDark = isDarkHex(fgHex);
        const poseIdx = Math.floor(stepOnThrees(fx.elapsedSec) * 8) % 3;
        const poseScale = [0.97, 1.04, 1.0][poseIdx] * (0.72 + 0.28 * fx.tempBlend);
        const poseRot = [-0.045, 0.04, -0.02][poseIdx];
        const m = c.measureText(wm.text);
        const boxLeft = baseDrawX - (m.actualBoundingBoxLeft || 0);
        const boxRight = baseDrawX + (m.actualBoundingBoxRight || wm.width);
        const ascent = m.actualBoundingBoxAscent || layout.fontSize * 0.36;
        const descent = m.actualBoundingBoxDescent || layout.fontSize * 0.36;
        const cx = (boxLeft + boxRight) * 0.5;
        const cy = drawY + (descent - ascent) * 0.5;
        const rx = Math.max(24, (boxRight - boxLeft) * 0.56 + layout.fontSize * 0.14);
        const ry = Math.max(18, (ascent + descent) * 0.62 + layout.fontSize * 0.12);

        const buildCloudPath = () => {
          const lobeCount = 10;
          const pts: [number, number, number][] = [];
          for (let i = 0; i < lobeCount; i += 1) {
            const ang = (i / lobeCount) * Math.PI * 2 + poseIdx * 0.18;
            const bump = 0.88 + 0.18 * Math.sin(i * 2.4 + poseIdx * 1.7);
            const lx = Math.cos(ang) * rx * 0.72 * bump;
            const ly = Math.sin(ang) * ry * 0.68 * bump;
            const lr = Math.max(10, Math.min(rx, ry) * (0.48 + 0.14 * ((i + poseIdx) % 2)));
            pts.push([lx, ly, lr]);
          }
          c.beginPath();
          c.ellipse(0, 0, rx * 0.76, ry * 0.72, 0, 0, Math.PI * 2);
          for (const [lx, ly, lr] of pts) {
            c.moveTo(lx + lr, ly);
            c.arc(lx, ly, lr, 0, Math.PI * 2);
          }
        };

        c.save();
        if (fx.tempBlend > 0.01) {
          c.save();
          c.translate(cx, cy);
          c.rotate(poseRot);
          c.scale(poseScale, poseScale);

          // Flat offset cutout shadow
          c.save();
          c.translate(3, 4);
          buildCloudPath();
          c.fillStyle = useDark ? "rgba(0, 0, 0, 0.16)" : "rgba(0, 0, 0, 0.38)";
          c.fill();
          c.restore();

          // Chunky neutral cream / warm-grey cardstock cloud fill
          const cloudFill = useDark ? "#ded7c9" : "#3b3733";
          buildCloudPath();
          c.fillStyle = cloudFill;
          c.fill();

          // Subtle paper grain overlay clipped to the cloud silhouette
          const pat = getCardstockPattern(c, !useDark);
          if (pat) {
            c.save();
            c.clip();
            c.globalAlpha = 0.24 * fx.tempBlend;
            c.fillStyle = pat;
            c.fillRect(-rx * 1.6, -ry * 1.6, rx * 3.2, ry * 3.2);
            c.restore();
          }

          // Subtle warm rim edge around outer contour
          buildCloudPath();
          c.strokeStyle = useDark ? "#b5ad9e" : "#5c564f";
          c.lineWidth = 1.4;
          c.stroke();
          c.restore();
        }
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }

      if (fx.kind === "liquid-wave") {
        const tQ = stepOnThrees(fx.elapsedSec);
        c.save();
        c.fillStyle = wordStyle;
        if (layout.connectedScript) {
          // Preserve 100% continuous cursive shaping (Arabic/Urdu/Devanagari/Bengali)
          // by slicing the fully shaped word into vertical clip bands stepped "on 3s".
          const wBox = measureWordBox(c, wm.text, wm.width, baseDrawX, drawY, layout.fontSize);
          const sliceCount = Math.max(5, Math.min(9, Math.round(wBox.width / 22)));
          const sliceW = wBox.width / sliceCount;
          const clipTop = wBox.top - layout.fontSize * 0.24;
          const clipH = wBox.height + layout.fontSize * 0.48;
          for (let si = 0; si < sliceCount; si += 1) {
            const phaseIdx = layout.isRtl ? sliceCount - 1 - si : si;
            const bobY = Math.sin(tQ * 4.8 - phaseIdx * 0.68) * layout.fontSize * 0.075 * fx.tempBlend;
            const sx = wBox.left + si * sliceW;
            c.save();
            c.beginPath();
            c.rect(sx - 0.5, clipTop, sliceW + 1.0, clipH);
            c.clip();
            c.fillText(wm.text, baseDrawX, drawY + bobY);
            c.restore();
          }
          c.restore();
          return;
        }
        for (let ci = 0; ci < wm.text.length; ci += 1) {
          const ch = wm.text[ci];
          const xPrefix = c.measureText(wm.text.slice(0, ci)).width;
          const chW = c.measureText(ch).width;
          const chCx = baseDrawX + xPrefix + chW * 0.5;
          const bobY = Math.sin(tQ * 4.8 - ci * 0.72) * layout.fontSize * 0.085 * fx.tempBlend;
          const tilt = Math.cos(tQ * 4.8 - ci * 0.72) * 0.065 * fx.tempBlend;
          c.save();
          c.translate(chCx, drawY + bobY);
          c.rotate(tilt);
          c.translate(-chCx, -drawY);
          c.fillText(ch, baseDrawX + xPrefix, drawY);
          c.restore();
        }
        c.restore();
        return;
      }

      c.save();
      if (fx.kind === "fade-ghost") {
        if (renderShaderMaterial("fade-ghost", fx.tempBlend)) {
          c.restore();
          return;
        }
        c.globalAlpha *= Math.max(0.24, fx.wordAlpha);
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }
      if (fx.kind === "wet-drip") {
        const shaderRendered = renderShaderMaterial("wet-drip", fx.tempBlend);
        if (!shaderRendered) {
          c.fillStyle = wordStyle;
          c.fillText(wm.text, baseDrawX, drawY);
        }

        // Glyph-anchored connected meniscus drips + pinched falling drop stepped "on 3s"
        const anchors = getDripAnchors(
          wm.text,
          wm.width,
          layout.fontCss,
          layout.letterSpacingCss,
          layout.fontSize,
          s.rowParity,
          wi
        );
        if (anchors.length > 0) {
          c.save();
          c.fillStyle = wordStyle;
          for (const a of anchors) {
            const rawAge = fx.elapsedSec - a.delaySec;
            if (rawAge < 0) continue;
            const ageQ = stepOnThrees(rawAge);
            const u = Math.max(0, Math.min(1, ageQ / a.durSec));
            const pinchStart = a.durSec * 0.85;
            const detached = ageQ > pinchStart;

            // Root starts 2.2px INSIDE the filled glyph stroke so there is zero gap
            const rootX = baseDrawX + a.relX;
            const rootY = drawY + a.relY - 2.2;
            const growE = easeOutCubic(Math.min(1, u / 0.85));
            const snapRetract = detached
              ? 1.0 - 0.22 * Math.min(1, (ageQ - pinchStart) / 0.375)
              : 1.0;
            const len = a.maxLen * growE * snapRetract;
            const wobble = Math.sin(ageQ * 4.5 + a.phase) * 1.1 * u;
            const tipX = rootX + wobble;
            const tipY = rootY + Math.max(2.5, len);
            const rootHalfW = a.baseW * (0.95 + 0.35 * Math.min(1, u * 2.0));
            const pinchFactor = detached ? 1.0 : Math.max(0, (u - 0.5) / 0.35);
            const waistHalfW = a.baseW * (0.34 - 0.14 * pinchFactor);
            const bulbR = a.baseW * (0.58 + 0.26 * growE) * (detached ? 0.62 : 1.0);

            const neckY = rootY + len * 0.52;
            const bulbCenterY = tipY - bulbR * 0.18;

            // Single continuous closed silhouette: concave meniscus -> slim neck -> teardrop bulb
            c.globalAlpha = 0.94;
            c.beginPath();
            c.moveTo(rootX - rootHalfW, rootY);
            c.quadraticCurveTo(rootX - rootHalfW * 0.38, rootY + len * 0.18, rootX - waistHalfW + wobble * 0.35, neckY);
            c.quadraticCurveTo(tipX - bulbR * 0.95, bulbCenterY - bulbR * 0.22, tipX - bulbR, bulbCenterY);
            c.arc(tipX, bulbCenterY, bulbR, Math.PI, 0, true);
            c.quadraticCurveTo(tipX + bulbR * 0.95, bulbCenterY - bulbR * 0.22, rootX + waistHalfW + wobble * 0.35, neckY);
            c.quadraticCurveTo(rootX + rootHalfW * 0.38, rootY + len * 0.18, rootX + rootHalfW, rootY);
            c.closePath();
            c.fill();

            // Detached droplet falling & shrinking on 3s after pinch-off
            if (detached) {
              const dropDt = ageQ - pinchStart;
              const dropLife = 0.625;
              if (dropDt < dropLife) {
                const du = dropDt / dropLife;
                const dropY = tipY + bulbR * 0.8 + 18 * dropDt + 95 * dropDt * dropDt;
                const dropX = tipX + Math.sin(a.phase) * 1.2 * dropDt;
                const dropR = Math.max(0.8, a.baseW * 0.66 * (1 - du * 0.55));
                c.globalAlpha = 0.9 * (1 - du);
                c.beginPath();
                c.moveTo(dropX, dropY - dropR * 1.55);
                c.quadraticCurveTo(dropX + dropR * 1.12, dropY - dropR * 0.1, dropX, dropY + dropR * 0.95);
                c.quadraticCurveTo(dropX - dropR * 1.12, dropY - dropR * 0.1, dropX, dropY - dropR * 1.55);
                c.closePath();
                c.fill();
              }
            }
          }
          c.restore();
        }
        c.restore();
        return;
      }
      if (
        fx.kind === "metallic-foil" ||
        fx.kind === "crystal-facet" ||
        fx.kind === "wood-block" ||
        fx.kind === "chalk-dust"
      ) {
        if (renderShaderMaterial(fx.kind, fx.tempBlend)) {
          c.restore();
          return;
        }
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }
      if (fx.kind === "neon-risograph") {
        const useDark = isDarkHex(fgHex);
        const plateAColor = blendHex(
          scaleHexSaturation(curAc1Hex, 1.45),
          useDark ? "#1c1a18" : "#fffdf5",
          useDark ? 0.06 : 0.16
        );
        const plateBColor = blendHex(
          scaleHexSaturation(curAc2Hex, 1.45),
          useDark ? "#1c1a18" : "#fffdf5",
          useDark ? 0.06 : 0.16
        );
        const stepIdx = Math.floor(stepOnThrees(fx.elapsedSec) * 8);
        const jx = ((stepIdx % 3) - 1) * 0.9;
        const jy = (((stepIdx + 1) % 3) - 1) * 0.7;
        const pulse = stepIdx % 2 === 0 ? 1.0 : 0.84;

        const plates = [
          {
            ox: (-2.8 + jx) * fx.tempBlend,
            oy: (-1.5 + jy) * fx.tempBlend,
            color: plateAColor,
            stipple: 0.38,
            alpha: (useDark ? 0.62 : 0.72) * fx.tempBlend * pulse,
          },
          {
            ox: (2.8 - jx) * fx.tempBlend,
            oy: (1.6 - jy) * fx.tempBlend,
            color: plateBColor,
            stipple: 0.46,
            alpha: (useDark ? 0.56 : 0.66) * fx.tempBlend * (1.12 - pulse * 0.25),
          },
        ];

        for (const pl of plates) {
          c.save();
          c.globalAlpha *= pl.alpha;
          const rendered = renderShaderMaterial(
            "echo-plate",
            pl.stipple,
            pl.color,
            baseDrawX + pl.ox,
            drawY + pl.oy
          );
          if (!rendered) {
            c.fillStyle = pl.color;
            c.fillText(wm.text, baseDrawX + pl.ox, drawY + pl.oy);
          }
          c.restore();
        }

        c.globalAlpha *= 0.92;
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }
      if (fx.kind === "fabric-stitch") {
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);

        if (fx.tempBlend > 0.01) {
          const useDark = isDarkHex(fgHex);
          const m = c.measureText(wm.text);
          const boxLeft = baseDrawX - (m.actualBoundingBoxLeft || 0);
          const boxRight = baseDrawX + (m.actualBoundingBoxRight || wm.width);
          const ascent = m.actualBoundingBoxAscent || layout.fontSize * 0.36;
          const descent = m.actualBoundingBoxDescent || layout.fontSize * 0.36;
          const boxW = Math.max(8, boxRight - boxLeft);
          const pad = Math.max(4, layout.fontSize * 0.08);
          const clipW = (boxW + pad * 2) * fx.tempBlend;

          const stepIdx = Math.floor(stepOnThrees(fx.elapsedSec) * 8);
          const dashLen = Math.max(3.5, layout.fontSize * 0.062);
          const gapLen = Math.max(2.6, layout.fontSize * 0.048);
          const wobX = stepIdx % 2 === 0 ? 0.35 : -0.35;
          const wobY = stepIdx % 2 === 0 ? -0.25 : 0.25;
          const baseW = Math.max(1.4, layout.fontSize * 0.024);
          const threadColor = useDark
            ? blendHex(curAc1Hex, "#f5e7ca", 0.48)
            : blendHex(curAc1Hex, "#f0b468", 0.42);

          c.save();
          c.beginPath();
          c.rect(boxLeft - pad, drawY - ascent - pad, clipW, ascent + descent + pad * 2);
          c.clip();

          c.lineCap = "round";
          c.lineJoin = "round";
          c.setLineDash([dashLen, gapLen]);
          c.lineDashOffset = -(stepIdx % 2) * (dashLen * 0.45);

          // Recessed needle-hole backing along the exact glyph perimeter
          c.strokeStyle = "rgba(0, 0, 0, 0.34)";
          c.lineWidth = baseW + 0.9;
          c.strokeText(wm.text, baseDrawX + wobX, drawY + wobY);

          // Crisp warm running-stitch thread locked to the font's letterforms
          c.strokeStyle = threadColor;
          c.lineWidth = baseW;
          c.strokeText(wm.text, baseDrawX + wobX, drawY + wobY);

          c.setLineDash([]);
          c.restore();
        }
        c.restore();
        return;
      }
      if (fx.kind === "heavy") {
        const cx = baseDrawX + wm.width * 0.5;
        c.translate(cx, drawY + fx.heavyDropPx);
        c.rotate(fx.heavyTiltRad);
        c.translate(-cx, -drawY);
        if (fx.tempBlend > 0.05) {
          c.save();
          c.strokeStyle = wordStyle;
          c.lineWidth = 1.0 + 2.4 * fx.tempBlend;
          c.lineJoin = "round";
          c.globalAlpha *= 0.48 * fx.tempBlend;
          c.strokeText(wm.text, baseDrawX, drawY);
          c.restore();
        }
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }
      if (fx.kind === "electric") {
        const stepIdx = Math.floor(stepOnThrees(fx.elapsedSec) * 8);
        if (stepIdx < 3) {
          const useDark = isDarkHex(fgHex);
          // 1-2 frame AC1 / AC2 ink-plate misregistration jumps
          if (stepIdx < 2) {
            const jumpX = 4.2 - stepIdx * 1.5;
            const jumpY = 1.5 - stepIdx * 0.4;
            const dir = stepIdx % 2 === 0 ? 1 : -1;
            c.save();
            c.globalAlpha *= useDark ? 0.34 : 0.42;
            c.fillStyle = curAc1Hex;
            c.fillText(wm.text, baseDrawX + jumpX * dir, drawY - jumpY * dir);
            c.restore();

            c.save();
            c.globalAlpha *= useDark ? 0.28 : 0.34;
            c.fillStyle = curAc2Hex;
            c.fillText(wm.text, baseDrawX - jumpX * dir, drawY + jumpY * dir);
            c.restore();
          }

          // 4 contiguous horizontal scanline bands with stepped strip-offsets
          const wBox = measureWordBox(c, wm.text, wm.width, baseDrawX, drawY, layout.fontSize);
          const halfBand = Math.max(
            layout.fontSize * 0.78,
            Math.max(wBox.ascent, wBox.descent) + layout.fontSize * 0.24
          );
          const bandTop = wBox.cy - halfBand;
          const bandTotalH = halfBand * 2;
          const bandH = bandTotalH / 4;
          const decay = 1 - stepIdx * 0.28;
          const stripPatterns: [number, number, number, number][] = [
            [-5.2, 3.6, -2.8, 0.0],
            [4.4, -5.5, 3.0, -3.2],
            [-3.0, 0.0, 4.8, -3.4],
          ];
          const offsets = stripPatterns[stepIdx];
          for (let bi = 0; bi < 4; bi += 1) {
            const by = bandTop + bi * bandH;
            c.save();
            c.beginPath();
            c.rect(wBox.left - 30, by, wBox.width + 60, bandH + 0.5);
            c.clip();
            paintGlyph(wm.text, baseDrawX + offsets[bi] * decay, drawY, wordStyle, outlineStyle);
            c.restore();
          }
          c.restore();
          return;
        }
        paintGlyph(wm.text, baseDrawX, drawY, wordStyle, outlineStyle);
        c.restore();
        return;
      }
      if (fx.kind === "loud-lift") {
        if (fx.tempBlend > 0.05) {
          c.save();
          c.strokeStyle = wordStyle;
          c.lineWidth = 1.2 + 1.8 * fx.tempBlend;
          c.lineJoin = "round";
          c.globalAlpha *= 0.52 * fx.tempBlend;
          c.strokeText(wm.text, baseDrawX, drawY);
          c.restore();
        }
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }
      if (fx.kind === "soft-whisper") {
        const cx = baseDrawX + wm.width * 0.5;
        c.translate(cx, drawY);
        c.scale(fx.scaleX, fx.scaleY);
        c.translate(-cx, -drawY);
        const savedAlpha = c.globalAlpha;
        c.globalAlpha *= Math.max(0.62, fx.wordAlpha + 0.14);
        if (renderShaderMaterial("fade-ghost", fx.tempBlend * 0.42)) {
          c.restore();
          return;
        }
        c.globalAlpha = savedAlpha * Math.max(0.15, fx.wordAlpha);
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }
      if (fx.kind === "heartbeat") {
        if (Math.abs(fx.heartScale - 1) > 0.001) {
          const cx = baseDrawX + wm.width * 0.5;
          c.translate(cx, drawY);
          c.scale(fx.heartScale, fx.heartScale);
          c.translate(-cx, -drawY);
        }
        if (fx.tempBlend > 0.05) {
          c.save();
          c.strokeStyle = wordStyle;
          c.lineWidth = 1.2 + 2.2 * fx.tempBlend;
          c.lineJoin = "round";
          c.globalAlpha *= 0.42 * fx.tempBlend;
          c.strokeText(wm.text, baseDrawX + 0.6 * fx.tempBlend, drawY + 0.4 * fx.tempBlend);
          c.restore();
        }
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }
      if (fx.kind === "soft-blur") {
        const tQ = stepOnThrees(fx.elapsedSec);
        const useDark = isDarkHex(fgHex);
        const driftX = (2.4 + Math.cos(tQ * 1.45 + wi * 1.7) * 3.4) * fx.tempBlend;
        const driftY = (-1.1 + Math.sin(tQ * 1.15 + wi * 2.3) * 2.2) * fx.tempBlend;
        const buf = renderShaderMaterial(
          "soft-blur",
          fx.tempBlend,
          wordStyle,
          baseDrawX,
          drawY,
          true
        );
        if (buf) {
          c.save();
          c.globalAlpha *= (useDark ? 0.3 : 0.35) * fx.tempBlend;
          c.drawImage(
            wordMaterials.canvas,
            baseDrawX - buf.padX + driftX,
            drawY - buf.padH * 0.5 + driftY,
            buf.padW,
            buf.padH
          );
          c.restore();

          c.save();
          c.globalAlpha *= 0.94;
          c.drawImage(
            wordMaterials.canvas,
            baseDrawX - buf.padX,
            drawY - buf.padH * 0.5,
            buf.padW,
            buf.padH
          );
          c.restore();
          c.restore();
          return;
        }
        // Clean Canvas 2D double-stamped offset fallback (no digital blur)
        c.save();
        c.globalAlpha *= (useDark ? 0.28 : 0.32) * fx.tempBlend;
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX + driftX, drawY + driftY);
        c.restore();
        c.globalAlpha *= 0.92;
        c.fillStyle = wordStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }
      if (fx.kind === "heat") {
        const padX = Math.max(18, Math.ceil(layout.fontSize * 0.25));
        const padW = Math.max(16, Math.ceil(wm.width + padX * 2));
        const padH = Math.max(
          24,
          Math.ceil(Math.max(layout.fontSize * 1.65, (layout.maxAscent + layout.maxDescent) * 1.35 + 18))
        );
        const seedX = (s.rowParity * 37 + wi * 53) & 127;
        const seedY = (s.rowParity * 71 + wi * 29) & 127;
        const bCtx = wordBurn.beginWord(padW, padH, dpr);
        let rendered = false;
        if (bCtx) {
          bCtx.font = layout.fontCss;
          setLetterSpacing(bCtx, layout.letterSpacingCss);
          bCtx.textAlign = "left";
          bCtx.textBaseline = "middle";
          bCtx.fillStyle = fgHex;
          bCtx.fillText(wm.text, padX, padH * 0.5);
          wordBurn.uploadWord();
          rendered = wordBurn.render(
            fx.tempBlend,
            nowSec,
            padW,
            padH,
            dpr,
            seedX,
            seedY
          );
        }
        c.translate(0, fx.heatLiftPx);
        if (rendered) {
          c.drawImage(wordBurn.canvas, baseDrawX - padX, drawY - padH * 0.5, padW, padH);
        } else {
          wordBurn.drawFallback(
            c,
            wm.text,
            baseDrawX,
            drawY,
            wm.width,
            fx.tempBlend,
            seedX,
            seedY
          );
        }
        c.restore();
        return;
      }
      if (fx.kind === "freeze") {
        c.translate(fx.freezeJitterX, fx.freezeJitterY);
        if (renderShaderMaterial("freeze", fx.tempBlend)) {
          c.restore();
          return;
        }
        const useDark = isDarkHex(fgHex);
        const frostHex = blendHex(fgHex, useDark ? "#436275" : "#d4e5ef", fx.tempBlend);
        const freezeStyle = makeRowSweepGradient(
          c,
          rowLeft,
          row.width,
          localP,
          frostHex,
          frostHex,
          dimHex,
          layout.isRtl,
          featherRatio
        );
        c.fillStyle = freezeStyle;
        c.fillText(wm.text, baseDrawX, drawY);
        c.restore();
        return;
      }
      c.fillStyle = wordStyle;
      c.fillText(wm.text, baseDrawX, drawY);
      c.restore();
    };

    const drawNsfwWord = (
      wm: WordMetric,
      rowLeft: number,
      rowWidth: number,
      drawY: number,
      localP: number,
      wi: number
    ) => {
      const baseDrawX = rowLeft + wm.xOffset;
      const useDarkStrip = isDarkHex(fgHex);
      const seed = nsfwSeed(s.rowParity, wi);

      if (!nsfwEnabled) {
        // Measure exact visual ink bounds so the tape sits squarely on cap-height midline
        const m = c.measureText(wm.text);
        const boxLeft = baseDrawX - (m.actualBoundingBoxLeft || 0);
        const boxRight = baseDrawX + (m.actualBoundingBoxRight || wm.width);
        const ascent = m.actualBoundingBoxAscent || layout.fontSize * 0.36;
        const descent = m.actualBoundingBoxDescent || layout.fontSize * 0.36;
        const boxW = Math.max(12, boxRight - boxLeft);
        const cx = (boxLeft + boxRight) * 0.5;
        const cy = drawY + (descent - ascent) * 0.5;
        const halfH = Math.max(
          layout.fontSize * 0.27,
          (ascent + descent) * 0.5 + Math.max(3.5, layout.fontSize * 0.075)
        );
        const padX = tornBarPadX(layout.fontSize);
        const halfW = boxW * 0.5 + padX;
        const poly = buildTornBarPolygon(boxW, layout.fontSize, seed, halfH);

        // Deterministic hand-slapped tilt strictly between -1.5° and -2.0°
        const tiltRad = -((1.5 + (((seed >>> 4) % 100) / 100) * 0.5) * Math.PI) / 180;

        // Snappy 2-step slap-on strictly "on 3s" (8 fps) — zero blurred text peek-out
        const stepIdx = Math.floor(stepOnThrees(s.playAgeSec) * 8);
        let slapScale = 1.0;
        let slapRot = tiltRad;
        let shX = 3;
        let shY = 4;
        if (stepIdx <= 0) {
          slapScale = 1.08;
          slapRot = tiltRad - 0.018;
          shX = 5;
          shY = 6;
        } else if (stepIdx === 1) {
          slapScale = 1.02;
          slapRot = tiltRad + 0.005;
          shX = 3.5;
          shY = 4.5;
        }

        const traceTape = () => {
          c.beginPath();
          poly.forEach(([px, py], idx) => {
            if (idx === 0) c.moveTo(px, py);
            else c.lineTo(px, py);
          });
          c.closePath();
        };

        let rs = seed >>> 0;
        const rand = (): number => {
          rs = (Math.imul(1664525, rs) + 1013904223) >>> 0;
          return rs / 0xffffffff;
        };

        c.save();
        c.translate(cx, cy);
        c.rotate(slapRot);
        c.scale(slapScale, slapScale);

        // 1. Hard offset cutout shadow (zero blur / zero glow)
        c.save();
        c.translate(shX, shY);
        traceTape();
        c.fillStyle = useDarkStrip ? "rgba(12, 12, 14, 0.42)" : "rgba(0, 0, 0, 0.72)";
        c.fill();
        c.restore();

        // 2. High-contrast matte censor-tape base fill
        traceTape();
        c.fillStyle = useDarkStrip ? "#191817" : "#ebe3d2";
        c.fill();

        // 3. Full-width procedural cardstock grain & understated redaction mark (zero tiling)
        c.save();
        c.clip();

        // Subtle full-width paper tonal variation
        const toneGrad = c.createLinearGradient(-halfW, 0, halfW, 0);
        if (useDarkStrip) {
          toneGrad.addColorStop(0, "rgba(255, 250, 240, 0.04)");
          toneGrad.addColorStop(0.45, "rgba(0, 0, 0, 0.08)");
          toneGrad.addColorStop(1, "rgba(255, 250, 240, 0.05)");
        } else {
          toneGrad.addColorStop(0, "rgba(60, 50, 38, 0.06)");
          toneGrad.addColorStop(0.52, "rgba(255, 252, 244, 0.14)");
          toneGrad.addColorStop(1, "rgba(60, 50, 38, 0.09)");
        }
        c.fillStyle = toneGrad;
        c.fillRect(-halfW - 6, -halfH - 4, (halfW + 6) * 2, (halfH + 4) * 2);

        // Full-width horizontal cardstock fibers
        const fiberCount = Math.max(8, Math.round(halfH * 0.65));
        c.lineWidth = 0.75;
        for (let fi = 0; fi < fiberCount; fi += 1) {
          const fy = -halfH + 2 + rand() * Math.max(2, halfH * 2 - 4);
          const fStart = -halfW - 2 + rand() * (halfW * 0.35);
          const fEnd = fStart + halfW * (0.85 + rand() * 1.1);
          const fCurve = (rand() - 0.5) * 1.6;
          c.strokeStyle = useDarkStrip
            ? `rgba(235, 228, 214, ${(0.04 + rand() * 0.045).toFixed(3)})`
            : `rgba(68, 58, 46, ${(0.055 + rand() * 0.065).toFixed(3)})`;
          c.beginPath();
          c.moveTo(fStart, fy);
          c.quadraticCurveTo((fStart + fEnd) * 0.5, fy + fCurve, fEnd, fy + (rand() - 0.5) * 0.8);
          c.stroke();
        }

        // Sparse matte stipple flecks across full width
        const fleckCount = Math.max(12, Math.min(28, Math.round(boxW * 0.14)));
        for (let si = 0; si < fleckCount; si += 1) {
          const sx = -halfW + rand() * (halfW * 2);
          const sy = -halfH + rand() * (halfH * 2);
          const sr = 0.7 + rand() * 0.9;
          c.fillStyle = useDarkStrip
            ? `rgba(232, 224, 210, ${(0.05 + rand() * 0.06).toFixed(3)})`
            : `rgba(52, 44, 36, ${(0.06 + rand() * 0.08).toFixed(3)})`;
          c.fillRect(sx, sy, sr, sr);
        }

        // Understated redaction strike + fine diagonal censor ticks
        const markStroke = useDarkStrip
          ? "rgba(235, 227, 210, 0.24)"
          : "rgba(32, 28, 24, 0.24)";
        c.strokeStyle = markStroke;
        c.lineWidth = Math.max(1.2, Math.min(2.0, halfH * 0.1));
        c.beginPath();
        c.moveTo(-halfW + padX * 0.8, 0);
        c.lineTo(halfW - padX * 0.8, 0);
        c.stroke();

        const tickSpacing = Math.max(9, Math.round(halfH * 0.65));
        const tickHalfH = halfH * 0.42;
        c.lineWidth = 1.0;
        c.strokeStyle = useDarkStrip
          ? "rgba(235, 227, 210, 0.14)"
          : "rgba(32, 28, 24, 0.15)";
        c.beginPath();
        for (let tx = -halfW + padX; tx <= halfW - padX; tx += tickSpacing) {
          c.moveTo(tx - tickHalfH * 0.5, tickHalfH);
          c.lineTo(tx + tickHalfH * 0.5, -tickHalfH);
        }
        c.stroke();

        c.restore();

        // 4. Crisp outer ink border
        traceTape();
        c.strokeStyle = useDarkStrip ? "#0d0c0c" : "#24201c";
        c.lineWidth = 1.25;
        c.stroke();

        c.restore();
        return;
      }

      // ON: muted desaturated red tint, completely still (no throb, no shake, no tilt)
      const crimsonHex = useDarkStrip ? "#745454" : "#b89494";
      const crimsonStyle = makeRowSweepGradient(
        c,
        rowLeft,
        rowWidth,
        localP,
        crimsonHex,
        crimsonHex,
        dimHex,
        layout.isRtl,
        featherRatio
      );
      c.fillStyle = crimsonStyle;
      c.fillText(wm.text, baseDrawX, drawY);
    };

    const drawSweptRow = (
      row: RowMetric,
      rowIdx: number,
      rowLeft: number,
      drawY: number,
      localP: number
    ) => {
      const baseStyle = makeRowSweepGradient(
        c,
        rowLeft,
        row.width,
        localP,
        fgHex,
        leadingTint,
        dimHex,
        layout.isRtl,
        featherRatio
      );
      const outlineStyle = useOverlayBacking
        ? makeRowOutlineStyle(
            c,
            rowLeft,
            row.width,
            localP,
            curScrimBright,
            layout.isRtl,
            featherRatio
          )
        : null;
      const rowHasFx = s.wordEffects.some((e) => e.rowIdx === rowIdx);
      if (layout.connectedScript && !rowHasFx && !row.hasColorWord && !row.hasNsfwWord && !row.hasParenWord) {
        // Render connected scripts (Arabic, Urdu, Devanagari, Bengali) as one contiguous flattened silhouette
        // in a single pass so overlapping cursive letter joins never double-composite and ligatures stay intact.
        const drawX = layout.isRtl ? rowLeft + row.width : rowLeft;
        const align: CanvasTextAlign = layout.isRtl ? "right" : "left";
        const sweepP = Math.max(0, Math.min(1, localP));
        const fillStyle = sweepP >= 0.995 ? fgHex : sweepP <= 0 ? dimHex : baseStyle;

        c.save();
        if ("direction" in c) {
          (c as CanvasRenderingContext2D & { direction: string }).direction = layout.isRtl ? "rtl" : "ltr";
        }
        c.textAlign = align;
        paintGlyph(row.text, drawX, drawY, fillStyle, outlineStyle, rowLeft, row.width);
        c.restore();
        return;
      }
      if (
        !row.hasColorWord &&
        !row.hasNsfwWord &&
        !row.hasParenWord &&
        !row.hasAirQuote &&
        !row.trailingPunct &&
        !rowHasFx
      ) {
        c.textAlign = "left";
        paintGlyph(row.text, rowLeft, drawY, baseStyle, outlineStyle);
        return;
      }
      c.save();
      if (layout.isRtl && "direction" in c) {
        (c as CanvasRenderingContext2D & { direction: string }).direction = "rtl";
      }

      const evalAirQuoteDip = (t: number): number => {
        // Two crisp playful "bunny ear" finger-curl dips (~0.54s total)
        if (t <= 0 || t >= 0.54) return 0;
        if (t < 0.09) return easeOutCubic(t / 0.09);
        if (t < 0.22) return 1 - easeOutCubic((t - 0.09) / 0.13);
        if (t < 0.28) return 0;
        if (t < 0.37) return easeOutCubic((t - 0.28) / 0.09);
        return 1 - easeOutCubic((t - 0.37) / 0.17);
      };

      const drawAirQuoteGlyph = (q: AirQuotePart) => {
        const st = s.airQuotes[q.pairIdx];
        const dip = st && st.triggered ? evalAirQuoteDip(st.elapsedSec) : 0;
        c.fillStyle = baseStyle;
        if (dip <= 0.004) {
          c.fillText(q.ch, rowLeft + q.xOffset, drawY);
          return;
        }
        const pivotX = rowLeft + q.xOffset + q.width * (q.isOpen ? 0.65 : 0.35);
        const pivotY = drawY - layout.fontSize * 0.06;
        const dropY = dip * Math.max(3.5, Math.min(5.5, layout.fontSize * 0.055));
        const tiltRad = (q.isOpen ? 1 : -1) * dip * 0.175; // ~10 deg inward curl
        const sy = 1 - dip * 0.18;
        c.save();
        c.translate(pivotX, pivotY + dropY);
        c.rotate(tiltRad);
        c.scale(1, sy);
        c.translate(-pivotX, -pivotY);
        c.fillText(q.ch, rowLeft + q.xOffset, drawY);
        c.restore();
      };

      // Render word-by-word sharing the exact row sweep bounds so colour words,
      // parenthetical ad-libs (50% dim, un-swept), NSFW bars/crimson, word effects,
      // and trailing punctuation stay aligned.
      c.textAlign = "left";
      const tp = row.trailingPunct;
      for (let wi = 0; wi < row.words.length; wi++) {
        const wm = row.words[wi];
        if (wm.isParen) {
          c.save();
          c.font = layout.parenFontCss;
          c.fillStyle = hexToRgba(fgHex, PAREN_ALPHA);
          c.fillText(wm.text, rowLeft + wm.xOffset, drawY);
          c.restore();
          continue;
        }
        const wordStyle = wm.colorSpec
          ? makeRowSweepGradient(
              c,
              rowLeft,
              row.width,
              localP,
              resolveColorWordTint(wm.colorSpec, fgHex, moodSnapshot.saturationScale),
              leadingTint,
              dimHex,
              layout.isRtl,
              featherRatio
            )
          : baseStyle;

        if (tp && wi === tp.wordIdx) {
          if (tp.stem) {
            const stemMetric: WordMetric = { ...wm, text: tp.stem, width: tp.punctOffset - wm.xOffset };
            if (stemMetric.isNsfw) {
              drawNsfwWord(stemMetric, rowLeft, row.width, drawY, localP, wi);
            } else {
              drawWordWithFx(row, rowIdx, wi, stemMetric, rowLeft, drawY, wordStyle, localP, outlineStyle);
            }
          }

          if (tp.kind === "ellipsis") {
            // Reveal ellipsis dots one by one after the last word finishes sweeping
            const revealed = s.ellipsisTriggered
              ? Math.floor(s.ellipsisAgeSec / ELLIPSIS_DOT_STEP_SEC) + 1
              : 0;
            c.fillStyle = fgHex;
            if (tp.punctText === "…") {
              if (revealed >= 1) c.fillText("…", rowLeft + tp.punctOffset, drawY);
            } else {
              for (let di = 0; di < tp.dotOffsets.length; di++) {
                if (di < revealed) {
                  c.fillText(".", rowLeft + tp.dotOffsets[di], drawY);
                } else {
                  c.fillStyle = dimHex;
                  c.fillText(".", rowLeft + tp.dotOffsets[di], drawY);
                  c.fillStyle = fgHex;
                }
              }
            }
          } else if (tp.kind === "question") {
            c.fillStyle = baseStyle;
            if (Math.abs(s.punctVal) > 0.0008) {
              const pivotX = rowLeft + tp.punctOffset + tp.punctWidth * 0.5;
              const pivotY = drawY + tp.bottomOffset;
              const liftY = -Math.min(2, Math.abs(s.punctVal) * 4.5);
              c.save();
              c.translate(pivotX, pivotY + liftY);
              c.rotate(s.punctVal);
              c.translate(-pivotX, -pivotY);
              c.fillText(tp.punctText, rowLeft + tp.punctOffset, drawY);
              c.restore();
            } else {
              c.fillText(tp.punctText, rowLeft + tp.punctOffset, drawY);
            }
          } else {
            // Exclamation mark: vertical stamp-pop anchored at bottom dot
            c.fillStyle = baseStyle;
            if (Math.abs(s.punctVal) > 0.0008) {
              const pivotX = rowLeft + tp.punctOffset + tp.punctWidth * 0.5;
              const pivotY = drawY + tp.bottomOffset;
              const sy = Math.max(0.68, Math.min(1.24, 1 - s.punctVal * 0.62));
              const sx = Math.max(0.84, Math.min(1.2, 1 + s.punctVal * 0.34));
              c.save();
              c.translate(pivotX, pivotY);
              c.scale(sx, sy);
              c.translate(-pivotX, -pivotY);
              c.fillText(tp.punctText, rowLeft + tp.punctOffset, drawY);
              c.restore();
            } else {
              c.fillText(tp.punctText, rowLeft + tp.punctOffset, drawY);
            }
          }

          if (tp.suffix) {
            c.fillStyle = baseStyle;
            c.fillText(tp.suffix, rowLeft + tp.suffixOffset, drawY);
          }
        } else if (wm.openQuote || wm.closeQuote) {
          if (wm.openQuote) {
            drawAirQuoteGlyph(wm.openQuote);
          }
          const coreStr = wm.coreText ?? wm.text;
          if (coreStr) {
            const coreMetric: WordMetric = {
              ...wm,
              text: coreStr,
              xOffset: wm.coreXOffset ?? wm.xOffset,
              width: wm.coreWidth ?? wm.width,
            };
            if (coreMetric.isNsfw) {
              drawNsfwWord(coreMetric, rowLeft, row.width, drawY, localP, wi);
            } else {
              drawWordWithFx(row, rowIdx, wi, coreMetric, rowLeft, drawY, wordStyle, localP, outlineStyle);
            }
          }
          if (wm.closeQuote) {
            drawAirQuoteGlyph(wm.closeQuote);
          }
          if (wm.afterCloseQuote) {
            c.fillStyle = baseStyle;
            c.fillText(wm.afterCloseQuote.text, rowLeft + wm.afterCloseQuote.xOffset, drawY);
          }
        } else if (wm.isNsfw) {
          drawNsfwWord(wm, rowLeft, row.width, drawY, localP, wi);
        } else {
          drawWordWithFx(row, rowIdx, wi, wm, rowLeft, drawY, wordStyle, localP, outlineStyle);
        }
      }
      c.restore();
    };

    const motifWinner = motifTracker.getWinner();
    const renderMotifForRow = (
      row: RowMetric,
      idx: number,
      rowLeft: number,
      drawY: number,
      localP: number
    ): void => {
      if (!motifWinner) return;
      c.save();
      c.font = layout.fontCss;
      setLetterSpacing(c, layout.letterSpacingCss);
      const span: MotifSpan | null = findMotifSpanOnRow(
        row.words,
        motifWinner.tokens,
        (str) => c.measureText(str).width
      );
      c.restore();
      if (!span) return;
      const safeRowW = Math.max(1, row.width);
      const startFrac = Math.max(
        0,
        Math.min(1, layout.isRtl ? 1 - span.endX / safeRowW : span.startX / safeRowW)
      );
      const endFrac = Math.max(
        startFrac + 0.04,
        Math.min(1, layout.isRtl ? 1 - span.startX / safeRowW : span.endX / safeRowW)
      );
      // Tie underline draw-on strictly to 8 fps ("on 3s") ticks
      const stepTick = Math.floor(stepOnThrees(s.playAgeSec) * 8);
      const sweepEdgeNorm = -0.15 + localP * 1.3;
      const rawDrawP = easeOutCubic(
        Math.max(0, Math.min(1, (sweepEdgeNorm - startFrac) / Math.max(0.08, endFrac - startFrac)))
      );
      let rowLatches = motifUnderlineLatch.get(s);
      if (!rowLatches) {
        rowLatches = new Map();
        motifUnderlineLatch.set(s, rowLatches);
      }
      let latch = rowLatches.get(idx);
      if (!latch || latch.tick !== stepTick) {
        latch = { tick: stepTick, drawP: rawDrawP >= 0.995 ? 1 : rawDrawP };
        rowLatches.set(idx, latch);
      }
      const drawP = latch.drawP;
      if (drawP <= 0.01) return;
      const strokeThickness = Math.max(3.2, Math.min(7.6, layout.fontSize * 0.062));
      const baseUnderlineOffset = Math.max(2, layout.fontSize * 0.05);
      const desiredY = drawY + layout.maxDescent + baseUnderlineOffset;
      let underlineY = desiredY;
      if (idx < layout.rows.length - 1) {
        const nextRowTopY = drawY + layout.lineHeightPx - layout.maxAscent;
        const maxSafeY = nextRowTopY - strokeThickness - 2;
        const minSafeY = drawY + Math.max(0, layout.maxDescent * 0.85);
        underlineY = Math.max(minSafeY, Math.min(desiredY, maxSafeY));
      }
      drawGraphiteUnderline(
        c,
        rowLeft + span.startX,
        rowLeft + span.endX,
        underlineY,
        layout.fontSize,
        fgHex,
        drawP,
        s.rowParity * 31 + idx * 7 + span.startWordIdx,
        layout.isRtl
      );
    };

    const metricPad = Math.ceil(Math.max(layout.maxAscent, layout.maxDescent) * 0.35);

    if (s.move === "staggered-cascade") {
      // Clean Staggered Cascade: zero margin bars, zero progress bars.
      // Feathered sweep is the sole progress indicator.
      const topY = height * 0.5 - layout.totalHeight * 0.5 + holdSettleY;

      layout.rows.forEach((row, idx) => {
        const rowLeft = computeCascadeRowLeft(idx, layout.rows, width);
        const rowTop = topY + idx * layout.lineHeightPx;
        const rowCenterY = rowTop + layout.lineHeightPx * 0.5;
        const rStart = row.charStart / layout.totalChars;
        const rEnd = row.charEnd / layout.totalChars;
        const localP = Math.max(0, Math.min(1, (progress - rStart) / Math.max(1e-4, rEnd - rStart)));

        // Feathered horizontal gradient sweep stays active in both modes.
        const riseT = Math.max(0, Math.min(1, (ageSec - idx * 0.045) / CHUNK_RISE_SEC));
        const riseY =
          transitionMode === "wipe"
            ? (1 - easeOutExpo(riseT)) * layout.lineHeightPx * 1.05
            : fadeSettleY;

        const rowHasFx = s.wordEffects.some((e) => e.rowIdx === idx);
        const clipPad =
          metricPad +
          (row.hasNsfwWord
            ? 44
            : rowHasFx
              ? Math.max(36, Math.ceil(layout.fontSize * 0.45))
              : motifWinner
                ? Math.max(32, Math.ceil(layout.fontSize * 0.28))
                : row.trailingPunct || row.hasAirQuote
                  ? 28
                  : 10);
        c.save();
        c.beginPath();
        c.rect(0, rowTop - clipPad, width, layout.lineHeightPx + clipPad * 2);
        c.clip();

        drawSweptRow(row, idx, rowLeft, rowCenterY + riseY, localP);
        renderMotifForRow(row, idx, rowLeft, rowCenterY + riseY, localP);
        c.restore();
      });

      for (const fx of s.wordEffects) {
        drawWordEffectCrumbs(c, fx, fgHex, curAc1Hex, curAc2Hex);
      }
      c.restore();
      return;
    }

    // Centered massive stacked poster (Layout A: poster-knockout, Layout C: inverted-impact)
    const centerX = width * 0.5;
    const topY = height * 0.5 - layout.totalHeight * 0.5 + holdSettleY;

    layout.rows.forEach((row, idx) => {
      const rowTop = topY + idx * layout.lineHeightPx;
      const rowCenterY = rowTop + layout.lineHeightPx * 0.5;
      const rStart = row.charStart / layout.totalChars;
      const rEnd = row.charEnd / layout.totalChars;
      const span = Math.max(1e-4, rEnd - rStart);
      const localP = Math.max(0, Math.min(1, (progress - rStart) / span));

      // Feathered horizontal gradient sweep stays active in both modes.
      const riseT = Math.max(0, Math.min(1, (ageSec - idx * 0.045) / CHUNK_RISE_SEC));
      const riseY =
        transitionMode === "wipe"
          ? (1 - easeOutExpo(riseT)) * layout.lineHeightPx * 1.08
          : fadeSettleY;
      const drawY = rowCenterY + riseY;

      const rowHasFx = s.wordEffects.some((e) => e.rowIdx === idx);
      const clipPad =
        metricPad +
        (row.hasNsfwWord
          ? 44
          : rowHasFx
            ? Math.max(36, Math.ceil(layout.fontSize * 0.45))
            : motifWinner
              ? Math.max(32, Math.ceil(layout.fontSize * 0.28))
              : row.trailingPunct || row.hasAirQuote
                ? 28
                : 10);
      c.save();
      c.beginPath();
      c.rect(0, rowTop - clipPad, width, layout.lineHeightPx + clipPad * 2);
      c.clip();

      const rowLeft = centerX - row.width * 0.5;
      drawSweptRow(row, idx, rowLeft, drawY, localP);
      renderMotifForRow(row, idx, rowLeft, drawY, localP);
      c.restore();
    });
    for (const fx of s.wordEffects) {
      drawWordEffectCrumbs(c, fx, fgHex, curAc1Hex, curAc2Hex);
    }
    c.restore();
  };

  const drawInstrumentalPoster = (
    c: CanvasRenderingContext2D,
    _theme: ResolvedTheme,
    frame: SyncFrame,
    cardAlpha = 1
  ) => {
    const fgHex = curFgHex;
    const accentHex = scaleHexSaturation(curAc1Hex, moodSnapshot.saturationScale);
    const barInk = pickInkForBg(accentHex);

    const a = Math.max(0, Math.min(1, cardAlpha));
    if (a <= 0.005) return;

    const rawTitle = frame.trackTitle.trim() || "INSTRUMENTAL";
    const { main: mainTitleRaw, subtitle: subtitleRaw } = splitTitleMetadata(rawTitle);
    const title = mainTitleRaw.toUpperCase();
    const subtitle = subtitleRaw.toUpperCase();
    const artist = frame.artist.trim().toUpperCase();

    c.save();
    c.globalAlpha = a;

    // Gentle upward glide as the title card enters / exits
    const slideY = (1 - a) * 26;

    // Scale primary title smoothly inside generous safe horizontal margin (~80% viewport width)
    const safeMaxW = Math.max(120, width * TITLE_CARD_MAX_WIDTH_RATIO);
    const refSize = 100;
    c.font = `${activeFont.weight} ${refSize}px ${activeFont.fontStack}`;
    setLetterSpacing(c, activeFont.letterSpacing);
    const refW = Math.max(1, c.measureText(title).width);
    const titleSize = Math.max(
      TITLE_CARD_MIN_FONT_PX,
      Math.min(height * 0.48, refSize * (safeMaxW / refW))
    );

    let subSize = 0;
    if (subtitle) {
      subSize = Math.max(13, Math.min(26, titleSize * 0.24));
      c.font = `500 ${subSize.toFixed(1)}px ${DISPLAY_FONT_STACK}`;
      setLetterSpacing(c, "0.06em");
      const subW = Math.max(1, c.measureText(subtitle).width);
      if (subW > safeMaxW) {
        subSize = Math.max(11, subSize * (safeMaxW / subW));
      }
    }

    c.font = `${activeFont.weight} ${titleSize.toFixed(1)}px ${activeFont.fontStack}`;
    setLetterSpacing(c, activeFont.letterSpacing);
    c.textAlign = "center";
    c.textBaseline = "middle";

    const cy = height * 0.5 + slideY - (subtitle ? subSize * 0.65 : 0);
    c.fillStyle = hexToRgba(fgHex, 0.92);
    c.fillText(title, width * 0.5, cy);

    // Smooth full-height geometric bar wipe reacting to smoothed bass/mid
    if (!inkEnabled || !inkBlob.isAvailable()) {
      const sweepRatio = Math.max(0.14, Math.min(0.88, 0.16 + sBass * 0.52 + sMid * 0.24));
      const wipeW = width * sweepRatio;
      const wipeLeft = (width - wipeW) * 0.5;

      c.save();
      c.fillStyle = accentHex;
      c.fillRect(wipeLeft, cy - titleSize * 0.44, wipeW, titleSize * 0.88);
      c.beginPath();
      c.rect(wipeLeft, cy - titleSize * 0.44, wipeW, titleSize * 0.88);
      c.clip();
      c.fillStyle = barInk;
      c.fillText(title, width * 0.5, cy);
      c.restore();
    }

    let bottomEdgeY = cy + titleSize * 0.52;

    if (subtitle) {
      const subY = bottomEdgeY + Math.max(12, subSize * 0.9);
      c.font = `500 ${subSize.toFixed(1)}px ${DISPLAY_FONT_STACK}`;
      setLetterSpacing(c, "0.06em");
      c.fillStyle = hexToRgba(fgHex, 0.66);
      c.fillText(subtitle, width * 0.5, subY);
      bottomEdgeY = subY + subSize * 0.6;
    }

    // Crisp inverted artist bar anchored in negative space
    if (artist) {
      const artistInk = isOverlay
        ? pickInkForBg(fgHex)
        : curBgHex;
      const artistSize = Math.max(12, Math.min(22, width * 0.016));
      c.font = `800 ${artistSize.toFixed(1)}px ${DISPLAY_FONT_STACK}`;
      setLetterSpacing(c, "0.18em");
      const aw = c.measureText(artist).width;
      const padX = 16;
      const padY = 8;
      const ay = bottomEdgeY + 26;
      c.fillStyle = fgHex;
      c.fillRect(width * 0.5 - aw * 0.5 - padX, ay - artistSize * 0.5 - padY, aw + padX * 2, artistSize + padY * 2);
      c.fillStyle = artistInk;
      c.fillText(artist, width * 0.5, ay);
    }

    c.restore();
  };

  const applyClipForWipe = (c: CanvasRenderingContext2D, dir: WipeDir, edge: number) => {
    c.beginPath();
    if (dir === "ltr") {
      c.rect(0, 0, width * edge, height);
    } else if (dir === "rtl") {
      c.rect(width * (1 - edge), 0, width * edge, height);
    } else if (dir === "ttb") {
      c.rect(0, 0, width, height * edge);
    } else {
      c.rect(0, height * (1 - edge), width, height * edge);
    }
    c.clip();
  };

  const drawShutterBar = (
    c: CanvasRenderingContext2D,
    dir: WipeDir,
    t: number,
    color: string
  ) => {
    // Leading solid panel sweeping across viewport in 260ms
    const bandFrac = 0.24;
    const pos = t * (1 + bandFrac) - bandFrac * 0.5;
    c.fillStyle = color;
    if (dir === "ltr") {
      c.fillRect(width * (pos - bandFrac * 0.5), 0, width * bandFrac, height);
    } else if (dir === "rtl") {
      const rx = 1 - pos;
      c.fillRect(width * (rx - bandFrac * 0.5), 0, width * bandFrac, height);
    } else if (dir === "ttb") {
      c.fillRect(0, height * (pos - bandFrac * 0.5), width, height * bandFrac);
    } else {
      const ry = 1 - pos;
      c.fillRect(0, height * (ry - bandFrac * 0.5), width, height * bandFrac);
    }
  };

  return {
    setPreset(id: PresetId): void {
      presetMode = id;
      presetId = id;
      savePresetMode(id);
      layoutDirty = true;
    },
    setPresetMode(mode: PresetMode): void {
      presetMode = mode;
      savePresetMode(mode);
      if (mode !== "auto") {
        presetId = mode;
        layoutDirty = true;
      }
    },
    getPresetMode(): PresetMode {
      return presetMode;
    },
    cyclePreset(): PresetId {
      const next = nextPreset(presetId);
      presetMode = next;
      presetId = next;
      savePresetMode(next);
      layoutDirty = true;
      return next;
    },
    getPreset(): PresetId {
      return presetId;
    },
    toggleInk(): boolean {
      inkEnabled = !inkEnabled;
      saveBoolPref(INK_STORAGE_KEY, inkEnabled);
      return inkEnabled;
    },
    isInkEnabled(): boolean {
      return inkEnabled;
    },
    toggleIcons(): boolean {
      iconsEnabled = !iconsEnabled;
      saveBoolPref(ICONS_STORAGE_KEY, iconsEnabled);
      if (!iconsEnabled) paperIcons.clear();
      return iconsEnabled;
    },
    isIconsEnabled(): boolean {
      return iconsEnabled;
    },
    togglePolaroids(): boolean {
      polaroidsEnabled = !polaroidsEnabled;
      saveBoolPref(POLAROIDS_STORAGE_KEY, polaroidsEnabled);
      polaroidFall.setEnabled(polaroidsEnabled);
      return polaroidsEnabled;
    },
    isPolaroidsEnabled(): boolean {
      return polaroidsEnabled;
    },
    togglePolaroidSource(): PolaroidSource {
      polaroidSource = polaroidSource === "album" ? "video" : "album";
      savePolaroidSource(polaroidSource);
      polaroidFall.setSource(polaroidSource);
      return polaroidSource;
    },
    getPolaroidSource(): PolaroidSource {
      return polaroidSource;
    },
    setPolaroidIntervalSec(sec: number): number {
      const clamped = Math.max(5, Math.min(30, Math.round(sec)));
      polaroidIntervalSec = clamped;
      savePolaroidIntervalSec(clamped);
      polaroidFall.setIntervalSec(clamped);
      return clamped;
    },
    getPolaroidIntervalSec(): number {
      return polaroidIntervalSec;
    },
    setMaxEffectsPerLine(val: number): 0 | 1 | 2 | 3 {
      const clamped = Math.max(0, Math.min(3, Math.round(val))) as 0 | 1 | 2 | 3;
      maxEffectsPerLine = clamped;
      saveMaxEffectsPerLine(clamped);
      if (activeScene) {
        activeScene.wordEffects = matchLineWordEffects(
          activeScene.layout.rows,
          activeScene.layout.totalChars,
          maxEffectsPerLine,
          activeScene.layout.pack,
          activeScene.layout.isRtl
        );
      }
      if (outgoingScene) outgoingScene.wordEffects = [];
      return clamped;
    },
    getMaxEffectsPerLine(): 0 | 1 | 2 | 3 {
      return maxEffectsPerLine;
    },
    setTransitionMode(mode: TransitionMode): void {
      transitionMode = mode;
      saveTransitionMode(mode);
      if (mode !== "wipe") outgoingScene = null;
      if (mode !== "blob-melt") meltActive = false;
    },
    cycleTransitionMode(): TransitionMode {
      const idx = Math.max(0, TRANSITION_ORDER.indexOf(transitionMode));
      const next = TRANSITION_ORDER[(idx + 1) % TRANSITION_ORDER.length];
      transitionMode = next;
      saveTransitionMode(next);
      if (next !== "wipe") outgoingScene = null;
      if (next !== "blob-melt") meltActive = false;
      return next;
    },
    getTransitionMode(): TransitionMode {
      return transitionMode;
    },
    toggleNsfw(): boolean {
      nsfwEnabled = !nsfwEnabled;
      saveNsfwEnabled(nsfwEnabled);
      return nsfwEnabled;
    },
    isNsfwEnabled(): boolean {
      return nsfwEnabled;
    },
    toggleZoom(): boolean {
      zoomEnabled = !zoomEnabled;
      saveZoomEnabled(zoomEnabled);
      if (!zoomEnabled) {
        startCameraRelease();
      }
      return zoomEnabled;
    },
    isZoomEnabled(): boolean {
      return zoomEnabled;
    },
    toggleCameraOnThrees(): boolean {
      cameraOnThrees = !cameraOnThrees;
      saveCameraOnThrees(cameraOnThrees);
      syncRenderCameraPose();
      lastCamStepTick = -1;
      return cameraOnThrees;
    },
    isCameraOnThrees(): boolean {
      return cameraOnThrees;
    },
    setCameraZoomDepth(depth: number): void {
      cameraZoomDepth = Math.max(0.4, Math.min(2.0, depth));
      saveCameraZoomDepth(cameraZoomDepth);
    },
    getCameraZoomDepth(): number {
      return cameraZoomDepth;
    },
    setCameraTiltStrength(strength: number): void {
      cameraTiltStrength = Math.max(0.0, Math.min(2.5, strength));
      saveCameraTiltStrength(cameraTiltStrength);
    },
    getCameraTiltStrength(): number {
      return cameraTiltStrength;
    },
    setCameraFollowX(mult: number): void {
      cameraFollowX = Math.max(0.0, Math.min(2.0, mult));
      saveCameraFollow(CAMERA_FOLLOW_X_STORAGE_KEY, cameraFollowX);
    },
    getCameraFollowX(): number {
      return cameraFollowX;
    },
    setCameraFollowY(mult: number): void {
      cameraFollowY = Math.max(0.0, Math.min(2.0, mult));
      saveCameraFollow(CAMERA_FOLLOW_Y_STORAGE_KEY, cameraFollowY);
    },
    getCameraFollowY(): number {
      return cameraFollowY;
    },
    resetSettingsToDefaults(): void {
      presetMode = DEFAULT_SETTINGS.presetMode;
      savePresetMode(presetMode);
      transitionMode = DEFAULT_SETTINGS.transitionMode;
      saveTransitionMode(transitionMode);
      outgoingScene = null;

      inkEnabled = DEFAULT_SETTINGS.inkEnabled;
      saveBoolPref(INK_STORAGE_KEY, inkEnabled);
      blobSize = DEFAULT_SETTINGS.blobSize;
      saveBlobSize(blobSize);
      iconsEnabled = DEFAULT_SETTINGS.iconsEnabled;
      saveBoolPref(ICONS_STORAGE_KEY, iconsEnabled);
      if (!iconsEnabled) paperIcons.clear();
      polaroidsEnabled = DEFAULT_SETTINGS.polaroidsEnabled;
      saveBoolPref(POLAROIDS_STORAGE_KEY, polaroidsEnabled);
      polaroidFall.setEnabled(polaroidsEnabled);
      polaroidSource = DEFAULT_SETTINGS.polaroidSource;
      savePolaroidSource(polaroidSource);
      polaroidFall.setSource(polaroidSource);
      polaroidIntervalSec = DEFAULT_SETTINGS.polaroidIntervalSec;
      savePolaroidIntervalSec(polaroidIntervalSec);
      polaroidFall.setIntervalSec(polaroidIntervalSec);
      maxEffectsPerLine = DEFAULT_SETTINGS.maxEffectsPerLine;
      saveMaxEffectsPerLine(maxEffectsPerLine);

      nsfwEnabled = DEFAULT_SETTINGS.nsfwEnabled;
      saveNsfwEnabled(nsfwEnabled);
      spokenWordMode = DEFAULT_SETTINGS.spokenWordMode;
      saveSpokenWordMode(spokenWordMode);
      spokenSlide = null;

      zoomEnabled = DEFAULT_SETTINGS.zoomEnabled;
      saveZoomEnabled(zoomEnabled);
      if (!zoomEnabled) startCameraRelease();
      cameraOnThrees = DEFAULT_SETTINGS.cameraOnThrees;
      saveCameraOnThrees(cameraOnThrees);
      cameraZoomDepth = DEFAULT_SETTINGS.cameraZoomDepth;
      saveCameraZoomDepth(cameraZoomDepth);
      cameraTiltStrength = DEFAULT_SETTINGS.cameraTiltStrength;
      saveCameraTiltStrength(cameraTiltStrength);
      cameraFollowX = DEFAULT_SETTINGS.cameraFollowX;
      saveCameraFollow(CAMERA_FOLLOW_X_STORAGE_KEY, cameraFollowX);
      cameraFollowY = DEFAULT_SETTINGS.cameraFollowY;
      saveCameraFollow(CAMERA_FOLLOW_Y_STORAGE_KEY, cameraFollowY);
      syncRenderCameraPose();
      lastCamStepTick = -1;

      overlayTextBacking = DEFAULT_SETTINGS.overlayTextBacking;
      saveBoolPref(OVERLAY_TEXT_BACKING_STORAGE_KEY, overlayTextBacking);
      overlayTextScale = DEFAULT_SETTINGS.overlayScale;
      overlayInkOpacity = DEFAULT_SETTINGS.overlayInkOpacity;

      const defaultFont = selectDisplayFont(DEFAULT_SETTINGS.fontId);
      activeFont = defaultFont;
      saveDisplayFont(defaultFont.id);
      layoutDirty = true;
      void loadDisplayFont(defaultFont).then(() => {
        if (activeFont.id === defaultFont.id) layoutDirty = true;
      });
    },
    setOverlayBackdropBright(isBright: boolean): void {
      if (isOverlay) {
        overlayBackdropBright = Boolean(isBright);
      }
    },
    setOverlayPrefs(scale: number, inkOpacity: number): void {
      const nextScale = Math.max(0.7, Math.min(1.4, scale));
      const nextOpacity = Math.max(0, Math.min(1, inkOpacity));
      if (Math.abs(nextScale - overlayTextScale) > 0.005) {
        overlayTextScale = nextScale;
        layoutDirty = true;
      }
      overlayInkOpacity = nextOpacity;
    },
    toggleOverlayTextBacking(): boolean {
      overlayTextBacking = !overlayTextBacking;
      saveBoolPref(OVERLAY_TEXT_BACKING_STORAGE_KEY, overlayTextBacking);
      return overlayTextBacking;
    },
    isOverlayTextBackingEnabled(): boolean {
      return overlayTextBacking;
    },
    setBlobSize(size: number): void {
      blobSize = Math.max(0.5, Math.min(1.3, size));
      saveBlobSize(blobSize);
    },
    getBlobSize(): number {
      return blobSize;
    },
    setFont(id: DisplayFontId): DisplayFont {
      const next = selectDisplayFont(id);
      activeFont = next;
      saveDisplayFont(next.id);
      layoutDirty = true;
      void loadDisplayFont(next).then(() => {
        if (activeFont.id === next.id) {
          layoutDirty = true;
        }
      });
      return next;
    },
    cycleFont(step: 1 | -1 = 1): DisplayFont {
      const next = nextDisplayFont(activeFont.id, step);
      activeFont = next;
      saveDisplayFont(next.id);
      layoutDirty = true;
      void loadDisplayFont(next).then(() => {
        if (activeFont.id === next.id) {
          layoutDirty = true;
        }
      });
      return next;
    },
    getActiveFont(): DisplayFont {
      return activeFont;
    },
    setSpokenWordMode(mode: SpokenWordMode): void {
      spokenWordMode = mode;
      saveSpokenWordMode(mode);
      spokenSlide = null;
      layoutDirty = true;
    },
    getSpokenWordMode(): SpokenWordMode {
      return spokenWordMode;
    },
    setIsYoutubeTranscript(isYt: boolean): void {
      if (isYoutubeTranscript !== isYt) {
        isYoutubeTranscript = isYt;
        spokenSlide = null;
        if (spokenWordMode === "auto") {
          layoutDirty = true;
        }
      }
    },
    setBlobPalette(palette: string[] | null): void {
      if (palette && palette.length >= 5) {
        customBlobPalette = [
          palette[0],
          palette[1],
          palette[2],
          palette[3],
          palette[4],
        ];
      } else {
        customBlobPalette = null;
      }
    },
    async setArtwork(
      artDataUrl: string | null,
      artSource: "ok" | "fallback" | "none"
    ): Promise<void> {
      const seq = ++artLoadSeq;
      artSourceState = artSource;
      if (artSource !== "ok" || !artDataUrl) {
        artUrlState = null;
        artAbsorb.setImage(null);
        artIntroActive = false;
        return;
      }
      if (artUrlState === artDataUrl && artAbsorb.hasTexture()) {
        return;
      }
      artUrlState = artDataUrl;
      const img = new Image();
      img.crossOrigin = "anonymous";
      try {
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("artwork decode failed"));
          img.src = artDataUrl;
        });
      } catch {
        if (seq === artLoadSeq) {
          artAbsorb.setImage(null);
        }
        return;
      }
      if (seq === artLoadSeq) {
        artAbsorb.setImage(img);
      }
    },
    replayArtworkIntro(): boolean {
      if (isOverlay || !artAbsorb.isAvailable() || !artAbsorb.hasTexture() || artSourceState !== "ok") {
        return false;
      }
      artIntroSide = artIntroSide === 1 ? -1 : 1;
      artIntroTriggeredForTrack = true;
      artIntroActive = true;
      artIntroElapsedSec = 0;
      return true;
    },
    getInfo(): KineticStageInfo {
      const cooldownRemMs = Math.max(
        0,
        Math.round((ICON_COOLDOWN_SEC - (lastNowSec - lastSpawnSuccessSec)) * 1000)
      );
      let iconStatus: IconSpawnStatus = "none";
      if (pendingIcon) {
        if (pendingIcon.spawned) {
          iconStatus = pendingIcon.blockedByCooldown ? "cooldown" : "spawned";
        } else if (cooldownRemMs > 0) {
          iconStatus = "cooldown";
        } else {
          iconStatus = "waiting";
        }
      }
      const motifWinner = motifTracker.getWinner();
      return {
        presetId,
        presetMode,
        presetLabel: PRESETS[presetId].label,
        move: lastMove,
        fontLabel: activeFont.label,
        instrumentalGapSec,
        moodTarget: moodSnapshot.moodTarget,
        moodValence: moodSnapshot.moodValence,
        reactivityScale: moodSnapshot.reactivityScale,
        saturationScale: moodSnapshot.saturationScale,
        lyricScore: moodSnapshot.lyricScore,
        energyScore: moodSnapshot.energyScore,
        brightnessScore: moodSnapshot.brightnessScore,
        beatScore: moodSnapshot.beatScore,
        pacingScore: moodSnapshot.pacingScore,
        gapStage: currentGapStage,
        gapElapsedMs,
        iconWord: pendingIcon ? pendingIcon.word : "",
        iconStem: pendingIcon ? pendingIcon.stem : "",
        iconCategory: pendingIcon ? pendingIcon.category : "",
        iconName: pendingIcon ? pendingIcon.icon : "",
        iconScore: pendingIcon ? pendingIcon.score : 0,
        iconStatus,
        iconCooldownMs: cooldownRemMs,
        zoomWord: camScale > 1.002 ? (focalTarget ? focalTarget.word : lastZoomWord) : "",
        zoomScale: camScale,
        transitionMode,
        nsfwEnabled,
        zoomEnabled,
        cameraOnThrees,
        cameraZoomDepth,
        cameraTiltStrength,
        cameraFollowX,
        cameraFollowY,
        driftDirection: activeScene ? activeScene.driftDir : "none",
        driftPhrase: activeScene ? activeScene.driftPhrase : "",
        driftStatus:
          !activeScene || activeScene.driftDir === "none"
            ? "none"
            : activeScene.driftTriggered
              ? "active"
              : "armed",
        fxName: activeScene?.wordEffects[0] ? activeScene.wordEffects[0].kind : "",
        fxWord: activeScene?.wordEffects[0] ? activeScene.wordEffects[0].word : "",
        dropFlash: dropDetector.getIntensity(),
        dropCooldownSec: dropDetector.getCooldownSec(),
        spokenWordActive: isSpokenWordActive(),
        motifPhrase: motifWinner ? motifWinner.phrase : "",
        motifCount: motifWinner ? motifWinner.count : 0,
        isYoutubeTranscript,
        isChorusRepeat,
        blobInterludeMix: interludeMix,
        blobPress: bassPress * interludeMix,
        blobSwell: midSwell * interludeMix,
        blobGrit: gritEnv * interludeMix,
        blobShimmer: shimmerEnv * interludeMix,
        liveBg: curBgHex,
        liveFg: curFgHex,
        liveAc1: curAc1Hex,
        liveAc2: curAc2Hex,
        liveAc3: curAc3Hex,
        liveAc4: curAc4Hex,
        liveAc5: curAc5Hex,
      };
    },
    render(frame, bands, themeProfile, beatTriggered): void {
      if (!ctx) return;

      const winW = Math.floor(window.innerWidth);
      const winH = Math.floor(window.innerHeight);
      const curDpr = Math.min(window.devicePixelRatio || 1, 2);
      if (winW > 0 && winH > 0 && (winW !== width || winH !== height || curDpr !== dpr)) {
        resize();
      }

      const nowMs = performance.now();
      const nowSec = nowMs * 0.001;
      lastNowSec = nowSec;
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastRenderMs) / 1000));
      lastRenderMs = nowMs;
      const dtScale = dt * 60;

      // Smoothed audio envelopes (never shake text x/y)
      sBass = smoothBand(sBass, bands.bass, dtScale);
      sMid = smoothBand(sMid, bands.mid, dtScale);
      sHigh = smoothBand(sHigh, bands.high, dtScale);
      sRms = smoothBand(sRms, bands.rms, dtScale);

      const trackKey = `${frame.artist}|${frame.trackTitle}`;
      if (trackKey !== lastTrackKey && frame.trackTitle) {
        lastTrackKey = trackKey;
        polaroidFall.clear();
        artIntroTriggeredForTrack = false;
        artIntroActive = false;
        artIntroElapsedSec = 0;
        introInstrumentalSec = 0;
        titleAbsorbTriggeredForTrack = false;
        titleAbsorbActive = false;
        titleAbsorbElapsedSec = 0;
        titleAbsorb.setSourceCanvas(null);
        activeScene = null;
        outgoingScene = null;
        meltActive = false;
        gapExitStarted = false;
        pendingIcon = null;
        lastLineText = "";
        lastSegmentKey = "";
        spokenSlide = null;
        spokenSegIdx = 0;
        isYoutubeTranscript = false;
        trackHasHadLyrics = false;
        isChorusRepeat = false;
        seenLinesInTrack = new Set<string>();
        gapElapsedMs = INTRO_TITLE_DELAY_MS;
        camScale = 1.0;
        camOffsetX = 0;
        camOffsetY = 0;
        camTilt = 0;
        camScaleVel = 0;
        camVelX = 0;
        camVelY = 0;
        camTiltVel = 0;
        camMotionBlurAmt = 0;
        camAimInit = false;
        syncRenderCameraPose();
        lastCamStepTick = -1;
        focalTarget = null;
        lastZoomWord = "";
        moodEngine.resetForTrack();
        motifTracker.reset();
        dropDetector.reset();
        dropFlashIntensity = 0;
        activeSurfaceBg = null;
        activeSurfaceFg = null;
        lastPolarityFlipSec = -POLARITY_MIN_HOLD_SEC * 2;
        linesSincePolarityFlip = 0;
        dropBypassArmed = false;
        prevDropFlash = 0;
        if (presetMode === "auto") {
          presetId = mapEnergyPresetToId(themeProfile.energyPreset);
          layoutDirty = true;
        }
      }

      const theme = resolveTheme(themeProfile);
      const hasLine = frame.currentLine.trim().length > 0 && frame.wordSource !== "none";
      const sweepFeatherRatio =
        frame.wordSource === "exact" || frame.wordSource === "aligned_live"
          ? FEATHER_RATIO_EXACT
          : FEATHER_RATIO_ESTIMATED;

      const prevGapElapsedMs = gapElapsedMs;

      // Update continuous gap clock (resets to 0 on any active line)
      if (hasLine) {
        gapElapsedMs = 0;
        instrumentalGapSec = 0;
        trackHasHadLyrics = true;
        gapExitStarted = false;
      } else {
        gapElapsedMs += dt * 1000;
        instrumentalGapSec = gapElapsedMs / 1000;
      }

      // Title card ONLY appears on initial track intro / before first lyric since launch.
      // Mid-song breaks and outros stay pure, more-reactive ink blob mode.
      const inStage3 = !hasLine && gapElapsedMs >= GAP_INTERLUDE_MS;
      const inStage2 = !hasLine && gapElapsedMs >= GAP_HOLD_MS && gapElapsedMs < GAP_INTERLUDE_MS;
      const showIntroTitle =
        !hasLine &&
        !trackHasHadLyrics &&
        !titleAbsorbTriggeredForTrack &&
        gapElapsedMs >= INTRO_TITLE_DELAY_MS;

      // Smooth bolder ink bloom for repeated (chorus) lines
      const chorusTarget = hasLine && isChorusRepeat ? 1.0 : 0.0;
      chorusBloom += (chorusTarget - chorusBloom) * (1 - Math.exp(-3.0 * dt));

      const targetScale =
        (inStage3 ? 0.96 : inStage2 ? 0.86 : 0.74) + chorusBloom * 0.14;
      const targetAlpha = Math.min(
        0.96,
        (inStage3 ? 0.94 : inStage2 ? 0.72 : 0.30) + chorusBloom * 0.18
      );
      const targetReactBoost =
        (inStage3 ? 1.65 : inStage2 ? 1.30 : 1.0) * (1.0 + chorusBloom * 0.25);

      const blobEase = 1 - Math.exp(-3.2 * dt);
      blobScale += (targetScale - blobScale) * blobEase;
      blobAlpha += (targetAlpha - blobAlpha) * blobEase;
      blobReactivityBoost += (targetReactBoost - blobReactivityBoost) * blobEase;

      // Smoothly glide title card ONLY during initial track intro
      const titleTarget = showIntroTitle ? 1 : 0;
      const titleRate = showIntroTitle ? 3.8 : 7.2;
      titleCardAlpha += (titleTarget - titleCardAlpha) * (1 - Math.exp(-titleRate * dt));
      if (titleCardAlpha < 0.004 && titleTarget === 0) titleCardAlpha = 0;
      if (titleCardAlpha > 0.996 && titleTarget === 1) titleCardAlpha = 1;

      if (beatTriggered && frame.isPlaying) {
        moodEngine.recordBeat();
      }

      dropFlashIntensity = dropDetector.update(dt, bands, beatTriggered, frame.isPlaying);
      if (dropFlashIntensity > 0.35 && prevDropFlash <= 0.35) {
        dropBypassArmed = true;
      }
      prevDropFlash = dropFlashIntensity;

      // Unified 5-signal mood update (organic ~1.75s easing inside MoodEngine)
      moodSnapshot = moodEngine.update(
        dt,
        { bass: sBass, mid: sMid, high: sHigh, rms: sRms },
        frame.isPlaying,
        gapElapsedMs
      );

      // Subtle focal-zoom parallax (35% of zoom delta + light center shift)
      // Give overlay mode extra margin so organic blob lobes stay inside the bounding box.
      const blobZoomScale =
        blobScale * blobSize * (1 + (renderCamScale - 1) * 0.35) * (isOverlay ? 0.84 : 1.0);
      const blobCenterX = 0.5 + (renderCamOffsetX / Math.max(1, width)) * 0.22;
      const blobCenterY = 0.5 + (renderCamOffsetY / Math.max(1, height)) * 0.22;

      // Viscous ink blob deformations & per-satellite band roles (strongest during gaps/interludes)
      const targetMix = inStage3 ? 1.0 : inStage2 ? 0.72 : 0.22;
      interludeMix += (targetMix - interludeMix) * (1 - Math.exp(-2.8 * dt));

      const rawBass = Math.max(0, Math.min(1, bands.bass));
      const rawMid = Math.max(0, Math.min(1, bands.mid));
      const rawHigh = Math.max(0, Math.min(1, bands.high));

      // Main blob: non-oscillating viscous one-way bass press (max 0.075)
      const pressTarget = Math.min(
        0.075,
        Math.max(0, rawBass - 0.16) * 0.09 + (beatTriggered && rawBass > 0.24 ? 0.032 : 0)
      );
      const pressTau = pressTarget > bassPress ? 0.095 : 0.54;
      bassPress += (pressTarget - bassPress) * (1 - Math.exp(-dt / pressTau));

      // Sustained mid harmonic radial expansion
      const midTau = rawMid > midSwell ? 0.35 : 0.85;
      midSwell += (rawMid - midSwell) * (1 - Math.exp(-dt / midTau));

      // Smooth organic mid-high texture / roughness
      const mh = Math.max(0, Math.min(1, rawMid * 0.55 + rawHigh * 0.45));
      midHighBase += (mh - midHighBase) * (1 - Math.exp(-dt / 0.65));
      const gritTarget = Math.min(
        1,
        Math.max(0, mh - midHighBase) * 1.8 + Math.max(0, mh - 0.24) * 1.05
      );
      const gritTau = gritTarget > gritEnv ? 0.085 : 0.32;
      gritEnv += (gritTarget - gritEnv) * (1 - Math.exp(-dt / gritTau));

      // High-frequency airy shimmer
      const highTau = rawHigh > shimmerEnv ? 0.04 : 0.18;
      shimmerEnv += (rawHigh - shimmerEnv) * (1 - Math.exp(-dt / highTau));

      // Satellite 1 (Top-Right): snappy hi-hats / highs
      const satHighTau = rawHigh > satHighEnv ? 0.04 : 0.16;
      satHighEnv += (rawHigh - satHighEnv) * (1 - Math.exp(-dt / satHighTau));

      // Satellite 2 (Top-Left): mids / guitar / vocals — snappy response matching TR
      const satMidTau = rawMid > satMidEnv ? 0.04 : 0.16;
      satMidEnv += (rawMid - satMidEnv) * (1 - Math.exp(-dt / satMidTau));

      // Satellite 3 (Bottom-Right): bass / kick — snappy response matching TR
      const satBassTau = rawBass > satBassEnv ? 0.04 : 0.16;
      satBassEnv += (rawBass - satBassEnv) * (1 - Math.exp(-dt / satBassTau));

      const targetAc1 = presetId === "high-contrast" ? "#ffe600" : theme.accent;
      const targetAc2 = presetId === "editorial-stack" ? theme.mutedAccent : theme.accent2;
      const targetAc3 =
        presetId === "high-contrast"
          ? "#ff4d6d"
          : customBlobPalette
            ? customBlobPalette[2]
            : targetAc1;
      const targetAc4 =
        presetId === "high-contrast"
          ? "#4cc9f0"
          : customBlobPalette
            ? customBlobPalette[3]
            : targetAc2;
      const targetAc5 =
        presetId === "high-contrast"
          ? "#f4f2ee"
          : customBlobPalette
            ? customBlobPalette[4]
            : targetAc1;
      const fallbackBg = presetId === "editorial-stack" ? "#111519" : "#0e0e0e";
      const targetBg = !isOverlay && activeScene ? activeScene.bgHex : fallbackBg;
      const targetFg = isOverlay
        ? overlayBackdropBright
          ? "#14161a"
          : "#f4f2ee"
        : activeScene
          ? activeScene.fgHex
          : "#f4f2ee";
      stepSurfacePalette(
        dt,
        targetBg,
        targetFg,
        targetAc1,
        targetAc2,
        targetAc3,
        targetAc4,
        targetAc5,
        isOverlay && overlayBackdropBright ? 1 : 0
      );

      // Track-start artwork absorption intro (skipped in overlay mode, missing art, or seeks past intro window)
      if (!isOverlay && artAbsorb.isAvailable()) {
        if (!artIntroTriggeredForTrack) {
          if (frame.timeMs >= ART_INTRO_MAX_TRACK_MS) {
            artIntroTriggeredForTrack = true;
          } else if (artSourceState === "ok" && artAbsorb.hasTexture() && frame.isPlaying) {
            artIntroSide = artIntroSide === 1 ? -1 : 1;
            artIntroTriggeredForTrack = true;
            artIntroActive = true;
            artIntroElapsedSec = 0;
          }
        }
        if (artIntroActive) {
          if (frame.timeMs >= ART_INTRO_MAX_TRACK_MS + 4_000) {
            artIntroActive = false;
          } else {
            artIntroElapsedSec += dt;
            if (artIntroElapsedSec >= ART_ABSORB_TOTAL_SEC) {
              artIntroActive = false;
            }
          }
        }
      } else {
        artIntroActive = false;
      }

      // On long instrumental intros, suck the title + artist card into the blob after 6 seconds
      if (!isOverlay && titleAbsorb.isAvailable()) {
        if (!hasLine && !trackHasHadLyrics && !titleAbsorbTriggeredForTrack && frame.isPlaying) {
          introInstrumentalSec += dt;
          if (
            introInstrumentalSec >= TITLE_ABSORB_DELAY_SEC &&
            titleCardAlpha > 0.5 &&
            !artIntroActive &&
            titleSnapCtx
          ) {
            const tw = Math.max(1, Math.round(width * dpr));
            const th = Math.max(1, Math.round(height * dpr));
            if (titleSnapCanvas.width !== tw || titleSnapCanvas.height !== th) {
              titleSnapCanvas.width = tw;
              titleSnapCanvas.height = th;
            }
            titleSnapCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
            titleSnapCtx.clearRect(0, 0, width, height);
            drawInstrumentalPoster(titleSnapCtx, theme, frame, 1.0);
            titleAbsorb.setSourceCanvas(titleSnapCanvas);
            titleAbsorbTriggeredForTrack = true;
            titleAbsorbActive = true;
            titleAbsorbElapsedSec = 0;
            titleAbsorbSide = artIntroSide === 1 ? -1 : 1;
            titleCardAlpha = 0;
          }
        }
        if (titleAbsorbActive) {
          titleAbsorbElapsedSec += dt;
          if (titleAbsorbElapsedSec >= TITLE_ABSORB_TOTAL_SEC) {
            titleAbsorbActive = false;
          }
        }
      } else {
        titleAbsorbActive = false;
      }

      const absorbState =
        !isOverlay && artIntroActive
          ? computeBlobAbsorbState(artIntroElapsedSec, artIntroSide)
          : !isOverlay && titleAbsorbActive
            ? {
                fill: 1.0,
                entryDirX: 1.0,
                entryDirY: 0.0,
                swellBoost: computeTitleAbsorbSwell(titleAbsorbElapsedSec),
                audioGate: 1.0,
              }
            : undefined;
      const blobAudioGate = absorbState ? absorbState.audioGate : 1.0;

      if (inkEnabled && inkBlob.isAvailable()) {
        inkBlob.render(
          dt,
          width,
          height,
          {
            bass: sBass * blobAudioGate,
            mid: sMid * blobAudioGate,
            high: sHigh * blobAudioGate,
            rms: sRms * blobAudioGate,
          },
          curAc1Hex,
          curAc2Hex,
          blobZoomScale,
          blobCenterX,
          blobCenterY,
          1.0 + (moodSnapshot.reactivityScale * blobReactivityBoost - 1.0) * blobAudioGate,
          moodSnapshot.saturationScale,
          {
            press: bassPress * interludeMix * blobAudioGate,
            swell: midSwell * interludeMix * blobAudioGate,
            grit: gritEnv * interludeMix * blobAudioGate,
            shimmer: shimmerEnv * interludeMix * blobAudioGate,
            satHigh: satHighEnv * interludeMix * blobAudioGate,
            satMid: satMidEnv * interludeMix * blobAudioGate,
            satBass: satBassEnv * interludeMix * blobAudioGate,
          },
          absorbState,
          [curAc3Hex, curAc4Hex, curAc5Hex]
        );
      }

      if (!isOverlay && artIntroActive && artAbsorb.isAvailable() && artAbsorb.hasTexture()) {
        artAbsorb.render(
          artIntroElapsedSec,
          width,
          height,
          blobCenterX,
          blobCenterY,
          artIntroSide
        );
      }

      if (!isOverlay && titleAbsorbActive && titleAbsorb.isAvailable() && titleAbsorb.hasTexture()) {
        titleAbsorb.render(
          titleAbsorbElapsedSec,
          width,
          height,
          blobCenterX,
          blobCenterY,
          titleAbsorbSide
        );
      }

      if (!isOverlay) {
        polaroidFall.update(
          dt,
          width,
          height,
          frame.timeMs,
          frame.isPlaying,
          !artIntroActive
        );
      }

      // Update falling-paper icon physics every frame (smooth audio breeze)
      if (iconsEnabled) {
        paperIcons.update(dt, height, sMid, sRms, frame.isPlaying);
      }

      const advanceSceneDrift = (s: SceneSnapshot | null) => {
        if (!s || s.driftDir === "none" || !frame.isPlaying) return;
        // Lock line completely rigid once a freeze word finishes its brief shiver
        if (
          s.wordEffects.some((fx) => fx.kind === "freeze" && fx.triggered && fx.freezeLocked)
        ) {
          return;
        }
        // Wait until the feathered sweep reaches the matched word/phrase
        if (!s.driftTriggered) {
          if (s.progress >= s.driftTriggerProgress) {
            s.driftTriggered = true;
            s.driftAgeSec = 0;
          } else {
            return;
          }
        }
        s.driftAgeSec += dt;
        const u = Math.min(1, s.driftAgeSec / DRIFT_EASE_IN_SEC);
        const easeIn = u * u * (3 - 2 * u); // smoothstep
        const maxDist =
          s.driftDir === "up" || s.driftDir === "down"
            ? Math.min(height * 0.14, 110)
            : Math.min(width * 0.08, 90);
        const remainFrac = Math.max(0, 1 - s.driftDist / Math.max(1, maxDist));
        s.driftDist = Math.min(maxDist, s.driftDist + DRIFT_SPEED_PX_PER_SEC * easeIn * remainFrac * dt);
      };

      const advanceTrailingPunct = (s: SceneSnapshot | null) => {
        if (!s || s.punctTriggerProgress === null || !frame.isPlaying) return;
        const lastRow = s.layout.rows[s.layout.rows.length - 1];
        const tp = lastRow?.trailingPunct;
        if (!tp) return;

        if (tp.kind === "ellipsis") {
          if (!s.ellipsisTriggered) {
            if (s.progress >= s.punctTriggerProgress) {
              s.ellipsisTriggered = true;
              s.ellipsisAgeSec = 0;
            } else {
              return;
            }
          }
          s.ellipsisAgeSec += dt;
          return;
        }

        if (s.punctPhase === "done") return;
        if (s.punctPhase === "idle") {
          if (s.progress >= s.punctTriggerProgress) {
            s.punctPhase = "windup";
            s.punctWindupSec = 0;
          } else {
            return;
          }
        }
        if (s.punctPhase === "windup") {
          s.punctWindupSec += dt;
          const u = Math.min(1, s.punctWindupSec / Q_WINDUP_SEC);
          const ease = 0.5 - 0.5 * Math.cos(Math.PI * u); // easeInOutSine
          s.punctVal = Q_MAX_ANGLE_RAD * ease;
          s.punctVel = 0;
          if (u >= 1) {
            s.punctPhase = "snap";
            s.punctVal = Q_MAX_ANGLE_RAD;
          }
          return;
        }
        // "snap" phase: underdamped elastic return back to 0
        const steps = dt > 0.02 ? 2 : 1;
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
          const acc = -Q_SPRING_OMEGA * Q_SPRING_OMEGA * s.punctVal - 2 * Q_SPRING_ZETA * Q_SPRING_OMEGA * s.punctVel;
          s.punctVel += acc * h;
          s.punctVal += s.punctVel * h;
        }
        if (Math.abs(s.punctVal) < 0.0008 && Math.abs(s.punctVel) < 0.01) {
          s.punctVal = 0;
          s.punctVel = 0;
          s.punctPhase = "done";
        }
      };

      const advanceAirQuotes = (s: SceneSnapshot | null) => {
        if (!s || !frame.isPlaying || s.layout.airQuotePairs.length === 0) return;
        for (let i = 0; i < s.layout.airQuotePairs.length; i++) {
          const st = s.airQuotes[i];
          if (!st) continue;
          if (!st.triggered) {
            if (s.progress >= s.layout.airQuotePairs[i].triggerProgress) {
              st.triggered = true;
              st.elapsedSec = 0;
            }
          } else if (st.elapsedSec < 0.6) {
            st.elapsedSec += dt;
          }
        }
      };

      const stepSceneWordFx = (s: SceneSnapshot | null) => {
        if (!s || s.wordEffects.length === 0) return;
        const fontSize = s.layout.fontSize;
        const isCascade = s.move === "staggered-cascade";
        const topY = height * 0.5 - s.layout.totalHeight * 0.5;
        for (const fx of s.wordEffects) {
          let seamX = width * 0.5;
          let seamY = height * 0.5;
          let wordW = 80;
          let wordH = fontSize;
          const row = s.layout.rows[fx.rowIdx];
          const wm = row?.words[fx.wordIdx];
          if (row && wm) {
            const rowLeft = isCascade
              ? computeCascadeRowLeft(fx.rowIdx, s.layout.rows, width)
              : width * 0.5 - row.width * 0.5;
            const rowCenterY =
              topY + fx.rowIdx * s.layout.lineHeightPx + s.layout.lineHeightPx * 0.5;

            ctx.save();
            ctx.font = s.layout.fontCss;
            setLetterSpacing(ctx, s.layout.letterSpacingCss);
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            const m = ctx.measureText(wm.text);
            ctx.restore();

            const boxLeft = rowLeft + wm.xOffset - (m.actualBoundingBoxLeft || 0);
            const boxRight = rowLeft + wm.xOffset + (m.actualBoundingBoxRight || wm.width);
            const ascent = m.actualBoundingBoxAscent || fontSize * 0.36;
            const descent = m.actualBoundingBoxDescent || fontSize * 0.36;
            seamX = (boxLeft + boxRight) * 0.5;
            seamY = rowCenterY + (descent - ascent) * 0.5;
            wordW = Math.max(8, boxRight - boxLeft);
            wordH = Math.max(fontSize * 0.55, ascent + descent);
          }
          advanceWordEffect(fx, s.progress, dt, frame.isPlaying, seamX, seamY, wordW, wordH);
          // Suppress legacy unanchored word-width runners; kineticStage draws pixel-anchored meniscus drips
          if (fx.kind === "wet-drip" && fx.inkRunners.length > 0) {
            fx.inkRunners.length = 0;
          }
        }
      };

      if (!hasLine) {
        // Smooth velocity-preserving spring return on gap/interlude entry
        if (focalTarget !== null) {
          startCameraRelease();
        }
        stepCamera(dt, frame.isPlaying, null);
        if (activeScene && gapElapsedMs < GAP_HOLD_MS) {
          // Stage 1 — Longer grace period holding final verse completely still
          currentGapStage = "hold";
          if (frame.isPlaying) activeScene.playAgeSec += dt;
          advanceSceneDrift(activeScene);
          advanceTrailingPunct(activeScene);
          advanceAirQuotes(activeScene);
          stepSceneWordFx(activeScene);
          activeScene.progress = 1.0;
          drawScene(ctx, activeScene, nowSec, 0, 1, 0, true, false, 1, sweepFeatherRatio);
        } else if (activeScene && !gapExitStarted) {
          // Kick off the user's selected transition into blob-only instrumental mode
          gapExitStarted = true;
          currentGapStage = "exit";
          activeScene.progress = 1.0;
          if (transitionMode === "blob-melt") {
            const snapCtx = blobMelt.beginSnapshot(width, height, dpr);
            if (snapCtx) {
              drawScene(snapCtx, activeScene, nowSec, 0, 1, 0, false, true, 1, sweepFeatherRatio);
              blobMelt.uploadSnapshot();
              meltActive = true;
              meltStartSec = nowSec;
              if (isOverlay) {
                ctx.clearRect(0, 0, width, height);
              } else {
                ctx.fillStyle = curBgHex;
                ctx.fillRect(0, 0, width, height);
              }
              drawDropBacklight(ctx, curAc1Hex, curBgHex);
              drawInkBackdrop(ctx, blobAlpha);
              if (iconsEnabled) {
                paperIcons.draw(ctx, curFgHex);
              }
              if (
                blobMelt.render(
                  0,
                  nowSec,
                  width,
                  height,
                  curAc1Hex,
                  curAc2Hex,
                  moodSnapshot.saturationScale
                )
              ) {
                ctx.save();
                applyRenderCameraTransform(ctx);
                ctx.drawImage(blobMelt.canvas, 0, 0, width, height);
                ctx.restore();
              } else {
                ctx.save();
                applyRenderCameraTransform(ctx);
                ctx.drawImage(blobMelt.snapshotCanvas, 0, 0, width, height);
                ctx.restore();
              }
            } else {
              meltActive = false;
            }
            outgoingScene = null;
            activeScene = null;
          } else if (transitionMode === "wipe") {
            outgoingScene = activeScene;
            meltActive = false;
            wipeStartSec = nowSec;
            wipeDir = WIPE_DIRS[lineCounter % WIPE_DIRS.length];
            wipeColor = lineCounter % 2 === 0 ? theme.accent : "#f4f2ee";
            activeScene = null;
          } else {
            // Clean fade exit — keep activeScene for GAP_FADE_EXIT_MS with pure opacity fade
            outgoingScene = null;
            meltActive = false;
            drawScene(ctx, activeScene, nowSec, 0, 1, 0, true, false, 1, sweepFeatherRatio);
          }
        } else if (activeScene && transitionMode === "fade" && gapElapsedMs < GAP_HOLD_MS + GAP_FADE_EXIT_MS) {
          currentGapStage = "exit";
          activeScene.progress = 1.0;
          const exitT = Math.min(1, (gapElapsedMs - GAP_HOLD_MS) / GAP_FADE_EXIT_MS);
          drawScene(ctx, activeScene, nowSec, 0, 1, exitT, true, false, 1, sweepFeatherRatio);
        } else {
          // Stage 2 (ambient ink) & Stage 3 (instrumental interlude)
          currentGapStage = inStage3 ? "interlude" : "exit";
          activeScene = null;
          pendingIcon = null;
          lastLineText = "";
          spokenSlide = null;
          spokenSegIdx = 0;
          lastMove = inStage3 ? "instrumental-poster" : lastMove;

          if (isOverlay) {
            ctx.clearRect(0, 0, width, height);
          } else {
            ctx.fillStyle = curBgHex;
            ctx.fillRect(0, 0, width, height);
          }
          drawDropBacklight(ctx, curAc1Hex, curBgHex);
          drawInkBackdrop(ctx, blobAlpha);
          if (iconsEnabled) {
            paperIcons.draw(ctx, curFgHex);
          }

          if (meltActive) {
            const meltT = Math.max(0, (nowSec - meltStartSec) / BLOB_MELT_DUR_SEC);
            if (meltT >= 1) {
              meltActive = false;
            } else {
              const rendered = blobMelt.render(
                meltT,
                nowSec,
                width,
                height,
                curAc1Hex,
                curAc2Hex,
                moodSnapshot.saturationScale
              );
              if (rendered) {
                ctx.save();
                applyRenderCameraTransform(ctx);
                ctx.drawImage(blobMelt.canvas, 0, 0, width, height);
                ctx.restore();
              } else {
                ctx.save();
                ctx.globalAlpha = Math.max(0, 1 - easeOutCubic(meltT));
                applyRenderCameraTransform(ctx);
                ctx.drawImage(blobMelt.snapshotCanvas, 0, 0, width, height);
                ctx.restore();
              }
            }
          } else if (outgoingScene) {
            const wipeT = Math.max(0, Math.min(1, (nowSec - wipeStartSec) / SHUTTER_WIPE_SEC));
            if (wipeT >= 1) {
              outgoingScene = null;
            } else {
              const eased = easeOutExpo(wipeT);
              ctx.save();
              const invDir: WipeDir =
                wipeDir === "ltr"
                  ? "rtl"
                  : wipeDir === "rtl"
                    ? "ltr"
                    : wipeDir === "ttb"
                      ? "btt"
                      : "ttb";
              applyClipForWipe(ctx, invDir, 1 - eased);
              drawScene(ctx, outgoingScene, nowSec, 0, 1, 0, true, true, 1, sweepFeatherRatio);
              ctx.restore();
              if (!isOverlay) {
                drawShutterBar(ctx, wipeDir, wipeT, wipeColor);
              }
            }
          }

          if (titleCardAlpha > 0.005) {
            drawInstrumentalPoster(ctx, theme, frame, titleCardAlpha);
          }
        }
      } else {
        currentGapStage = "active";
        const spokenActive = isSpokenWordActive();
        const rawLineChanged = frame.currentLine !== lastLineText;

        let segText = "";
        let segProgress = 0;
        let segKey = "";

        if (spokenActive) {
          const curTrim = frame.currentLine.trim();
          const nextTrim = frame.nextLine.trim();
          if (spokenSlide && spokenSlide.lines.length > 1 && curTrim === spokenSlide.lines[1]) {
            // Advance seamlessly onto the second half of the active slide without melting
            spokenSegIdx = 1;
          } else if (rawLineChanged || !spokenSlide) {
            const lines =
              nextTrim &&
              nextTrim !== curTrim &&
              curTrim.length + 1 + nextTrim.length <= SPOKEN_SLIDE_MAX_CHARS
                ? [curTrim, nextTrim]
                : [curTrim];
            const charStarts: number[] = [];
            const charEnds: number[] = [];
            let cursor = 0;
            for (let i = 0; i < lines.length; i++) {
              if (i > 0) cursor += 1;
              charStarts.push(cursor);
              cursor += Math.max(1, lines[i].length);
              charEnds.push(cursor);
            }
            const fullText = lines.join(" ");
            spokenSlide = {
              lines,
              fullText,
              charStarts,
              charEnds,
              totalChars: Math.max(1, fullText.length),
              key: `sw:${fullText}`,
            };
            spokenSegIdx = 0;
          }
          const effectiveLineProgress =
            frame.wordSource === "estimated"
              ? remapEstimatedLineProgress(frame.currentLine, frame.lineProgress)
              : frame.lineProgress;
          const idx = Math.min(spokenSegIdx, spokenSlide.lines.length - 1);
          const span = Math.max(1, spokenSlide.charEnds[idx] - spokenSlide.charStarts[idx]);
          segText = spokenSlide.fullText;
          segProgress = Math.max(
            0,
            Math.min(
              1,
              (spokenSlide.charStarts[idx] + Math.max(0, Math.min(1, effectiveLineProgress)) * span) /
                spokenSlide.totalChars
            )
          );
          segKey = spokenSlide.key;
        } else {
          spokenSlide = null;
          spokenSegIdx = 0;
          const effectiveLineProgress =
            frame.wordSource === "estimated"
              ? remapEstimatedLineProgress(frame.currentLine, frame.lineProgress)
              : frame.lineProgress;
          const seg = resolveDisplayedSegment(frame.currentLine, effectiveLineProgress);
          segText = seg.text;
          segProgress = seg.progress;
          segKey = `${frame.currentLine}#${seg.partIdx}`;
        }

        const lineChanged = segKey !== lastSegmentKey;

        if (!lineChanged && layoutDirty && activeScene) {
          // Font switch, overlay scale, or resize mid-line: re-measure in place without restarting sweep or wipe.
          const isCascade = !spokenActive && activeScene.move === "staggered-cascade";
          const scaleMult = isOverlay ? overlayTextScale : 1.0;
          const targetW = spokenActive
            ? width * (isOverlay ? 0.84 : 0.78)
            : width * (isCascade ? 0.72 : 0.84) * Math.min(1.12, scaleMult);
          const maxH = spokenActive
            ? height * (isOverlay ? 0.72 : 0.70)
            : height * 0.74 * Math.min(1.18, scaleMult);
          activeScene.layout = buildFullFrameLayout(
            ctx,
            segText,
            targetW,
            maxH,
            activeFont,
            spokenActive
          );
          activeScene.punctTriggerProgress = activeScene.layout.punctTriggerProgress;
          activeScene.airQuotes = activeScene.layout.airQuotePairs.map(() => ({
            triggered: false,
            elapsedSec: 0,
          }));
          activeScene.wordEffects = matchLineWordEffects(
            activeScene.layout.rows,
            activeScene.layout.totalChars,
            maxEffectsPerLine,
            activeScene.layout.pack,
            activeScene.layout.isRtl
          );
          startCameraRelease();
          layoutDirty = false;
        } else if (lineChanged || layoutDirty || !activeScene) {
          // Never interrupt an active or returning camera move when a new verse starts.
          if (lineChanged && activeScene && !layoutDirty) {
            if (transitionMode === "blob-melt") {
              const snapCtx = blobMelt.beginSnapshot(width, height, dpr);
              if (snapCtx) {
                drawScene(snapCtx, activeScene, nowSec, 0, 1, 0, false, true, 1, sweepFeatherRatio);
                blobMelt.uploadSnapshot();
                meltActive = true;
                meltStartSec = nowSec;
              } else {
                meltActive = false;
              }
              outgoingScene = null;
            } else if (transitionMode === "wipe") {
              outgoingScene = activeScene;
              meltActive = false;
              wipeStartSec = nowSec;
              wipeDir = WIPE_DIRS[lineCounter % WIPE_DIRS.length];
              wipeColor = lineCounter % 2 === 0 ? theme.accent : "#f4f2ee";
            } else {
              outgoingScene = null;
              meltActive = false;
            }
          } else {
            outgoingScene = null;
          }

          if (rawLineChanged) {
            const norm = normalizeForRepeatCheck(frame.currentLine);
            if (norm.length >= 6 && seenLinesInTrack.has(norm)) {
              isChorusRepeat = true;
            } else {
              isChorusRepeat = false;
              if (norm.length >= 6) {
                seenLinesInTrack.add(norm);
              }
            }
          }

          lastLineText = frame.currentLine;
          lastSegmentKey = segKey;
          layoutDirty = false;
          lineCounter += 1;
          smoothedProgress = Math.max(0, Math.min(1, segProgress));
          // Score lyric valence & pacing ONCE per new raw line (never per frame)
          if (rawLineChanged) {
            moodEngine.onNewLine(frame.currentLine, prevGapElapsedMs);
            motifTracker.observeLine(frame.currentLine);
          }

          const highEnergy = sRms > 0.32 || sBass > 0.5;
          const move = pickNextMove(presetId, lastMove, highEnergy, spokenActive);
          lastMove = move;
          activeScene = makeScene(ctx, move, segText, theme, nowSec, smoothedProgress, spokenActive);
          applyPaletteTarget(
            !isOverlay ? activeScene.bgHex : fallbackBg,
            isOverlay ? (overlayBackdropBright ? "#14161a" : "#f4f2ee") : activeScene.fgHex,
            targetAc1,
            targetAc2,
            targetAc3,
            targetAc4,
            targetAc5,
            isOverlay && overlayBackdropBright ? 1 : 0
          );

          // Pre-compute at most 1 winning semantic icon match + exact (x, y) on its row
          const isCascade = move === "staggered-cascade";
          const rowCount = activeScene.layout.rows.length;
          const marginX = Math.max(36, width * 0.08);
          const topY = height * 0.5 - activeScene.layout.totalHeight * 0.5;
          const bestMatch = matchBestWordInLayout(
            activeScene.layout.rows,
            activeScene.layout.totalChars,
            width,
            topY,
            activeScene.layout.lineHeightPx,
            isCascade,
            marginX,
            activeScene.layout.pack,
            activeScene.layout.isRtl
          );
          // Re-align matched icon x to the staggered cascade row offset
          if (bestMatch && isCascade) {
            for (let rIdx = 0; rIdx < rowCount; rIdx++) {
              const row = activeScene.layout.rows[rIdx];
              const rowY = topY + rIdx * activeScene.layout.lineHeightPx + activeScene.layout.lineHeightPx * 0.5;
              if (Math.abs(rowY - bestMatch.y) < 1) {
                const wm = row.words.find((w) => w.text === bestMatch.word);
                if (wm) {
                  const rowLeft = computeCascadeRowLeft(rIdx, activeScene.layout.rows, width);
                  bestMatch.x = rowLeft + wm.xOffset + wm.width * 0.5;
                }
                break;
              }
            }
          }
          pendingIcon = bestMatch
            ? { ...bestMatch, spawned: false, blockedByCooldown: false }
            : null;

          // Pick at most one focal zoom word per line (8s cooldown):
          // Leave any in-flight zoom or still-returning camera completely undisturbed.
          const camBusy =
            (focalTarget !== null && focalTarget.triggered) ||
            Math.abs(camScale - 1) > 0.005 ||
            Math.abs(camOffsetX) > 1 ||
            Math.abs(camOffsetY) > 1;
          if (!camBusy) {
            focalTarget = null;
          }
          if (!camBusy && zoomEnabled && activeScene.wordEffects.length === 0 && nowSec - lastFocalZoomSec >= FOCAL_ZOOM_COOLDOWN_SEC) {
            const centerX = width * 0.5;
            const totalChars = activeScene.layout.totalChars;
            const lineH = activeScene.layout.lineHeightPx;

            let bestSent: FocalZoomTarget | null = null;
            let bestMag = 0;

            const owningScene = activeScene;
            const sceneRows = owningScene.layout.rows;
            sceneRows.forEach((row, rIdx) => {
              const rowLeft = isCascade
                ? computeCascadeRowLeft(rIdx, sceneRows, width)
                : centerX - row.width * 0.5;
              const rowY = topY + rIdx * lineH + lineH * 0.5;
              const rStart = row.charStart / totalChars;
              const rEnd = row.charEnd / totalChars;
              const rSpan = Math.max(1e-4, rEnd - rStart);
              const safeRowW = Math.max(1, row.width);

              for (let wIdx = 0; wIdx < row.words.length; wIdx++) {
                const wm = row.words[wIdx];
                // Skip the final word of the verse so zoom never fires right on a transition
                if (rIdx === sceneRows.length - 1 && wIdx === row.words.length - 1) continue;
                const mag = Math.abs(scoreWordSentiment(wm.text, owningScene.layout.pack));
                if (mag < FOCAL_SENTIMENT_THRESHOLD || mag <= bestMag) continue;
                const isRtlRow = owningScene.layout.isRtl;
                const wStartRaw = isRtlRow
                  ? 1 - (wm.xOffset + wm.width) / safeRowW
                  : wm.xOffset / safeRowW;
                const wEndRaw = isRtlRow
                  ? 1 - wm.xOffset / safeRowW
                  : (wm.xOffset + wm.width) / safeRowW;
                const wStart = rStart + rSpan * Math.max(0, Math.min(1, wStartRaw));
                if (wStart > FOCAL_MAX_START_PROGRESS) continue;
                bestMag = mag;
                const wx = rowLeft + wm.xOffset + wm.width * 0.5;
                const wEnd = rStart + rSpan * Math.max(0, Math.min(1, wEndRaw));
                const { tiltBias, tiltStyle } = pickNextCameraTilt();
                bestSent = {
                  scene: owningScene,
                  word: wm.text.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, "") || wm.text,
                  wx,
                  wy: rowY,
                  wStart,
                  wEnd,
                  maxScale: 1.16 + Math.min(1, mag) * 0.08,
                  tiltBias,
                  tiltStyle,
                  handPhaseX: Math.random() * Math.PI * 2,
                  handPhaseY: Math.random() * Math.PI * 2,
                  handPhaseTilt: Math.random() * Math.PI * 2,
                  triggered: false,
                  elapsedSec: 0,
                };
              }
            });

            let chosen: FocalZoomTarget | null = bestSent;
            if (!chosen && bestMatch) {
              // Derive word progress window from iconMatcher triggerProgress
              const estHalf = 0.07;
              const estStart = Math.max(0, bestMatch.triggerProgress - estHalf);
              const lastRow = sceneRows[sceneRows.length - 1];
              const lastWord = lastRow?.words[lastRow.words.length - 1];
              const isEndWord = Boolean(
                lastRow &&
                  lastWord &&
                  bestMatch.word === lastWord.text &&
                  bestMatch.triggerProgress > 0.65
              );
              if (
                !isEndWord &&
                estStart <= FOCAL_MAX_START_PROGRESS &&
                bestMatch.triggerProgress <= 0.78
              ) {
                const { tiltBias, tiltStyle } = pickNextCameraTilt();
                chosen = {
                  scene: owningScene,
                  word: bestMatch.word.replace(/[^a-zA-Z0-9'’-]/g, "") || bestMatch.word,
                  wx: bestMatch.x,
                  wy: bestMatch.y,
                  wStart: estStart,
                  wEnd: Math.min(1, bestMatch.triggerProgress + estHalf),
                  maxScale: 1.15 + Math.min(1, bestMatch.score * 0.7) * 0.06,
                  tiltBias,
                  tiltStyle,
                  handPhaseX: Math.random() * Math.PI * 2,
                  handPhaseY: Math.random() * Math.PI * 2,
                  handPhaseTilt: Math.random() * Math.PI * 2,
                  triggered: false,
                  elapsedSec: 0,
                };
              }
            }

            if (chosen) {
              // Gently taper zoom near viewport edges so adjacent text stays framed
              const cx = width * 0.5;
              const cy = height * 0.5;
              const edgeDist = Math.max(
                Math.abs(chosen.wx - cx) / Math.max(1, cx),
                Math.abs(chosen.wy - cy) / Math.max(1, cy)
              );
              const edgeTaper = edgeDist > 0.62 ? Math.max(0.68, 1 - (edgeDist - 0.62) * 0.85) : 1;
              chosen.maxScale = 1.0 + (chosen.maxScale - 1.0) * edgeTaper;
              focalTarget = chosen;
              lastFocalZoomSec = nowSec;
            }
          }
        } else if (frame.isPlaying) {
          const rawTarget = Math.max(0, Math.min(1, segProgress));
          if (rawTarget + 0.15 < smoothedProgress) {
            smoothedProgress = rawTarget;
          } else {
            const alpha = 1 - Math.exp(-16 * dt);
            smoothedProgress += (rawTarget - smoothedProgress) * alpha;
          }
          activeScene.progress = smoothedProgress;
        }

        if (frame.isPlaying) activeScene.playAgeSec += dt;
        advanceSceneDrift(activeScene);
        advanceTrailingPunct(activeScene);
        advanceAirQuotes(activeScene);
        stepSceneWordFx(activeScene);

        // Spawn winning icon the moment the feathered sweep crosses the word
        if (
          iconsEnabled &&
          activeScene &&
          pendingIcon &&
          !pendingIcon.spawned &&
          smoothedProgress >= pendingIcon.triggerProgress
        ) {
          const spawned = paperIcons.trySpawn(
            pendingIcon.icon,
            pendingIcon.x,
            pendingIcon.y,
            nowSec,
            Math.max(58, Math.min(96, activeScene.layout.fontSize * 0.72))
          );
          if (spawned) {
            lastSpawnSuccessSec = nowSec;
            pendingIcon.blockedByCooldown = false;
          } else {
            pendingIcon.blockedByCooldown = true;
          }
          pendingIcon.spawned = true;
        }

        // Push-in -> Follow wipe -> Spring return across verse cuts
        if (focalTarget) {
          const triggerAt = Math.max(0, focalTarget.wStart - 0.16);
          if (!focalTarget.triggered && activeScene.progress >= triggerAt) {
            focalTarget.triggered = true;
            focalTarget.elapsedSec = 0;
            lastZoomWord = focalTarget.word;
          }
        }
        stepCamera(dt, frame.isPlaying, activeScene);

        const wipeT = Math.max(0, Math.min(1, (nowSec - wipeStartSec) / SHUTTER_WIPE_SEC));

        if (outgoingScene && wipeT < 1) {
          // Fast 260ms geometric shutter wipe cleanly swapping outgoing -> incoming
          const eased = easeOutExpo(wipeT);
          if (isOverlay) {
            // Keep overlay background transparent: draw backdrop once, clip outgoing & incoming text
            ctx.clearRect(0, 0, width, height);
            drawDropBacklight(ctx, curAc1Hex, curBgHex);
            drawInkBackdrop(ctx, blobAlpha);
            if (iconsEnabled) {
              paperIcons.draw(ctx, curFgHex);
            }
            const invDir: WipeDir =
              wipeDir === "ltr"
                ? "rtl"
                : wipeDir === "rtl"
                  ? "ltr"
                  : wipeDir === "ttb"
                    ? "btt"
                    : "ttb";
            ctx.save();
            applyClipForWipe(ctx, invDir, 1 - eased);
            drawScene(ctx, outgoingScene, nowSec, 0, 1, 0, true, true, 1, sweepFeatherRatio);
            ctx.restore();

            ctx.save();
            applyClipForWipe(ctx, wipeDir, eased);
            drawScene(ctx, activeScene, nowSec, 0, 1, 0, true, true, 1, sweepFeatherRatio);
            ctx.restore();
          } else {
            drawScene(ctx, outgoingScene, nowSec, 0, 1, 0, true, false, 1, sweepFeatherRatio);

            ctx.save();
            applyClipForWipe(ctx, wipeDir, eased);
            drawScene(ctx, activeScene, nowSec, 0, 1, 0, true, false, 1, sweepFeatherRatio);
            ctx.restore();

            drawShutterBar(ctx, wipeDir, wipeT, wipeColor);
          }
        } else if (meltActive) {
          const meltT = Math.max(0, (nowSec - meltStartSec) / BLOB_MELT_DUR_SEC);
          if (meltT >= 1) {
            meltActive = false;
            drawScene(ctx, activeScene, nowSec, 0, 1, 0, true, false, 1, sweepFeatherRatio);
          } else {
            // Delay incoming verse gently so the outgoing Blob Melt reads cleanly first
            const incomingAlpha = easeOutCubic(Math.max(0, Math.min(1, (meltT - 0.20) / 0.55)));
            drawScene(ctx, activeScene, nowSec, 0, 1, 0, true, false, incomingAlpha, sweepFeatherRatio);

            const rendered = blobMelt.render(
              meltT,
              nowSec,
              width,
              height,
              curAc1Hex,
              curAc2Hex,
              moodSnapshot.saturationScale
            );
            if (rendered) {
              ctx.save();
              applyRenderCameraTransform(ctx);
              ctx.drawImage(blobMelt.canvas, 0, 0, width, height);
              ctx.restore();
            } else {
              // Graceful fallback if WebGL2 is unavailable: smooth snapshot opacity fade
              ctx.save();
              ctx.globalAlpha = Math.max(0, 1 - easeOutCubic(meltT));
              applyRenderCameraTransform(ctx);
              ctx.drawImage(blobMelt.snapshotCanvas, 0, 0, width, height);
              ctx.restore();
            }
          }
        } else {
          outgoingScene = null;
          drawScene(ctx, activeScene, nowSec, 0, 1, 0, true, false, 1, sweepFeatherRatio);
        }

        // Smoothly exit instrumental title card if a new lyric arrived during Stage 3
        if (titleCardAlpha > 0.005) {
          drawInstrumentalPoster(ctx, theme, frame, titleCardAlpha);
        }
      }

      // Foreground falling Polaroids swooping across upper/lower thirds
      if (!isOverlay) {
        polaroidFall.drawFront(ctx);
      }

      // Single static noise composite (disabled in transparent overlay mode)
      if (!isOverlay && grainPattern) {
        ctx.save();
        ctx.globalAlpha = 0.032;
        ctx.fillStyle = grainPattern;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    },
    destroy(): void {
      window.removeEventListener("resize", resize);
      window.removeEventListener("storage", onStorage);
      blobMelt.destroy();
      wordBurn.destroy();
      wordMaterials.destroy();
      dropBacklight.destroy();
      polaroidFall.destroy();
      artAbsorb.destroy();
      titleAbsorb.destroy();
      inkBlob.destroy();
    },
  };
}
