import { getCardstockPattern, isDarkHex } from "./paperIcons";

export type WordEffectKind =
  | "spacing-expand"
  | "spacing-tighten"
  | "fade-ghost"
  | "echo"
  | "snap-split"
  | "soft-whisper"
  | "loud-lift"
  | "heartbeat"
  | "soft-blur"
  | "warm-glow";

export type EchoDirection = "left" | "right" | "up" | "down";

interface LayoutRowLike {
  width: number;
  charStart: number;
  charEnd: number;
  words: { text: string; xOffset: number; width: number }[];
}

interface CrumbParticle {
  originX: number;
  originY: number;
  vx: number;
  vy: number;
  rotSpeed: number;
  age: number;
  life: number;
  size: number;
  texOffsetX: number;
  texOffsetY: number;
  verts: [number, number][];
}

export interface WordEffectState {
  kind: WordEffectKind;
  word: string;
  rowIdx: number;
  wordIdx: number;
  triggerProgress: number;
  triggered: boolean;
  elapsedSec: number;
  echoDir: EchoDirection;
  // Spring / envelope live outputs
  spacingOffsetPx: number;
  spacingVel: number;
  wordAlpha: number;
  echoOffsetPx: number;
  echoAlpha: number;
  splitOffsetPx: number;
  splitVel: number;
  splitAngleRad: number;
  splitAngleVel: number;
  verseLift: number;
  verseLiftVel: number;
  heartScale: number;
  blurPx: number;
  glowAlpha: number;
  crumbs: CrumbParticle[];
}

interface EffectRule {
  kind: WordEffectKind;
  priority: number;
}

const ON_THREES_STEP_SEC = 0.125; // 8 fps stop-motion cadence to match cardstock icons

const WORD_RULES: Record<string, EffectRule> = {
  // Snap-split (highest tactile drama)
  break: { kind: "snap-split", priority: 10 },
  broken: { kind: "snap-split", priority: 10 },
  split: { kind: "snap-split", priority: 10 },
  apart: { kind: "snap-split", priority: 9 },
  half: { kind: "snap-split", priority: 9 },
  // Heartbeat double-pulse
  heart: { kind: "heartbeat", priority: 9 },
  heartbeat: { kind: "heartbeat", priority: 10 },
  pulse: { kind: "heartbeat", priority: 9 },
  // Fade / ghost
  fade: { kind: "fade-ghost", priority: 8 },
  vanish: { kind: "fade-ghost", priority: 8 },
  gone: { kind: "fade-ghost", priority: 7 },
  disappear: { kind: "fade-ghost", priority: 8 },
  ghost: { kind: "fade-ghost", priority: 8 },
  // Echo
  echo: { kind: "echo", priority: 8 },
  again: { kind: "echo", priority: 6 },
  repeat: { kind: "echo", priority: 8 },
  twice: { kind: "echo", priority: 7 },
  // Springy letter-spacing
  slow: { kind: "spacing-expand", priority: 7 },
  wide: { kind: "spacing-expand", priority: 7 },
  far: { kind: "spacing-expand", priority: 6 },
  alone: { kind: "spacing-expand", priority: 7 },
  close: { kind: "spacing-tighten", priority: 6 },
  tight: { kind: "spacing-tighten", priority: 7 },
  together: { kind: "spacing-tighten", priority: 6 },
  trapped: { kind: "spacing-tighten", priority: 7 },
  // Volume words
  whisper: { kind: "soft-whisper", priority: 8 },
  quiet: { kind: "soft-whisper", priority: 7 },
  tiny: { kind: "soft-whisper", priority: 6 },
  little: { kind: "soft-whisper", priority: 5 },
  loud: { kind: "loud-lift", priority: 8 },
  scream: { kind: "loud-lift", priority: 8 },
  huge: { kind: "loud-lift", priority: 6 },
  big: { kind: "loud-lift", priority: 5 },
  // Soft focus & warm glow
  blur: { kind: "soft-blur", priority: 7 },
  blurry: { kind: "soft-blur", priority: 7 },
  fog: { kind: "soft-blur", priority: 7 },
  dream: { kind: "soft-blur", priority: 6 },
  glow: { kind: "warm-glow", priority: 7 },
  shine: { kind: "warm-glow", priority: 7 },
  bright: { kind: "warm-glow", priority: 6 },
};

function cleanToken(raw: string): string {
  return raw.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "");
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function spawnCrumbs(seamX: number, seamY: number): CrumbParticle[] {
  const count = 4;
  const crumbs: CrumbParticle[] = [];
  for (let i = 0; i < count; i++) {
    const dir = i % 2 === 0 ? -1 : 1;
    const size = 4 + Math.random() * 4.5;
    // Irregular 4-5 vertex cardstock nibble
    const nVerts = i % 2 === 0 ? 4 : 5;
    const verts: [number, number][] = [];
    for (let v = 0; v < nVerts; v++) {
      const a = (v / nVerts) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const r = size * (0.6 + Math.random() * 0.55);
      verts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    crumbs.push({
      originX: seamX + (Math.random() - 0.5) * 8,
      originY: seamY + (Math.random() - 0.5) * 18,
      vx: dir * (18 + Math.random() * 28),
      vy: -38 - Math.random() * 32,
      rotSpeed: dir * (3.2 + Math.random() * 3.8),
      age: 0,
      life: 1.05 + Math.random() * 0.45,
      size,
      texOffsetX: Math.random() * 128,
      texOffsetY: Math.random() * 128,
      verts,
    });
  }
  return crumbs;
}

/**
 * Picks at most ONE word effect per line (highest priority, ties broken by earliest word).
 */
export function matchLineWordEffect(
  rows: readonly LayoutRowLike[],
  totalChars: number
): WordEffectState | null {
  if (rows.length === 0 || totalChars <= 0) return null;

  let best: {
    rule: EffectRule;
    word: string;
    rowIdx: number;
    wordIdx: number;
    triggerProgress: number;
    echoDir: EchoDirection;
  } | null = null;

  rows.forEach((row, rIdx) => {
    const rStart = row.charStart / totalChars;
    const rEnd = row.charEnd / totalChars;
    const rSpan = Math.max(1e-4, rEnd - rStart);
    const safeRowW = Math.max(1, row.width);

    row.words.forEach((wm, wIdx) => {
      const clean = cleanToken(wm.text);
      if (clean.length < 3) return;
      const rule = WORD_RULES[clean];
      if (!rule) return;

      if (!best || rule.priority > best.rule.priority) {
        const triggerProgress = Math.max(
          0,
          Math.min(0.95, rStart + rSpan * Math.max(0, Math.min(1, wm.xOffset / safeRowW)))
        );
        let echoDir: EchoDirection = "down";
        if (wIdx === 0) echoDir = "left";
        else if (wIdx === row.words.length - 1) echoDir = "right";
        else if (rIdx === 0) echoDir = "up";
        else echoDir = "down";

        best = {
          rule,
          word: wm.text.replace(/^[^a-zA-Z0-9'’-]+|[^a-zA-Z0-9'’-]+$/g, "") || wm.text,
          rowIdx: rIdx,
          wordIdx: wIdx,
          triggerProgress,
          echoDir,
        };
      }
    });
  });

  if (!best) return null;
  const chosen = best as {
    rule: EffectRule;
    word: string;
    rowIdx: number;
    wordIdx: number;
    triggerProgress: number;
    echoDir: EchoDirection;
  };

  return {
    kind: chosen.rule.kind,
    word: chosen.word,
    rowIdx: chosen.rowIdx,
    wordIdx: chosen.wordIdx,
    triggerProgress: chosen.triggerProgress,
    triggered: false,
    elapsedSec: 0,
    echoDir: chosen.echoDir,
    spacingOffsetPx: 0,
    spacingVel: 0,
    wordAlpha: 1,
    echoOffsetPx: 0,
    echoAlpha: 0,
    splitOffsetPx: 0,
    splitVel: 0,
    splitAngleRad: 0,
    splitAngleVel: 0,
    verseLift: 0,
    verseLiftVel: 0,
    heartScale: 1,
    blurPx: 0,
    glowAlpha: 0,
    crumbs: [],
  };
}

function stepSpring(
  val: number,
  vel: number,
  target: number,
  omega: number,
  zeta: number,
  dt: number
): [number, number] {
  const steps = dt > 0.02 ? 2 : 1;
  const h = dt / steps;
  let x = val;
  let v = vel;
  for (let i = 0; i < steps; i++) {
    const acc = -omega * omega * (x - target) - 2 * zeta * omega * v;
    v += acc * h;
    x += v * h;
  }
  return [x, v];
}

export function advanceWordEffect(
  fx: WordEffectState | null,
  progress: number,
  dtSec: number,
  isPlaying: boolean,
  seamX: number,
  seamY: number
): void {
  if (!fx || !isPlaying) return;
  const dt = Math.min(0.05, Math.max(0.001, dtSec));

  if (!fx.triggered) {
    if (progress < fx.triggerProgress) return;
    fx.triggered = true;
    fx.elapsedSec = 0;
    if (fx.kind === "spacing-expand") {
      fx.spacingOffsetPx = 4.2;
      fx.spacingVel = 0;
    } else if (fx.kind === "spacing-tighten") {
      fx.spacingOffsetPx = -2.4;
      fx.spacingVel = 0;
    } else if (fx.kind === "snap-split") {
      fx.splitOffsetPx = 4.0;
      fx.splitAngleRad = 0.072; // ~4.1 deg
      fx.crumbs = spawnCrumbs(seamX, seamY);
    } else if (fx.kind === "loud-lift") {
      fx.verseLift = 0;
      fx.verseLiftVel = 0.72; // ~1.05x peak damped lift
    }
  }

  fx.elapsedSec += dt;
  const t = fx.elapsedSec;

  switch (fx.kind) {
    case "spacing-expand":
    case "spacing-tighten": {
      const [x, v] = stepSpring(fx.spacingOffsetPx, fx.spacingVel, 0, 18.0, 0.36, dt);
      fx.spacingOffsetPx = Math.abs(x) < 0.03 && Math.abs(v) < 0.15 ? 0 : x;
      fx.spacingVel = fx.spacingOffsetPx === 0 ? 0 : v;
      break;
    }
    case "fade-ghost": {
      const e = easeOutCubic(t / 0.55);
      fx.wordAlpha = 1.0 - e * 0.74; // settles at 0.26
      break;
    }
    case "echo": {
      const dur = 0.75;
      if (t < dur) {
        const u = t / dur;
        fx.echoOffsetPx = easeOutCubic(u) * 12;
        fx.echoAlpha = (1 - u) * 0.24;
      } else {
        fx.echoAlpha = 0;
      }
      break;
    }
    case "snap-split": {
      const [sx, sv] = stepSpring(fx.splitOffsetPx, fx.splitVel, 0.8, 16.0, 0.48, dt);
      const [sa, sav] = stepSpring(fx.splitAngleRad, fx.splitAngleVel, 0.015, 16.0, 0.48, dt);
      fx.splitOffsetPx = sx;
      fx.splitVel = sv;
      fx.splitAngleRad = sa;
      fx.splitAngleVel = sav;
      if (fx.crumbs.length > 0) {
        const alive: CrumbParticle[] = [];
        for (const c of fx.crumbs) {
          c.age += dt;
          if (c.age < c.life) alive.push(c);
        }
        fx.crumbs = alive;
      }
      break;
    }
    case "soft-whisper": {
      const e = easeOutCubic(t / 0.35);
      fx.wordAlpha = 1.0 - e * 0.44; // settles at 0.56
      break;
    }
    case "loud-lift": {
      const [lv, lvv] = stepSpring(fx.verseLift, fx.verseLiftVel, 0, 17.0, 0.46, dt);
      fx.verseLift = Math.max(-0.01, Math.min(0.06, lv));
      fx.verseLiftVel = Math.abs(lv) < 0.0005 && Math.abs(lvv) < 0.005 ? 0 : lvv;
      break;
    }
    case "heartbeat": {
      // Calm lub-dub scale bump over 0.55s: 1.0 -> 1.05 -> 1.01 -> 1.04 -> 1.0
      const u = t / 0.55;
      if (u >= 1) {
        fx.heartScale = 1.0;
      } else if (u < 0.22) {
        fx.heartScale = 1.0 + 0.05 * Math.sin((u / 0.22) * (Math.PI * 0.5));
      } else if (u < 0.46) {
        fx.heartScale = 1.05 - 0.04 * Math.sin(((u - 0.22) / 0.24) * (Math.PI * 0.5));
      } else if (u < 0.68) {
        fx.heartScale = 1.01 + 0.03 * Math.sin(((u - 0.46) / 0.22) * (Math.PI * 0.5));
      } else {
        fx.heartScale = 1.04 - 0.04 * easeOutCubic((u - 0.68) / 0.32);
      }
      break;
    }
    case "soft-blur": {
      fx.blurPx = easeOutCubic(t / 0.3) * 3.2;
      break;
    }
    case "warm-glow": {
      fx.glowAlpha = easeOutCubic(t / 0.3) * 0.38;
      break;
    }
  }
}

/**
 * Renders snap-split cardstock crumbs stepped "on 3s" (8 fps) to match falling icons.
 */
export function drawWordEffectCrumbs(
  ctx: CanvasRenderingContext2D,
  fx: WordEffectState | null,
  fgHex: string
): void {
  if (!fx || fx.crumbs.length === 0) return;

  const useDark = isDarkHex(fgHex);
  const pat = getCardstockPattern(ctx, useDark);
  const gravity = 210;

  ctx.save();
  for (const c of fx.crumbs) {
    const tQ = Math.floor(c.age / ON_THREES_STEP_SEC) * ON_THREES_STEP_SEC;
    const rem = Math.max(0, c.life - tQ);
    const alpha = rem < 0.35 ? rem / 0.35 : 1;
    if (alpha <= 0.01) continue;

    const x = c.originX + c.vx * tQ;
    const y = c.originY + c.vy * tQ + 0.5 * gravity * tQ * tQ;
    const rot = c.rotSpeed * tQ;

    ctx.save();
    ctx.globalAlpha = alpha * 0.92;
    ctx.translate(x, y);
    ctx.rotate(rot);

    ctx.beginPath();
    c.verts.forEach(([vx, vy], idx) => {
      if (idx === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    });
    ctx.closePath();

    if (pat) {
      if (typeof pat.setTransform === "function" && typeof DOMMatrix !== "undefined") {
        pat.setTransform(new DOMMatrix().translate(c.texOffsetX, c.texOffsetY));
      }
      ctx.fillStyle = pat;
    } else {
      ctx.fillStyle = fgHex;
    }

    ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetX = 1;
    ctx.shadowOffsetY = 2;
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
