import { hexToRgba } from "../styles/theme";
import type { AudioBands } from "../types/contracts";

export interface TunnelCanvas {
  el: HTMLCanvasElement;
  render(
    dtSec: number,
    opacity: number,
    bands: AudioBands,
    inkHex: string,
    accentHex: string,
    isPlaying: boolean
  ): void;
  destroy(): void;
}

interface LaserBurst {
  progress: number; // 0..1 expanding from center
  colorHex: string;
}

/**
 * Clean Canvas 2D perspective highway grid + glowing diamond/laser bursts
 * reacting to bass and beat hits. Resizes strictly on window resize and skips
 * draws when faded out.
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
  let scroll = 0;
  let bursts: LaserBurst[] = [];
  let burstToggle = false;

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

  return {
    el: canvas,
    render(dtSec, opacity, bands, inkHex, accentHex, isPlaying): void {
      const clampedOp = Math.max(0, Math.min(1, opacity));
      canvas.style.opacity = clampedOp.toFixed(3);
      if (clampedOp < 0.01 || !ctx) {
        return;
      }

      const speed = isPlaying ? 0.5 + bands.rms * 1.6 + bands.bass * 1.0 : 0.08;
      scroll = (scroll + dtSec * speed) % 1;

      if (bands.isBeat && isPlaying && bursts.length < 4) {
        burstToggle = !burstToggle;
        bursts.push({
          progress: 0,
          colorHex: burstToggle ? inkHex : accentHex,
        });
      }

      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const horizonY = height * 0.5;

      // Subtle horizon core glow
      const glowR = Math.max(width, height) * (0.2 + bands.bass * 0.14);
      const grad = ctx.createRadialGradient(cx, horizonY, 2, cx, horizonY, glowR);
      grad.addColorStop(0, hexToRgba(inkHex, 0.34 + bands.mid * 0.18));
      grad.addColorStop(0.45, hexToRgba(accentHex, 0.14 + bands.bass * 0.12));
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Perspective highway rails (top & bottom symmetric corridor)
      const numRails = 10;
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = hexToRgba(accentHex, 0.38 + bands.mid * 0.28);
      ctx.beginPath();
      for (let i = -numRails; i <= numRails; i++) {
        const spreadX = (i / numRails) * width * 1.15;
        // Lower highway
        ctx.moveTo(cx, horizonY);
        ctx.lineTo(cx + spreadX, height);
        // Upper mirror corridor
        ctx.moveTo(cx, horizonY);
        ctx.lineTo(cx + spreadX, 0);
      }
      ctx.stroke();

      // Receding horizontal speed lines
      const numRows = 12;
      for (let i = 0; i < numRows; i++) {
        const depth = (i + scroll) / numRows;
        const persp = Math.pow(depth, 2.35);
        const offsetY = persp * (height * 0.52);
        const alpha = Math.min(0.9, persp * (0.55 + bands.bass * 0.35));
        ctx.strokeStyle = hexToRgba(inkHex, alpha);
        ctx.lineWidth = 1 + persp * (1.2 + bands.bass * 1.1);
        ctx.beginPath();
        ctx.moveTo(0, horizonY + offsetY);
        ctx.lineTo(width, horizonY + offsetY);
        ctx.moveTo(0, horizonY - offsetY);
        ctx.lineTo(width, horizonY - offsetY);
        ctx.stroke();
      }

      // Expanding glowing diamond / laser bursts on beats
      const nextBursts: LaserBurst[] = [];
      for (const b of bursts) {
        const nextP = b.progress + dtSec * 1.85;
        if (nextP < 1) {
          const persp = Math.pow(nextP, 1.35);
          const rx = width * 0.62 * persp;
          const ry = height * 0.58 * persp;
          const alpha = (1 - nextP) * 0.92;
          ctx.save();
          ctx.strokeStyle = hexToRgba(b.colorHex, alpha);
          ctx.lineWidth = 2.5 + (1 - nextP) * 3;
          ctx.shadowBlur = 18;
          ctx.shadowColor = b.colorHex;
          ctx.beginPath();
          ctx.moveTo(cx, horizonY - ry);
          ctx.lineTo(cx + rx, horizonY);
          ctx.lineTo(cx, horizonY + ry);
          ctx.lineTo(cx - rx, horizonY);
          ctx.closePath();
          ctx.stroke();
          ctx.restore();
          nextBursts.push({ progress: nextP, colorHex: b.colorHex });
        }
      }
      bursts = nextBursts;
    },
    destroy(): void {
      window.removeEventListener("resize", resize);
    },
  };
}
