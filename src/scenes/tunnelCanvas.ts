import { pickInkForBg, type ResolvedTheme } from "../styles/theme";
import type { AudioBands } from "../types/contracts";

export interface ShutterInterlude {
  el: HTMLDivElement;
  render(
    nowMs: number,
    opacity: number,
    bands: AudioBands,
    theme: ResolvedTheme,
    trackTitle: string,
    artist: string,
    isPlaying: boolean
  ): void;
  destroy(): void;
}

/**
 * Audio-synced Geometric Shutter Interlude for instrumental breaks (> 1.5s).
 * Replaces the neon road bridge with crisp interlocking solid color bars and
 * sweeping geometric blocks matching the graphic poster world.
 */
export function createTunnelCanvas(): ShutterInterlude {
  const root = document.createElement("div");
  root.style.position = "fixed";
  root.style.inset = "0";
  root.style.zIndex = "1";
  root.style.pointerEvents = "none";
  root.style.opacity = "0";
  root.style.overflow = "hidden";
  root.style.background = "#111111";

  const canvas = document.createElement("canvas");
  canvas.style.position = "absolute";
  canvas.style.inset = "0";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  root.appendChild(canvas);

  const metaWrap = document.createElement("div");
  metaWrap.style.position = "absolute";
  metaWrap.style.left = "7vw";
  metaWrap.style.bottom = "11vh";
  metaWrap.style.display = "flex";
  metaWrap.style.flexDirection = "column";
  metaWrap.style.gap = "6px";
  metaWrap.style.zIndex = "2";

  const titleEl = document.createElement("div");
  titleEl.style.fontWeight = "900";
  titleEl.style.textTransform = "uppercase";
  titleEl.style.letterSpacing = "-0.03em";
  titleEl.style.fontSize = "clamp(24px, 3.8vw, 52px)";
  titleEl.style.lineHeight = "0.98";

  const artistEl = document.createElement("div");
  artistEl.style.fontWeight = "700";
  artistEl.style.textTransform = "uppercase";
  artistEl.style.letterSpacing = "0.14em";
  artistEl.style.fontSize = "clamp(11px, 1.1vw, 14px)";
  artistEl.style.opacity = "0.78";

  metaWrap.append(titleEl, artistEl);
  root.appendChild(metaWrap);

  const ctx = canvas.getContext("2d");
  let width = 1;
  let height = 1;
  let invertFlip = false;
  let lastBeat = false;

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
    el: root,
    render(nowMs, opacity, bands, theme, trackTitle, artist, isPlaying): void {
      const clamped = Math.max(0, Math.min(1, opacity));
      root.style.opacity = clamped.toFixed(3);
      if (clamped < 0.01 || !ctx) {
        return;
      }

      if (bands.isBeat && !lastBeat && isPlaying) {
        invertFlip = !invertFlip;
      }
      lastBeat = bands.isBeat;

      const t = nowMs * 0.001;
      const baseBg = invertFlip ? theme.cream : theme.charcoal;
      const baseInk = pickInkForBg(baseBg);

      root.style.background = baseBg;
      ctx.fillStyle = baseBg;
      ctx.fillRect(0, 0, width, height);

      // Interlocking horizontal shutter bars driven continuously by bass / mid / high
      const barCount = 6;
      const barH = height / barCount;
      const colors = [theme.accent, theme.charcoal, theme.accent2, theme.cream];

      for (let i = 0; i < barCount; i++) {
        const energy = i % 3 === 0 ? bands.bass : i % 3 === 1 ? bands.mid : bands.high;
        const speed = isPlaying ? 0.45 + (i % 3) * 0.22 : 0.1;
        const wave = 0.5 + 0.5 * Math.sin(t * speed + i * 1.15);
        const w = width * (0.14 + wave * 0.34 + energy * 0.42);
        const fromLeft = i % 2 === 0;
        const x = fromLeft ? 0 : width - w;

        const color = colors[(i + (invertFlip ? 1 : 0)) % colors.length];
        ctx.fillStyle = color;
        ctx.fillRect(x, i * barH, w, barH * (0.58 + energy * 0.26));
      }

      // Sweeping vertical interlocking pillar blocks
      const pillars = 4;
      const pSpan = width / pillars;
      for (let p = 0; p < pillars; p++) {
        const phase = (t * (isPlaying ? 0.32 : 0.06) + p * 0.37) % 1;
        const ph = height * (0.12 + bands.rms * 0.35 + (p % 2 === 0 ? bands.bass : bands.high) * 0.28);
        const py = phase * (height + ph) - ph;
        ctx.fillStyle = p % 2 === 0 ? baseInk : theme.accent;
        ctx.fillRect(p * pSpan + pSpan * 0.28, py, Math.max(8, pSpan * 0.08 + bands.mid * 18), ph);
      }

      // Clean negative-space backing plate for anchored track title & artist
      const titleText = trackTitle.trim() || "INSTRUMENTAL";
      const artistText = artist.trim();
      if (titleEl.textContent !== titleText) titleEl.textContent = titleText;
      if (artistEl.textContent !== artistText) artistEl.textContent = artistText;
      titleEl.style.fontFamily = theme.geometricStack;
      artistEl.style.fontFamily = theme.swissStack;

      metaWrap.style.background = baseBg;
      metaWrap.style.padding = "14px 22px";
      titleEl.style.color = baseInk;
      artistEl.style.color = baseInk;
    },
    destroy(): void {
      window.removeEventListener("resize", resize);
    },
  };
}
