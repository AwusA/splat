import iconIndexUrl from "../generated/icon-index.json?url";
import { lookupPackIconKeyword, type LanguagePack } from "./languages";
import { isNsfwWord } from "./nsfwWords";

/**
 * High-coverage filled-only vector icon matcher backed by:
 * 1) Primary Nieobie Free Icon Pack (`nieobie:*`, CC0 1.0, lazy-loaded via icon-index.json)
 * 2) Curated solid-filled Tabler fallbacks (`tabler:*`, 24x24, immediate startup)
 * 3) Lazy-loaded compact Iconify fallbacks (`game:*` 512x512 + `mdi:*` 24x24)
 *
 * Zero outlines, zero emojis, zero multi-MB JS bundle bloat.
 * Path2D objects are compiled lazily once and cached by prefixed IconId.
 */

export type IconId = string;

export interface IconRenderData {
  path: Path2D;
  width: number;
  height: number;
  fillRule: CanvasFillRule;
}

type PackedIconEntry = [
  id: string,
  width: number,
  height: number,
  fillRule: 0 | 1,
  d: string,
  minX?: number,
  minY?: number
];

interface PackedIconIndex {
  icons: PackedIconEntry[];
  index: Record<string, [iconIdx: number, score: number]>;
}

// Solid filled monochrome 24x24 silhouettes (priority overrides, prefixed `tabler:*`)
const TABLER_SVG_PATHS: Record<string, string> = {
  "tabler:heart":
    "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z",
  "tabler:heart-broken":
    "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z M12 6.8l-2.1 4.2 3.1 2.1-1.9 4.5 4.1-5.1-3.1-2.1 1.7-3.6z",
  "tabler:flame":
    "M12 2c.7 2.8 4 5.4 5.5 8.2C19 13 18.2 18.6 12.9 21.2 11.5 21.9 9.7 22 8.3 21.3 4.2 19.4 3.5 14 6.2 9.9c.7-1.1 1.5-2 2.2-2.9.2 1.8.8 3.2 2.1 3.7-.3-2.6.1-5.8 1.5-8.7z",
  "tabler:sparkles":
    "M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4L12 2z M19 3l.8 2.2L22 6l-2.2.8L19 9l-.8-2.2L16 6l2.2-.8L19 3z",
  "tabler:bolt": "M13 2L4 14h6l-1 8 11-12h-6l-1-8z",
  "tabler:cloud-rain":
    "M18.5 15h-12a4.5 4.5 0 0 1-.8-8.93A5.5 5.5 0 0 1 16.3 5.2a4.9 4.9 0 0 1 2.2 9.8z M8.5 17l-1.2 4h1.9l1.2-4H8.5z M13.5 17l-1.2 4h1.9l1.2-4h-1.9z M17.5 17l-1 3.2h1.9l1-3.2h-1.9z",
  "tabler:sun":
    "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z M11 1h2v4h-2z M11 19h2v4h-2z M1 11h4v2H1z M19 11h4v2h-4z M4.2 5.6l1.4-1.4 2.8 2.8-1.4 1.4z M15.6 17l1.4-1.4 2.8 2.8-1.4 1.4z M17 8.4l-1.4-1.4 2.8-2.8 1.4 1.4z M5.6 19.8l-1.4-1.4 2.8-2.8 1.4 1.4z",
  "tabler:moon":
    "M12 3a9 9 0 1 0 9 9c0-.5-.04-.98-.12-1.45A6 6 0 0 1 13.45 3.12 9.2 9.2 0 0 0 12 3z",
  "tabler:star":
    "M12 2.2l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.1l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.2z",
  "tabler:snowflake":
    "M11 2h2v4.6l3.3-3.3 1.4 1.4L13 9.4V11h1.6l4.7-4.7 1.4 1.4L17.4 11H22v2h-4.6l3.3 3.3-1.4 1.4L14.6 13H13v1.6l4.7 4.7-1.4 1.4L13 17.4V22h-2v-4.6l-3.3 3.3-1.4-1.4L9.4 14.6V13H7.8l-4.7 4.7-1.4-1.4L6.6 13H2v-2h4.6L3.3 7.7l1.4-1.4L9.4 11H11V9.4L6.3 4.7l1.4-1.4L11 6.6V2z",
  "tabler:wind":
    "M3 8h10a2.5 2.5 0 1 0-2.2-3.7l1.8-.9a4.5 4.5 0 1 1 .4 6.6H3V8z M2 12h16a3.5 3.5 0 1 1-2.5 5.9l1.4-1.4a1.5 1.5 0 1 0 1.1-2.5H2v-2z M4 16h7a2.5 2.5 0 1 1-2 4l1.2-1.6a.5.5 0 1 0 .8-.4H4v-2z",
  "tabler:wave":
    "M2 8.5C4.5 5.5 7.5 5.5 10 8s5.5 2.5 8 0c1.4-1.4 2.7-1.9 4-1.5v3c-1.2-.3-2.3.1-3.3 1.1C15.5 13.7 11.5 13.7 8.3 10.6 6.8 9.1 4.9 9.1 3.3 10.7L2 12V8.5z M2 15.5C4.5 12.5 7.5 12.5 10 15s5.5 2.5 8 0c1.4-1.4 2.7-1.9 4-1.5v3c-1.2-.3-2.3.1-3.3 1.1-3.2 3.1-7.2 3.1-10.4 0-1.5-1.5-3.4-1.5-5 .1L2 19v-3.5z",
  "tabler:leaf":
    "M19.5 3C12 3 5.5 7.5 5.5 15c0 1.6.4 3.1 1 4.4L4 21.9l1.4 1.4 2.5-2.5c1.3.6 2.8 1 4.4 1 7.5 0 8.2-9 7.2-18.8z M9 16c2.5-3.5 5.2-6.2 8.5-8.5-2.3 3.3-5 6-8.5 8.5z",
  "tabler:mountain":
    "M12 3L2 20h20L12 3z M12 7.3l3.1 5.2-1.8-.9-1.3 1.4-1.3-1.4-1.8.9L12 7.3z",
  "tabler:planet":
    "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M21.4 7.3c1.3 2.1-2 6.2-7.3 9.2S3.3 20.3 2 18.2c-.8-1.3.1-3.2 2.2-5.1-.2-.6-.2-1.2-.2-1.8-.8.7-1.5 1.4-2 2.1C-.1 16.5-.1 19.6 2.1 21c2.5 1.6 7.5.2 12.6-2.8s8.8-7.1 8.5-10.2c-.2-1.6-1.5-2.6-3.4-2.7.5.6.9 1.3 1.6 2z",
  "tabler:rocket":
    "M12 2c3.8 2.4 6 6.7 6 11v2l2.8 2.8c.5.5.2 1.2-.5 1.2H16l-1.5 2.6c-.3.5-1 .5-1.3 0L12 19.5l-1.2 2.1c-.3.5-1 .5-1.3 0L8 19H3.7c-.7 0-1-.7-.5-1.2L6 15v-2c0-4.3 2.2-8.6 6-11z M12 7.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  "tabler:feather":
    "M20.4 3.6a5.4 5.4 0 0 0-7.6 0L5.2 11.2A7 7 0 0 0 3.2 16v3.3L1.6 21l1.4 1.4 1.7-1.6H8a7 7 0 0 0 4.8-2l7.6-7.6a5.4 5.4 0 0 0 0-7.6z M8.5 16.5l7.2-7.2-1.4-1.4-7.2 7.2 1.4 1.4z",
  "tabler:clock":
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M11 6h2v5.6l3.8 2.3-1 1.7L11 12.7V6z",
  "tabler:hourglass":
    "M6 2h12v2.5h-1.2v1.2a5.5 5.5 0 0 1-2.8 4.8L12.6 12l1.4 1.5a5.5 5.5 0 0 1 2.8 4.8v1.2H18V22H6v-2.5h1.2v-1.2a5.5 5.5 0 0 1 2.8-4.8l1.4-1.5-1.4-1.5a5.5 5.5 0 0 1-2.8-4.8V4.5H6V2z",
  "tabler:music":
    "M19 3l-10 2v10.2a3.5 3.5 0 1 0 2 3.2V9.8l6-1.2v5.6a3.5 3.5 0 1 0 2 3.2V3z",
  "tabler:headphones":
    "M12 3a8 8 0 0 0-8 8v3H3a1 1 0 0 0-1 1v3a3 3 0 0 0 3 3h2a1 1 0 0 0 1-1v-6a1 1 0 0 0-1-1H6v-2a6 6 0 1 1 12 0v2h-1a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2a3 3 0 0 0 3-3v-3a1 1 0 0 0-1-1h-1v-3a8 8 0 0 0-8-8z",
  "tabler:mic":
    "M12 2a4 4 0 0 0-4 4v5a4 4 0 0 0 8 0V6a4 4 0 0 0-4-4z M5 10v1a7 7 0 0 0 6 6.93V20H8v2h8v-2h-3v-2.07A7 7 0 0 0 19 11v-1h-2v1a5 5 0 0 1-10 0v-1H5z",
  "tabler:crown": "M2 18h20v2H2v-2z M3 6l4.5 5L12 4l4.5 7L21 6l-2 10H5L3 6z",
  "tabler:diamond":
    "M5 4h14l3.5 5.5L12 21 1.5 9.5 5 4z M7.6 6.5l-1.9 3 4.2 5.4-1.5-5.4h2.5l-1.3-3H7.6z",
  "tabler:coin":
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M13 6v1.2a3.3 3.3 0 0 1 2.3 2.5l-1.9.4c-.2-.8-.8-1.2-1.6-1.2-.9 0-1.4.4-1.4 1s.5.9 1.9 1.2c2.1.5 3.2 1.3 3.2 3s-1 2.6-2.5 2.9V18h-1.8v-1.1a3.6 3.6 0 0 1-2.7-2.6l1.9-.5c.3.9.9 1.4 1.9 1.4s1.5-.4 1.5-1.1-.5-.9-2-1.3c-2.1-.5-3.1-1.3-3.1-2.9 0-1.5 1-2.5 2.5-2.8V6H13z",
  "tabler:car":
    "M5.6 5.5A2 2 0 0 1 7.5 4h9a2 2 0 0 1 1.9 1.5L19.8 10H21a1 1 0 0 1 1 1v6h-2.1a2.7 2.7 0 0 1-5.3 0H9.4a2.7 2.7 0 0 1-5.3 0H2v-6a1 1 0 0 1 1-1h1.2l1.4-4.5z M7.5 6.2L6.3 10h11.4l-1.2-3.8H7.5z M6.8 15.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z M17.2 15.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z",
  "tabler:plane":
    "M21 15v-2l-7-4.5V4a2 2 0 0 0-4 0v4.5L3 13v2l7-2.2V18l-2 1.5V21l4-1.2 4 1.2v-1.5L14 18v-5.2L21 15z",
  "tabler:compass":
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M16.4 7.6l-2.3 6.5-6.5 2.3 2.3-6.5 6.5-2.3z M12 10.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z",
  "tabler:city":
    "M2 21V9h5V5l6-3v7h4V6h5v15H2z M5 12v2h2v-2H5z M5 16v2h2v-2H5z M10 8v2h2V8h-2z M10 12v2h2v-2h-2z M10 16v2h2v-2h-2z M17 11v2h2v-2h-2z M17 15v2h2v-2h-2z",
  "tabler:eye":
    "M12 5C6.5 5 2 9.4 1 12c1 2.6 5.5 7 11 7s10-4.4 11-7c-1-2.6-5.5-7-11-7z M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z M12 10.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6z",
  "tabler:brain":
    "M11 3a3.5 3.5 0 0 0-3.4 2.7A3.2 3.2 0 0 0 4 8.8c0 .6.2 1.2.5 1.7A3.4 3.4 0 0 0 3 13.3c0 1.4.8 2.6 2 3.1a3.2 3.2 0 0 0 3 4.1 3.3 3.3 0 0 0 3-1.9V3z M13 3v15.6a3.3 3.3 0 0 0 3 1.9 3.2 3.2 0 0 0 3-4.1c1.2-.5 2-1.7 2-3.1 0-1.2-.6-2.2-1.5-2.8.3-.5.5-1.1.5-1.7a3.2 3.2 0 0 0-3.6-3.1A3.5 3.5 0 0 0 13 3z",
  "tabler:ghost":
    "M12 2a8 8 0 0 0-8 8v10.5l3-2.5 2.5 2.5 2.5-2.5 2.5 2.5 2.5-2.5 3 2.5V10a8 8 0 0 0-8-8z M9 10a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z M15 10a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z",
  "tabler:skull":
    "M12 2C7 2 3 5.7 3 10.3c0 2.7 1.3 5 3.4 6.5V20a1 1 0 0 0 1 1h2.2v-2.2h1.6V21h1.6v-2.2h1.6V21h2.2a1 1 0 0 0 1-1v-3.2C19.7 15.3 21 13 21 10.3 21 5.7 17 2 12 2z M8.5 10.2a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2z M15.5 10.2a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2z",
  "tabler:sword":
    "M21 3h-4.5L7.6 11.9 5.5 9.8 4 11.3l2.2 2.2-3.4 3.4L5 19.1l3.4-3.4 2.2 2.2 1.5-1.5-2.1-2.1L18.9 5.4 21 3z",
  "tabler:shield":
    "M12 2L4 5.2v6.1C4 16.5 7.4 20.8 12 22c4.6-1.2 8-5.5 8-10.7V5.2L12 2z",
  "tabler:key":
    "M15 2a7 7 0 0 0-6.6 9.3L2 17.7V22h4.3l1.7-1.7V18h2.3l1.7-1.7V14h1.3A7 7 0 1 0 15 2z M16.8 6a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6z",
  "tabler:lock":
    "M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5z M9 7a3 3 0 0 1 6 0v3H9V7z M12 14a1.7 1.7 0 0 1 1 3.1V19h-2v-1.9a1.7 1.7 0 0 1 1-3.1z",
  "tabler:glass":
    "M6 2h12l-1 6.5a5 5 0 0 1-4 4.3V20h3v2H8v-2h3v-7.2a5 5 0 0 1-4-4.3L6 2z",
  "tabler:flower":
    "M12 2a3.3 3.3 0 0 1 3.2 4.1 3.3 3.3 0 0 1 4.4 4.4 3.3 3.3 0 0 1-1.9 6.1 3.3 3.3 0 0 1-5.7 2.2 3.3 3.3 0 0 1-5.7-2.2 3.3 3.3 0 0 1-1.9-6.1 3.3 3.3 0 0 1 4.4-4.4A3.3 3.3 0 0 1 12 2z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  "tabler:drop":
    "M12 2.2c-.3.3-7 7.6-7 12.6a7 7 0 0 0 14 0c0-5-6.7-12.3-7-12.6z",
};

// Blocklist checked before BOTH curated and Iconify pack lookups.
const STOP_WORDS = new Set([
  "can", "will", "back", "right", "left", "just", "like", "make", "take", "give",
  "get", "go", "do", "be", "have", "know", "say", "one", "way", "time", "day",
  "see", "look", "watch", "man", "men", "thing", "things", "year", "week", "good",
  "bad", "new", "old", "big", "little", "well", "now", "then", "here", "there",
  "where", "when", "what", "who", "why", "how", "still", "even", "ever", "never",
  "always", "really", "maybe", "gonna", "wanna", "gotta", "yeah", "come", "keep",
  "let", "put", "set", "show", "tell", "try", "turn", "use", "want", "need",
  "feel", "seem", "leave", "mean", "play", "move", "live", "hold", "bring", "work",
  "help", "start", "end", "find", "ask", "talk", "open", "close", "check", "call",
  "stop", "change", "wait", "long", "high", "low", "hard", "fast", "slow", "true",
  "real", "free", "full", "best", "last", "next", "first", "same", "own", "more",
  "most", "much", "many", "some", "every", "other", "another", "around", "through",
  "over", "under", "down", "out", "off", "away", "again", "into", "onto", "from",
  "with", "about", "after", "before", "without", "between", "against", "place",
  "part", "point", "case", "fact", "line", "side", "kind", "sort", "bit", "lot",
]);

// Priority curated lyric map (exact/stem synonyms for core poetic words)
const LEXICON: Record<string, { icon: IconId; weight: number }> = {
  // Romance & emotion
  love: { icon: "tabler:heart", weight: 1.0 },
  lover: { icon: "tabler:heart", weight: 0.9 },
  heart: { icon: "tabler:heart", weight: 1.0 },
  heartbeat: { icon: "tabler:heart", weight: 0.95 },
  baby: { icon: "tabler:heart", weight: 0.72 },
  kiss: { icon: "tabler:heart", weight: 0.9 },
  darling: { icon: "tabler:heart", weight: 0.85 },
  soul: { icon: "tabler:heart", weight: 0.82 },
  romance: { icon: "tabler:heart", weight: 0.9 },
  heartbreak: { icon: "tabler:heart-broken", weight: 1.0 },
  broken: { icon: "tabler:heart-broken", weight: 0.92 },
  shatter: { icon: "tabler:heart-broken", weight: 0.9 },
  alone: { icon: "tabler:heart-broken", weight: 0.76 },
  lonely: { icon: "tabler:heart-broken", weight: 0.82 },
  miss: { icon: "tabler:heart-broken", weight: 0.72 },
  tear: { icon: "tabler:drop", weight: 1.0 },
  cry: { icon: "tabler:drop", weight: 0.95 },
  weep: { icon: "tabler:drop", weight: 0.9 },
  bleed: { icon: "tabler:drop", weight: 0.88 },
  water: { icon: "tabler:drop", weight: 0.85 },
  drop: { icon: "tabler:drop", weight: 0.78 },

  // Fire & energy
  fire: { icon: "tabler:flame", weight: 1.0 },
  flame: { icon: "tabler:flame", weight: 1.0 },
  burn: { icon: "tabler:flame", weight: 0.95 },
  blaze: { icon: "tabler:flame", weight: 0.92 },
  smoke: { icon: "tabler:flame", weight: 0.84 },
  ash: { icon: "tabler:flame", weight: 0.8 },
  hot: { icon: "tabler:flame", weight: 0.76 },
  heat: { icon: "tabler:flame", weight: 0.82 },
  lit: { icon: "tabler:flame", weight: 0.78 },
  spark: { icon: "tabler:sparkles", weight: 1.0 },
  magic: { icon: "tabler:sparkles", weight: 0.95 },
  shine: { icon: "tabler:sparkles", weight: 0.9 },
  glow: { icon: "tabler:sparkles", weight: 0.9 },
  glitter: { icon: "tabler:sparkles", weight: 0.9 },
  flash: { icon: "tabler:bolt", weight: 0.96 },
  light: { icon: "tabler:sparkles", weight: 0.84 },
  lights: { icon: "tabler:sparkles", weight: 0.88 },
  lightning: { icon: "tabler:bolt", weight: 1.0 },
  thunder: { icon: "tabler:bolt", weight: 0.96 },
  electric: { icon: "tabler:bolt", weight: 0.95 },
  shock: { icon: "tabler:bolt", weight: 0.88 },
  power: { icon: "tabler:bolt", weight: 0.84 },
  energy: { icon: "tabler:bolt", weight: 0.86 },

  // Weather & nature
  rain: { icon: "tabler:cloud-rain", weight: 1.0 },
  storm: { icon: "tabler:cloud-rain", weight: 0.95 },
  cloud: { icon: "tabler:cloud-rain", weight: 0.85 },
  pour: { icon: "tabler:cloud-rain", weight: 0.8 },
  sun: { icon: "tabler:sun", weight: 1.0 },
  sunrise: { icon: "tabler:sun", weight: 0.95 },
  sunset: { icon: "tabler:sun", weight: 0.95 },
  summer: { icon: "tabler:sun", weight: 0.86 },
  morning: { icon: "tabler:sun", weight: 0.8 },
  daylight: { icon: "tabler:sun", weight: 0.88 },
  gold: { icon: "tabler:sun", weight: 0.76 },
  snow: { icon: "tabler:snowflake", weight: 1.0 },
  ice: { icon: "tabler:snowflake", weight: 0.95 },
  cold: { icon: "tabler:snowflake", weight: 0.88 },
  freeze: { icon: "tabler:snowflake", weight: 0.9 },
  winter: { icon: "tabler:snowflake", weight: 0.92 },
  frost: { icon: "tabler:snowflake", weight: 0.92 },
  wind: { icon: "tabler:wind", weight: 0.95 },
  breeze: { icon: "tabler:wind", weight: 0.9 },
  breathe: { icon: "tabler:wind", weight: 0.82 },
  breath: { icon: "tabler:wind", weight: 0.82 },
  wave: { icon: "tabler:wave", weight: 0.95 },
  ocean: { icon: "tabler:wave", weight: 0.95 },
  sea: { icon: "tabler:wave", weight: 0.86 },
  tide: { icon: "tabler:wave", weight: 0.9 },
  drown: { icon: "tabler:wave", weight: 0.88 },
  leaf: { icon: "tabler:leaf", weight: 1.0 },
  fall: { icon: "tabler:leaf", weight: 0.76 },
  tree: { icon: "tabler:leaf", weight: 0.84 },
  forest: { icon: "tabler:leaf", weight: 0.88 },
  rose: { icon: "tabler:flower", weight: 1.0 },
  flower: { icon: "tabler:flower", weight: 1.0 },
  bloom: { icon: "tabler:flower", weight: 0.92 },
  petal: { icon: "tabler:flower", weight: 0.94 },
  mountain: { icon: "tabler:mountain", weight: 1.0 },
  climb: { icon: "tabler:mountain", weight: 0.8 },
  peak: { icon: "tabler:mountain", weight: 0.88 },

  // Space & night
  moon: { icon: "tabler:moon", weight: 1.0 },
  midnight: { icon: "tabler:moon", weight: 0.96 },
  night: { icon: "tabler:moon", weight: 0.88 },
  dark: { icon: "tabler:moon", weight: 0.78 },
  shadow: { icon: "tabler:moon", weight: 0.82 },
  star: { icon: "tabler:star", weight: 1.0 },
  sky: { icon: "tabler:star", weight: 0.88 },
  heaven: { icon: "tabler:star", weight: 0.88 },
  angel: { icon: "tabler:feather", weight: 0.96 },
  dream: { icon: "tabler:moon", weight: 0.84 },
  world: { icon: "tabler:planet", weight: 0.86 },
  planet: { icon: "tabler:planet", weight: 1.0 },
  earth: { icon: "tabler:planet", weight: 0.92 },
  space: { icon: "tabler:planet", weight: 0.94 },
  universe: { icon: "tabler:planet", weight: 0.95 },
  galaxy: { icon: "tabler:planet", weight: 0.95 },
  orbit: { icon: "tabler:planet", weight: 0.94 },
  rocket: { icon: "tabler:rocket", weight: 1.0 },
  blast: { icon: "tabler:rocket", weight: 0.86 },
  fly: { icon: "tabler:feather", weight: 0.92 },
  wing: { icon: "tabler:feather", weight: 0.95 },
  feather: { icon: "tabler:feather", weight: 1.0 },
  bird: { icon: "tabler:feather", weight: 0.9 },
  float: { icon: "tabler:feather", weight: 0.84 },

  // Time (functional words like "time" / "wait" live in STOP_WORDS)
  clock: { icon: "tabler:clock", weight: 1.0 },
  hour: { icon: "tabler:clock", weight: 0.88 },
  minute: { icon: "tabler:clock", weight: 0.86 },
  second: { icon: "tabler:clock", weight: 0.72 },
  forever: { icon: "tabler:hourglass", weight: 0.92 },
  past: { icon: "tabler:hourglass", weight: 0.78 },
  fade: { icon: "tabler:hourglass", weight: 0.82 },

  // Music
  music: { icon: "tabler:music", weight: 1.0 },
  song: { icon: "tabler:music", weight: 0.94 },
  sing: { icon: "tabler:mic", weight: 0.92 },
  melody: { icon: "tabler:music", weight: 0.94 },
  beat: { icon: "tabler:headphones", weight: 0.88 },
  rhythm: { icon: "tabler:music", weight: 0.9 },
  sound: { icon: "tabler:headphones", weight: 0.85 },
  voice: { icon: "tabler:mic", weight: 0.9 },
  mic: { icon: "tabler:mic", weight: 1.0 },
  scream: { icon: "tabler:mic", weight: 0.86 },
  dance: { icon: "tabler:music", weight: 0.86 },

  // Wealth & royalty
  crown: { icon: "tabler:crown", weight: 1.0 },
  king: { icon: "tabler:crown", weight: 0.96 },
  queen: { icon: "tabler:crown", weight: 0.96 },
  royal: { icon: "tabler:crown", weight: 0.92 },
  throne: { icon: "tabler:crown", weight: 0.94 },
  diamond: { icon: "tabler:diamond", weight: 1.0 },
  jewel: { icon: "tabler:diamond", weight: 0.94 },
  chain: { icon: "tabler:diamond", weight: 0.82 },
  crystal: { icon: "tabler:diamond", weight: 0.9 },
  money: { icon: "tabler:coin", weight: 0.96 },
  cash: { icon: "tabler:coin", weight: 0.95 },
  rich: { icon: "tabler:coin", weight: 0.88 },
  dollar: { icon: "tabler:coin", weight: 0.92 },
  paid: { icon: "tabler:coin", weight: 0.82 },

  // Movement & city
  car: { icon: "tabler:car", weight: 0.96 },
  drive: { icon: "tabler:car", weight: 0.9 },
  ride: { icon: "tabler:car", weight: 0.84 },
  wheel: { icon: "tabler:car", weight: 0.86 },
  road: { icon: "tabler:compass", weight: 0.86 },
  plane: { icon: "tabler:plane", weight: 1.0 },
  jet: { icon: "tabler:plane", weight: 0.96 },
  lost: { icon: "tabler:compass", weight: 0.88 },
  map: { icon: "tabler:compass", weight: 0.92 },
  home: { icon: "tabler:city", weight: 0.8 },
  city: { icon: "tabler:city", weight: 1.0 },
  street: { icon: "tabler:city", weight: 0.86 },
  town: { icon: "tabler:city", weight: 0.84 },

  // Body, mind, mystery & symbols
  eye: { icon: "tabler:eye", weight: 1.0 },
  blind: { icon: "tabler:eye", weight: 0.88 },
  vision: { icon: "tabler:eye", weight: 0.9 },
  mind: { icon: "tabler:brain", weight: 0.96 },
  brain: { icon: "tabler:brain", weight: 1.0 },
  think: { icon: "tabler:brain", weight: 0.76 },
  memory: { icon: "tabler:brain", weight: 0.88 },
  ghost: { icon: "tabler:ghost", weight: 1.0 },
  spirit: { icon: "tabler:ghost", weight: 0.9 },
  haunt: { icon: "tabler:ghost", weight: 0.94 },
  skull: { icon: "tabler:skull", weight: 1.0 },
  dead: { icon: "tabler:skull", weight: 0.9 },
  die: { icon: "tabler:skull", weight: 0.88 },
  death: { icon: "tabler:skull", weight: 0.94 },
  bone: { icon: "tabler:skull", weight: 0.9 },
  fight: { icon: "tabler:sword", weight: 0.88 },
  war: { icon: "tabler:sword", weight: 0.92 },
  blade: { icon: "tabler:sword", weight: 0.95 },
  cut: { icon: "tabler:sword", weight: 0.76 },
  save: { icon: "tabler:shield", weight: 0.82 },
  guard: { icon: "tabler:shield", weight: 0.88 },
  armor: { icon: "tabler:shield", weight: 0.94 },
  key: { icon: "tabler:key", weight: 1.0 },
  unlock: { icon: "tabler:key", weight: 0.92 },
  secret: { icon: "tabler:key", weight: 0.84 },
  lock: { icon: "tabler:lock", weight: 1.0 },
  prison: { icon: "tabler:lock", weight: 0.92 },
  trap: { icon: "tabler:lock", weight: 0.86 },
  wine: { icon: "tabler:glass", weight: 0.96 },
  drink: { icon: "tabler:glass", weight: 0.88 },
  glass: { icon: "tabler:glass", weight: 0.92 },
  champagne: { icon: "tabler:glass", weight: 0.96 },
  party: { icon: "tabler:sparkles", weight: 0.84 },
};

const ICON_CATEGORY: Record<string, string> = {
  "tabler:heart": "romance",
  "tabler:heart-broken": "emotion",
  "tabler:flame": "fire",
  "tabler:sparkles": "energy",
  "tabler:bolt": "energy",
  "tabler:cloud-rain": "weather",
  "tabler:sun": "weather",
  "tabler:moon": "night",
  "tabler:star": "space",
  "tabler:snowflake": "weather",
  "tabler:wind": "weather",
  "tabler:wave": "nature",
  "tabler:leaf": "nature",
  "tabler:mountain": "nature",
  "tabler:planet": "space",
  "tabler:rocket": "space",
  "tabler:feather": "air",
  "tabler:clock": "time",
  "tabler:hourglass": "time",
  "tabler:music": "music",
  "tabler:headphones": "music",
  "tabler:mic": "music",
  "tabler:crown": "wealth",
  "tabler:diamond": "wealth",
  "tabler:coin": "wealth",
  "tabler:car": "movement",
  "tabler:plane": "movement",
  "tabler:compass": "movement",
  "tabler:city": "city",
  "tabler:eye": "body",
  "tabler:brain": "mind",
  "tabler:ghost": "mystery",
  "tabler:skull": "mystery",
  "tabler:sword": "conflict",
  "tabler:shield": "protection",
  "tabler:key": "symbol",
  "tabler:lock": "symbol",
  "tabler:glass": "celebration",
  "tabler:flower": "nature",
  "tabler:drop": "emotion",
};

// Preferred Nieobie equivalents for curated Tabler concepts
const TABLER_TO_NIEOBIE: Record<string, IconId> = {
  "tabler:heart": "nieobie:heart",
  "tabler:heart-broken": "nieobie:heart-break",
  "tabler:flame": "nieobie:fire",
  "tabler:bolt": "nieobie:lightning",
  "tabler:cloud-rain": "nieobie:rain",
  "tabler:sun": "nieobie:sun",
  "tabler:star": "nieobie:star",
  "tabler:wind": "nieobie:wind",
  "tabler:mountain": "nieobie:mountain",
  "tabler:rocket": "nieobie:rocket",
  "tabler:clock": "nieobie:clock",
  "tabler:music": "nieobie:music",
  "tabler:mic": "nieobie:mic",
  "tabler:crown": "nieobie:crown",
  "tabler:diamond": "nieobie:diamond",
  "tabler:coin": "nieobie:coin",
  "tabler:plane": "nieobie:plane",
  "tabler:compass": "nieobie:compass",
  "tabler:ghost": "nieobie:ghost",
  "tabler:skull": "nieobie:skull",
  "tabler:sword": "nieobie:sword",
  "tabler:shield": "nieobie:shield",
  "tabler:key": "nieobie:key",
  "tabler:lock": "nieobie:lock",
  "tabler:flower": "nieobie:flower",
  "tabler:drop": "nieobie:water",
};

const renderCache = new Map<IconId, IconRenderData>();
let packedIndex: PackedIconIndex | null = null;
const packedMetaById = new Map<string, PackedIconEntry>();
let packLoadStarted = false;

function ensurePackLoaded(): void {
  if (packLoadStarted) return;
  packLoadStarted = true;
  void fetch(iconIndexUrl)
    .then((res) => (res.ok ? (res.json() as Promise<PackedIconIndex>) : null))
    .then((data) => {
      if (!data || !Array.isArray(data.icons) || !data.index) return;
      packedIndex = data;
      for (const entry of data.icons) {
        packedMetaById.set(entry[0], entry);
      }
    })
    .catch((err) => {
      console.warn("[iconMatcher] failed to load icon-index.json:", err);
    });
}

// Start non-blocking fetch immediately on module import; tabler:* overrides work right away.
ensurePackLoaded();

export function getIconRenderData(id: IconId): IconRenderData | null {
  const cached = renderCache.get(id);
  if (cached) return cached;

  const tablerPath = TABLER_SVG_PATHS[id];
  if (tablerPath) {
    const data: IconRenderData = {
      path: new Path2D(tablerPath),
      width: 24,
      height: 24,
      fillRule: "evenodd",
    };
    renderCache.set(id, data);
    return data;
  }

  const packed = packedMetaById.get(id);
  if (packed) {
    const rawPath = new Path2D(packed[4]);
    const minX = packed[5] ?? 0;
    const minY = packed[6] ?? 0;
    let path = rawPath;
    if ((minX !== 0 || minY !== 0) && typeof DOMMatrix !== "undefined") {
      path = new Path2D();
      path.addPath(rawPath, new DOMMatrix().translate(-minX, -minY));
    }
    const data: IconRenderData = {
      path,
      width: packed[1],
      height: packed[2],
      fillRule: packed[3] === 1 ? "evenodd" : "nonzero",
    };
    renderCache.set(id, data);
    return data;
  }

  return null;
}

const MIN_MATCH_SCORE = 0.78;

function cleanWord(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/['’]s$/u, "")
    .replace(/[^a-z]/g, "");
}

function buildStems(w: string): string[] {
  const stems: string[] = [];
  if (w.endsWith("ing") && w.length > 5) stems.push(w.slice(0, -3), `${w.slice(0, -3)}e`);
  if (w.endsWith("ies") && w.length > 4) stems.push(`${w.slice(0, -3)}y`);
  if (w.endsWith("es") && w.length > 4) stems.push(w.slice(0, -2));
  if (w.endsWith("ed") && w.length > 4) stems.push(w.slice(0, -2), w.slice(0, -1));
  if (w.endsWith("s") && w.length > 3) stems.push(w.slice(0, -1));
  return stems;
}

function categoryForId(id: IconId): string {
  const curated = ICON_CATEGORY[id];
  if (curated) return curated;
  if (id.startsWith("nieobie:")) return "nieobie";
  if (id.startsWith("game:")) return "game-icons";
  if (id.startsWith("mdi:")) return "mdi";
  return "tabler";
}

function preferNieobie(tablerId: IconId): IconId {
  const nieobieId = TABLER_TO_NIEOBIE[tablerId];
  if (nieobieId && packedMetaById.has(nieobieId)) {
    return nieobieId;
  }
  return tablerId;
}

function scoreWord(
  rawWord: string,
  pack?: LanguagePack
): { icon: IconId; stem: string; category: string; score: number } | null {
  if (isNsfwWord(rawWord, pack)) return null;

  // Map non-English words to canonical English icon keywords through the pack pipeline
  let lookupWord = rawWord;
  if (pack && pack.code !== "en") {
    const mapped = lookupPackIconKeyword(rawWord, pack);
    if (mapped) {
      lookupWord = mapped;
    }
  }

  const w = cleanWord(lookupWord);
  if (w.length < 3) return null;
  if (STOP_WORDS.has(w)) return null;

  const stems = buildStems(w);

  // 1. Primary Nieobie Free Icon Pack (`nieobie:*`)
  if (packedIndex) {
    const exactPack = packedIndex.index[w];
    if (exactPack) {
      const entry = packedIndex.icons[exactPack[0]];
      if (entry && entry[0].startsWith("nieobie:")) {
        return {
          icon: entry[0],
          stem: w,
          category: categoryForId(entry[0]),
          score: exactPack[1] * 1.2,
        };
      }
    }

    for (const s of stems) {
      if (STOP_WORDS.has(s)) continue;
      const packHit = packedIndex.index[s];
      if (packHit) {
        const entry = packedIndex.icons[packHit[0]];
        if (entry && entry[0].startsWith("nieobie:")) {
          return {
            icon: entry[0],
            stem: s,
            category: categoryForId(entry[0]),
            score: packHit[1] * 1.08,
          };
        }
      }
    }
  }

  // 2. Curated poetic lexicon (preferring Nieobie equivalent, falling back to Tabler)
  const exactCurated = LEXICON[w];
  if (exactCurated) {
    const icon = preferNieobie(exactCurated.icon);
    return {
      icon,
      stem: w,
      category: categoryForId(icon),
      score: exactCurated.weight * 1.15,
    };
  }

  for (const s of stems) {
    if (STOP_WORDS.has(s)) continue;
    const hit = LEXICON[s];
    if (hit) {
      const icon = preferNieobie(hit.icon);
      return {
        icon,
        stem: s,
        category: categoryForId(icon),
        score: hit.weight * 1.02,
      };
    }
  }

  // 3. Fallback Iconify index (`game:*` + `mdi:*`)
  if (packedIndex) {
    const exactPack = packedIndex.index[w];
    if (exactPack) {
      const entry = packedIndex.icons[exactPack[0]];
      if (entry) {
        return {
          icon: entry[0],
          stem: w,
          category: categoryForId(entry[0]),
          score: exactPack[1],
        };
      }
    }

    for (const s of stems) {
      if (STOP_WORDS.has(s)) continue;
      const packHit = packedIndex.index[s];
      if (packHit) {
        const entry = packedIndex.icons[packHit[0]];
        if (entry) {
          return {
            icon: entry[0],
            stem: s,
            category: categoryForId(entry[0]),
            score: packHit[1] * 0.92,
          };
        }
      }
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
  marginX: number,
  pack?: LanguagePack,
  isRtl = false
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
      const hit = scoreWord(wm.text, pack);
      if (!hit || hit.score < MIN_MATCH_SCORE) continue;
      if (!best || hit.score > best.score) {
        const wordCenterOffset = wm.xOffset + wm.width * 0.5;
        const fracInRow = Math.max(
          0,
          Math.min(1, isRtl ? 1 - wordCenterOffset / safeRowW : wordCenterOffset / safeRowW)
        );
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
