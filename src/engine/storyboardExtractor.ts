import { invoke } from "@tauri-apps/api/core";

export interface StoryboardFrame {
  canvas: HTMLCanvasElement;
  timeMs: number;
  index: number;
}

export interface StoryboardTrackQuery {
  videoId?: string | null;
  title: string;
  artist: string;
}

export type StoryboardListener = (
  frames: readonly StoryboardFrame[],
  trackKey: string
) => void;

interface StoryboardSpecPayload {
  videoId: string;
  imageDataUrl: string;
  width: number;
  height: number;
  rows: number;
  columns: number;
  fps: number;
  frameCount: number;
  durationMs: number;
}

const SAMPLE_W = 16;
const SAMPLE_H = 9;
const MIN_MEAN_LUMA = 14;
const MIN_LUMA_STD = 5;
const MIN_AVG_FRAME_MAD = 6.0;
const MIN_FRAME_STEP_MAD = 2.5;

const isTauriRuntime =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const frameCache = new Map<string, readonly StoryboardFrame[]>();
const inFlight = new Map<string, Promise<readonly StoryboardFrame[]>>();
const listeners = new Set<StoryboardListener>();

let activeTrackKey = "";
let activeReqToken = 0;

export function makeStoryboardTrackKey(artist: string, title: string): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const a = norm(artist);
  const t = norm(title);
  if (!a && !t) return "";
  return a ? `${a} - ${t}` : t;
}

function makeVideoKey(videoId?: string | null): string {
  const id = (videoId ?? "").trim();
  return id ? `yt:${id}` : "";
}

function primaryKey(query: StoryboardTrackQuery): string {
  return makeVideoKey(query.videoId) || makeStoryboardTrackKey(query.artist, query.title);
}

function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode storyboard sprite sheet."));
    img.src = dataUrl;
  });
}

function computeFrameStats(
  ctx: CanvasRenderingContext2D,
  cellCanvas: HTMLCanvasElement
): { meanLuma: number; lumaStd: number; fingerprint: Float32Array } {
  ctx.clearRect(0, 0, SAMPLE_W, SAMPLE_H);
  ctx.drawImage(cellCanvas, 0, 0, SAMPLE_W, SAMPLE_H);
  const data = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data;
  const count = SAMPLE_W * SAMPLE_H;
  const fingerprint = new Float32Array(count);

  let sum = 0;
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const luma = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
    fingerprint[i] = luma;
    sum += luma;
  }
  const meanLuma = sum / count;

  let varSum = 0;
  for (let i = 0; i < count; i++) {
    const d = fingerprint[i] - meanLuma;
    varSum += d * d;
  }
  const lumaStd = Math.sqrt(varSum / count);

  return { meanLuma, lumaStd, fingerprint };
}

function computeMad(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += Math.abs(a[i] - b[i]);
  }
  return sum / a.length;
}

async function sliceAndFilterStoryboard(
  spec: StoryboardSpecPayload
): Promise<readonly StoryboardFrame[]> {
  if (
    !spec.imageDataUrl ||
    spec.rows <= 0 ||
    spec.columns <= 0
  ) {
    return [];
  }

  let img: HTMLImageElement;
  try {
    img = await loadImageFromDataUrl(spec.imageDataUrl);
  } catch {
    return [];
  }

  const cellW = Math.floor(
    spec.width > 0 ? spec.width : img.naturalWidth / spec.columns
  );
  const cellH = Math.floor(
    spec.height > 0 ? spec.height : img.naturalHeight / spec.rows
  );
  if (cellW <= 0 || cellH <= 0) {
    return [];
  }

  const maxCells = spec.rows * spec.columns;
  const totalFrames =
    spec.frameCount > 0 ? Math.min(spec.frameCount, maxCells) : maxCells;

  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = SAMPLE_W;
  sampleCanvas.height = SAMPLE_H;
  const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });
  if (!sampleCtx) {
    return [];
  }

  interface CandidateFrame {
    frame: StoryboardFrame;
    fingerprint: Float32Array;
  }

  const candidates: CandidateFrame[] = [];

  for (let idx = 0; idx < totalFrames; idx++) {
    const row = Math.floor(idx / spec.columns);
    const col = idx % spec.columns;
    const sx = col * cellW;
    const sy = row * cellH;
    if (sx + cellW > img.naturalWidth + 1 || sy + cellH > img.naturalHeight + 1) {
      break;
    }

    const cellCanvas = document.createElement("canvas");
    cellCanvas.width = cellW;
    cellCanvas.height = cellH;
    const cellCtx = cellCanvas.getContext("2d");
    if (!cellCtx) continue;

    cellCtx.drawImage(img, sx, sy, cellW, cellH, 0, 0, cellW, cellH);

    const { meanLuma, lumaStd, fingerprint } = computeFrameStats(
      sampleCtx,
      cellCanvas
    );

    // Skip near-black or flat/blank intro & outro frames
    if (meanLuma < MIN_MEAN_LUMA || lumaStd < MIN_LUMA_STD) {
      continue;
    }

    const timeMs =
      spec.fps > 0
        ? Math.round((idx / spec.fps) * 1000)
        : spec.durationMs > 0
          ? Math.round((idx / Math.max(1, totalFrames)) * spec.durationMs)
          : idx * 1000;

    candidates.push({
      frame: { canvas: cellCanvas, timeMs, index: idx },
      fingerprint,
    });
  }

  if (candidates.length < 2) {
    return [];
  }

  // Reject static album-cover uploads based on average frame-to-frame MAD
  let madSum = 0;
  for (let i = 1; i < candidates.length; i++) {
    madSum += computeMad(candidates[i - 1].fingerprint, candidates[i].fingerprint);
  }
  const avgMad = madSum / (candidates.length - 1);
  if (avgMad < MIN_AVG_FRAME_MAD) {
    return [];
  }

  // Deduplicate near-identical consecutive frames while keeping distinct motion frames
  const out: StoryboardFrame[] = [candidates[0].frame];
  let lastFp = candidates[0].fingerprint;
  for (let i = 1; i < candidates.length; i++) {
    const mad = computeMad(lastFp, candidates[i].fingerprint);
    if (mad >= MIN_FRAME_STEP_MAD) {
      out.push(candidates[i].frame);
      lastFp = candidates[i].fingerprint;
    }
  }

  return out;
}

function notifyListeners(frames: readonly StoryboardFrame[], trackKey: string): void {
  for (const listener of listeners) {
    listener(frames, trackKey);
  }
}

function storeFrames(
  query: StoryboardTrackQuery,
  frames: readonly StoryboardFrame[],
  resolvedVideoId?: string
): void {
  const trackKey = makeStoryboardTrackKey(query.artist, query.title);
  const vidKey = makeVideoKey(query.videoId || resolvedVideoId);
  if (trackKey) {
    frameCache.set(trackKey, frames);
  }
  if (vidKey) {
    frameCache.set(vidKey, frames);
  }
}

export function getStoryboardFramesForTrack(
  query: StoryboardTrackQuery
): readonly StoryboardFrame[] {
  const vidKey = makeVideoKey(query.videoId);
  if (vidKey && frameCache.has(vidKey)) {
    return frameCache.get(vidKey) ?? [];
  }
  const trackKey = makeStoryboardTrackKey(query.artist, query.title);
  if (trackKey && frameCache.has(trackKey)) {
    return frameCache.get(trackKey) ?? [];
  }
  return [];
}

export function getCurrentStoryboardFrames(): readonly StoryboardFrame[] {
  if (!activeTrackKey) return [];
  return frameCache.get(activeTrackKey) ?? [];
}

export function subscribeStoryboardFrames(listener: StoryboardListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setActiveStoryboardTrack(query: StoryboardTrackQuery | null): void {
  if (!query) {
    activeTrackKey = "";
    activeReqToken++;
    notifyListeners([], "");
    return;
  }

  const key = primaryKey(query);
  if (!key) {
    return;
  }

  activeTrackKey = key;
  const reqToken = ++activeReqToken;

  const cached = getStoryboardFramesForTrack(query);
  const hasCache =
    (makeVideoKey(query.videoId) !== "" &&
      frameCache.has(makeVideoKey(query.videoId))) ||
    (makeStoryboardTrackKey(query.artist, query.title) !== "" &&
      frameCache.has(makeStoryboardTrackKey(query.artist, query.title)));

  if (hasCache) {
    notifyListeners(cached, key);
    return;
  }

  // Immediately clear stale frames while loading in background
  notifyListeners([], key);

  if (!isTauriRuntime) {
    return;
  }

  const existing = inFlight.get(key);
  if (existing) {
    void existing.then((frames) => {
      if (reqToken === activeReqToken && activeTrackKey === key) {
        notifyListeners(frames, key);
      }
    });
    return;
  }

  const promise = (async (): Promise<readonly StoryboardFrame[]> => {
    try {
      const spec = await invoke<StoryboardSpecPayload | null>(
        "yt_fetch_storyboard",
        {
          videoId: query.videoId?.trim() || null,
          title: query.title.trim(),
          artist: query.artist.trim(),
        }
      );
      if (!spec) {
        storeFrames(query, []);
        return [];
      }
      const frames = await sliceAndFilterStoryboard(spec);
      storeFrames(query, frames, spec.videoId);
      return frames;
    } catch {
      storeFrames(query, []);
      return [];
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, promise);

  void promise.then((frames) => {
    if (reqToken === activeReqToken && activeTrackKey === key) {
      notifyListeners(frames, key);
    }
  });
}
