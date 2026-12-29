import { CriticallyDampedSpring } from "./springs";

export interface CameraSnapshot {
  x: number;
  y: number;
  scale: number;
  rotationDeg: number;
  cssTransform: string;
}

/**
 * Spring-driven 2D stage camera controlling stage translation, scale punch,
 * and deliberate exact rotation (0° / ±90°).
 */
export class StageCamera {
  readonly x = new CriticallyDampedSpring(0, 18);
  readonly y = new CriticallyDampedSpring(0, 18);
  readonly scale = new CriticallyDampedSpring(1, 22);
  readonly rotation = new CriticallyDampedSpring(0, 15);

  whipPan(dxPx: number, dyPx: number): void {
    this.x.snap(dxPx);
    this.y.snap(dyPx);
    this.x.setTarget(0);
    this.y.setTarget(0);
  }

  setRotation(deg: number): void {
    this.rotation.setTarget(deg);
  }

  beatPunch(strength = 0.025): void {
    this.scale.impulse(strength * 14);
  }

  reset(): void {
    this.x.setTarget(0);
    this.y.setTarget(0);
    this.scale.setTarget(1);
    this.rotation.setTarget(0);
  }

  step(dtSec: number): CameraSnapshot {
    const xv = this.x.step(dtSec);
    const yv = this.y.step(dtSec);
    const sv = Math.max(0.85, Math.min(1.18, this.scale.step(dtSec)));
    const rv = this.rotation.step(dtSec);
    const cssTransform = `translate3d(${xv.toFixed(1)}px, ${yv.toFixed(1)}px, 0) scale(${sv.toFixed(4)}) rotate(${rv.toFixed(2)}deg)`;
    return { x: xv, y: yv, scale: sv, rotationDeg: rv, cssTransform };
  }
}
