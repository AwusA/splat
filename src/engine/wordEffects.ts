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
  | "warm-glow"
  | "heat"
  | "freeze"
  | "heavy"
  | "electric"
  | "wet-drip"
  | "float-drift"
  | "spin-dizzy"
  | "sharp-cut";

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

interface SmokeWisp {
  originX: number;
  originY: number;
  vy: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  startR: number;
  endR: number;
  age: number;
  life: number;
  peakAlpha: number;
}

interface IceFleck {
  x: number;
  y: number;
  size: number;
  phase: number;
  age: number;
  life: number;
}

interface SparkTick {
  x: number;
  y: number;
  angle: number;
  len: number;
  age: number;
  life: number;
}

interface InkRunner {
  x: number;
  topY: number;
  maxLen: number;
  width: number;
  age: number;
  dur: number;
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
  scaleX: number;
  scaleY: number;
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
  tempBlend: number;
  heatLiftPx: number;
  freezeJitterX: number;
  freezeJitterY: number;
  freezeLocked: boolean;
  heavyDropPx: number;
  heavyDropVel: number;
  heavyTiltRad: number;
  electricJitterX: number;
  electricJitterY: number;
  floatLiftPx: number;
  floatSpacingPx: number;
  spinAngleRad: number;
  spinSpeed: number;
  cutShiftPx: number;
  cutFlashAlpha: number;
  crumbs: CrumbParticle[];
  smokeWisps: SmokeWisp[];
  iceFlecks: IceFleck[];
  sparkTicks: SparkTick[];
  inkRunners: InkRunner[];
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
  gone: { kind: "fade-ghost", priority: 8 },
  disappear: { kind: "fade-ghost", priority: 8 },
  ghost: { kind: "fade-ghost", priority: 8 },
  quiet: { kind: "fade-ghost", priority: 8 },
  silence: { kind: "fade-ghost", priority: 8 },
  whisper: { kind: "fade-ghost", priority: 8 },
  empty: { kind: "fade-ghost", priority: 8 },
  blur: { kind: "fade-ghost", priority: 8 },
  // Echo / repeat (misregistered print ghost)
  echo: { kind: "echo", priority: 8 },
  again: { kind: "echo", priority: 8 },
  repeat: { kind: "echo", priority: 8 },
  twice: { kind: "echo", priority: 8 },
  memory: { kind: "echo", priority: 8 },
  shadow: { kind: "echo", priority: 8 },
  mirror: { kind: "echo", priority: 8 },
  double: { kind: "echo", priority: 8 },
  // Stretch / squeeze (volume-preserving centered scale)
  slow: { kind: "spacing-expand", priority: 8 },
  slower: { kind: "spacing-expand", priority: 8 },
  stretch: { kind: "spacing-expand", priority: 8 },
  stretched: { kind: "spacing-expand", priority: 8 },
  long: { kind: "spacing-expand", priority: 8 },
  longer: { kind: "spacing-expand", priority: 8 },
  wide: { kind: "spacing-expand", priority: 8 },
  wider: { kind: "spacing-expand", priority: 8 },
  far: { kind: "spacing-expand", priority: 8 },
  alone: { kind: "spacing-expand", priority: 8 },
  close: { kind: "spacing-tighten", priority: 8 },
  closer: { kind: "spacing-tighten", priority: 8 },
  tight: { kind: "spacing-tighten", priority: 8 },
  tighten: { kind: "spacing-tighten", priority: 8 },
  tighter: { kind: "spacing-tighten", priority: 8 },
  squeeze: { kind: "spacing-tighten", priority: 8 },
  squeezed: { kind: "spacing-tighten", priority: 8 },
  narrow: { kind: "spacing-tighten", priority: 8 },
  together: { kind: "spacing-tighten", priority: 8 },
  trapped: { kind: "spacing-tighten", priority: 8 },
  // Volume words
  tiny: { kind: "soft-whisper", priority: 6 },
  little: { kind: "soft-whisper", priority: 5 },
  loud: { kind: "loud-lift", priority: 8 },
  scream: { kind: "loud-lift", priority: 8 },
  huge: { kind: "loud-lift", priority: 6 },
  big: { kind: "loud-lift", priority: 5 },
  // Soft focus & warm glow
  blurry: { kind: "soft-blur", priority: 7 },
  fog: { kind: "soft-blur", priority: 7 },
  dream: { kind: "soft-blur", priority: 6 },
  glow: { kind: "warm-glow", priority: 7 },
  shine: { kind: "warm-glow", priority: 7 },
  bright: { kind: "warm-glow", priority: 6 },
  // Heavy / weighty
  heavy: { kind: "heavy", priority: 9 },
  weight: { kind: "heavy", priority: 9 },
  drop: { kind: "heavy", priority: 9 },
  sink: { kind: "heavy", priority: 9 },
  stone: { kind: "heavy", priority: 9 },
  lead: { kind: "heavy", priority: 9 },
  gravity: { kind: "heavy", priority: 9 },
  crush: { kind: "heavy", priority: 9 },
  deep: { kind: "heavy", priority: 9 },
  // Electric / static
  shock: { kind: "electric", priority: 9 },
  spark: { kind: "electric", priority: 9 },
  electric: { kind: "electric", priority: 9 },
  buzz: { kind: "electric", priority: 9 },
  static: { kind: "electric", priority: 9 },
  wire: { kind: "electric", priority: 9 },
  neon: { kind: "electric", priority: 9 },
  glitch: { kind: "electric", priority: 9 },
  voltage: { kind: "electric", priority: 9 },
  // Wet / melt / drip
  rain: { kind: "wet-drip", priority: 9 },
  cry: { kind: "wet-drip", priority: 9 },
  tears: { kind: "wet-drip", priority: 9 },
  drip: { kind: "wet-drip", priority: 9 },
  bleed: { kind: "wet-drip", priority: 9 },
  wet: { kind: "wet-drip", priority: 9 },
  drown: { kind: "wet-drip", priority: 9 },
  pour: { kind: "wet-drip", priority: 9 },
  ocean: { kind: "wet-drip", priority: 9 },
  spill: { kind: "wet-drip", priority: 9 },
  melt: { kind: "wet-drip", priority: 9 },
  // Float / drift
  float: { kind: "float-drift", priority: 8 },
  fly: { kind: "float-drift", priority: 8 },
  cloud: { kind: "float-drift", priority: 8 },
  sky: { kind: "float-drift", priority: 8 },
  light: { kind: "float-drift", priority: 8 },
  air: { kind: "float-drift", priority: 8 },
  drift: { kind: "float-drift", priority: 8 },
  high: { kind: "float-drift", priority: 8 },
  feather: { kind: "float-drift", priority: 8 },
  breathe: { kind: "float-drift", priority: 8 },
  // Spin / dizzy
  spin: { kind: "spin-dizzy", priority: 10 },
  dizzy: { kind: "spin-dizzy", priority: 10 },
  twist: { kind: "spin-dizzy", priority: 10 },
  turn: { kind: "spin-dizzy", priority: 10 },
  spiral: { kind: "spin-dizzy", priority: 10 },
  drunk: { kind: "spin-dizzy", priority: 10 },
  circle: { kind: "spin-dizzy", priority: 10 },
  // Sharp / cut
  cut: { kind: "sharp-cut", priority: 10 },
  slice: { kind: "sharp-cut", priority: 10 },
  sharp: { kind: "sharp-cut", priority: 10 },
  knife: { kind: "sharp-cut", priority: 10 },
  blade: { kind: "sharp-cut", priority: 10 },
  tear: { kind: "sharp-cut", priority: 10 },
  ripped: { kind: "sharp-cut", priority: 10 },
  scar: { kind: "sharp-cut", priority: 10 },
  // Temperature — Heat
  hot: { kind: "heat", priority: 9 },
  heat: { kind: "heat", priority: 9 },
  fire: { kind: "heat", priority: 9 },
  burn: { kind: "heat", priority: 9 },
  burning: { kind: "heat", priority: 9 },
  flame: { kind: "heat", priority: 9 },
  flames: { kind: "heat", priority: 9 },
  blaze: { kind: "heat", priority: 9 },
  smoke: { kind: "heat", priority: 9 },
  sweat: { kind: "heat", priority: 9 },
  warm: { kind: "heat", priority: 9 },
  fever: { kind: "heat", priority: 9 },
  boil: { kind: "heat", priority: 9 },
  melting: { kind: "heat", priority: 9 },
  // Temperature — Freeze
  cold: { kind: "freeze", priority: 9 },
  freeze: { kind: "freeze", priority: 9 },
  frozen: { kind: "freeze", priority: 9 },
  ice: { kind: "freeze", priority: 9 },
  icy: { kind: "freeze", priority: 9 },
  frost: { kind: "freeze", priority: 9 },
  chill: { kind: "freeze", priority: 9 },
  chilly: { kind: "freeze", priority: 9 },
  shiver: { kind: "freeze", priority: 9 },
  snow: { kind: "freeze", priority: 9 },
  winter: { kind: "freeze", priority: 9 },
  numb: { kind: "freeze", priority: 9 },
};

export function blendHex(fromHex: string, toHex: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const parse = (hex: string): [number, number, number] => {
    const clean = hex.replace("#", "").trim();
    const full =
      clean.length === 3
        ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
        : clean;
    const n = Number.parseInt(full, 16);
    if (Number.isNaN(n)) return [244, 242, 238];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const [r1, g1, b1] = parse(fromHex);
  const [r2, g2, b2] = parse(toHex);
  const r = Math.round(r1 + (r2 - r1) * c);
  const g = Math.round(g1 + (g2 - g1) * c);
  const b = Math.round(b1 + (b2 - b1) * c);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

function spawnSmokeWisps(centerX: number, centerY: number, wordW: number, fontSize: number): SmokeWisp[] {
  const count = 3;
  const topY = centerY - fontSize * 0.36;
  const spread = Math.max(18, wordW * 0.62);
  const wisps: SmokeWisp[] = [];
  for (let i = 0; i < count; i++) {
    const frac = i / (count - 1);
    wisps.push({
      originX: centerX + (frac - 0.5) * spread + (Math.random() - 0.5) * 6,
      originY: topY + (Math.random() - 0.5) * 5,
      vy: 24 + Math.random() * 14,
      swayAmp: 5 + Math.random() * 4,
      swayFreq: 2.2 + Math.random() * 1.1,
      phase: i * 1.9 + Math.random() * 0.8,
      startR: Math.max(6, fontSize * 0.10),
      endR: Math.max(18, fontSize * 0.30),
      age: -i * 0.12, // slight stagger so vapor rises naturally
      life: 0.90 + Math.random() * 0.30,
      peakAlpha: 0.15 + Math.random() * 0.06,
    });
  }
  return wisps;
}

function spawnIceFlecks(centerX: number, centerY: number, wordW: number, fontSize: number): IceFleck[] {
  const halfW = Math.max(16, wordW * 0.44);
  const halfH = Math.max(10, fontSize * 0.24);
  return [
    {
      x: centerX - halfW,
      y: centerY - halfH,
      size: Math.max(4, Math.min(7, fontSize * 0.075)),
      phase: 0.0,
      age: 0,
      life: 1.4,
    },
    {
      x: centerX + halfW,
      y: centerY + halfH * 0.72,
      size: Math.max(3.5, Math.min(6, fontSize * 0.062)),
      phase: 1.2,
      age: 0,
      life: 1.5,
    },
  ];
}

function spawnSparkTicks(centerX: number, centerY: number, wordW: number, fontSize: number): SparkTick[] {
  const hw = Math.max(18, wordW * 0.50);
  const hh = Math.max(10, fontSize * 0.28);
  return [
    { x: centerX - hw, y: centerY - hh, angle: -2.42, len: 9 + Math.random() * 5, age: 0, life: 0.24 },
    { x: centerX + hw, y: centerY - hh * 0.85, angle: -0.68, len: 10 + Math.random() * 5, age: 0, life: 0.28 },
    { x: centerX + hw * 0.88, y: centerY + hh, angle: 0.58, len: 8 + Math.random() * 4, age: 0, life: 0.22 },
  ];
}

function spawnInkRunners(centerX: number, centerY: number, wordW: number, fontSize: number): InkRunner[] {
  const count = wordW > 140 ? 3 : 2;
  const topY = centerY + fontSize * 0.26;
  const spread = Math.max(20, wordW * 0.62);
  const runners: InkRunner[] = [];
  for (let i = 0; i < count; i++) {
    const frac = i / (count - 1);
    runners.push({
      x: centerX + (frac - 0.5) * spread + (Math.random() - 0.5) * 6,
      topY,
      maxLen: Math.max(12, Math.min(28, fontSize * (0.20 + Math.random() * 0.14))),
      width: Math.max(1.8, Math.min(3.2, fontSize * 0.032)),
      age: -i * 0.10,
      dur: 0.72 + Math.random() * 0.30,
    });
  }
  return runners;
}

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
    scaleX: 1,
    scaleY: 1,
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
    tempBlend: 0,
    heatLiftPx: 0,
    freezeJitterX: 0,
    freezeJitterY: 0,
    freezeLocked: false,
    heavyDropPx: 0,
    heavyDropVel: 0,
    heavyTiltRad: 0,
    electricJitterX: 0,
    electricJitterY: 0,
    floatLiftPx: 0,
    floatSpacingPx: 0,
    spinAngleRad: 0,
    spinSpeed: 0,
    cutShiftPx: 0,
    cutFlashAlpha: 0,
    crumbs: [],
    smokeWisps: [],
    iceFlecks: [],
    sparkTicks: [],
    inkRunners: [],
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
  seamY: number,
  wordWidth = 80,
  fontSize = 64
): void {
  if (!fx || !isPlaying) return;
  const dt = Math.min(0.05, Math.max(0.001, dtSec));

  if (!fx.triggered) {
    if (progress < fx.triggerProgress) return;
    fx.triggered = true;
    fx.elapsedSec = 0;
    if (fx.kind === "snap-split") {
      fx.splitOffsetPx = 4.0;
      fx.splitAngleRad = 0.072; // ~4.1 deg
      fx.crumbs = spawnCrumbs(seamX, seamY);
    } else if (fx.kind === "loud-lift") {
      fx.verseLift = 0;
      fx.verseLiftVel = 0.72; // ~1.05x peak damped lift
    } else if (fx.kind === "heat") {
      fx.smokeWisps = spawnSmokeWisps(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "freeze") {
      fx.iceFlecks = spawnIceFlecks(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "electric") {
      fx.sparkTicks = spawnSparkTicks(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "wet-drip") {
      fx.inkRunners = spawnInkRunners(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "heavy") {
      fx.heavyDropPx = 0;
      fx.heavyDropVel = 52;
      fx.heavyTiltRad = 0;
    } else if (fx.kind === "spin-dizzy") {
      fx.spinAngleRad = 0;
      fx.spinSpeed = 1.0;
    }
  }

  fx.elapsedSec += dt;
  const t = fx.elapsedSec;

  switch (fx.kind) {
    case "spacing-expand": {
      const e = easeOutCubic(t / 0.42);
      fx.scaleX = 1.0 + 0.22 * e;
      fx.scaleY = 1.0 - 0.05 * e;
      fx.spacingOffsetPx = 0;
      fx.spacingVel = 0;
      break;
    }
    case "spacing-tighten": {
      const e = easeOutCubic(t / 0.36);
      fx.scaleX = 1.0 - 0.16 * e;
      fx.scaleY = 1.0 + 0.06 * e;
      fx.spacingOffsetPx = 0;
      fx.spacingVel = 0;
      break;
    }
    case "fade-ghost": {
      const e = easeOutCubic(t / 0.60);
      fx.wordAlpha = 1.0 - e * 0.72; // settles at 0.28
      fx.blurPx = e * 2.2;
      break;
    }
    case "echo": {
      const e = easeOutCubic(t / 0.45);
      fx.echoOffsetPx = e * 11;
      fx.echoAlpha = 0.22 * e;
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
    case "heat": {
      fx.tempBlend = easeOutCubic(t / 0.42);
      fx.heatLiftPx = -6.0 * easeOutCubic(t / 0.55);
      if (fx.smokeWisps.length > 0) {
        const alive: SmokeWisp[] = [];
        for (const w of fx.smokeWisps) {
          w.age += dt;
          if (w.age < w.life) alive.push(w);
        }
        fx.smokeWisps = alive;
      }
      break;
    }
    case "freeze": {
      fx.tempBlend = easeOutCubic(t / 0.28);
      if (t < 0.20) {
        const decay = 1 - t / 0.20;
        fx.freezeJitterX = Math.sin(t * 92) * 2.2 * decay;
        fx.freezeJitterY = Math.cos(t * 110) * 1.1 * decay;
        fx.freezeLocked = false;
      } else {
        fx.freezeJitterX = 0;
        fx.freezeJitterY = 0;
        fx.freezeLocked = true;
      }
      if (fx.iceFlecks.length > 0) {
        for (const f of fx.iceFlecks) {
          f.age += dt;
        }
      }
      break;
    }
    case "heavy": {
      const [y, vy] = stepSpring(fx.heavyDropPx, fx.heavyDropVel, 6.2, 13.5, 0.58, dt);
      fx.heavyDropPx = y;
      fx.heavyDropVel = vy;
      fx.heavyTiltRad = easeOutCubic(t / 0.40) * 0.024; // ~1.4 deg settle
      break;
    }
    case "electric": {
      if (t < 0.125) {
        const decay = 1 - t / 0.125;
        fx.electricJitterX = Math.sin(t * 165) * 2.4 * decay;
        fx.electricJitterY = Math.cos(t * 210) * 1.2 * decay;
      } else {
        fx.electricJitterX = 0;
        fx.electricJitterY = 0;
      }
      if (fx.sparkTicks.length > 0) {
        const alive: SparkTick[] = [];
        for (const s of fx.sparkTicks) {
          s.age += dt;
          if (s.age < s.life) alive.push(s);
        }
        fx.sparkTicks = alive;
      }
      break;
    }
    case "wet-drip": {
      for (const r of fx.inkRunners) {
        r.age += dt;
      }
      break;
    }
    case "float-drift": {
      const e = easeOutCubic(t / 0.48);
      fx.floatLiftPx = -5.5 * e + Math.sin(t * 2.6) * 2.5 * e;
      fx.floatSpacingPx = 2.6 * e;
      break;
    }
    case "spin-dizzy": {
      const dur = 0.72;
      if (t >= dur) {
        fx.spinAngleRad = 0;
        fx.spinSpeed = 0;
      } else {
        const u = t / dur;
        const norm = 1 - Math.pow(2, -9);
        const eased = (1 - Math.pow(2, -9 * u)) / norm;
        const totalRad = Math.PI * 14; // 7 blazing vertical-pole revolutions settling face-forward
        fx.spinAngleRad = totalRad * eased;
        fx.spinSpeed = Math.max(0, Math.min(1, Math.pow(2, -9 * u)));
      }
      break;
    }
    case "sharp-cut": {
      const e = easeOutCubic(t / 0.18);
      fx.cutShiftPx = 2.8 * e;
      fx.cutFlashAlpha = t < 0.25 ? 0.55 - (t / 0.25) * 0.37 : 0.18;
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
  if (!fx) return;
  const hasCrumbs = fx.crumbs.length > 0;
  const hasSmoke = fx.smokeWisps.length > 0;
  const hasFlecks = fx.iceFlecks.length > 0;
  const hasSparks = fx.sparkTicks.length > 0;
  const hasRunners = fx.inkRunners.length > 0;
  if (!hasCrumbs && !hasSmoke && !hasFlecks && !hasSparks && !hasRunners) return;

  const useDark = isDarkHex(fgHex);

  // Crisp editorial pen-scratch spark ticks (electric effect)
  if (hasSparks) {
    ctx.save();
    ctx.strokeStyle = fgHex;
    ctx.lineWidth = 1.4;
    ctx.lineCap = "round";
    for (const s of fx.sparkTicks) {
      const u = Math.max(0, Math.min(1, s.age / s.life));
      const alpha = (1 - u) * 0.9;
      if (alpha <= 0.02) continue;
      const dist = u * 7;
      const x1 = s.x + Math.cos(s.angle) * dist;
      const y1 = s.y + Math.sin(s.angle) * dist;
      const x2 = x1 + Math.cos(s.angle) * s.len * (1 - u * 0.45);
      const y2 = y1 + Math.sin(s.angle) * s.len * (1 - u * 0.45);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Vertical fountain-pen ink-bleed runners (wet-drip effect)
  if (hasRunners) {
    ctx.save();
    ctx.fillStyle = fgHex;
    ctx.strokeStyle = fgHex;
    ctx.lineCap = "round";
    for (const r of fx.inkRunners) {
      if (r.age < 0) continue;
      const u = Math.max(0, Math.min(1, r.age / r.dur));
      const len = r.maxLen * easeOutCubic(u);
      if (len < 1.5) continue;
      ctx.globalAlpha = 0.62 * Math.min(1, u * 2.2);
      ctx.lineWidth = r.width;
      ctx.beginPath();
      ctx.moveTo(r.x, r.topY);
      ctx.lineTo(r.x, r.topY + len);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r.x, r.topY + len, r.width * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Subtle rising smoke wisps (heat effect)
  if (hasSmoke) {
    ctx.save();
    for (const w of fx.smokeWisps) {
      if (w.age < 0) continue;
      const u = Math.max(0, Math.min(1, w.age / w.life));
      const fadeIn = u < 0.2 ? u / 0.2 : 1;
      const fadeOut = u > 0.45 ? 1 - (u - 0.45) / 0.55 : 1;
      const alpha = w.peakAlpha * fadeIn * fadeOut;
      if (alpha <= 0.004) continue;

      const x = w.originX + Math.sin(w.age * w.swayFreq + w.phase) * w.swayAmp * (0.4 + u * 0.6);
      const y = w.originY - w.vy * w.age;
      const r = w.startR + (w.endR - w.startR) * u;

      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      if (useDark) {
        grad.addColorStop(0, `rgba(92, 74, 66, ${alpha.toFixed(3)})`);
        grad.addColorStop(1, "rgba(92, 74, 66, 0)");
      } else {
        grad.addColorStop(0, `rgba(232, 224, 214, ${alpha.toFixed(3)})`);
        grad.addColorStop(1, "rgba(232, 224, 214, 0)");
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Tiny crisp ice flecks (freeze effect)
  if (hasFlecks) {
    ctx.save();
    for (const f of fx.iceFlecks) {
      const fadeIn = Math.min(1, f.age / 0.16);
      const shimmer = 0.68 + 0.32 * Math.sin(f.age * 3.8 + f.phase);
      const alpha = fadeIn * shimmer * 0.78;
      if (alpha <= 0.02) continue;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(f.x, f.y);
      ctx.fillStyle = useDark ? "#3b6988" : "#d8eefb";
      const s = f.size;
      const t = s * 0.24;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(t, -t);
      ctx.lineTo(s, 0);
      ctx.lineTo(t, t);
      ctx.lineTo(0, s);
      ctx.lineTo(-t, t);
      ctx.lineTo(-s, 0);
      ctx.lineTo(-t, -t);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  if (!hasCrumbs) return;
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
