import { hexToRgba } from "../styles/theme";
import type { AudioBands } from "../types/contracts";

export interface TunnelCanvas {
  el: HTMLCanvasElement;
  render(
    dtSec: number,
    opacity: number,
    bands: AudioBands,
    accentHex: string,
    accent2Hex: string,
    isPlaying: boolean
  ): void;
  destroy(): void;
}

/**
 * Lightweight Canvas 2D perspective grid tunnel driven by bass/mid/rms.
 * Resizes strictly on window resize and skips draws when faded out.
 */
export function createTunnelCanvas(): TunnelCanvas {
  const canvas = document.createElement("canvas");
  canvas.style.position = "absolute";
  canvas.style.inset = "0";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.pointerEvents = "none";
  canvas.style.zIndex = "0";
  canvas.style.opacity = "0";

  const ctx = canvas.getContext("2d");
  let width = 1;
  let height = 1;
  let zOffset = 0;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    width = Math.max(1, Math.floor(window.innerWidth));
    height = Math.max(1, Math.floor(window.innerHeight));
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  };

  resize();
  window.addEventListener("resize", resize);

  const NUM_RINGS = 11;
  const NUM_RAILS = 16;

  return {
    el: canvas,
    render(dtSec, opacity, bands, accentHex, accent2Hex, isPlaying): void {
      const clampedOp = Math.max(0, Math.min(1, opacity));
      canvas.style.opacity = clampedOp.toFixed(3);
      if (clampedOp < 0.01 || !ctx) {
        return;
      }

      const speed = isPlaying ? 0.35 + bands.rms * 1.45 + bands.bass * 0.85 : 0.06;
      zOffset = (zOffset + dtSec * speed) % 1;

      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = height * 0.5;
      const halfW = width * 0.55;
      const halfH = height * 0.55;

      // Subtle horizon glow
      const glowRadius = Math.max(width, height) * (0.28 + bands.bass * 0.16);
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, glowRadius);
      grad.addColorStop(0, hexToRgba(accent2Hex, 0.22 + bands.mid * 0.18));
      grad.addColorStop(0.55, hexToRgba(accentHex, 0.08 + bands.bass * 0.08));
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Perspective radial rails
      ctx.lineWidth = 1;
      ctx.strokeStyle = hexToRgba(accent2Hex, 0.26 + bands.mid * 0.25);
      ctx.beginPath();
      for (let i = 0; i < NUM_RAILS; i++) {
        const angle = (i / NUM_RAILS) * Math.PI * 2;
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        ctx.moveTo(cx + dx * 10, cy + dy * 10);
        ctx.lineTo(cx + dx * Math.max(width, height) * 0.85, cy + dy * Math.max(width, height) * 0.85);
      }
      ctx.stroke();

      // Receding rectangular grid rings
      const beatBump = bands.isBeat ? 0.25 : 0;
      for (let i = 0; i < NUM_RINGS; i++) {
        const depth = ((i + zOffset) / NUM_RINGS);
        const persp = Math.pow(depth, 2.2);
        const rw = halfW * persp * 2.0;
        const rh = halfH * persp * 2.0;
        const alpha = Math.min(0.9, persp * (0.55 + bands.bass * 0.35 + beatBump));
        const useAccent = i % 2 === 0;
        ctx.strokeStyle = hexToRgba(useAccent ? accentHex : accent2Hex, alpha);
        ctx.lineWidth = 1 + persp * (1.2 + bands.bass * 1.4);
        ctx.strokeRect(cx - rw * 0.5, cy - rh * 0.5, rw, rh);
      }
    },
    destroy(): void {
      window.removeEventListener("resize", resize);
    },
  };
}
