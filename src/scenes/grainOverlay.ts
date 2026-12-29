export interface GrainOverlay {
  el: HTMLDivElement;
  step(nowMs: number): void;
}

/**
 * Tactile 16mm matte print/paper + fine halftone noise overlay.
 * Pre-renders 4 deterministic 256x256 tiles once at startup and steps at
 * ~8 fps inside rAF for zero-cost organic physical texture.
 */
export function createGrainOverlay(opacity = 0.055): GrainOverlay {
  const el = document.createElement("div");
  el.style.position = "fixed";
  el.style.inset = "0";
  el.style.pointerEvents = "none";
  el.style.zIndex = "40";
  el.style.opacity = String(opacity);
  el.style.mixBlendMode = "overlay";
  el.style.backgroundRepeat = "repeat";

  const size = 256;
  const tileUrls: string[] = [];
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    for (let frame = 0; frame < 4; frame++) {
      const img = ctx.createImageData(size, size);
      const data = img.data;
      let seed = (0x1a2b3c4d + Math.imul(frame + 1, 0x9e3779b9)) >>> 0;
      for (let y = 0; y < size; y++) {
        // Subtle horizontal paper fiber modulation
        const fiber = ((y + frame * 3) % 7 === 0 ? 12 : 0) - 4;
        for (let x = 0; x < size; x++) {
          seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
          const n = ((seed >>> 24) & 0xff) * 0.78 + 28;
          // Fine staggered halftone dot grid
          const halftone = (x + (y % 2) * 2) % 4 === 0 && y % 4 === 0 ? -18 : 0;
          const v = Math.max(0, Math.min(255, Math.round(n + fiber + halftone)));
          const idx = (y * size + x) * 4;
          data[idx] = v;
          data[idx + 1] = v;
          data[idx + 2] = Math.max(0, v - 4); // tiny warm paper cast
          data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      tileUrls.push(`url(${canvas.toDataURL("image/png")})`);
    }
    el.style.backgroundImage = tileUrls[0];
  }

  let lastFrameIdx = 0;

  return {
    el,
    step(nowMs: number): void {
      if (tileUrls.length === 0) return;
      // Step at ~8 fps (125 ms per grain frame) like 16mm print film.
      const idx = Math.floor(nowMs / 125) % tileUrls.length;
      if (idx !== lastFrameIdx) {
        lastFrameIdx = idx;
        el.style.backgroundImage = tileUrls[idx];
      }
    },
  };
}
