/**
 * Analytical critically damped spring solver (zeta = 1.0) for rAF animations.
 * Guaranteed overshoot-free convergence regardless of frame delta.
 */
export class CriticallyDampedSpring {
  value: number;
  velocity: number;
  target: number;
  omega: number;

  constructor(initial = 0, omega = 18) {
    this.value = initial;
    this.velocity = 0;
    this.target = initial;
    this.omega = omega;
  }

  setTarget(target: number): void {
    this.target = target;
  }

  impulse(deltaVelocity: number): void {
    this.velocity += deltaVelocity;
  }

  snap(value: number): void {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }

  step(dtSeconds: number): number {
    const dt = Math.min(0.05, Math.max(0, dtSeconds));
    if (dt === 0) {
      return this.value;
    }

    const omega = this.omega;
    const x0 = this.value - this.target;
    const v0 = this.velocity;
    const expTerm = Math.exp(-omega * dt);

    const c2 = v0 + omega * x0;
    const x = (x0 + c2 * dt) * expTerm;
    const v = (v0 - c2 * omega * dt) * expTerm;

    this.value = this.target + x;
    this.velocity = v;

    if (Math.abs(x) < 1e-4 && Math.abs(v) < 1e-3) {
      this.value = this.target;
      this.velocity = 0;
    }

    return this.value;
  }

  isSettled(): boolean {
    return Math.abs(this.value - this.target) < 1e-4 && Math.abs(this.velocity) < 1e-3;
  }
}
