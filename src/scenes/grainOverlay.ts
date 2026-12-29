/**
 * Single static, low-opacity film grain overlay generated once into a small
 * tile canvas and repeated via CSS background-image (zero per-frame cost).
 */
export function createGrainOverlay(opacity = 0.045): HTMLDivElement {
  const overlay = document.createElement("div");
  overlay.style.position = "fixed";
  overlay.style.inset = "0";
  overlay.style.pointerEvents = "none";
  overlay.style.zIndex = "40";
  overlay.style.opacity = String(opacity);
  overlay.style.mixBlendMode = "overlay";

  const size = 256;
  const tile = document.createElement("canvas");
  tile.width = size;
  tile.height = size;
  const ctx = tile.getContext("2d");

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    // Fast deterministic LCG noise for consistent subtle texture.
    let seed = 0x1a2b3c4d;
    for (let i = 0; i < data.length; i += 4) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const v = (seed >>> 24) & 0xff;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    overlay.style.backgroundImage = `url(${tile.toDataURL("image/png")})`;
    overlay.style.backgroundRepeat = "repeat";
  }

  return overlay;
}
