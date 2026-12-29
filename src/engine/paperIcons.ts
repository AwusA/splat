import { getIconPath, type IconId } from "./iconMatcher";

const SPAWN_COOLDOWN_SEC = 3.0;
const MAX_ACTIVE_ICONS = 4;
const BLOOM_SEC = 0.2;
const FADE_OUT_SEC = 0.85;
const MAX_LIFE_SEC = 5.4;

interface PaperIcon {
  icon: IconId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  swayPhase: number;
  swayFreq: number;
  swayAmp: number;
  flipY: number;
  flipX: number;
  flipYVel: number;
  flipXVel: number;
  seed: number;
}

/**
 * Pseudo-3D "falling paper" vector icon particle system rendered directly on
 * Canvas 2D with crisp monochrome Path2D strokes.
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
    const sign = this.counter % 2 === 0 ? 1 : -1;

    if (this.items.length >= MAX_ACTIVE_ICONS) {
      this.items.shift();
    }

    this.items.push({
      icon,
      x,
      y,
      vx: sign * 18,
      vy: 14,
      size: Math.max(54, Math.min(112, sizePx)),
      age: 0,
      swayPhase: this.counter * 1.13,
      swayFreq: 1.55 + (this.counter % 3) * 0.22,
      swayAmp: 58 + (this.counter % 3) * 14,
      flipY: 0,
      flipX: 0,
      flipYVel: sign * (1.75 + (this.counter % 2) * 0.45),
      flipXVel: (this.counter % 2 === 0 ? -1 : 1) * 1.15,
      seed: this.counter,
    });
    return true;
  }

  clear(): void {
    this.items = [];
  }

  update(dtSec: number, canvasHeight: number, sMid: number, sRms: number, isPlaying: boolean): void {
    const dt = Math.min(0.05, Math.max(0, dtSec));
    if (dt === 0 || this.items.length === 0) return;

    const motionScale = isPlaying ? 1 : 0.2;
    const audioBreeze = (sMid * 26 + sRms * 18) * motionScale;

    const alive: PaperIcon[] = [];
    for (const item of this.items) {
      item.age += dt;
      if (item.age >= MAX_LIFE_SEC || item.y - item.size > canvasHeight + 40) {
        continue;
      }

      // Pendulum sway: coupled horizontal drift + banking angle
      item.swayPhase += dt * item.swayFreq * motionScale;
      const swayCos = Math.cos(item.swayPhase);
      const swaySin = Math.sin(item.swayPhase);
      const breezeDir = item.seed % 2 === 0 ? 1 : -1;

      item.vx = swayCos * item.swayAmp + breezeDir * audioBreeze;
      item.x += item.vx * dt;

      // Variable air drag: slower near sway peaks (|sin| -> 1), faster through swing center
      const baseDrop = 46 + (item.seed % 3) * 10;
      const dragFactor = 0.42 + (1 - Math.abs(swaySin)) * 0.85;
      item.vy = baseDrop * dragFactor * motionScale;
      item.y += item.vy * dt;

      // Continuous pseudo-3D tumble
      item.flipY += item.flipYVel * dt * motionScale;
      item.flipX += item.flipXVel * dt * motionScale;

      alive.push(item);
    }
    this.items = alive;
  }

  draw(ctx: CanvasRenderingContext2D, strokeHex: string): void {
    if (this.items.length === 0) return;

    ctx.save();
    ctx.strokeStyle = strokeHex;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (const item of this.items) {
      const bloomT = Math.min(1, item.age / BLOOM_SEC);
      const bloomEased = 1 - Math.pow(1 - bloomT, 3);
      const bloomScale = 0.45 + 0.55 * bloomEased;

      const remain = MAX_LIFE_SEC - item.age;
      const fadeOut = remain < FADE_OUT_SEC ? Math.max(0, remain / FADE_OUT_SEC) : 1;

      // Projected 3D scale: visibly thins to an edge and flips over
      const scaleX = Math.cos(item.flipY);
      const scaleY = Math.cos(item.flipX * 0.55);

      // Subtle edge-on opacity modulation when angled away from viewer
      const facing = Math.abs(scaleX * scaleY);
      const alpha = bloomEased * fadeOut * (0.28 + 0.48 * facing);
      if (alpha <= 0.01) continue;

      // Bank slightly into horizontal sway velocity
      const bankRad = Math.max(-0.48, Math.min(0.48, item.vx * 0.0055));

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(item.x, item.y);
      ctx.rotate(bankRad);
      ctx.scale(
        (Math.abs(scaleX) < 0.04 ? (scaleX >= 0 ? 0.04 : -0.04) : scaleX) * bloomScale,
        (Math.abs(scaleY) < 0.04 ? (scaleY >= 0 ? 0.04 : -0.04) : scaleY) * bloomScale
      );

      // Icons live on a 24x24 viewBox centered at (0, 0)
      const s = item.size / 24;
      ctx.scale(s, s);
      ctx.translate(-12, -12);
      ctx.lineWidth = 1.65;
      ctx.stroke(getIconPath(item.icon));
      ctx.restore();
    }

    ctx.restore();
  }
}
