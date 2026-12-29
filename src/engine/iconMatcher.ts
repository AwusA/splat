/**
 * Curated monochrome 24x24 vector icon paths (Tabler-style stroke geometry)
 * + deterministic local semantic lyric-word matcher (~150 keywords).
 * Zero external runtime bloat; Path2D instances are compiled lazily once.
 */

export type IconId =
  | "heart"
  | "heart-broken"
  | "flame"
  | "sparkles"
  | "bolt"
  | "cloud-rain"
  | "sun"
  | "moon"
  | "star"
  | "snowflake"
  | "wind"
  | "wave"
  | "leaf"
  | "mountain"
  | "planet"
  | "rocket"
  | "feather"
  | "clock"
  | "hourglass"
  | "music"
  | "headphones"
  | "mic"
  | "crown"
  | "diamond"
  | "coin"
  | "car"
  | "plane"
  | "compass"
  | "city"
  | "eye"
  | "brain"
  | "ghost"
  | "skull"
  | "sword"
  | "shield"
  | "key"
  | "lock"
  | "glass"
  | "flower"
  | "drop";

// Solid filled monochrome 24x24 silhouettes (rendered with ctx.fill(path, "evenodd"))
const ICON_SVG_PATHS: Record<IconId, string> = {
  heart:
    "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z",
  "heart-broken":
    "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z M12 6.8l-2.1 4.2 3.1 2.1-1.9 4.5 4.1-5.1-3.1-2.1 1.7-3.6z",
  flame:
    "M12 2c.7 2.8 4 5.4 5.5 8.2C19 13 18.2 18.6 12.9 21.2 11.5 21.9 9.7 22 8.3 21.3 4.2 19.4 3.5 14 6.2 9.9c.7-1.1 1.5-2 2.2-2.9.2 1.8.8 3.2 2.1 3.7-.3-2.6.1-5.8 1.5-8.7z",
  sparkles:
    "M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4L12 2z M19 3l.8 2.2L22 6l-2.2.8L19 9l-.8-2.2L16 6l2.2-.8L19 3z",
  bolt: "M13 2L4 14h6l-1 8 11-12h-6l-1-8z",
  "cloud-rain":
    "M18.5 15h-12a4.5 4.5 0 0 1-.8-8.93A5.5 5.5 0 0 1 16.3 5.2a4.9 4.9 0 0 1 2.2 9.8z M8.5 17l-1.2 4h1.9l1.2-4H8.5z M13.5 17l-1.2 4h1.9l1.2-4h-1.9z M17.5 17l-1 3.2h1.9l1-3.2h-1.9z",
  sun: "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z M11 1h2v4h-2z M11 19h2v4h-2z M1 11h4v2H1z M19 11h4v2h-4z M4.2 5.6l1.4-1.4 2.8 2.8-1.4 1.4z M15.6 17l1.4-1.4 2.8 2.8-1.4 1.4z M17 8.4l-1.4-1.4 2.8-2.8 1.4 1.4z M5.6 19.8l-1.4-1.4 2.8-2.8 1.4 1.4z",
  moon: "M12 3a9 9 0 1 0 9 9c0-.5-.04-.98-.12-1.45A6 6 0 0 1 13.45 3.12 9.2 9.2 0 0 0 12 3z",
  star: "M12 2.2l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.1l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.2z",
  snowflake:
    "M11 2h2v4.6l3.3-3.3 1.4 1.4L13 9.4V11h1.6l4.7-4.7 1.4 1.4L17.4 11H22v2h-4.6l3.3 3.3-1.4 1.4L14.6 13H13v1.6l4.7 4.7-1.4 1.4L13 17.4V22h-2v-4.6l-3.3 3.3-1.4-1.4L9.4 14.6V13H7.8l-4.7 4.7-1.4-1.4L6.6 13H2v-2h4.6L3.3 7.7l1.4-1.4L9.4 11H11V9.4L6.3 4.7l1.4-1.4L11 6.6V2z",
  wind: "M3 8h10a2.5 2.5 0 1 0-2.2-3.7l1.8-.9a4.5 4.5 0 1 1 .4 6.6H3V8z M2 12h16a3.5 3.5 0 1 1-2.5 5.9l1.4-1.4a1.5 1.5 0 1 0 1.1-2.5H2v-2z M4 16h7a2.5 2.5 0 1 1-2 4l1.2-1.6a.5.5 0 1 0 .8-.4H4v-2z",
  wave: "M2 8.5C4.5 5.5 7.5 5.5 10 8s5.5 2.5 8 0c1.4-1.4 2.7-1.9 4-1.5v3c-1.2-.3-2.3.1-3.3 1.1C15.5 13.7 11.5 13.7 8.3 10.6 6.8 9.1 4.9 9.1 3.3 10.7L2 12V8.5z M2 15.5C4.5 12.5 7.5 12.5 10 15s5.5 2.5 8 0c1.4-1.4 2.7-1.9 4-1.5v3c-1.2-.3-2.3.1-3.3 1.1-3.2 3.1-7.2 3.1-10.4 0-1.5-1.5-3.4-1.5-5 .1L2 19v-3.5z",
  leaf: "M19.5 3C12 3 5.5 7.5 5.5 15c0 1.6.4 3.1 1 4.4L4 21.9l1.4 1.4 2.5-2.5c1.3.6 2.8 1 4.4 1 7.5 0 8.2-9 7.2-18.8z M9 16c2.5-3.5 5.2-6.2 8.5-8.5-2.3 3.3-5 6-8.5 8.5z",
  mountain:
    "M12 3L2 20h20L12 3z M12 7.3l3.1 5.2-1.8-.9-1.3 1.4-1.3-1.4-1.8.9L12 7.3z",
  planet:
    "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M21.4 7.3c1.3 2.1-2 6.2-7.3 9.2S3.3 20.3 2 18.2c-.8-1.3.1-3.2 2.2-5.1-.2-.6-.2-1.2-.2-1.8-.8.7-1.5 1.4-2 2.1C-.1 16.5-.1 19.6 2.1 21c2.5 1.6 7.5.2 12.6-2.8s8.8-7.1 8.5-10.2c-.2-1.6-1.5-2.6-3.4-2.7.5.6.9 1.3 1.6 2z",
  rocket:
    "M12 2c3.8 2.4 6 6.7 6 11v2l2.8 2.8c.5.5.2 1.2-.5 1.2H16l-1.5 2.6c-.3.5-1 .5-1.3 0L12 19.5l-1.2 2.1c-.3.5-1 .5-1.3 0L8 19H3.7c-.7 0-1-.7-.5-1.2L6 15v-2c0-4.3 2.2-8.6 6-11z M12 7.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  feather:
    "M20.4 3.6a5.4 5.4 0 0 0-7.6 0L5.2 11.2A7 7 0 0 0 3.2 16v3.3L1.6 21l1.4 1.4 1.7-1.6H8a7 7 0 0 0 4.8-2l7.6-7.6a5.4 5.4 0 0 0 0-7.6z M8.5 16.5l7.2-7.2-1.4-1.4-7.2 7.2 1.4 1.4z",
  clock:
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M11 6h2v5.6l3.8 2.3-1 1.7L11 12.7V6z",
  hourglass:
    "M6 2h12v2.5h-1.2v1.2a5.5 5.5 0 0 1-2.8 4.8L12.6 12l1.4 1.5a5.5 5.5 0 0 1 2.8 4.8v1.2H18V22H6v-2.5h1.2v-1.2a5.5 5.5 0 0 1 2.8-4.8l1.4-1.5-1.4-1.5a5.5 5.5 0 0 1-2.8-4.8V4.5H6V2z",
  music:
    "M19 3l-10 2v10.2a3.5 3.5 0 1 0 2 3.2V9.8l6-1.2v5.6a3.5 3.5 0 1 0 2 3.2V3z",
  headphones:
    "M12 3a8 8 0 0 0-8 8v3H3a1 1 0 0 0-1 1v3a3 3 0 0 0 3 3h2a1 1 0 0 0 1-1v-6a1 1 0 0 0-1-1H6v-2a6 6 0 1 1 12 0v2h-1a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2a3 3 0 0 0 3-3v-3a1 1 0 0 0-1-1h-1v-3a8 8 0 0 0-8-8z",
  mic: "M12 2a4 4 0 0 0-4 4v5a4 4 0 0 0 8 0V6a4 4 0 0 0-4-4z M5 10v1a7 7 0 0 0 6 6.93V20H8v2h8v-2h-3v-2.07A7 7 0 0 0 19 11v-1h-2v1a5 5 0 0 1-10 0v-1H5z",
  crown:
    "M2 18h20v2H2v-2z M3 6l4.5 5L12 4l4.5 7L21 6l-2 10H5L3 6z",
  diamond: "M5 4h14l3.5 5.5L12 21 1.5 9.5 5 4z M7.6 6.5l-1.9 3 4.2 5.4-1.5-5.4h2.5l-1.3-3H7.6z",
  coin: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M13 6v1.2a3.3 3.3 0 0 1 2.3 2.5l-1.9.4c-.2-.8-.8-1.2-1.6-1.2-.9 0-1.4.4-1.4 1s.5.9 1.9 1.2c2.1.5 3.2 1.3 3.2 3s-1 2.6-2.5 2.9V18h-1.8v-1.1a3.6 3.6 0 0 1-2.7-2.6l1.9-.5c.3.9.9 1.4 1.9 1.4s1.5-.4 1.5-1.1-.5-.9-2-1.3c-2.1-.5-3.1-1.3-3.1-2.9 0-1.5 1-2.5 2.5-2.8V6H13z",
  car: "M5.6 5.5A2 2 0 0 1 7.5 4h9a2 2 0 0 1 1.9 1.5L19.8 10H21a1 1 0 0 1 1 1v6h-2.1a2.7 2.7 0 0 1-5.3 0H9.4a2.7 2.7 0 0 1-5.3 0H2v-6a1 1 0 0 1 1-1h1.2l1.4-4.5z M7.5 6.2L6.3 10h11.4l-1.2-3.8H7.5z M6.8 15.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z M17.2 15.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z",
  plane:
    "M21 15v-2l-7-4.5V4a2 2 0 0 0-4 0v4.5L3 13v2l7-2.2V18l-2 1.5V21l4-1.2 4 1.2v-1.5L14 18v-5.2L21 15z",
  compass:
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M16.4 7.6l-2.3 6.5-6.5 2.3 2.3-6.5 6.5-2.3z M12 10.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z",
  city: "M2 21V9h5V5l6-3v7h4V6h5v15H2z M5 12v2h2v-2H5z M5 16v2h2v-2H5z M10 8v2h2V8h-2z M10 12v2h2v-2h-2z M10 16v2h2v-2h-2z M17 11v2h2v-2h-2z M17 15v2h2v-2h-2z",
  eye: "M12 5C6.5 5 2 9.4 1 12c1 2.6 5.5 7 11 7s10-4.4 11-7c-1-2.6-5.5-7-11-7z M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z M12 10.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6z",
  brain:
    "M11 3a3.5 3.5 0 0 0-3.4 2.7A3.2 3.2 0 0 0 4 8.8c0 .6.2 1.2.5 1.7A3.4 3.4 0 0 0 3 13.3c0 1.4.8 2.6 2 3.1a3.2 3.2 0 0 0 3 4.1 3.3 3.3 0 0 0 3-1.9V3z M13 3v15.6a3.3 3.3 0 0 0 3 1.9 3.2 3.2 0 0 0 3-4.1c1.2-.5 2-1.7 2-3.1 0-1.2-.6-2.2-1.5-2.8.3-.5.5-1.1.5-1.7a3.2 3.2 0 0 0-3.6-3.1A3.5 3.5 0 0 0 13 3z",
  ghost:
    "M12 2a8 8 0 0 0-8 8v10.5l3-2.5 2.5 2.5 2.5-2.5 2.5 2.5 2.5-2.5 3 2.5V10a8 8 0 0 0-8-8z M9 10a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z M15 10a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z",
  skull:
    "M12 2C7 2 3 5.7 3 10.3c0 2.7 1.3 5 3.4 6.5V20a1 1 0 0 0 1 1h2.2v-2.2h1.6V21h1.6v-2.2h1.6V21h2.2a1 1 0 0 0 1-1v-3.2C19.7 15.3 21 13 21 10.3 21 5.7 17 2 12 2z M8.5 10.2a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2z M15.5 10.2a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2z",
  sword:
    "M21 3h-4.5L7.6 11.9 5.5 9.8 4 11.3l2.2 2.2-3.4 3.4L5 19.1l3.4-3.4 2.2 2.2 1.5-1.5-2.1-2.1L18.9 5.4 21 3z",
  shield:
    "M12 2L4 5.2v6.1C4 16.5 7.4 20.8 12 22c4.6-1.2 8-5.5 8-10.7V5.2L12 2z",
  key: "M15 2a7 7 0 0 0-6.6 9.3L2 17.7V22h4.3l1.7-1.7V18h2.3l1.7-1.7V14h1.3A7 7 0 1 0 15 2z M16.8 6a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6z",
  lock: "M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5z M9 7a3 3 0 0 1 6 0v3H9V7z M12 14a1.7 1.7 0 0 1 1 3.1V19h-2v-1.9a1.7 1.7 0 0 1 1-3.1z",
  glass:
    "M6 2h12l-1 6.5a5 5 0 0 1-4 4.3V20h3v2H8v-2h3v-7.2a5 5 0 0 1-4-4.3L6 2z",
  flower:
    "M12 2a3.3 3.3 0 0 1 3.2 4.1 3.3 3.3 0 0 1 4.4 4.4 3.3 3.3 0 0 1-1.9 6.1 3.3 3.3 0 0 1-5.7 2.2 3.3 3.3 0 0 1-5.7-2.2 3.3 3.3 0 0 1-1.9-6.1 3.3 3.3 0 0 1 4.4-4.4A3.3 3.3 0 0 1 12 2z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  drop: "M12 2.2c-.3.3-7 7.6-7 12.6a7 7 0 0 0 14 0c0-5-6.7-12.3-7-12.6z",
};

const pathCache = new Map<IconId, Path2D>();

export function getIconPath(id: IconId): Path2D {
  let p = pathCache.get(id);
  if (!p) {
    p = new Path2D(ICON_SVG_PATHS[id]);
    pathCache.set(id, p);
  }
  return p;
}

// ~150 expressive lyric concepts mapped to crisp monochrome icons
const LEXICON: Record<string, { icon: IconId; weight: number }> = {
  // Romance & emotion
  love: { icon: "heart", weight: 1.0 },
  lover: { icon: "heart", weight: 0.9 },
  heart: { icon: "heart", weight: 1.0 },
  heartbeat: { icon: "heart", weight: 0.95 },
  baby: { icon: "heart", weight: 0.72 },
  kiss: { icon: "heart", weight: 0.9 },
  darling: { icon: "heart", weight: 0.85 },
  soul: { icon: "heart", weight: 0.82 },
  romance: { icon: "heart", weight: 0.9 },
  heartbreak: { icon: "heart-broken", weight: 1.0 },
  broken: { icon: "heart-broken", weight: 0.92 },
  shatter: { icon: "heart-broken", weight: 0.9 },
  alone: { icon: "heart-broken", weight: 0.76 },
  lonely: { icon: "heart-broken", weight: 0.82 },
  miss: { icon: "heart-broken", weight: 0.72 },
  tear: { icon: "drop", weight: 1.0 },
  cry: { icon: "drop", weight: 0.95 },
  weep: { icon: "drop", weight: 0.9 },
  bleed: { icon: "drop", weight: 0.88 },
  water: { icon: "drop", weight: 0.85 },
  drop: { icon: "drop", weight: 0.78 },

  // Fire & energy
  fire: { icon: "flame", weight: 1.0 },
  flame: { icon: "flame", weight: 1.0 },
  burn: { icon: "flame", weight: 0.95 },
  blaze: { icon: "flame", weight: 0.92 },
  smoke: { icon: "flame", weight: 0.84 },
  ash: { icon: "flame", weight: 0.8 },
  hot: { icon: "flame", weight: 0.76 },
  heat: { icon: "flame", weight: 0.82 },
  lit: { icon: "flame", weight: 0.78 },
  spark: { icon: "sparkles", weight: 1.0 },
  magic: { icon: "sparkles", weight: 0.95 },
  shine: { icon: "sparkles", weight: 0.9 },
  glow: { icon: "sparkles", weight: 0.9 },
  glitter: { icon: "sparkles", weight: 0.9 },
  flash: { icon: "bolt", weight: 0.96 },
  light: { icon: "sparkles", weight: 0.84 },
  lights: { icon: "sparkles", weight: 0.88 },
  lightning: { icon: "bolt", weight: 1.0 },
  thunder: { icon: "bolt", weight: 0.96 },
  electric: { icon: "bolt", weight: 0.95 },
  shock: { icon: "bolt", weight: 0.88 },
  power: { icon: "bolt", weight: 0.84 },
  energy: { icon: "bolt", weight: 0.86 },

  // Weather & nature
  rain: { icon: "cloud-rain", weight: 1.0 },
  storm: { icon: "cloud-rain", weight: 0.95 },
  cloud: { icon: "cloud-rain", weight: 0.85 },
  pour: { icon: "cloud-rain", weight: 0.8 },
  sun: { icon: "sun", weight: 1.0 },
  sunrise: { icon: "sun", weight: 0.95 },
  sunset: { icon: "sun", weight: 0.95 },
  summer: { icon: "sun", weight: 0.86 },
  morning: { icon: "sun", weight: 0.8 },
  daylight: { icon: "sun", weight: 0.88 },
  gold: { icon: "sun", weight: 0.76 },
  snow: { icon: "snowflake", weight: 1.0 },
  ice: { icon: "snowflake", weight: 0.95 },
  cold: { icon: "snowflake", weight: 0.88 },
  freeze: { icon: "snowflake", weight: 0.9 },
  winter: { icon: "snowflake", weight: 0.92 },
  frost: { icon: "snowflake", weight: 0.92 },
  wind: { icon: "wind", weight: 0.95 },
  breeze: { icon: "wind", weight: 0.9 },
  breathe: { icon: "wind", weight: 0.82 },
  breath: { icon: "wind", weight: 0.82 },
  wave: { icon: "wave", weight: 0.95 },
  ocean: { icon: "wave", weight: 0.95 },
  sea: { icon: "wave", weight: 0.86 },
  tide: { icon: "wave", weight: 0.9 },
  drown: { icon: "wave", weight: 0.88 },
  leaf: { icon: "leaf", weight: 1.0 },
  fall: { icon: "leaf", weight: 0.76 },
  tree: { icon: "leaf", weight: 0.84 },
  forest: { icon: "leaf", weight: 0.88 },
  rose: { icon: "flower", weight: 1.0 },
  flower: { icon: "flower", weight: 1.0 },
  bloom: { icon: "flower", weight: 0.92 },
  petal: { icon: "flower", weight: 0.94 },
  mountain: { icon: "mountain", weight: 1.0 },
  climb: { icon: "mountain", weight: 0.8 },
  peak: { icon: "mountain", weight: 0.88 },

  // Space & night
  moon: { icon: "moon", weight: 1.0 },
  midnight: { icon: "moon", weight: 0.96 },
  night: { icon: "moon", weight: 0.88 },
  dark: { icon: "moon", weight: 0.78 },
  shadow: { icon: "moon", weight: 0.82 },
  star: { icon: "star", weight: 1.0 },
  sky: { icon: "star", weight: 0.88 },
  heaven: { icon: "star", weight: 0.88 },
  angel: { icon: "feather", weight: 0.96 },
  dream: { icon: "moon", weight: 0.84 },
  world: { icon: "planet", weight: 0.86 },
  planet: { icon: "planet", weight: 1.0 },
  earth: { icon: "planet", weight: 0.92 },
  space: { icon: "planet", weight: 0.94 },
  universe: { icon: "planet", weight: 0.95 },
  galaxy: { icon: "planet", weight: 0.95 },
  orbit: { icon: "planet", weight: 0.94 },
  rocket: { icon: "rocket", weight: 1.0 },
  blast: { icon: "rocket", weight: 0.86 },
  fly: { icon: "feather", weight: 0.92 },
  wing: { icon: "feather", weight: 0.95 },
  feather: { icon: "feather", weight: 1.0 },
  bird: { icon: "feather", weight: 0.9 },
  float: { icon: "feather", weight: 0.84 },

  // Time
  time: { icon: "clock", weight: 0.9 },
  clock: { icon: "clock", weight: 1.0 },
  hour: { icon: "clock", weight: 0.88 },
  minute: { icon: "clock", weight: 0.86 },
  second: { icon: "clock", weight: 0.72 },
  forever: { icon: "hourglass", weight: 0.92 },
  wait: { icon: "hourglass", weight: 0.78 },
  past: { icon: "hourglass", weight: 0.78 },
  fade: { icon: "hourglass", weight: 0.82 },

  // Music
  music: { icon: "music", weight: 1.0 },
  song: { icon: "music", weight: 0.94 },
  sing: { icon: "mic", weight: 0.92 },
  melody: { icon: "music", weight: 0.94 },
  beat: { icon: "headphones", weight: 0.88 },
  rhythm: { icon: "music", weight: 0.9 },
  sound: { icon: "headphones", weight: 0.85 },
  voice: { icon: "mic", weight: 0.9 },
  mic: { icon: "mic", weight: 1.0 },
  scream: { icon: "mic", weight: 0.86 },
  dance: { icon: "music", weight: 0.86 },

  // Wealth & royalty
  crown: { icon: "crown", weight: 1.0 },
  king: { icon: "crown", weight: 0.96 },
  queen: { icon: "crown", weight: 0.96 },
  royal: { icon: "crown", weight: 0.92 },
  throne: { icon: "crown", weight: 0.94 },
  diamond: { icon: "diamond", weight: 1.0 },
  jewel: { icon: "diamond", weight: 0.94 },
  chain: { icon: "diamond", weight: 0.82 },
  crystal: { icon: "diamond", weight: 0.9 },
  money: { icon: "coin", weight: 0.96 },
  cash: { icon: "coin", weight: 0.95 },
  rich: { icon: "coin", weight: 0.88 },
  dollar: { icon: "coin", weight: 0.92 },
  paid: { icon: "coin", weight: 0.82 },

  // Movement & city
  car: { icon: "car", weight: 0.96 },
  drive: { icon: "car", weight: 0.9 },
  ride: { icon: "car", weight: 0.84 },
  wheel: { icon: "car", weight: 0.86 },
  road: { icon: "compass", weight: 0.86 },
  plane: { icon: "plane", weight: 1.0 },
  jet: { icon: "plane", weight: 0.96 },
  lost: { icon: "compass", weight: 0.88 },
  map: { icon: "compass", weight: 0.92 },
  home: { icon: "city", weight: 0.8 },
  city: { icon: "city", weight: 1.0 },
  street: { icon: "city", weight: 0.86 },
  town: { icon: "city", weight: 0.84 },

  // Body, mind, mystery & symbols
  eye: { icon: "eye", weight: 1.0 },
  look: { icon: "eye", weight: 0.72 },
  see: { icon: "eye", weight: 0.68 },
  watch: { icon: "eye", weight: 0.76 },
  blind: { icon: "eye", weight: 0.88 },
  vision: { icon: "eye", weight: 0.9 },
  mind: { icon: "brain", weight: 0.96 },
  brain: { icon: "brain", weight: 1.0 },
  think: { icon: "brain", weight: 0.76 },
  memory: { icon: "brain", weight: 0.88 },
  ghost: { icon: "ghost", weight: 1.0 },
  spirit: { icon: "ghost", weight: 0.9 },
  haunt: { icon: "ghost", weight: 0.94 },
  skull: { icon: "skull", weight: 1.0 },
  dead: { icon: "skull", weight: 0.9 },
  die: { icon: "skull", weight: 0.88 },
  death: { icon: "skull", weight: 0.94 },
  bone: { icon: "skull", weight: 0.9 },
  fight: { icon: "sword", weight: 0.88 },
  war: { icon: "sword", weight: 0.92 },
  blade: { icon: "sword", weight: 0.95 },
  cut: { icon: "sword", weight: 0.76 },
  save: { icon: "shield", weight: 0.82 },
  guard: { icon: "shield", weight: 0.88 },
  armor: { icon: "shield", weight: 0.94 },
  key: { icon: "key", weight: 1.0 },
  unlock: { icon: "key", weight: 0.92 },
  secret: { icon: "key", weight: 0.84 },
  lock: { icon: "lock", weight: 1.0 },
  prison: { icon: "lock", weight: 0.92 },
  trap: { icon: "lock", weight: 0.86 },
  wine: { icon: "glass", weight: 0.96 },
  drink: { icon: "glass", weight: 0.88 },
  glass: { icon: "glass", weight: 0.92 },
  champagne: { icon: "glass", weight: 0.96 },
  party: { icon: "sparkles", weight: 0.84 },
};

const ICON_CATEGORY: Record<IconId, string> = {
  heart: "romance",
  "heart-broken": "emotion",
  flame: "fire",
  sparkles: "energy",
  bolt: "energy",
  "cloud-rain": "weather",
  sun: "weather",
  moon: "night",
  star: "space",
  snowflake: "weather",
  wind: "weather",
  wave: "nature",
  leaf: "nature",
  mountain: "nature",
  planet: "space",
  rocket: "space",
  feather: "air",
  clock: "time",
  hourglass: "time",
  music: "music",
  headphones: "music",
  mic: "music",
  crown: "wealth",
  diamond: "wealth",
  coin: "wealth",
  car: "movement",
  plane: "movement",
  compass: "movement",
  city: "city",
  eye: "body",
  brain: "mind",
  ghost: "mystery",
  skull: "mystery",
  sword: "conflict",
  shield: "protection",
  key: "symbol",
  lock: "symbol",
  glass: "celebration",
  flower: "nature",
  drop: "emotion",
};

const MIN_MATCH_SCORE = 0.78;

function cleanWord(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/['’]s$/u, "")
    .replace(/[^a-z]/g, "");
}

function scoreWord(rawWord: string): { icon: IconId; stem: string; category: string; score: number } | null {
  const w = cleanWord(rawWord);
  if (w.length < 3) return null;

  const exact = LEXICON[w];
  if (exact) {
    return {
      icon: exact.icon,
      stem: w,
      category: ICON_CATEGORY[exact.icon],
      score: exact.weight,
    };
  }

  // Lightweight stemming for common English suffixes
  const stems: string[] = [];
  if (w.endsWith("ing") && w.length > 5) stems.push(w.slice(0, -3), `${w.slice(0, -3)}e`);
  if (w.endsWith("ies") && w.length > 4) stems.push(`${w.slice(0, -3)}y`);
  if (w.endsWith("es") && w.length > 4) stems.push(w.slice(0, -2));
  if (w.endsWith("ed") && w.length > 4) stems.push(w.slice(0, -2), w.slice(0, -1));
  if (w.endsWith("s") && w.length > 3) stems.push(w.slice(0, -1));

  for (const s of stems) {
    const hit = LEXICON[s];
    if (hit) {
      return {
        icon: hit.icon,
        stem: s,
        category: ICON_CATEGORY[hit.icon],
        score: hit.weight * 0.9,
      };
    }
  }
  return null;
}

export interface LayoutRowLike {
  width: number;
  charStart: number;
  charEnd: number;
  words: { text: string; xOffset: number; width: number }[];
}

export interface IconWordMatch {
  icon: IconId;
  word: string;
  stem: string;
  category: string;
  x: number;
  y: number;
  triggerProgress: number;
  score: number;
}

/**
 * Scores every word in the active layout and returns at most 1 winning match
 * with its exact Canvas (x, y) center and normalized lineProgress trigger.
 */
export function matchBestWordInLayout(
  rows: readonly LayoutRowLike[],
  totalChars: number,
  canvasWidth: number,
  topY: number,
  lineHeightPx: number,
  isLeftAligned: boolean,
  marginX: number
): IconWordMatch | null {
  if (rows.length === 0 || totalChars <= 0) return null;

  let best: IconWordMatch | null = null;
  const centerX = canvasWidth * 0.5;

  rows.forEach((row, rIdx) => {
    const rowLeft = isLeftAligned ? marginX : centerX - row.width * 0.5;
    const rowY = topY + rIdx * lineHeightPx + lineHeightPx * 0.5;
    const rStart = row.charStart / totalChars;
    const rEnd = row.charEnd / totalChars;
    const rSpan = Math.max(1e-4, rEnd - rStart);
    const safeRowW = Math.max(1, row.width);

    for (const wm of row.words) {
      const hit = scoreWord(wm.text);
      if (!hit || hit.score < MIN_MATCH_SCORE) continue;
      if (!best || hit.score > best.score) {
        const wordCenterOffset = wm.xOffset + wm.width * 0.5;
        const fracInRow = Math.max(0, Math.min(1, wordCenterOffset / safeRowW));
        best = {
          icon: hit.icon,
          word: wm.text,
          stem: hit.stem,
          category: hit.category,
          x: rowLeft + wordCenterOffset,
          y: rowY,
          triggerProgress: rStart + rSpan * fracInRow,
          score: hit.score,
        };
      }
    }
  });

  return best;
}
