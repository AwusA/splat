import { getIconRenderData, type IconId } from "./iconMatcher";

const SPAWN_COOLDOWN_SEC = 3.0;
const MAX_ACTIVE_ICONS = 4;
const ON_THREES_STEP_SEC = 0.125; // 24fps / 3 = 8fps Spider-Verse stop-motion cadence
const FADE_OUT_SEC = 0.85;
const MAX_LIFE_SEC = 5.6;
const PAPER_TILE_SIZE = 128;

type FlightPath = "loop" | "swoop" | "flutter";
const PATH_ORDER: readonly FlightPath[] = ["loop", "swoop", "flutter"];

interface PaperIcon {
  icon: IconId;
  path: FlightPath;
  originX: number;
  originY: number;
  size: number;
  age: number;
  dir: 1 | -1;
  breezeX: number;
  lastStepIdx: number;
  sampledBreezeX: number;
  texOffsetX: number;
  texOffsetY: number;
  seed: number;
  yLast: number;
}

export function isDarkHex(hex: string): boolean {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length !== 6) return false;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.45;
}

/**
 * Generates a single 128x128 coarse cardstock tile with blotchy pulp mottling,
 * chunky grain, bold curved fibers, flecks, and subtle diagonal fold lines.
 * Supports warm aged cream (dark backgrounds) and charcoal construction paper (light backgrounds).
 */
function createPaperPattern(ctx: CanvasRenderingContext2D, dark: boolean): CanvasPattern | null {
  const tile = document.createElement("canvas");
  tile.width = PAPER_TILE_SIZE;
  tile.height = PAPER_TILE_SIZE;
  const tctx = tile.getContext("2d");
  if (!tctx) return null;

  // Base warm aged cream or matte charcoal construction cardstock
  tctx.fillStyle = dark ? "#1d2025" : "#ece3d0";
  tctx.fillRect(0, 0, PAPER_TILE_SIZE, PAPER_TILE_SIZE);

  // Deterministic PRNG for clean repeatable organic character
  let s = dark ? 0x51a7c3d1 : 0x9e3779b9;
  const rand = (): number => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };

  // Blotchy pulp mottling (soft low-frequency dark/light patches)
  for (let i = 0; i < 18; i++) {
    const cx = rand() * PAPER_TILE_SIZE;
    const cy = rand() * PAPER_TILE_SIZE;
    const r = 18 + rand() * 34;
    const isLight = i % 2 === 0;
    const grad = tctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    if (dark) {
      grad.addColorStop(0, isLight ? "rgba(110, 118, 132, 0.18)" : "rgba(6, 7, 10, 0.28)");
      grad.addColorStop(1, isLight ? "rgba(110, 118, 132, 0)" : "rgba(6, 7, 10, 0)");
    } else {
      grad.addColorStop(0, isLight ? "rgba(255, 252, 242, 0.28)" : "rgba(95, 75, 55, 0.16)");
      grad.addColorStop(1, isLight ? "rgba(255, 252, 242, 0)" : "rgba(95, 75, 55, 0)");
    }
    tctx.fillStyle = grad;
    tctx.beginPath();
    tctx.arc(cx, cy, r, 0, Math.PI * 2);
    tctx.fill();
  }

  // Stronger luminance grain with occasional coarser 2x2 pulp clumps
  const img = tctx.getImageData(0, 0, PAPER_TILE_SIZE, PAPER_TILE_SIZE);
  const data = img.data;
  const grainSpan = dark ? 44 : 56; // ±22 dark, ±28 light
  for (let i = 0; i < data.length; i += 4) {
    const n = (rand() - 0.5) * grainSpan;
    const tint = (rand() - 0.5) * (dark ? 4 : 10);
    data[i] = Math.max(0, Math.min(255, data[i] + n + (dark ? 0 : tint)));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n + (dark ? tint : -tint * 0.9)));
  }
  for (let i = 0; i < 240; i++) {
    const px = Math.floor(rand() * (PAPER_TILE_SIZE - 1));
    const py = Math.floor(rand() * (PAPER_TILE_SIZE - 1));
    const delta = (rand() > 0.45 ? -1 : 1) * (dark ? 14 + rand() * 18 : 20 + rand() * 22);
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const idx = ((py + dy) * PAPER_TILE_SIZE + (px + dx)) * 4;
        data[idx] = Math.max(0, Math.min(255, data[idx] + delta));
        data[idx + 1] = Math.max(0, Math.min(255, data[idx + 1] + delta * 0.96));
        data[idx + 2] = Math.max(0, Math.min(255, data[idx + 2] + delta * (dark ? 1.04 : 0.86)));
      }
    }
  }
  tctx.putImageData(img, 0, 0);

  // Subtle diagonal fold / tooth crease lines
  tctx.lineCap = "round";
  for (let i = 0; i < 2; i++) {
    const x0 = i === 0 ? -12 : rand() * 32;
    const y0 = i === 0 ? 22 + rand() * 34 : -10;
    const x1 = x0 + PAPER_TILE_SIZE + 24;
    const y1 = y0 + PAPER_TILE_SIZE * (0.55 + rand() * 0.35);
    tctx.strokeStyle = dark ? "rgba(4, 5, 8, 0.42)" : "rgba(85, 66, 46, 0.22)";
    tctx.lineWidth = 1.6;
    tctx.beginPath();
    tctx.moveTo(x0, y0);
    tctx.lineTo(x1, y1);
    tctx.stroke();

    tctx.strokeStyle = dark ? "rgba(130, 138, 152, 0.26)" : "rgba(255, 253, 246, 0.34)";
    tctx.lineWidth = 1.2;
    tctx.beginPath();
    tctx.moveTo(x0 + 1.5, y0 + 1.5);
    tctx.lineTo(x1 + 1.5, y1 + 1.5);
    tctx.stroke();
  }

  // Bold visible curved paper fibers
  for (let i = 0; i < 36; i++) {
    const x0 = rand() * PAPER_TILE_SIZE;
    const y0 = rand() * PAPER_TILE_SIZE;
    const ang = rand() * Math.PI * 2;
    const len = 10 + rand() * 24;
    const bend = (rand() - 0.5) * 14;
    const x2 = x0 + Math.cos(ang) * len;
    const y2 = y0 + Math.sin(ang) * len;
    const cx = (x0 + x2) * 0.5 - Math.sin(ang) * bend;
    const cy = (y0 + y2) * 0.5 + Math.cos(ang) * bend;
    const isLight = i % 3 === 0;
    if (dark) {
      tctx.strokeStyle = isLight
        ? `rgba(148, 156, 170, ${(0.2 + rand() * 0.14).toFixed(3)})`
        : `rgba(8, 9, 12, ${(0.3 + rand() * 0.16).toFixed(3)})`;
    } else {
      tctx.strokeStyle = isLight
        ? `rgba(255, 252, 244, ${(0.28 + rand() * 0.14).toFixed(3)})`
        : `rgba(110, 88, 62, ${(0.22 + rand() * 0.12).toFixed(3)})`;
    }
    tctx.lineWidth = 1.2 + rand() * 1.0;
    tctx.beginPath();
    tctx.moveTo(x0, y0);
    tctx.quadraticCurveTo(cx, cy, x2, y2);
    tctx.stroke();
  }

  // Visible pulp flecks
  for (let i = 0; i < 64; i++) {
    const x = rand() * PAPER_TILE_SIZE;
    const y = rand() * PAPER_TILE_SIZE;
    const r = 0.8 + rand() * 1.4;
    const isAlt = i % 4 === 0;
    if (dark) {
      tctx.fillStyle = isAlt
        ? `rgba(138, 146, 160, ${(0.2 + rand() * 0.14).toFixed(3)})`
        : `rgba(6, 7, 10, ${(0.3 + rand() * 0.16).toFixed(3)})`;
    } else {
      tctx.fillStyle = isAlt
        ? `rgba(58, 48, 38, ${(0.22 + rand() * 0.16).toFixed(3)})`
        : `rgba(108, 84, 58, ${(0.2 + rand() * 0.15).toFixed(3)})`;
    }
    tctx.beginPath();
    tctx.arc(x, y, r, 0, Math.PI * 2);
    tctx.fill();
  }

  return ctx.createPattern(tile, "repeat");
}

let cachedLightPattern: CanvasPattern | null = null;
let cachedDarkPattern: CanvasPattern | null = null;
let cachedPatternAttempted = false;

/** Shared procedural 128x128 cardstock pattern cached once across icons and crumbs. */
export function getCardstockPattern(
  ctx: CanvasRenderingContext2D,
  dark: boolean
): CanvasPattern | null {
  if (!cachedPatternAttempted) {
    cachedPatternAttempted = true;
    cachedLightPattern = createPaperPattern(ctx, false);
    cachedDarkPattern = createPaperPattern(ctx, true);
  }
  return dark ? cachedDarkPattern : cachedLightPattern;
}

function samplePose(item: PaperIcon, t: number) {
  const dir = item.dir;

  // Pop/anticipation on detach: quick upward hop (~52 px/s) + crisp pop scale
  const hopY = -56 * Math.exp(-t * 3.8) * Math.min(1, t * 8.5);
  const popScale =
    t < 0.14
      ? 0.42 + (t / 0.14) * 0.78
      : t < 0.34
        ? 1.2 - ((t - 0.14) / 0.2) * 0.2
        : 1.0;

  let dx = 0;
  let dy = 0;
  let rotZ = 0;
  let flipY = 0;
  let flipX = 0;
  let squash = 1.0;

  if (item.path === "loop") {
    // Graceful teardrop loop-de-loop partway down before drifting off
    const loopStart = 0.85;
    const loopDur = 1.25;
    const baseFall = 58 * t;
    const sway = Math.sin(t * 1.45) * 34 * dir;

    let lx = 0;
    let ly = 0;
    let lBank = 0;
    if (t > loopStart && t < loopStart + loopDur) {
      const u = (t - loopStart) / loopDur;
      const theta = u * Math.PI * 2;
      const env = Math.sin(u * Math.PI);
      const radius = 58;
      lx = Math.sin(theta) * radius * dir;
      ly = (Math.cos(theta) - 1) * radius * 0.85;
      lBank = Math.sin(theta) * 0.42 * dir * env;
      squash = 1 + env * 0.08;
    }

    dx = sway + lx;
    dy = hopY + baseFall + ly;
    rotZ = Math.cos(t * 1.45) * 0.24 * dir + lBank;
    flipY = t * 1.9 * dir;
    flipX = t * 1.05;
  } else if (item.path === "swoop") {
    // Wide asymmetric leaf swoop with brief hang-time at swing peaks
    const phase = t * 1.35;
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const hangDrag = 0.38 + (1 - Math.abs(s)) * 0.86;
    dx = (s * 96 + Math.sin(phase * 0.5) * 28) * dir;
    dy = hopY + 56 * t * hangDrag;
    rotZ = c * 0.44 * dir;
    flipY = t * 1.55 * dir + s * 0.4;
    flipX = t * 0.92;
    squash = 1 + Math.abs(s) * 0.06;
  } else {
    // Livelier flutter-tumble with playful double-flip
    const phase = t * 2.45;
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    dx = (s * 68 + Math.sin(t * 0.9) * 32) * dir;
    dy = hopY + 66 * t + Math.sin(phase * 2) * 8;
    rotZ = c * 0.36 * dir;
    flipY = t * 3.1 * dir;
    flipX = t * 2.05;
    squash = 1 + Math.abs(c) * 0.09;
  }

  // Brief squash-and-stretch on detach pop
  const popStretch = t < 0.28 ? Math.sin((t / 0.28) * Math.PI) * 0.14 : 0;
  const stretchX = (1 - popStretch * 0.6) * (2 - squash);
  const stretchY = (1 + popStretch) * squash;

  const remain = Math.max(0, MAX_LIFE_SEC - t);
  const fadeOut = remain < FADE_OUT_SEC ? remain / FADE_OUT_SEC : 1;
  const bloomIn = Math.min(1, t / 0.16);

  const cosY = Math.cos(flipY);
  const cosX = Math.cos(flipX * 0.55);
  const facing = Math.abs(cosY * cosX);
  const alpha = bloomIn * fadeOut * (0.38 + 0.54 * facing);

  return {
    x: item.originX + dx + item.sampledBreezeX,
    y: item.originY + dy,
    rotZ,
    cosY,
    scaleX: (Math.abs(cosY) < 0.06 ? (cosY >= 0 ? 0.06 : -0.06) : cosY) * popScale * stretchX,
    scaleY: (Math.abs(cosX) < 0.06 ? (cosX >= 0 ? 0.06 : -0.06) : cosX) * popScale * stretchY,
    alpha,
  };
}

/**
 * Solid-filled monochrome cardstock cut-out icons with playful trajectories
 * rendered "on 3s" (8 fps stop-motion feel) while the main canvas stays at 60 fps.
 */
export class PaperIconSystem {
  private items: PaperIcon[] = [];
  private lastSpawnSec = -SPAWN_COOLDOWN_SEC * 2;
  private counter = 0;

  trySpawn(icon: IconId, x: number, y: number, nowSec: number, sizePx: number): boolean {
    if (nowSec - this.lastSpawnSec < SPAWN_COOLDOWN_SEC) {
      return false;
    }
    this.lastSpawnSec = nowSec;
    this.counter += 1;
    const dir: 1 | -1 = this.counter % 2 === 0 ? 1 : -1;
    const path = PATH_ORDER[this.counter % PATH_ORDER.length];

    if (this.items.length >= MAX_ACTIVE_ICONS) {
      this.items.shift();
    }

    this.items.push({
      icon,
      path,
      originX: x,
      originY: y,
      size: Math.max(66, Math.min(136, sizePx * 1.2)),
      age: 0,
      dir,
      breezeX: 0,
      lastStepIdx: -1,
      sampledBreezeX: 0,
      texOffsetX: Math.random() * PAPER_TILE_SIZE,
      texOffsetY: Math.random() * PAPER_TILE_SIZE,
      seed: this.counter,
      yLast: y,
    });
    return true;
  }

  clear(): void {
    this.items = [];
  }

  update(dtSec: number, canvasHeight: number, sMid: number, sRms: number, isPlaying: boolean): void {
    const dt = Math.min(0.05, Math.max(0, dtSec));
    if (dt === 0 || this.items.length === 0) return;

    const motionScale = isPlaying ? 1 : 0.25;
    const breezeVel = (sMid * 24 + sRms * 16) * motionScale;

    const alive: PaperIcon[] = [];
    for (const item of this.items) {
      item.age += dt * motionScale;
      item.breezeX += item.dir * breezeVel * dt;

      // Latch breeze offset strictly on 8 fps step boundaries ("on 3s").
      const stepIdx = Math.floor(item.age / ON_THREES_STEP_SEC);
      if (stepIdx !== item.lastStepIdx) {
        item.lastStepIdx = stepIdx;
        item.sampledBreezeX = item.breezeX;
        item.yLast = samplePose(item, stepIdx * ON_THREES_STEP_SEC).y;
      }

      if (item.age >= MAX_LIFE_SEC || item.yLast - item.size > canvasHeight + 48) {
        continue;
      }
      alive.push(item);
    }
    this.items = alive;
  }

  draw(ctx: CanvasRenderingContext2D, fillHex: string): void {
    if (this.items.length === 0) return;

    const useDark = isDarkHex(fillHex);
    const activePattern = getCardstockPattern(ctx, useDark);

    ctx.save();

    for (const item of this.items) {
      // Quantize rendered pose to 8 fps (24 fps / 3) for Spider-Verse stop-motion stutter
      const tQuant = Math.floor(item.age / ON_THREES_STEP_SEC) * ON_THREES_STEP_SEC;
      const pose = samplePose(item, tQuant);
      if (pose.alpha <= 0.01) continue;

      const data = getIconRenderData(item.icon);
      if (!data) continue;

      ctx.save();
      ctx.globalAlpha = pose.alpha;
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.rotZ);
      ctx.scale(pose.scaleX, pose.scaleY);

      const maxDim = Math.max(1, data.width, data.height);
      const s = item.size / maxDim;
      ctx.scale(s, s);
      ctx.translate(-data.width * 0.5, -data.height * 0.5);

      // Transform-locked cardstock pattern scaled slightly chunky (1.25x) across 24x24 & 512x512 viewBoxes
      if (activePattern) {
        if (typeof activePattern.setTransform === "function" && typeof DOMMatrix !== "undefined") {
          const patScale = 1.25 / s;
          activePattern.setTransform(
            new DOMMatrix()
              .translate(data.width * 0.5, data.height * 0.5)
              .scale(patScale, patScale)
              .translate(item.texOffsetX, item.texOffsetY)
          );
        }
        ctx.fillStyle = activePattern;
      } else {
        ctx.fillStyle = fillHex;
      }

      // Soft lifted drop shadow behind the cut-out paper silhouette
      ctx.shadowColor = useDark ? "rgba(0, 0, 0, 0.22)" : "rgba(0, 0, 0, 0.34)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetX = 3;
      ctx.shadowOffsetY = 6;
      ctx.fill(data.path, data.fillRule);

      // Clear shadow before edge rim & tilt-shading passes
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;

      // Crisp cut-paper rim so thin shapes (e.g. snowflakes) read like thick cardstock
      ctx.strokeStyle = useDark
        ? "rgba(88, 94, 106, 0.52)"
        : "rgba(248, 244, 234, 0.55)";
      ctx.lineWidth = 1.25 / s;
      ctx.lineJoin = "round";
      ctx.stroke(data.path);

      // Stronger light/tilt shading driven by pseudo-3D flipY orientation
      const absCos = Math.abs(pose.cosY);
      const shade = (1 - absCos) * 0.34 + (pose.cosY < 0 ? 0.2 : 0);
      if (shade > 0.005) {
        ctx.fillStyle = useDark
          ? `rgba(4, 5, 8, ${Math.min(0.56, shade).toFixed(3)})`
          : `rgba(28, 22, 16, ${Math.min(0.56, shade).toFixed(3)})`;
        ctx.fill(data.path, data.fillRule);
      }
      if (useDark && pose.cosY > 0.35) {
        const sheen = (pose.cosY - 0.35) * 0.2;
        ctx.fillStyle = `rgba(225, 230, 240, ${sheen.toFixed(3)})`;
        ctx.fill(data.path, data.fillRule);
      } else if (!useDark && pose.cosY > 0.5) {
        const highlight = (pose.cosY - 0.5) * 0.2;
        ctx.fillStyle = `rgba(255, 253, 248, ${highlight.toFixed(3)})`;
        ctx.fill(data.path, data.fillRule);
      }

      ctx.restore();
    }

    ctx.restore();
  }
}
