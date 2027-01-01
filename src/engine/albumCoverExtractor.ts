import { invoke } from "@tauri-apps/api/core";

export interface CoverVariant {
  canvas: HTMLCanvasElement;
  kind: "crop" | "full" | "artist";
  anchorId: string;
}

export interface AlbumCoverTrackQuery {
  title: string;
  artist: string;
  primaryArtUrl?: string | null;
}

interface CropAnchor {
  id: string;
  fx: number; // 0..1 focal point X
  fy: number; // 0..1 focal point Y
}

const SAMPLE_SIZE = 16;
const ARTIST_PHOTO_FILTER = "grayscale(1) contrast(1.18)";
const ARTIST_PHOTO_PROBABILITY = 0.22; // ~22% when artist photo exists (never back-to-back)
const FULL_COVER_PROBABILITY = 0.22; // ~22% full uncropped cover, ~78% smart random crop
const CROP_SCALE_MIN = 0.35;
const CROP_SCALE_MAX = 0.65;
const FLAT_LUMA_STD_MIN = 12.0;
const MAX_CROP_REROLLS = 2;

const CROP_ANCHORS: readonly CropAnchor[] = [
  { id: "top-left", fx: 0.22, fy: 0.22 },
  { id: "top-right", fx: 0.78, fy: 0.22 },
  { id: "bottom-left", fx: 0.22, fy: 0.78 },
  { id: "bottom-right", fx: 0.78, fy: 0.78 },
  { id: "left-third", fx: 0.28, fy: 0.5 },
  { id: "right-third", fx: 0.72, fy: 0.5 },
  { id: "upper-third", fx: 0.5, fy: 0.28 },
  { id: "lower-third", fx: 0.5, fy: 0.72 },
  { id: "center-detail", fx: 0.5, fy: 0.5 },
];

const isTauriRuntime =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const primaryCoverCache = new Map<string, HTMLCanvasElement>();
const artistPhotoCache = new Map<string, HTMLCanvasElement | null>();
const artistInFlight = new Map<string, Promise<void>>();

let activeTrackKey = "";
let activeArtistKey = "";
let lastKind: "crop" | "full" | "artist" | "" = "";
let lastAnchorId = "";

let scratchCanvas: HTMLCanvasElement | null = null;
let scratchCtx: CanvasRenderingContext2D | null = null;

function getScratchCtx(): CanvasRenderingContext2D | null {
  if (!scratchCtx && typeof document !== "undefined") {
    scratchCanvas = document.createElement("canvas");
    scratchCanvas.width = SAMPLE_SIZE;
    scratchCanvas.height = SAMPLE_SIZE;
    scratchCtx = scratchCanvas.getContext("2d", { willReadFrequently: true });
  }
  return scratchCtx;
}

export function normalizeCoverText(raw: string): string {
  let s = raw.trim();
  const parenNoise =
    /\s*[([][^)\]]*(?:feat\.?|ft\.?|featuring|official|lyric|lyrics|remaster|deluxe|explicit|radio edit|clean|bonus|slowed|reverb|sped up|speed up|single)[^)\]]*[)\]]\s*/gi;
  s = s.replace(parenNoise, " ");
  const dashNoise =
    /\s+[-–—]\s+(?:single|remaster(?:ed)?(?:\s+\d{4})?|deluxe.*|official.*|radio edit|slowed.*|sped up.*)$/i;
  s = s.replace(dashNoise, " ");
  return s.replace(/\s+/g, " ").trim();
}

export function makeAlbumCoverTrackKey(artist: string, title: string): string {
  const a = normalizeCoverText(artist).toLowerCase();
  const t = normalizeCoverText(title).toLowerCase();
  if (!a && !t) return "";
  return a ? `${a} - ${t}` : t;
}

function makeArtistKey(artist: string): string {
  return normalizeCoverText(artist).toLowerCase();
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode image."));
    img.src = url;
  });
}

function imageToCanvas(
  img: HTMLImageElement,
  filter?: string
): HTMLCanvasElement | null {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w < 64 || h < 64) return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  if (filter) {
    ctx.filter = filter;
  }
  ctx.drawImage(img, 0, 0, w, h);
  ctx.filter = "none";
  return canvas;
}

function computeCropLumaStd(
  src: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number
): number {
  const ctx = getScratchCtx();
  if (!ctx) return FLAT_LUMA_STD_MIN + 1;
  ctx.clearRect(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  const data = ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
  const count = SAMPLE_SIZE * SAMPLE_SIZE;
  const lumas = new Float32Array(count);
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const luma = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
    lumas[i] = luma;
    sum += luma;
  }
  const mean = sum / count;
  let varSum = 0;
  for (let i = 0; i < count; i++) {
    const d = lumas[i] - mean;
    varSum += d * d;
  }
  return Math.sqrt(varSum / count);
}

async function seedPrimaryCover(key: string, url?: string | null): Promise<void> {
  if (!key || !url) return;
  try {
    const img = await loadImage(url);
    const canvas = imageToCanvas(img);
    if (canvas) {
      primaryCoverCache.set(key, canvas);
    }
  } catch {
    // Fail quietly if primary cover cannot be decoded
  }
}

function ensureArtistPhotoFetch(artistKey: string, rawArtist: string): void {
  if (
    !isTauriRuntime ||
    !artistKey ||
    artistPhotoCache.has(artistKey) ||
    artistInFlight.has(artistKey)
  ) {
    return;
  }

  const p = (async () => {
    try {
      const dataUrl = await invoke<string | null>("fetch_artist_photo", {
        artist: normalizeCoverText(rawArtist),
      });
      if (!dataUrl) {
        artistPhotoCache.set(artistKey, null);
        return;
      }
      const img = await loadImage(dataUrl);
      const bwCanvas = imageToCanvas(img, ARTIST_PHOTO_FILTER);
      artistPhotoCache.set(artistKey, bwCanvas);
    } catch {
      artistPhotoCache.set(artistKey, null);
    } finally {
      artistInFlight.delete(artistKey);
    }
  })();

  artistInFlight.set(artistKey, p);
}

export function updatePrimaryAlbumCover(dataUrl: string | null): void {
  if (!activeTrackKey || !dataUrl) return;
  void seedPrimaryCover(activeTrackKey, dataUrl);
}

export function setActiveAlbumCoverTrack(query: AlbumCoverTrackQuery | null): void {
  if (!query) {
    activeTrackKey = "";
    activeArtistKey = "";
    lastKind = "";
    lastAnchorId = "";
    return;
  }

  const key = makeAlbumCoverTrackKey(query.artist, query.title);
  if (!key) return;

  const artistKey = makeArtistKey(query.artist);
  if (key !== activeTrackKey) {
    activeTrackKey = key;
    activeArtistKey = artistKey;
    lastKind = "";
    lastAnchorId = "";
  }

  if (query.primaryArtUrl) {
    void seedPrimaryCover(key, query.primaryArtUrl);
  }

  if (artistKey) {
    ensureArtistPhotoFetch(artistKey, query.artist);
  }
}

export function getVerifiedCovers(): readonly HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = [];
  if (activeTrackKey) {
    const primary = primaryCoverCache.get(activeTrackKey);
    if (primary) out.push(primary);
  }
  if (activeArtistKey) {
    const artist = artistPhotoCache.get(activeArtistKey);
    if (artist) out.push(artist);
  }
  return out;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function buildCropCanvas(
  src: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number
): HTMLCanvasElement | null {
  const out = document.createElement("canvas");
  out.width = Math.max(64, Math.round(sw));
  out.height = Math.max(64, Math.round(sh));
  const ctx = out.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return out;
}

/**
 * Generates a varied canvas from the active track's 2-source pool:
 * - Main album art: ~78% smart random crops (35–65% of shorter dim) and ~22% full uncropped cover
 * - B&W artist photo (`grayscale(1) contrast(1.18)`): ~22% when available, never back-to-back
 */
export function nextCoverVariant(targetAspect = 16 / 9): CoverVariant | null {
  const primary = activeTrackKey ? primaryCoverCache.get(activeTrackKey) ?? null : null;
  const artist = activeArtistKey ? artistPhotoCache.get(activeArtistKey) ?? null : null;

  if (!primary && !artist) {
    return null;
  }

  // Only artist photo available
  if (!primary && artist) {
    lastKind = "artist";
    lastAnchorId = "artist";
    return { canvas: artist, kind: "artist", anchorId: "artist" };
  }

  // Occasionally mix in the B&W artist photo, never twice in a row
  if (artist && lastKind !== "artist" && Math.random() < ARTIST_PHOTO_PROBABILITY) {
    lastKind = "artist";
    lastAnchorId = "artist";
    return { canvas: artist, kind: "artist", anchorId: "artist" };
  }

  const src = primary!;
  if (Math.random() < FULL_COVER_PROBABILITY) {
    lastKind = "full";
    lastAnchorId = "full";
    return { canvas: src, kind: "full", anchorId: "full" };
  }

  const shortDim = Math.min(src.width, src.height);
  const safeAspect = clamp(targetAspect, 1.0, 2.0);

  for (let attempt = 0; attempt <= MAX_CROP_REROLLS; attempt++) {
    let anchor = CROP_ANCHORS[Math.floor(Math.random() * CROP_ANCHORS.length)];
    if (attempt === 0 && lastKind === "crop" && anchor.id === lastAnchorId) {
      const nextIdx =
        (CROP_ANCHORS.indexOf(anchor) +
          1 +
          Math.floor(Math.random() * (CROP_ANCHORS.length - 1))) %
        CROP_ANCHORS.length;
      anchor = CROP_ANCHORS[nextIdx];
    }

    const scale = CROP_SCALE_MIN + Math.random() * (CROP_SCALE_MAX - CROP_SCALE_MIN);
    let cropH = shortDim * scale;
    let cropW = cropH * safeAspect;
    if (cropW > src.width * 0.94) {
      cropW = src.width * 0.94;
      cropH = cropW / safeAspect;
    }
    if (cropH > src.height * 0.94) {
      cropH = src.height * 0.94;
      cropW = cropH * safeAspect;
    }

    const sx = clamp(anchor.fx * src.width - cropW * 0.5, 0, src.width - cropW);
    const sy = clamp(anchor.fy * src.height - cropH * 0.5, 0, src.height - cropH);

    let lumaStd = FLAT_LUMA_STD_MIN + 1;
    try {
      lumaStd = computeCropLumaStd(src, sx, sy, cropW, cropH);
    } catch {
      // ignore readback errors
    }

    if (lumaStd >= FLAT_LUMA_STD_MIN || attempt === MAX_CROP_REROLLS) {
      const canvas = buildCropCanvas(src, sx, sy, cropW, cropH);
      if (!canvas) break;
      lastKind = "crop";
      lastAnchorId = anchor.id;
      return { canvas, kind: "crop", anchorId: anchor.id };
    }
  }

  lastKind = "full";
  lastAnchorId = "full";
  return { canvas: src, kind: "full", anchorId: "full" };
}
