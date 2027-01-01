/**
 * Single source of truth for Splat's default settings (captured from the author's tuned setup).
 * Used both on first launch (when localStorage has no saved value) and by "Reset All Settings".
 */
export const DEFAULT_SETTINGS = {
  presetMode: "auto" as const,
  fontId: "caprasimo" as const,
  transitionMode: "blob-melt" as const,
  inkEnabled: true,
  blobSize: 0.85,
  audioSensitivity: 0.95,
  iconsEnabled: true,
  polaroidsEnabled: true,
  polaroidSource: "album" as "album" | "video",
  polaroidIntervalSec: 30,
  maxEffectsPerLine: 2 as 0 | 1 | 2 | 3,
  nsfwEnabled: true,
  spokenWordMode: "off" as const,
  zoomEnabled: true,
  cameraOnThrees: false,
  cameraZoomDepth: 0.55,
  cameraTiltStrength: 0.95,
  cameraFollowX: 0.0,
  cameraFollowY: 1.0,
  startInOverlay: false,
  overlayTextBacking: true,
  overlayScale: 1.15,
  overlayInkOpacity: 1.0,
  globalOffsetMs: 0,
  telemetryEnabled: false,
  highRefreshFps: false,
};
