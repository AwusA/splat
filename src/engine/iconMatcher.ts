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

const ICON_SVG_PATHS: Record<IconId, string> = {
  heart: "M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572",
  "heart-broken":
    "M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572 M12 6l-2 4l4 3l-2 4v3",
  flame:
    "M12 12c2 -2.96 0 -7 -1 -8c0 3.038 -1.773 4.741 -3 6c-1.226 1.26 -2 3.24 -2 5a6 6 0 1 0 12 0c0 -1.532 -1.056 -3.94 -2 -5c-1.786 3 -2.791 3 -4 2z",
  sparkles:
    "M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2z M16 6a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2z M9 18a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6z",
  bolt: "M13 3l0 7l6 0l-8 11l0 -7l-6 0l8 -11",
  "cloud-rain":
    "M7 18a4.6 4.4 0 0 1 0 -9a5 4.5 0 0 1 11 2h1a3.5 3.5 0 0 1 0 7 M11 13v2m0 3v2m4 -5v2m0 3v2",
  sun: "M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7",
  moon: "M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454z",
  star: "M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873z",
  snowflake:
    "M10 4l2 1l2 -1 M12 2v6.5l3 1.72 M17.928 6.268l.134 2.232l1.866 1.232 M20.66 7l-5.629 3.25l.01 3.458 M19.928 14.268l-1.866 1.232l-.134 2.232 M20.66 17l-5.629 -3.25l-2.99 1.738 M14 20l-2 -1l-2 1 M12 22v-6.5l-3 -1.72 M6.072 17.732l-.134 -2.232l-1.866 -1.232 M3.34 17l5.629 -3.25l-.01 -3.458 M4.072 9.732l1.866 -1.232l.134 -2.232 M3.34 7l5.629 3.25l2.99 -1.738",
  wind: "M5 8h8.5a2.5 2.5 0 1 0 -2.34 -3.24 M3 12h15.5a2.5 2.5 0 1 1 -2.34 3.24 M4 16h5.5a2.5 2.5 0 1 1 -2.34 3.24",
  wave: "M3 7c3 -2 6 -2 9 0s6 2 9 0 M3 12c3 -2 6 -2 9 0s6 2 9 0 M3 17c3 -2 6 -2 9 0s6 2 9 0",
  leaf: "M5 21c.5 -4.5 2.5 -8 7 -10 M9 18c6.218 0 10.5 -3.288 11 -12v-2h-4.014c-9 0 -11.986 4 -12 9c0 1 0 3 2 5h3z",
  mountain: "M3 20h18l-6.921 -14.612a2.3 2.3 0 0 0 -4.158 0l-6.921 14.612z M7.5 11l2 2.5l2.5 -2.5l2 3l2.5 -2",
  planet:
    "M18.816 13.58c2.292 2.138 3.546 4 3.092 4.9c-.745 1.46 -5.783 -.259 -11.255 -3.838c-5.47 -3.579 -9.304 -7.664 -8.56 -9.123c.464 -.91 2.926 -.444 5.803 .805 M12 12m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0",
  rocket:
    "M4 13a8 8 0 0 1 7 7a6 6 0 0 0 3 -5a9 9 0 0 0 6 -8a3 3 0 0 0 -3 -3a9 9 0 0 0 -8 6a6 6 0 0 0 -5 3 M7 14a6 6 0 0 0 -3 6a6 6 0 0 0 6 -3 M15 9m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
  feather:
    "M4 20l10 -10m0 -5v5h5m-9 -1v5h5m-9 -1v5h5m-5 -5l4 -4l4 -4a2.828 2.828 0 0 1 4 4l-8 8",
  clock: "M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M12 7v5l3 3",
  hourglass:
    "M6.5 7h11 M6.5 17h11 M6 20v-2a6 6 0 1 1 12 0v2a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1z M6 4v2a6 6 0 1 0 12 0v-2a1 1 0 0 0 -1 -1h-10a1 1 0 0 0 -1 1z",
  music: "M6 17m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M16 17m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M9 17v-13h10v13 M9 8h10",
  headphones:
    "M4 13m0 2a2 2 0 0 1 2 -2h1a2 2 0 0 1 2 2v3a2 2 0 0 1 -2 2h-1a2 2 0 0 1 -2 -2z M15 13m0 2a2 2 0 0 1 2 -2h1a2 2 0 0 1 2 2v3a2 2 0 0 1 -2 2h-1a2 2 0 0 1 -2 -2z M4 15v-3a8 8 0 0 1 16 0v3",
  mic: "M9 2m0 3a3 3 0 0 1 3 -3h0a3 3 0 0 1 3 3v5a3 3 0 0 1 -3 3h0a3 3 0 0 1 -3 -3z M5 10a7 7 0 0 0 14 0 M8 21l8 0 M12 17l0 4",
  crown: "M12 6l4 6l5 -4l-2 10h-14l-2 -10l5 4z",
  diamond: "M6 5h12l3 5l-8.5 9.5a.7 .7 0 0 1 -1 0l-8.5 -9.5l3 -5 M10 12l-2 -2.2l.6 -1",
  coin: "M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M14.8 9a2 2 0 0 0 -1.8 -1h-2a2 2 0 1 0 0 4h2a2 2 0 1 1 0 4h-2a2 2 0 0 1 -1.8 -1 M12 7v10",
  car: "M7 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M17 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M5 17h-2v-6l2 -5h9l4 5h1a2 2 0 0 1 2 2v4h-2m-4 0h-6m-6 -6h15m-6 0v-5",
  plane: "M16 10h4a2 2 0 0 1 0 4h-4l-4 7h-3l2 -7h-4l-2 2h-3l2 -4l-2 -4h3l2 2h4l-2 -7h3z",
  compass: "M8 16l2 -6l6 -2l-2 6l-6 2 M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0",
  city: "M3 21l18 0 M5 21v-14l8 -4v18 M19 21v-10l-6 -4 M9 9l0 .01 M9 12l0 .01 M9 15l0 .01 M9 18l0 .01",
  eye: "M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0 M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6",
  brain:
    "M15.5 13a3.5 3.5 0 0 0 -3.5 3.5v1a3.5 3.5 0 0 0 7 0v-1.8 M8.5 13a3.5 3.5 0 0 1 3.5 3.5v1a3.5 3.5 0 0 1 -7 0v-1.8 M17.5 16a3.5 3.5 0 0 0 0 -7h-.5 M6.5 16a3.5 3.5 0 0 1 0 -7h.5 M12 3a3 3 0 0 0 -3 3v1 M12 3a3 3 0 0 1 3 3v1",
  ghost:
    "M5 11a7 7 0 0 1 14 0v7a1.78 1.78 0 0 1 -3.1 1.4a1.65 1.65 0 0 0 -2.6 0a1.65 1.65 0 0 1 -2.6 0a1.65 1.65 0 0 0 -2.6 0a1.78 1.78 0 0 1 -3.1 -1.4v-7 M10 10l.01 0 M14 10l.01 0 M10 14a3.5 3.5 0 0 0 4 0",
  skull:
    "M12 4c4.418 0 8 3.358 8 7.5c0 1.901 -.755 3.637 -2 4.96l0 2.54a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1v-2.54c-1.245 -1.322 -2 -3.058 -2 -4.96c0 -4.142 3.582 -7.5 8 -7.5z M10 16v-1 M14 16v-1 M9 11a1 1 0 1 0 2 0a1 1 0 0 0 -2 0 M13 11a1 1 0 1 0 2 0a1 1 0 0 0 -2 0",
  sword: "M20 4v5l-9 7l-4 4l-3 -3l4 -4l7 -9z M6.5 11.5l6 6",
  shield: "M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3",
  key: "M16.555 3.843l3.602 3.602a2.877 2.877 0 0 1 0 4.069l-2.643 2.643a2.877 2.877 0 0 1 -4.069 0l-.301 -.301l-6.558 6.558a2 2 0 0 1 -1.239 .578l-.175 .008h-1.172a1 1 0 0 1 -.993 -.883l-.007 -.117v-1.172a2 2 0 0 1 .467 -1.284l.119 -.13l.414 -.414h2v-2h2v-2l2.144 -2.144l-.301 -.301a2.877 2.877 0 0 1 0 -4.069l2.643 -2.643a2.877 2.877 0 0 1 4.069 0z",
  lock: "M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6z M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0 M8 11v-4a4 4 0 1 1 8 0v4",
  glass: "M8 21l8 0 M12 15l0 6 M17 3l1 7c0 3.012 -2.686 5 -6 5s-6 -1.988 -6 -5l1 -7h10z M6 10a5 5 0 0 1 6 0a5 5 0 0 0 6 0",
  flower:
    "M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M12 2a3 3 0 0 1 3 3c0 .562 -.259 1.442 -.776 2.64l-.724 1.36l1.76 -1.893c.499 -.6 .922 -1 1.27 -1.205a2.968 2.968 0 0 1 4.07 1.099a3.011 3.011 0 0 1 -1.09 4.098c-.374 .217 -.99 .396 -1.846 .535l-2.664 .366l2.4 .326c1 .145 1.698 .337 2.11 .576a3.011 3.011 0 0 1 1.09 4.098a2.968 2.968 0 0 1 -4.07 1.098c-.348 -.202 -.771 -.604 -1.27 -1.205l-1.76 -1.893l.724 1.36c.517 1.198 .776 2.078 .776 2.64a3 3 0 0 1 -6 0c0 -.562 .259 -1.442 .776 -2.64l.724 -1.36l-1.76 1.893c-.499 .6 -.922 1 -1.27 1.205a2.968 2.968 0 0 1 -4.07 -1.098a3.011 3.011 0 0 1 1.09 -4.098c.374 -.217 .99 -.396 1.846 -.535l2.664 -.366l-2.4 -.326c-1 -.145 -1.698 -.337 -2.11 -.576a3.011 3.011 0 0 1 -1.09 -4.099a2.968 2.968 0 0 1 4.07 -1.099c.348 .203 .771 .604 1.27 1.205l1.76 1.893l-.724 -1.36c-.517 -1.198 -.776 -2.078 -.776 -2.64a3 3 0 0 1 3 -3z",
  drop: "M7.502 19.423c2.602 2.105 6.395 2.105 8.996 0c2.602 -2.105 3.262 -5.708 1.566 -8.546l-4.89 -7.26c-.42 -.625 -1.287 -.803 -1.936 -.397a1.376 1.376 0 0 0 -.41 .397l-4.893 7.26c-1.695 2.838 -1.035 6.441 1.567 8.546z",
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

const MIN_MATCH_SCORE = 0.78;

function cleanWord(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/['’]s$/u, "")
    .replace(/[^a-z]/g, "");
}

function scoreWord(rawWord: string): { icon: IconId; score: number } | null {
  const w = cleanWord(rawWord);
  if (w.length < 3) return null;

  const exact = LEXICON[w];
  if (exact) return { icon: exact.icon, score: exact.weight };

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
      return { icon: hit.icon, score: hit.weight * 0.9 };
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
