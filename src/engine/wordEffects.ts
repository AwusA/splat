import { lookupPackWordEffect, type LanguagePack } from "./languages";
import { lookupWordWithStem, normalizeLyricToken } from "./lyricNormalize";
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
  | "sharp-cut"
  | "metallic-foil"
  | "crystal-facet"
  | "wood-block"
  | "chalk-dust"
  | "neon-risograph"
  | "fabric-stitch"
  | "elastic-bounce"
  | "quake-rumble"
  | "rewind-tape"
  | "redact-stamp"
  | "bloom-grow"
  | "tangle-scribble"
  | "liquid-wave";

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
  kink: number;
  age: number;
  life: number;
}

interface WarmGlint {
  x: number;
  y: number;
  size: number;
  rot: number;
  age: number;
  life: number;
  style?: "warm" | "crystal";
}

interface DustSpeck {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  life: number;
  grav?: number;
  petal?: boolean;
  accent?: boolean;
}

interface CloudProp {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  rotSpeed: number;
  size: number;
  shape: "card" | "star" | "swirl" | "blot";
  tintIdx: 0 | 1 | 2;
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
  warmGlints: WarmGlint[];
  dustSpecks: DustSpeck[];
  cloudProps: CloudProp[];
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
  shatter: { kind: "snap-split", priority: 10 },
  crack: { kind: "snap-split", priority: 9 },
  fracture: { kind: "snap-split", priority: 9 },
  snap: { kind: "snap-split", priority: 9 },
  splinter: { kind: "snap-split", priority: 9 },
  divide: { kind: "snap-split", priority: 9 },
  sever: { kind: "snap-split", priority: 9 },
  burst: { kind: "snap-split", priority: 9 },
  rupture: { kind: "snap-split", priority: 9 },
  // Heartbeat double-pulse
  heart: { kind: "heartbeat", priority: 9 },
  heartbeat: { kind: "heartbeat", priority: 10 },
  pulse: { kind: "heartbeat", priority: 9 },
  beat: { kind: "heartbeat", priority: 8 },
  thump: { kind: "heartbeat", priority: 9 },
  throb: { kind: "heartbeat", priority: 9 },
  chest: { kind: "heartbeat", priority: 8 },
  vein: { kind: "heartbeat", priority: 8 },
  rhythm: { kind: "heartbeat", priority: 8 },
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
  dissolve: { kind: "fade-ghost", priority: 8 },
  faint: { kind: "fade-ghost", priority: 8 },
  phantom: { kind: "fade-ghost", priority: 8 },
  spirit: { kind: "fade-ghost", priority: 8 },
  hollow: { kind: "fade-ghost", priority: 8 },
  silent: { kind: "fade-ghost", priority: 8 },
  stillness: { kind: "fade-ghost", priority: 8 },
  void: { kind: "fade-ghost", priority: 8 },
  dim: { kind: "fade-ghost", priority: 7 },
  haze: { kind: "fade-ghost", priority: 7 },
  mist: { kind: "fade-ghost", priority: 7 },
  // Echo / repeat (misregistered print ghost)
  echo: { kind: "echo", priority: 8 },
  again: { kind: "echo", priority: 8 },
  repeat: { kind: "echo", priority: 8 },
  twice: { kind: "echo", priority: 8 },
  memory: { kind: "echo", priority: 8 },
  shadow: { kind: "echo", priority: 8 },
  mirror: { kind: "echo", priority: 8 },
  double: { kind: "echo", priority: 8 },
  reflect: { kind: "echo", priority: 8 },
  reflection: { kind: "echo", priority: 8 },
  replay: { kind: "echo", priority: 8 },
  haunt: { kind: "echo", priority: 8 },
  reverberate: { kind: "echo", priority: 8 },
  reverb: { kind: "echo", priority: 8 },
  resonate: { kind: "echo", priority: 8 },
  twin: { kind: "echo", priority: 8 },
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
  endless: { kind: "spacing-expand", priority: 8 },
  infinite: { kind: "spacing-expand", priority: 8 },
  vast: { kind: "spacing-expand", priority: 8 },
  miles: { kind: "spacing-expand", priority: 8 },
  distance: { kind: "spacing-expand", priority: 8 },
  distant: { kind: "spacing-expand", priority: 8 },
  horizon: { kind: "spacing-expand", priority: 8 },
  forever: { kind: "spacing-expand", priority: 8 },
  lonely: { kind: "spacing-expand", priority: 8 },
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
  crowd: { kind: "spacing-tighten", priority: 8 },
  choke: { kind: "spacing-tighten", priority: 8 },
  suffocate: { kind: "spacing-tighten", priority: 8 },
  pinch: { kind: "spacing-tighten", priority: 8 },
  clench: { kind: "spacing-tighten", priority: 8 },
  press: { kind: "spacing-tighten", priority: 8 },
  cramped: { kind: "spacing-tighten", priority: 8 },
  cage: { kind: "spacing-tighten", priority: 8 },
  // Volume words
  tiny: { kind: "soft-whisper", priority: 6 },
  little: { kind: "soft-whisper", priority: 5 },
  soft: { kind: "soft-whisper", priority: 6 },
  hush: { kind: "soft-whisper", priority: 7 },
  murmur: { kind: "soft-whisper", priority: 7 },
  mumble: { kind: "soft-whisper", priority: 7 },
  gentle: { kind: "soft-whisper", priority: 6 },
  small: { kind: "soft-whisper", priority: 5 },
  tiptoe: { kind: "soft-whisper", priority: 7 },
  loud: { kind: "loud-lift", priority: 8 },
  scream: { kind: "loud-lift", priority: 8 },
  huge: { kind: "loud-lift", priority: 6 },
  big: { kind: "loud-lift", priority: 5 },
  shout: { kind: "loud-lift", priority: 8 },
  yell: { kind: "loud-lift", priority: 8 },
  roar: { kind: "loud-lift", priority: 8 },
  howl: { kind: "loud-lift", priority: 8 },
  shriek: { kind: "loud-lift", priority: 8 },
  blast: { kind: "loud-lift", priority: 8 },
  deafening: { kind: "loud-lift", priority: 8 },
  massive: { kind: "loud-lift", priority: 7 },
  giant: { kind: "loud-lift", priority: 7 },
  blare: { kind: "loud-lift", priority: 8 },
  // Soft focus & warm glow
  blurry: { kind: "soft-blur", priority: 7 },
  fog: { kind: "soft-blur", priority: 7 },
  dream: { kind: "soft-blur", priority: 6 },
  fuzzy: { kind: "soft-blur", priority: 7 },
  daze: { kind: "soft-blur", priority: 7 },
  sleepy: { kind: "soft-blur", priority: 6 },
  smudge: { kind: "soft-blur", priority: 7 },
  smear: { kind: "soft-blur", priority: 7 },
  glow: { kind: "warm-glow", priority: 7 },
  shine: { kind: "warm-glow", priority: 7 },
  bright: { kind: "warm-glow", priority: 6 },
  radiate: { kind: "warm-glow", priority: 7 },
  radiant: { kind: "warm-glow", priority: 7 },
  sparkle: { kind: "warm-glow", priority: 7 },
  shimmer: { kind: "warm-glow", priority: 7 },
  gleam: { kind: "warm-glow", priority: 7 },
  glimmer: { kind: "warm-glow", priority: 7 },
  sunlight: { kind: "warm-glow", priority: 7 },
  sunbeam: { kind: "warm-glow", priority: 7 },
  lantern: { kind: "warm-glow", priority: 7 },
  beam: { kind: "warm-glow", priority: 7 },
  aura: { kind: "warm-glow", priority: 7 },
  halo: { kind: "warm-glow", priority: 7 },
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
  anchor: { kind: "heavy", priority: 9 },
  drag: { kind: "heavy", priority: 8 },
  burden: { kind: "heavy", priority: 9 },
  dense: { kind: "heavy", priority: 8 },
  brick: { kind: "heavy", priority: 9 },
  iron: { kind: "heavy", priority: 9 },
  steel: { kind: "heavy", priority: 9 },
  concrete: { kind: "heavy", priority: 9 },
  boulder: { kind: "heavy", priority: 9 },
  dread: { kind: "heavy", priority: 9 },
  plunge: { kind: "heavy", priority: 9 },
  plummet: { kind: "heavy", priority: 9 },
  weigh: { kind: "heavy", priority: 9 },
  // Electric / static
  shock: { kind: "electric", priority: 9 },
  spark: { kind: "electric", priority: 9 },
  electric: { kind: "electric", priority: 9 },
  buzz: { kind: "electric", priority: 9 },
  static: { kind: "electric", priority: 9 },
  wire: { kind: "electric", priority: 9 },
  glitch: { kind: "electric", priority: 9 },
  voltage: { kind: "electric", priority: 9 },
  lightning: { kind: "electric", priority: 9 },
  bolt: { kind: "electric", priority: 9 },
  zap: { kind: "electric", priority: 9 },
  jolt: { kind: "electric", priority: 9 },
  surge: { kind: "electric", priority: 9 },
  current: { kind: "electric", priority: 8 },
  charge: { kind: "electric", priority: 8 },
  flicker: { kind: "electric", priority: 8 },
  circuit: { kind: "electric", priority: 9 },
  // Wet / melt / drip
  rain: { kind: "wet-drip", priority: 9 },
  cry: { kind: "wet-drip", priority: 9 },
  tears: { kind: "wet-drip", priority: 9 },
  drip: { kind: "wet-drip", priority: 9 },
  bleed: { kind: "wet-drip", priority: 9 },
  wet: { kind: "wet-drip", priority: 9 },
  drown: { kind: "wet-drip", priority: 9 },
  pour: { kind: "wet-drip", priority: 9 },
  spill: { kind: "wet-drip", priority: 9 },
  melt: { kind: "wet-drip", priority: 9 },
  soak: { kind: "wet-drip", priority: 9 },
  drench: { kind: "wet-drip", priority: 9 },
  weep: { kind: "wet-drip", priority: 9 },
  sob: { kind: "wet-drip", priority: 9 },
  gush: { kind: "wet-drip", priority: 9 },
  flood: { kind: "wet-drip", priority: 9 },
  raindrop: { kind: "wet-drip", priority: 9 },
  teardrop: { kind: "wet-drip", priority: 9 },
  leak: { kind: "wet-drip", priority: 9 },
  ooze: { kind: "wet-drip", priority: 9 },
  splash: { kind: "wet-drip", priority: 9 },
  spray: { kind: "wet-drip", priority: 8 },
  dew: { kind: "wet-drip", priority: 8 },
  puddle: { kind: "wet-drip", priority: 9 },
  stream: { kind: "wet-drip", priority: 8 },
  river: { kind: "wet-drip", priority: 8 },
  wash: { kind: "wet-drip", priority: 8 },
  liquid: { kind: "wet-drip", priority: 9 },
  water: { kind: "wet-drip", priority: 8 },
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
  soar: { kind: "float-drift", priority: 8 },
  hover: { kind: "float-drift", priority: 8 },
  glide: { kind: "float-drift", priority: 8 },
  breeze: { kind: "float-drift", priority: 8 },
  wind: { kind: "float-drift", priority: 8 },
  ascend: { kind: "float-drift", priority: 8 },
  levitate: { kind: "float-drift", priority: 8 },
  balloon: { kind: "float-drift", priority: 8 },
  weightless: { kind: "float-drift", priority: 8 },
  angel: { kind: "float-drift", priority: 8 },
  wing: { kind: "float-drift", priority: 8 },
  // Spin / dizzy
  spin: { kind: "spin-dizzy", priority: 10 },
  dizzy: { kind: "spin-dizzy", priority: 10 },
  twist: { kind: "spin-dizzy", priority: 10 },
  turn: { kind: "spin-dizzy", priority: 10 },
  spiral: { kind: "spin-dizzy", priority: 10 },
  drunk: { kind: "spin-dizzy", priority: 10 },
  circle: { kind: "spin-dizzy", priority: 10 },
  whirl: { kind: "spin-dizzy", priority: 10 },
  swirl: { kind: "spin-dizzy", priority: 10 },
  revolve: { kind: "spin-dizzy", priority: 10 },
  orbit: { kind: "spin-dizzy", priority: 10 },
  rotate: { kind: "spin-dizzy", priority: 10 },
  vortex: { kind: "spin-dizzy", priority: 10 },
  carousel: { kind: "spin-dizzy", priority: 10 },
  twirl: { kind: "spin-dizzy", priority: 10 },
  tumble: { kind: "spin-dizzy", priority: 10 },
  vertigo: { kind: "spin-dizzy", priority: 10 },
  // Sharp / cut
  cut: { kind: "sharp-cut", priority: 10 },
  slice: { kind: "sharp-cut", priority: 10 },
  sharp: { kind: "sharp-cut", priority: 10 },
  knife: { kind: "sharp-cut", priority: 10 },
  blade: { kind: "sharp-cut", priority: 10 },
  tear: { kind: "sharp-cut", priority: 10 },
  ripped: { kind: "sharp-cut", priority: 10 },
  scar: { kind: "sharp-cut", priority: 10 },
  slash: { kind: "sharp-cut", priority: 10 },
  stab: { kind: "sharp-cut", priority: 10 },
  pierce: { kind: "sharp-cut", priority: 10 },
  razor: { kind: "sharp-cut", priority: 10 },
  dagger: { kind: "sharp-cut", priority: 10 },
  sword: { kind: "sharp-cut", priority: 10 },
  shred: { kind: "sharp-cut", priority: 10 },
  thorn: { kind: "sharp-cut", priority: 9 },
  needle: { kind: "sharp-cut", priority: 9 },
  spike: { kind: "sharp-cut", priority: 9 },
  wound: { kind: "sharp-cut", priority: 9 },
  gash: { kind: "sharp-cut", priority: 10 },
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
  scorch: { kind: "heat", priority: 9 },
  sear: { kind: "heat", priority: 9 },
  ember: { kind: "heat", priority: 9 },
  inferno: { kind: "heat", priority: 9 },
  wildfire: { kind: "heat", priority: 9 },
  ignite: { kind: "heat", priority: 9 },
  lava: { kind: "heat", priority: 9 },
  magma: { kind: "heat", priority: 9 },
  volcano: { kind: "heat", priority: 9 },
  sizzle: { kind: "heat", priority: 9 },
  simmer: { kind: "heat", priority: 9 },
  char: { kind: "heat", priority: 9 },
  campfire: { kind: "heat", priority: 9 },
  bonfire: { kind: "heat", priority: 9 },
  torch: { kind: "heat", priority: 9 },
  warmth: { kind: "heat", priority: 9 },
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
  glacier: { kind: "freeze", priority: 9 },
  blizzard: { kind: "freeze", priority: 9 },
  arctic: { kind: "freeze", priority: 9 },
  polar: { kind: "freeze", priority: 9 },
  sleet: { kind: "freeze", priority: 9 },
  hail: { kind: "freeze", priority: 9 },
  icicle: { kind: "freeze", priority: 9 },
  shudder: { kind: "freeze", priority: 9 },
  tremble: { kind: "freeze", priority: 9 },
  frostbite: { kind: "freeze", priority: 9 },
  frigid: { kind: "freeze", priority: 9 },
  subzero: { kind: "freeze", priority: 9 },
  snowfall: { kind: "freeze", priority: 9 },
  snowflake: { kind: "freeze", priority: 9 },
  // Metallic foil (stacks on top of colorWords.ts swatches)
  gold: { kind: "metallic-foil", priority: 9 },
  golden: { kind: "metallic-foil", priority: 9 },
  silver: { kind: "metallic-foil", priority: 9 },
  bronze: { kind: "metallic-foil", priority: 9 },
  copper: { kind: "metallic-foil", priority: 9 },
  chrome: { kind: "metallic-foil", priority: 9 },
  brass: { kind: "metallic-foil", priority: 9 },
  platinum: { kind: "metallic-foil", priority: 9 },
  titanium: { kind: "metallic-foil", priority: 9 },
  foil: { kind: "metallic-foil", priority: 9 },
  gilded: { kind: "metallic-foil", priority: 9 },
  metallic: { kind: "metallic-foil", priority: 9 },
  metal: { kind: "metallic-foil", priority: 9 },
  alloy: { kind: "metallic-foil", priority: 9 },
  coin: { kind: "metallic-foil", priority: 8 },
  crown: { kind: "metallic-foil", priority: 9 },
  bling: { kind: "metallic-foil", priority: 9 },
  // Crystal / faceted glass (keep `mirror` in `echo`)
  diamond: { kind: "crystal-facet", priority: 9 },
  diamonds: { kind: "crystal-facet", priority: 9 },
  crystal: { kind: "crystal-facet", priority: 9 },
  glass: { kind: "crystal-facet", priority: 9 },
  prism: { kind: "crystal-facet", priority: 9 },
  gem: { kind: "crystal-facet", priority: 9 },
  jewel: { kind: "crystal-facet", priority: 9 },
  quartz: { kind: "crystal-facet", priority: 9 },
  emerald: { kind: "crystal-facet", priority: 9 },
  ruby: { kind: "crystal-facet", priority: 9 },
  sapphire: { kind: "crystal-facet", priority: 9 },
  opal: { kind: "crystal-facet", priority: 9 },
  pearl: { kind: "crystal-facet", priority: 9 },
  shard: { kind: "crystal-facet", priority: 9 },
  chandelier: { kind: "crystal-facet", priority: 9 },
  glitter: { kind: "crystal-facet", priority: 9 },
  // Woodblock / linocut
  wood: { kind: "wood-block", priority: 8 },
  wooden: { kind: "wood-block", priority: 8 },
  timber: { kind: "wood-block", priority: 8 },
  bark: { kind: "wood-block", priority: 8 },
  oak: { kind: "wood-block", priority: 8 },
  pine: { kind: "wood-block", priority: 8 },
  forest: { kind: "wood-block", priority: 8 },
  carved: { kind: "wood-block", priority: 8 },
  cedar: { kind: "wood-block", priority: 8 },
  birch: { kind: "wood-block", priority: 8 },
  maple: { kind: "wood-block", priority: 8 },
  redwood: { kind: "wood-block", priority: 8 },
  mahogany: { kind: "wood-block", priority: 8 },
  branch: { kind: "wood-block", priority: 8 },
  trunk: { kind: "wood-block", priority: 8 },
  lumber: { kind: "wood-block", priority: 8 },
  cabin: { kind: "wood-block", priority: 8 },
  root: { kind: "wood-block", priority: 8 },
  // Chalk / pastel dust (inherits colorWords.ts swatch on `chalk`)
  chalk: { kind: "chalk-dust", priority: 8 },
  dust: { kind: "chalk-dust", priority: 8 },
  dusty: { kind: "chalk-dust", priority: 8 },
  sand: { kind: "chalk-dust", priority: 8 },
  ash: { kind: "chalk-dust", priority: 8 },
  ashes: { kind: "chalk-dust", priority: 8 },
  powdery: { kind: "chalk-dust", priority: 8 },
  crumble: { kind: "chalk-dust", priority: 8 },
  soil: { kind: "chalk-dust", priority: 8 },
  dirt: { kind: "chalk-dust", priority: 8 },
  powder: { kind: "chalk-dust", priority: 8 },
  soot: { kind: "chalk-dust", priority: 8 },
  cinder: { kind: "chalk-dust", priority: 8 },
  gravel: { kind: "chalk-dust", priority: 8 },
  pebble: { kind: "chalk-dust", priority: 8 },
  clay: { kind: "chalk-dust", priority: 8 },
  plaster: { kind: "chalk-dust", priority: 8 },
  pollen: { kind: "chalk-dust", priority: 8 },
  // Fluorescent neon risograph overprint (`neon` moved out of `electric`)
  neon: { kind: "neon-risograph", priority: 9 },
  laser: { kind: "neon-risograph", priority: 9 },
  fluorescent: { kind: "neon-risograph", priority: 9 },
  acid: { kind: "neon-risograph", priority: 9 },
  radioactive: { kind: "neon-risograph", priority: 9 },
  strobe: { kind: "neon-risograph", priority: 9 },
  ultraviolet: { kind: "neon-risograph", priority: 9 },
  rave: { kind: "neon-risograph", priority: 9 },
  toxic: { kind: "neon-risograph", priority: 9 },
  plasma: { kind: "neon-risograph", priority: 9 },
  cyber: { kind: "neon-risograph", priority: 9 },
  synth: { kind: "neon-risograph", priority: 9 },
  // Hand-stitched running stitch
  thread: { kind: "fabric-stitch", priority: 8 },
  stitch: { kind: "fabric-stitch", priority: 8 },
  stitched: { kind: "fabric-stitch", priority: 8 },
  sew: { kind: "fabric-stitch", priority: 8 },
  sewn: { kind: "fabric-stitch", priority: 8 },
  patch: { kind: "fabric-stitch", priority: 8 },
  quilt: { kind: "fabric-stitch", priority: 8 },
  velvet: { kind: "fabric-stitch", priority: 8 },
  silk: { kind: "fabric-stitch", priority: 8 },
  denim: { kind: "fabric-stitch", priority: 8 },
  lace: { kind: "fabric-stitch", priority: 8 },
  satin: { kind: "fabric-stitch", priority: 8 },
  linen: { kind: "fabric-stitch", priority: 8 },
  cotton: { kind: "fabric-stitch", priority: 8 },
  wool: { kind: "fabric-stitch", priority: 8 },
  flannel: { kind: "fabric-stitch", priority: 8 },
  canvas: { kind: "fabric-stitch", priority: 8 },
  ribbon: { kind: "fabric-stitch", priority: 8 },
  seam: { kind: "fabric-stitch", priority: 8 },
  knit: { kind: "fabric-stitch", priority: 8 },
  weave: { kind: "fabric-stitch", priority: 8 },
  woven: { kind: "fabric-stitch", priority: 8 },
  embroider: { kind: "fabric-stitch", priority: 8 },
  threadbare: { kind: "fabric-stitch", priority: 8 },
  // Elastic squash-and-stretch hop
  bounce: { kind: "elastic-bounce", priority: 9 },
  bouncing: { kind: "elastic-bounce", priority: 9 },
  jump: { kind: "elastic-bounce", priority: 9 },
  spring: { kind: "elastic-bounce", priority: 9 },
  boing: { kind: "elastic-bounce", priority: 9 },
  hop: { kind: "elastic-bounce", priority: 9 },
  ricochet: { kind: "elastic-bounce", priority: 9 },
  rebound: { kind: "elastic-bounce", priority: 9 },
  leap: { kind: "elastic-bounce", priority: 9 },
  pounce: { kind: "elastic-bounce", priority: 9 },
  vault: { kind: "elastic-bounce", priority: 9 },
  trampoline: { kind: "elastic-bounce", priority: 9 },
  rubber: { kind: "elastic-bounce", priority: 9 },
  elastic: { kind: "elastic-bounce", priority: 9 },
  bungee: { kind: "elastic-bounce", priority: 9 },
  skip: { kind: "elastic-bounce", priority: 8 },
  catapult: { kind: "elastic-bounce", priority: 9 },
  // Camera-register quake jitter
  shake: { kind: "quake-rumble", priority: 9 },
  shaking: { kind: "quake-rumble", priority: 9 },
  quake: { kind: "quake-rumble", priority: 9 },
  earthquake: { kind: "quake-rumble", priority: 9 },
  rumble: { kind: "quake-rumble", priority: 9 },
  crash: { kind: "quake-rumble", priority: 9 },
  boom: { kind: "quake-rumble", priority: 9 },
  bang: { kind: "quake-rumble", priority: 9 },
  slam: { kind: "quake-rumble", priority: 9 },
  thunder: { kind: "quake-rumble", priority: 9 },
  tremor: { kind: "quake-rumble", priority: 9 },
  shockwave: { kind: "quake-rumble", priority: 9 },
  collide: { kind: "quake-rumble", priority: 9 },
  collision: { kind: "quake-rumble", priority: 9 },
  vibrate: { kind: "quake-rumble", priority: 9 },
  vibration: { kind: "quake-rumble", priority: 9 },
  stampede: { kind: "quake-rumble", priority: 9 },
  avalanche: { kind: "quake-rumble", priority: 9 },
  detonate: { kind: "quake-rumble", priority: 9 },
  explode: { kind: "quake-rumble", priority: 9 },
  explosion: { kind: "quake-rumble", priority: 9 },
  // VHS rewind scrub & tracking tear
  rewind: { kind: "rewind-tape", priority: 10 },
  back: { kind: "rewind-tape", priority: 10 },
  backwards: { kind: "rewind-tape", priority: 10 },
  reverse: { kind: "rewind-tape", priority: 10 },
  undo: { kind: "rewind-tape", priority: 10 },
  flashback: { kind: "rewind-tape", priority: 10 },
  yesterday: { kind: "rewind-tape", priority: 10 },
  cassette: { kind: "rewind-tape", priority: 10 },
  vinyl: { kind: "rewind-tape", priority: 10 },
  tape: { kind: "rewind-tape", priority: 10 },
  vhs: { kind: "rewind-tape", priority: 10 },
  nostalgia: { kind: "rewind-tape", priority: 9 },
  reminisce: { kind: "rewind-tape", priority: 9 },
  retreat: { kind: "rewind-tape", priority: 9 },
  // Aggressive marker strike-through redaction
  secret: { kind: "redact-stamp", priority: 9 },
  hidden: { kind: "redact-stamp", priority: 9 },
  lie: { kind: "redact-stamp", priority: 9 },
  lies: { kind: "redact-stamp", priority: 9 },
  liar: { kind: "redact-stamp", priority: 9 },
  censored: { kind: "redact-stamp", priority: 9 },
  erase: { kind: "redact-stamp", priority: 9 },
  erased: { kind: "redact-stamp", priority: 9 },
  delete: { kind: "redact-stamp", priority: 9 },
  cross: { kind: "redact-stamp", priority: 9 },
  censor: { kind: "redact-stamp", priority: 9 },
  redact: { kind: "redact-stamp", priority: 9 },
  redacted: { kind: "redact-stamp", priority: 9 },
  deceive: { kind: "redact-stamp", priority: 9 },
  deceit: { kind: "redact-stamp", priority: 9 },
  betray: { kind: "redact-stamp", priority: 9 },
  shroud: { kind: "redact-stamp", priority: 9 },
  mask: { kind: "redact-stamp", priority: 9 },
  conceal: { kind: "redact-stamp", priority: 9 },
  blank: { kind: "redact-stamp", priority: 9 },
  forbid: { kind: "redact-stamp", priority: 9 },
  forbidden: { kind: "redact-stamp", priority: 9 },
  ban: { kind: "redact-stamp", priority: 9 },
  // Baseline bloom / grow with drifting pollen petals (keep `rise` / `float` out)
  grow: { kind: "bloom-grow", priority: 8 },
  growing: { kind: "bloom-grow", priority: 8 },
  bloom: { kind: "bloom-grow", priority: 8 },
  flower: { kind: "bloom-grow", priority: 8 },
  blossom: { kind: "bloom-grow", priority: 8 },
  expand: { kind: "bloom-grow", priority: 8 },
  swell: { kind: "bloom-grow", priority: 8 },
  sprout: { kind: "bloom-grow", priority: 8 },
  bud: { kind: "bloom-grow", priority: 8 },
  petal: { kind: "bloom-grow", priority: 8 },
  garden: { kind: "bloom-grow", priority: 8 },
  vine: { kind: "bloom-grow", priority: 8 },
  flourish: { kind: "bloom-grow", priority: 8 },
  thrive: { kind: "bloom-grow", priority: 8 },
  unfurl: { kind: "bloom-grow", priority: 8 },
  meadow: { kind: "bloom-grow", priority: 8 },
  daisy: { kind: "bloom-grow", priority: 8 },
  lily: { kind: "bloom-grow", priority: 8 },
  // Frantic looping graphite pencil scribble
  mess: { kind: "tangle-scribble", priority: 9 },
  messy: { kind: "tangle-scribble", priority: 9 },
  chaos: { kind: "tangle-scribble", priority: 9 },
  chaotic: { kind: "tangle-scribble", priority: 9 },
  crazy: { kind: "tangle-scribble", priority: 9 },
  mad: { kind: "tangle-scribble", priority: 9 },
  lost: { kind: "tangle-scribble", priority: 9 },
  tangled: { kind: "tangle-scribble", priority: 9 },
  confused: { kind: "tangle-scribble", priority: 9 },
  doodle: { kind: "tangle-scribble", priority: 9 },
  scribble: { kind: "tangle-scribble", priority: 9 },
  scrawl: { kind: "tangle-scribble", priority: 9 },
  scratch: { kind: "tangle-scribble", priority: 9 },
  jagged: { kind: "tangle-scribble", priority: 9 },
  scramble: { kind: "tangle-scribble", priority: 9 },
  knot: { kind: "tangle-scribble", priority: 9 },
  frantic: { kind: "tangle-scribble", priority: 9 },
  manic: { kind: "tangle-scribble", priority: 9 },
  psycho: { kind: "tangle-scribble", priority: 9 },
  haywire: { kind: "tangle-scribble", priority: 9 },
  // Gentle per-letter sine-wave bob (`ocean` moved out of `wet-drip`; keep `drunk` in `spin-dizzy`)
  wave: { kind: "liquid-wave", priority: 8 },
  waves: { kind: "liquid-wave", priority: 8 },
  ocean: { kind: "liquid-wave", priority: 8 },
  tide: { kind: "liquid-wave", priority: 8 },
  surf: { kind: "liquid-wave", priority: 8 },
  ripple: { kind: "liquid-wave", priority: 8 },
  sway: { kind: "liquid-wave", priority: 8 },
  ebb: { kind: "liquid-wave", priority: 8 },
  flow: { kind: "liquid-wave", priority: 8 },
  tsunami: { kind: "liquid-wave", priority: 8 },
  crest: { kind: "liquid-wave", priority: 8 },
  shore: { kind: "liquid-wave", priority: 8 },
  lagoon: { kind: "liquid-wave", priority: 8 },
  sea: { kind: "liquid-wave", priority: 8 },
  undulate: { kind: "liquid-wave", priority: 8 },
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
      age: -i * 0.14, // slight stagger so vapor rises naturally
      life: 1.25 + Math.random() * 0.45,
      peakAlpha: 0.15 + Math.random() * 0.06,
    });
  }
  return wisps;
}

export function stepOnThrees(t: number): number {
  return Math.floor(Math.max(0, t) * 8) / 8;
}

/**
 * Generates a deterministic jagged deckled paper-tear polyline spanning `[xStart, xEnd]`
 * around `yCenter`, matching the fibrous cutout aesthetic of the torn-paper NSFW tape.
 */
export function buildDeckledTearPoints(
  xStart: number,
  xEnd: number,
  yCenter: number,
  tiltDy: number,
  seed: number
): [number, number][] {
  let s = seed >>> 0;
  const rand = (): number => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  const segs = Math.max(8, Math.min(18, Math.round((xEnd - xStart) / 14)));
  const pts: [number, number][] = [];
  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs;
    const x = xStart + (xEnd - xStart) * t;
    const baseY = yCenter + (t - 0.5) * tiltDy;
    const jag = i === 0 || i === segs ? (rand() - 0.5) * 2.5 : (rand() - 0.5) * 8.5;
    pts.push([x, baseY + jag]);
  }
  return pts;
}

function spawnIceFlecks(centerX: number, centerY: number, wordW: number, fontSize: number): IceFleck[] {
  const halfW = Math.max(16, wordW * 0.46);
  const halfH = Math.max(10, fontSize * 0.28);
  const count = 4;
  const flecks: IceFleck[] = [];
  for (let i = 0; i < count; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const vert = i < 2 ? -1 : 1;
    flecks.push({
      x: centerX + side * (halfW * (0.72 + (i % 3) * 0.14)),
      y: centerY + vert * (halfH * (0.65 + ((i + 1) % 2) * 0.28)),
      size: Math.max(4.5, Math.min(9.5, fontSize * (0.07 + (i % 2) * 0.028))),
      phase: i * 1.4,
      age: -i * 0.08,
      life: 1.8,
    });
  }
  return flecks;
}

function spawnSparkTicks(centerX: number, centerY: number, wordW: number, fontSize: number): SparkTick[] {
  const hw = Math.max(18, wordW * 0.50);
  const hh = Math.max(10, fontSize * 0.28);
  return [
    { x: centerX - hw, y: centerY - hh, angle: -2.42, len: 11 + Math.random() * 6, kink: 3.4 + Math.random() * 1.4, age: 0, life: 0.375 },
    { x: centerX + hw, y: centerY - hh * 0.85, angle: -0.68, len: 12 + Math.random() * 5, kink: -(3.2 + Math.random() * 1.6), age: 0, life: 0.375 },
    { x: centerX + hw * 0.88, y: centerY + hh, angle: 0.58, len: 11 + Math.random() * 5, kink: 3.2 + Math.random() * 1.4, age: -0.125, life: 0.375 },
  ];
}

function spawnWarmGlints(centerX: number, centerY: number, wordW: number, fontSize: number): WarmGlint[] {
  const hw = Math.max(18, wordW * 0.48);
  const hh = Math.max(10, fontSize * 0.32);
  const baseSize = Math.max(4.5, Math.min(8.5, fontSize * 0.085));
  return [
    { x: centerX - hw * 0.94, y: centerY - hh * 0.95, size: baseSize * 1.02, rot: -0.14, age: 0, life: 1.8 },
    { x: centerX + hw * 0.98, y: centerY - hh * 0.72, size: baseSize * 0.82, rot: 0.22, age: -0.125, life: 1.8 },
    { x: centerX + hw * 0.76, y: centerY + hh * 0.92, size: baseSize * 0.68, rot: -0.28, age: -0.25, life: 1.8 },
  ];
}

function spawnCrystalGlints(centerX: number, centerY: number, wordW: number, fontSize: number): WarmGlint[] {
  const hw = Math.max(18, wordW * 0.49);
  const hh = Math.max(10, fontSize * 0.34);
  const baseSize = Math.max(4.8, Math.min(9.0, fontSize * 0.092));
  return [
    { x: centerX - hw * 0.92, y: centerY - hh * 0.88, size: baseSize * 1.04, rot: 0.08, age: 0, life: 1.8, style: "crystal" },
    { x: centerX + hw * 0.96, y: centerY - hh * 0.76, size: baseSize * 0.86, rot: -0.18, age: -0.125, life: 1.8, style: "crystal" },
    { x: centerX + hw * 0.68, y: centerY + hh * 0.90, size: baseSize * 0.70, rot: 0.24, age: -0.25, life: 1.8, style: "crystal" },
  ];
}

function spawnDustSpecks(centerX: number, centerY: number, wordW: number, fontSize: number): DustSpeck[] {
  const count = 9;
  const baseY = centerY + fontSize * 0.30;
  const halfW = Math.max(14, wordW * 0.44);
  const specks: DustSpeck[] = [];
  for (let i = 0; i < count; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const spread = ((i / (count - 1)) - 0.5) * 2;
    specks.push({
      x: centerX + spread * halfW,
      y: baseY + (Math.random() - 0.5) * 4,
      vx: side * (24 + Math.random() * 40),
      vy: -(8 + Math.random() * 14),
      size: 1.2 + Math.random() * 1.3,
      age: -0.125, // puff on the landing step (frame 1)
      life: 0.50,
    });
  }
  return specks;
}

function spawnChalkDust(centerX: number, centerY: number, wordW: number, fontSize: number): DustSpeck[] {
  const count = 10;
  const halfW = Math.max(14, wordW * 0.46);
  const specks: DustSpeck[] = [];
  for (let i = 0; i < count; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const spread = ((i / (count - 1)) - 0.5) * 2;
    specks.push({
      x: centerX + spread * halfW + (Math.random() - 0.5) * 5,
      y: centerY + fontSize * (0.18 + Math.random() * 0.14),
      vx: side * (3 + Math.random() * 8),
      vy: 10 + Math.random() * 14,
      size: 1.1 + Math.random() * 1.2,
      age: -Math.random() * 0.375,
      life: 1.25,
      grav: 14,
    });
  }
  return specks;
}

function spawnQuakeDust(centerX: number, centerY: number, wordW: number, fontSize: number): DustSpeck[] {
  const count = 8;
  const baseY = centerY + fontSize * 0.30;
  const halfW = Math.max(14, wordW * 0.45);
  const specks: DustSpeck[] = [];
  for (let i = 0; i < count; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const spread = ((i / (count - 1)) - 0.5) * 2;
    specks.push({
      x: centerX + spread * halfW,
      y: baseY + (Math.random() - 0.5) * 3,
      vx: side * (22 + Math.random() * 34),
      vy: -(10 + Math.random() * 16),
      size: 1.2 + Math.random() * 1.3,
      age: 0,
      life: 0.50,
      grav: 75,
    });
  }
  return specks;
}

function spawnBloomFlecks(centerX: number, centerY: number, wordW: number, fontSize: number): DustSpeck[] {
  const count = 4;
  const topY = centerY - fontSize * 0.34;
  const halfW = Math.max(14, wordW * 0.40);
  const specks: DustSpeck[] = [];
  for (let i = 0; i < count; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const spread = ((i / (count - 1)) - 0.5) * 2;
    specks.push({
      x: centerX + spread * halfW,
      y: topY + (Math.random() - 0.5) * 5,
      vx: side * (8 + Math.random() * 14),
      vy: -(16 + Math.random() * 14),
      size: 2.4 + Math.random() * 1.4,
      age: -Math.random() * 0.25,
      life: 1.35,
      grav: -8,
      petal: true,
      accent: i % 2 === 0,
    });
  }
  return specks;
}

function spawnCloudProps(centerX: number, centerY: number, wordW: number, wordH: number): CloudProp[] {
  const shapes: CloudProp["shape"][] = ["card", "star", "swirl", "blot", "card", "star"];
  const sizeBase = Math.max(4.5, Math.min(9.0, wordH * 0.14));
  const props: CloudProp[] = [];
  for (let i = 0; i < shapes.length; i += 1) {
    const ang = (i / shapes.length) * Math.PI * 2 + (Math.random() - 0.5) * 0.45 - 0.3;
    const speedX = 42 + Math.random() * 44;
    const speedY = 34 + Math.random() * 34;
    const dir = i % 2 === 0 ? 1 : -1;
    props.push({
      x: centerX + Math.cos(ang) * Math.min(18, wordW * 0.18),
      y: centerY + Math.sin(ang) * Math.min(10, wordH * 0.16),
      vx: Math.cos(ang) * speedX,
      vy: Math.sin(ang) * speedY - 26,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: dir * (2.2 + Math.random() * 2.3),
      size: sizeBase * (0.85 + Math.random() * 0.35),
      shape: shapes[i],
      tintIdx: (i % 3) as 0 | 1 | 2,
      age: -Math.random() * 0.25,
      life: 1.15,
    });
  }
  return props;
}

function spawnInkRunners(centerX: number, centerY: number, wordW: number, fontSize: number): InkRunner[] {
  const count = wordW > 120 ? 3 : 2;
  const topY = centerY + fontSize * 0.22;
  const spread = Math.max(20, wordW * 0.58);
  const runners: InkRunner[] = [];
  for (let i = 0; i < count; i++) {
    const frac = i / (count - 1);
    runners.push({
      x: centerX + (frac - 0.5) * spread + (Math.random() - 0.5) * 6,
      topY,
      maxLen: Math.max(14, Math.min(26, fontSize * (0.20 + Math.random() * 0.14))),
      width: Math.max(4.0, Math.min(6.2, fontSize * 0.056)),
      age: -i * 0.125,
      dur: 0.875 + Math.random() * 0.25,
    });
  }
  return runners;
}

function cleanToken(raw: string): string {
  return normalizeLyricToken(raw);
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function spawnCrumbs(seamX: number, seamY: number): CrumbParticle[] {
  const count = 3;
  const crumbs: CrumbParticle[] = [];
  for (let i = 0; i < count; i++) {
    const dir = i % 2 === 0 ? -1 : 1;
    const size = 5.5 + Math.random() * 5.0;
    // Irregular jagged torn cardstock scrap (5-6 vertices)
    const nVerts = i % 2 === 0 ? 5 : 6;
    const verts: [number, number][] = [];
    for (let v = 0; v < nVerts; v++) {
      const a = (v / nVerts) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const r = size * (0.52 + Math.random() * 0.65);
      verts.push([Math.cos(a) * r, Math.sin(a) * r * 0.72]);
    }
    crumbs.push({
      originX: seamX + (i - 1) * 14 + (Math.random() - 0.5) * 6,
      originY: seamY + (Math.random() - 0.5) * 12,
      vx: dir * (22 + Math.random() * 26),
      vy: -36 - Math.random() * 28,
      rotSpeed: dir * (2.6 + Math.random() * 3.4),
      age: 0,
      life: 1.15 + Math.random() * 0.35,
      size,
      texOffsetX: Math.random() * 128,
      texOffsetY: Math.random() * 128,
      verts,
    });
  }
  return crumbs;
}

const EFFECT_PRIORITY: Record<WordEffectKind, number> = {
  "snap-split": 10,
  "spin-dizzy": 10,
  "sharp-cut": 10,
  "rewind-tape": 10,
  heartbeat: 9,
  heavy: 9,
  electric: 9,
  "wet-drip": 9,
  heat: 9,
  freeze: 9,
  "metallic-foil": 9,
  "crystal-facet": 9,
  "neon-risograph": 9,
  "elastic-bounce": 9,
  "quake-rumble": 9,
  "redact-stamp": 9,
  "tangle-scribble": 9,
  "fade-ghost": 8,
  echo: 8,
  "spacing-expand": 8,
  "spacing-tighten": 8,
  "loud-lift": 8,
  "float-drift": 8,
  "wood-block": 8,
  "chalk-dust": 8,
  "fabric-stitch": 8,
  "bloom-grow": 8,
  "liquid-wave": 8,
  "soft-blur": 7,
  "warm-glow": 7,
  "soft-whisper": 6,
};

/**
 * Picks up to `maxCount` (0..3) distinct word effects per line in `EFFECT_PRIORITY` order
 * (ties broken by earliest reading-order word), enforcing:
 * - No duplicate `WordEffectKind` on the same line.
 * - No overlapping words, with at least 1 word of separation in reading order (RTL-safe).
 */
export function matchLineWordEffects(
  rows: readonly LayoutRowLike[],
  totalChars: number,
  maxCount: number,
  pack?: LanguagePack,
  isRtl = false
): WordEffectState[] {
  const limit = Math.max(0, Math.min(3, Math.round(maxCount)));
  if (limit === 0 || rows.length === 0 || totalChars <= 0) return [];

  interface Candidate {
    rule: EffectRule;
    word: string;
    rowIdx: number;
    wordIdx: number;
    readingIdx: number;
    triggerProgress: number;
    echoDir: EchoDirection;
  }

  const candidates: Candidate[] = [];
  let rowWordBase = 0;

  rows.forEach((row, rIdx) => {
    const rStart = row.charStart / totalChars;
    const rEnd = row.charEnd / totalChars;
    const rSpan = Math.max(1e-4, rEnd - rStart);
    const safeRowW = Math.max(1, row.width);
    const rowLen = row.words.length;

    row.words.forEach((wm, wIdx) => {
      let rule: EffectRule | undefined;
      if (pack && pack.code !== "en") {
        const packKind = lookupPackWordEffect(wm.text, pack);
        if (packKind) {
          rule = { kind: packKind, priority: EFFECT_PRIORITY[packKind] };
        }
      }
      if (!rule) {
        const clean = cleanToken(wm.text);
        if (clean.length >= 3) {
          rule = lookupWordWithStem(wm.text, WORD_RULES);
        }
      }
      if (!rule) return;

      const localFrac = isRtl
        ? 1 - (wm.xOffset + wm.width) / safeRowW
        : wm.xOffset / safeRowW;
      const triggerProgress = Math.max(
        0,
        Math.min(0.95, rStart + rSpan * Math.max(0, Math.min(1, localFrac)))
      );
      let echoDir: EchoDirection = "down";
      if (wIdx === 0) echoDir = isRtl ? "right" : "left";
      else if (wIdx === rowLen - 1) echoDir = isRtl ? "left" : "right";
      else if (rIdx === 0) echoDir = "up";
      else echoDir = "down";

      const localReadingIdx = isRtl ? rowLen - 1 - wIdx : wIdx;
      candidates.push({
        rule,
        word: wm.text.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, "") || wm.text,
        rowIdx: rIdx,
        wordIdx: wIdx,
        readingIdx: rowWordBase + localReadingIdx,
        triggerProgress,
        echoDir,
      });
    });

    rowWordBase += rowLen;
  });

  if (candidates.length === 0) return [];

  candidates.sort(
    (a, b) => b.rule.priority - a.rule.priority || a.readingIdx - b.readingIdx
  );

  const usedKinds = new Set<WordEffectKind>();
  const picked: Candidate[] = [];

  for (const cand of candidates) {
    if (picked.length >= limit) break;
    if (usedKinds.has(cand.rule.kind)) continue;
    if (picked.some((p) => Math.abs(cand.readingIdx - p.readingIdx) < 2)) continue;
    usedKinds.add(cand.rule.kind);
    picked.push(cand);
  }

  return picked.map((chosen) => ({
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
    warmGlints: [],
    dustSpecks: [],
    cloudProps: [],
  }));
}

/**
 * Picks at most ONE word effect per line (highest priority, ties broken by earliest word).
 * Preserves existing English `WORD_RULES` verbatim and augments matching with the active
 * `LanguagePack`'s native trigger words (and RTL reading-order trigger progress).
 */
export function matchLineWordEffect(
  rows: readonly LayoutRowLike[],
  totalChars: number,
  pack?: LanguagePack,
  isRtl = false
): WordEffectState | null {
  return matchLineWordEffects(rows, totalChars, 1, pack, isRtl)[0] ?? null;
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
      fx.tempBlend = 0.28;
      fx.heatLiftPx = 0;
      fx.smokeWisps = spawnSmokeWisps(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "freeze") {
      fx.iceFlecks = spawnIceFlecks(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "electric") {
      fx.sparkTicks = spawnSparkTicks(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "warm-glow") {
      fx.warmGlints = spawnWarmGlints(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "crystal-facet") {
      fx.warmGlints = spawnCrystalGlints(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "chalk-dust") {
      fx.dustSpecks = spawnChalkDust(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "quake-rumble") {
      fx.dustSpecks = spawnQuakeDust(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "bloom-grow") {
      fx.dustSpecks = spawnBloomFlecks(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "tangle-scribble") {
      fx.cloudProps = spawnCloudProps(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "wet-drip") {
      fx.inkRunners = spawnInkRunners(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "heavy") {
      fx.heavyDropPx = 4.6;
      fx.heavyDropVel = 0;
      fx.heavyTiltRad = 0.015;
      fx.tempBlend = 0.55;
      fx.dustSpecks = spawnDustSpecks(seamX, seamY, wordWidth, fontSize);
    } else if (fx.kind === "spin-dizzy") {
      fx.spinAngleRad = 0;
      fx.spinSpeed = 1.0;
    }
  }

  fx.elapsedSec += dt;
  const t = fx.elapsedSec;

  switch (fx.kind) {
    case "spacing-expand": {
      const tQ = stepOnThrees(t);
      const e = easeOutCubic(Math.min(1, tQ / 0.375));
      fx.scaleX = 1.0 + 0.22 * e;
      fx.scaleY = 1.0 - 0.05 * e;
      fx.spacingOffsetPx = 0;
      fx.spacingVel = 0;
      break;
    }
    case "spacing-tighten": {
      const tQ = stepOnThrees(t);
      const e = easeOutCubic(Math.min(1, tQ / 0.375));
      fx.scaleX = 1.0 - 0.16 * e;
      fx.scaleY = 1.0 + 0.06 * e;
      fx.spacingOffsetPx = 0;
      fx.spacingVel = 0;
      break;
    }
    case "fade-ghost": {
      const tQ = stepOnThrees(t);
      const e = easeOutCubic(tQ / 0.85);
      fx.tempBlend = e;
      fx.wordAlpha = 1.0 - e * 0.72; // fallback settles at 0.28
      fx.blurPx = 0;
      break;
    }
    case "echo": {
      const tQ = stepOnThrees(t);
      const e = easeOutCubic(Math.min(1, tQ / 0.5));
      fx.echoOffsetPx = e * 10.5;
      fx.echoAlpha = e;
      break;
    }
    case "snap-split": {
      // Strictly stepped "on 3s" damped cardstock rip recoil (0 -> 5.8px -> 2.8px)
      const tQ = stepOnThrees(t);
      const snap = easeOutCubic(Math.min(1, tQ / 0.25));
      const settle = tQ <= 0.25 ? 0 : easeOutCubic(Math.min(1, (tQ - 0.25) / 0.35));
      fx.splitOffsetPx = 5.8 * snap + (2.8 - 5.8) * settle;
      fx.splitAngleRad = 0.068 * snap + (0.028 - 0.068) * settle;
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
      const tQ = stepOnThrees(t);
      const e = easeOutCubic(Math.min(1, tQ / 0.375));
      fx.wordAlpha = 1.0 - e * 0.36; // settles at 0.64
      fx.scaleX = 1.0 - e * 0.08;
      fx.scaleY = 1.0 - e * 0.08;
      fx.tempBlend = e;
      break;
    }
    case "loud-lift": {
      const tQ = stepOnThrees(t);
      const stepIdx = Math.floor(tQ * 8);
      const lifts = [0.052, 0.032, 0.014, 0.004, 0];
      const bleeds = [1.0, 0.72, 0.42, 0.24, 0.16];
      const idx = Math.min(4, Math.max(0, stepIdx));
      fx.verseLift = lifts[idx];
      fx.verseLiftVel = 0;
      fx.tempBlend = bleeds[idx];
      break;
    }
    case "heartbeat": {
      // Double rubber-stamp lub-dub stepped strictly "on 3s"
      const tQ = stepOnThrees(t);
      const stepIdx = Math.floor(tQ * 8);
      if (stepIdx === 0) {
        fx.heartScale = 1.06;
        fx.tempBlend = 1.0;
      } else if (stepIdx === 1) {
        fx.heartScale = 1.015;
        fx.tempBlend = 0.25;
      } else if (stepIdx === 2) {
        fx.heartScale = 1.045;
        fx.tempBlend = 0.85;
      } else if (stepIdx === 3) {
        fx.heartScale = 1.01;
        fx.tempBlend = 0.20;
      } else {
        fx.heartScale = 1.0;
        fx.tempBlend = 0.0;
      }
      break;
    }
    case "soft-blur": {
      const tQ = stepOnThrees(t);
      const e = easeOutCubic(Math.min(1, tQ / 0.5));
      fx.tempBlend = e;
      fx.blurPx = e * 2.8;
      break;
    }
    case "warm-glow": {
      const tQ = stepOnThrees(t);
      fx.glowAlpha = easeOutCubic(Math.min(1, tQ / 0.5));
      for (const g of fx.warmGlints) {
        g.age += dt;
      }
      break;
    }
    case "heat": {
      fx.tempBlend = Math.max(0, Math.min(1, 0.28 + 0.72 * (t / 1.65)));
      fx.heatLiftPx = 0;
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
      const tQ = stepOnThrees(t);
      fx.tempBlend = easeOutCubic(tQ / 0.45);
      if (tQ < 0.25) {
        const stepIdx = Math.floor(tQ * 8);
        const sign = stepIdx % 2 === 0 ? 1 : -1;
        const decay = 1 - tQ / 0.25;
        fx.freezeJitterX = sign * 2.2 * decay;
        fx.freezeJitterY = -sign * 0.9 * decay;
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
      const tQ = stepOnThrees(t);
      const stepIdx = Math.floor(tQ * 8);
      if (stepIdx <= 0) {
        fx.heavyDropPx = 4.6;
        fx.heavyTiltRad = 0.015;
        fx.tempBlend = 0.55;
      } else if (stepIdx === 1) {
        fx.heavyDropPx = 7.4;
        fx.heavyTiltRad = 0.030;
        fx.tempBlend = 1.0;
      } else if (stepIdx === 2) {
        fx.heavyDropPx = 6.2;
        fx.heavyTiltRad = 0.024;
        fx.tempBlend = 0.55;
      } else {
        fx.heavyDropPx = 6.2;
        fx.heavyTiltRad = 0.024;
        fx.tempBlend = 0.18;
      }
      fx.heavyDropVel = 0;
      if (fx.dustSpecks.length > 0) {
        const alive: DustSpeck[] = [];
        for (const d of fx.dustSpecks) {
          d.age += dt;
          if (d.age < d.life) alive.push(d);
        }
        fx.dustSpecks = alive;
      }
      break;
    }
    case "electric": {
      const tQ = stepOnThrees(t);
      const stepIdx = Math.floor(tQ * 8);
      if (stepIdx < 3) {
        const jumps: [number, number][] = [
          [2.2, -0.8],
          [-1.8, 0.9],
          [0.9, -0.4],
        ];
        fx.electricJitterX = jumps[stepIdx][0];
        fx.electricJitterY = jumps[stepIdx][1];
        fx.tempBlend = (3 - stepIdx) / 3;
      } else {
        fx.electricJitterX = 0;
        fx.electricJitterY = 0;
        fx.tempBlend = 0;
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
      const tQ = stepOnThrees(t);
      fx.tempBlend = easeOutCubic(tQ / 0.55);
      for (const r of fx.inkRunners) {
        r.age += dt;
      }
      break;
    }
    case "float-drift": {
      const tQ = stepOnThrees(t);
      const e = easeOutCubic(Math.min(1, tQ / 0.5));
      fx.floatLiftPx = -6.0 * e + Math.sin(tQ * 2.6) * 2.4 * e;
      fx.floatSpacingPx = 2.6 * e;
      break;
    }
    case "spin-dizzy": {
      const tQ = stepOnThrees(t);
      const dur = 1.25;
      if (tQ >= dur) {
        fx.spinAngleRad = Math.PI;
        fx.spinSpeed = 0;
      } else {
        const u = tQ / dur;
        const eased = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) * 0.5;
        fx.spinAngleRad = Math.PI * eased;
        fx.spinSpeed = Math.pow(Math.sin(Math.PI * u), 1.4);
      }
      break;
    }
    case "sharp-cut": {
      const tQ = stepOnThrees(t);
      const e = easeOutCubic(tQ / 0.25);
      fx.cutShiftPx = 3.8 * e;
      fx.cutFlashAlpha = tQ < 0.25 ? 0.85 * (1 - tQ / 0.25) : 0.0;
      break;
    }
    case "metallic-foil":
    case "wood-block": {
      const tQ = stepOnThrees(t);
      fx.tempBlend = easeOutCubic(Math.min(1, tQ / 0.375));
      break;
    }
    case "crystal-facet": {
      const tQ = stepOnThrees(t);
      fx.tempBlend = easeOutCubic(Math.min(1, tQ / 0.375));
      for (const g of fx.warmGlints) {
        g.age += dt;
      }
      break;
    }
    case "chalk-dust": {
      const tQ = stepOnThrees(t);
      fx.tempBlend = easeOutCubic(Math.min(1, tQ / 0.375));
      if (fx.dustSpecks.length > 0) {
        const alive: DustSpeck[] = [];
        for (const d of fx.dustSpecks) {
          d.age += dt;
          if (d.age < d.life) alive.push(d);
        }
        fx.dustSpecks = alive;
      }
      break;
    }
    case "neon-risograph": {
      const tQ = stepOnThrees(t);
      fx.tempBlend = easeOutCubic(Math.min(1, tQ / 0.375));
      break;
    }
    case "fabric-stitch": {
      const tQ = stepOnThrees(t);
      fx.tempBlend = Math.min(1, tQ / 0.75);
      break;
    }
    case "elastic-bounce": {
      const tQ = stepOnThrees(t);
      const stepIdx = Math.floor(tQ * 8);
      const frames: [number, number, number][] = [
        [1.12, 0.88, 2.4],   // 0: anticipation squash
        [0.90, 1.14, -9.5],  // 1: launch stretch
        [0.96, 1.05, -12.0], // 2: apex
        [1.09, 0.91, 1.8],   // 3: landing squash
        [0.97, 1.04, -3.8],  // 4: mini rebound
        [1.02, 0.98, 0.5],   // 5: settle
      ];
      if (stepIdx < frames.length) {
        const [sx, sy, lift] = frames[Math.max(0, stepIdx)];
        fx.scaleX = sx;
        fx.scaleY = sy;
        fx.floatLiftPx = lift;
      } else {
        fx.scaleX = 1.0;
        fx.scaleY = 1.0;
        fx.floatLiftPx = 0;
      }
      break;
    }
    case "quake-rumble": {
      const tQ = stepOnThrees(t);
      const stepIdx = Math.floor(tQ * 8);
      const jitter: [number, number][] = [
        [-3.8, 2.4],
        [3.4, -2.6],
        [-2.5, -1.8],
        [1.8, 1.5],
        [-0.9, -0.7],
      ];
      if (stepIdx < jitter.length) {
        const [jx, jy] = jitter[Math.max(0, stepIdx)];
        fx.electricJitterX = jx;
        fx.electricJitterY = jy;
        fx.tempBlend = (5 - stepIdx) / 5;
      } else {
        fx.electricJitterX = 0;
        fx.electricJitterY = 0;
        fx.tempBlend = 0;
      }
      if (fx.dustSpecks.length > 0) {
        const alive: DustSpeck[] = [];
        for (const d of fx.dustSpecks) {
          d.age += dt;
          if (d.age < d.life) alive.push(d);
        }
        fx.dustSpecks = alive;
      }
      break;
    }
    case "rewind-tape": {
      const tQ = stepOnThrees(t);
      const stepIdx = Math.floor(tQ * 8);
      const scrub = [1.0, 0.85, 0.50, 0.22];
      fx.tempBlend = stepIdx < scrub.length ? scrub[Math.max(0, stepIdx)] : 0;
      break;
    }
    case "redact-stamp": {
      const tQ = stepOnThrees(t);
      fx.tempBlend = Math.min(1, tQ / 0.375);
      break;
    }
    case "bloom-grow": {
      const tQ = stepOnThrees(t);
      const e = easeOutCubic(Math.min(1, tQ / 0.5));
      fx.scaleX = 1.0 + 0.08 * e;
      fx.scaleY = 1.0 + 0.14 * e;
      fx.tempBlend = e;
      if (fx.dustSpecks.length > 0) {
        const alive: DustSpeck[] = [];
        for (const d of fx.dustSpecks) {
          d.age += dt;
          if (d.age < d.life) alive.push(d);
        }
        fx.dustSpecks = alive;
      }
      break;
    }
    case "tangle-scribble": {
      const tQ = stepOnThrees(t);
      fx.tempBlend = easeOutCubic(Math.min(1, tQ / 0.375));
      if (fx.cloudProps.length > 0) {
        const alive: CloudProp[] = [];
        for (const p of fx.cloudProps) {
          p.age += dt;
          if (p.age < p.life) alive.push(p);
        }
        fx.cloudProps = alive;
      }
      break;
    }
    case "liquid-wave": {
      const tQ = stepOnThrees(t);
      fx.tempBlend = easeOutCubic(Math.min(1, tQ / 0.375));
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
  fgHex: string,
  ac1Hex?: string,
  ac2Hex?: string
): void {
  if (!fx) return;
  const hasCrumbs = fx.crumbs.length > 0;
  const hasSmoke = fx.smokeWisps.length > 0;
  const hasFlecks = fx.iceFlecks.length > 0;
  const hasSparks = fx.sparkTicks.length > 0;
  const hasRunners = fx.inkRunners.length > 0;
  const hasGlints = fx.warmGlints.length > 0;
  const hasDust = fx.dustSpecks.length > 0;
  const hasCloudProps = fx.cloudProps.length > 0;
  if (
    !hasCrumbs &&
    !hasSmoke &&
    !hasFlecks &&
    !hasSparks &&
    !hasRunners &&
    !hasGlints &&
    !hasDust &&
    !hasCloudProps
  )
    return;

  const useDark = isDarkHex(fgHex);

  // Cartoon fight-cloud cutout props popping & tumbling outward "on 3s" (tangle-scribble)
  if (hasCloudProps) {
    const cloudGrav = 115;
    const creamHex = useDark ? "#e6dfd1" : "#f2ece0";
    ctx.save();
    for (const p of fx.cloudProps) {
      if (p.age < 0) continue;
      const ageQ = stepOnThrees(p.age);
      const rem = Math.max(0, p.life - ageQ);
      if (rem <= 0.01) continue;
      const alpha = rem < 0.35 ? rem / 0.35 : 1;
      const x = p.x + p.vx * ageQ;
      const y = p.y + p.vy * ageQ + 0.5 * cloudGrav * ageQ * ageQ;
      const rot = p.rot + p.rotSpeed * ageQ;
      const rawTint = p.tintIdx === 0 ? ac1Hex ?? creamHex : p.tintIdx === 1 ? ac2Hex ?? creamHex : creamHex;
      const fill = p.tintIdx === 2 ? creamHex : blendHex(rawTint, useDark ? "#d8d1c4" : "#3a3530", 0.32);

      ctx.save();
      ctx.globalAlpha = alpha * 0.94;
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = fill;
      ctx.strokeStyle = useDark ? "rgba(40, 36, 32, 0.35)" : "rgba(245, 240, 232, 0.35)";
      ctx.lineWidth = 0.8;
      ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
      ctx.shadowOffsetX = 1.5;
      ctx.shadowOffsetY = 2;
      ctx.shadowBlur = 0;

      if (p.shape === "card") {
        const w = p.size * 1.45;
        const h = p.size * 0.95;
        ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      } else if (p.shape === "star") {
        const rO = p.size * 1.05;
        const rI = rO * 0.32;
        ctx.beginPath();
        for (let i = 0; i < 8; i += 1) {
          const ang = (i * Math.PI) / 4;
          const r = i % 2 === 0 ? rO : rI;
          const sx = Math.cos(ang) * r;
          const sy = Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === "swirl") {
        ctx.strokeStyle = fill;
        ctx.lineWidth = 1.8;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 1.45);
        ctx.stroke();
      } else {
        // Mini ink blot
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.52, 0, Math.PI * 2);
        ctx.arc(p.size * 0.36, -p.size * 0.22, p.size * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // Baseline ink-dust specks & floating bloom pollen/petal flecks stepped "on 3s"
  if (hasDust) {
    ctx.save();
    for (const d of fx.dustSpecks) {
      if (d.age < 0) continue;
      const dustGrav = d.grav ?? 60;
      const ageQ = stepOnThrees(d.age);
      const u = Math.max(0, Math.min(1, ageQ / d.life));
      if (u >= 1) continue;
      const alpha = (1 - u) * 0.85;
      if (alpha <= 0.02) continue;
      const x = d.x + d.vx * ageQ;
      const y = d.y + d.vy * ageQ + 0.5 * dustGrav * ageQ * ageQ;
      ctx.globalAlpha = alpha;
      if (d.petal) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ageQ * 2.2 + d.x * 0.15);
        ctx.fillStyle = d.accent && ac1Hex ? ac1Hex : fgHex;
        ctx.beginPath();
        ctx.ellipse(0, 0, d.size * 0.9, d.size * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = fgHex;
        ctx.fillRect(x - d.size * 0.5, y - d.size * 0.5, d.size, d.size);
      }
    }
    ctx.restore();
  }

  // Hand-scratched graphite/ink zigzag lightning ticks stepped "on 3s" (electric effect)
  if (hasSparks) {
    ctx.save();
    ctx.strokeStyle = fgHex;
    ctx.lineCap = "round";
    ctx.lineJoin = "miter";
    for (const s of fx.sparkTicks) {
      if (s.age < 0) continue;
      const ageQ = stepOnThrees(s.age);
      const u = Math.max(0, Math.min(1, ageQ / s.life));
      if (u >= 1) continue;
      const alpha = (1 - u * 0.65) * 0.9;
      if (alpha <= 0.02) continue;

      const cos = Math.cos(s.angle);
      const sin = Math.sin(s.angle);
      const perpX = -sin;
      const perpY = cos;
      const shift = u * 3.5;
      const len = s.len * (0.85 + 0.15 * (1 - u));
      const x0 = s.x + cos * shift;
      const y0 = s.y + sin * shift;
      const x1 = x0 + cos * (len * 0.36) + perpX * s.kink * 0.68;
      const y1 = y0 + sin * (len * 0.36) + perpY * s.kink * 0.68;
      const x2 = x0 + cos * (len * 0.64) - perpX * s.kink * 0.56;
      const y2 = y0 + sin * (len * 0.64) - perpY * s.kink * 0.56;
      const x3 = x0 + cos * len + perpX * s.kink * 0.18;
      const y3 = y0 + sin * len + perpY * s.kink * 0.18;

      ctx.globalAlpha = alpha;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.stroke();

      // Secondary offset graphite double-scratch
      ctx.globalAlpha = alpha * 0.5;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x0 + perpX * 1.1, y0 + perpY * 1.1);
      ctx.lineTo(x1 + perpX * 0.9, y1 + perpY * 0.9);
      ctx.lineTo(x2 + perpX * 0.9, y2 + perpY * 0.9);
      ctx.lineTo(x3 + perpX * 1.1, y3 + perpY * 1.1);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Tiny 4-point paper-cutout glint stars popping "on 3s" (warm-glow effect)
  if (hasGlints) {
    ctx.save();
    for (const g of fx.warmGlints) {
      if (g.age < 0) continue;
      const ageQ = stepOnThrees(g.age);
      const stepIdx = Math.floor(ageQ * 8);
      let scale = 0.95;
      if (stepIdx === 0) scale = 0.45;
      else if (stepIdx === 1) scale = 1.12;
      else scale = 0.95 * (stepIdx % 2 === 0 ? 1.08 : 0.92);

      const rOuter = g.size * scale;
      const rInner = rOuter * 0.28;

      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.rot + (stepIdx % 2 === 0 ? 0.04 : -0.04));
      ctx.globalAlpha = stepIdx === 0 ? 0.72 : 0.92;
      ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
      ctx.shadowBlur = 2.5;
      ctx.shadowOffsetX = 0.8;
      ctx.shadowOffsetY = 1.2;

      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const ang = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? rOuter : rInner;
        const px = Math.cos(ang) * r;
        const py = Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      if (g.style === "crystal") {
        if (useDark) {
          ctx.fillStyle = "#eef5fa";
          ctx.fill();
          ctx.shadowColor = "transparent";
          ctx.strokeStyle = "#3d5970";
          ctx.lineWidth = 0.9;
          ctx.stroke();
        } else {
          ctx.fillStyle = "#f4f9fd";
          ctx.fill();
          ctx.shadowColor = "transparent";
          ctx.strokeStyle = "#8faec4";
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }
      } else if (useDark) {
        ctx.fillStyle = ac1Hex ?? "#c98924";
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.fillStyle = "rgba(230, 182, 76, 0.55)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 246, 224, 0.72)";
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else {
        ctx.fillStyle = "#f5e6bf";
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.strokeStyle = "#b89c5e";
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // Viscous rounded ink beads creeping downward "on 3s" (wet-drip effect)
  if (hasRunners) {
    ctx.save();
    ctx.fillStyle = fgHex;
    for (const r of fx.inkRunners) {
      if (r.age < 0) continue;
      const ageQ = stepOnThrees(r.age);
      const u = Math.max(0, Math.min(1, ageQ / r.dur));
      const len = r.maxLen * easeOutCubic(u);
      const meniscusR = r.width * (0.45 + 0.32 * easeOutCubic(Math.min(1, u * 2.5)));
      ctx.globalAlpha = 0.82 * Math.min(1, 0.4 + u * 1.8);

      // Swollen baseline meniscus bead
      ctx.beginPath();
      ctx.ellipse(r.x, r.topY, meniscusR * 1.25, meniscusR * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      if (len < 2) continue;
      const wobble = Math.sin(ageQ * 5.2 + r.x * 0.13) * 1.4 * u;
      const tipX = r.x + wobble;
      const tipY = r.topY + len;
      const neckW = r.width * 0.30;
      const tipR = r.width * (0.62 + 0.28 * Math.min(1, u * 1.4));

      // Tapered viscous runner body with pinched neck
      ctx.beginPath();
      ctx.moveTo(r.x - meniscusR * 0.85, r.topY);
      ctx.quadraticCurveTo(r.x - neckW + wobble * 0.35, r.topY + len * 0.55, tipX - tipR * 0.65, tipY - tipR * 0.25);
      ctx.lineTo(tipX + tipR * 0.65, tipY - tipR * 0.25);
      ctx.quadraticCurveTo(r.x + neckW + wobble * 0.35, r.topY + len * 0.55, r.x + meniscusR * 0.85, r.topY);
      ctx.closePath();
      ctx.fill();

      // Bulbous rounded ink droplet tip
      ctx.beginPath();
      ctx.arc(tipX, tipY, tipR, 0, Math.PI * 2);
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

  // Angular crystalline frost-vellum paper shards stepped "on 3s" (freeze effect)
  if (hasFlecks) {
    ctx.save();
    for (const f of fx.iceFlecks) {
      if (f.age < 0) continue;
      const ageQ = stepOnThrees(f.age);
      const grow = easeOutCubic(Math.min(1, ageQ / 0.35));
      if (grow <= 0.05) continue;

      ctx.save();
      ctx.globalAlpha = 0.88 * grow;
      ctx.translate(f.x, f.y);
      ctx.rotate(f.phase * 0.7);
      const s = f.size * (0.45 + 0.55 * grow);
      ctx.fillStyle = useDark ? "#4a6b80" : "#d8eaf4";
      ctx.strokeStyle = useDark ? "#2c414f" : "#9db8c9";
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.15);
      ctx.lineTo(s * 0.52, -s * 0.18);
      ctx.lineTo(s * 0.28, s * 0.92);
      ctx.lineTo(-s * 0.38, s * 0.36);
      ctx.lineTo(-s * 0.58, -s * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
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
