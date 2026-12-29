import { getIconRenderData, type IconId } from "./iconMatcher";

const SPAWN_COOLDOWN_SEC = 3.0;
const MAX_ACTIVE_ICONS = 4;
const ON_THREES_STEP_SEC = 0.125; // 24fps / 3 = 8fps Spider-Verse stop-motion cadence
const FADE_OUT_SEC = 0.85;
const MAX_LIFE_SEC = 5.6;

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
  seed: number;
  yLast: number;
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
    scaleX: (Math.abs(cosY) < 0.06 ? (cosY >= 0 ? 0.06 : -0.06) : cosY) * popScale * stretchX,
    scaleY: (Math.abs(cosX) < 0.06 ? (cosX >= 0 ? 0.06 : -0.06) : cosX) * popScale * stretchY,
    alpha,
  };
}

/**
 * Solid-filled monochrome vector icons with playful trajectories rendered
 * "on 3s" (8 fps stop-motion feel) while the main canvas stays at 60 fps.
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
      size: Math.max(54, Math.min(112, sizePx)),
      age: 0,
      dir,
      breezeX: 0,
      lastStepIdx: -1,
      sampledBreezeX: 0,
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

    ctx.save();
    ctx.fillStyle = fillHex;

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
      ctx.fill(data.path, data.fillRule);
      ctx.restore();
    }

    ctx.restore();
  }
}
