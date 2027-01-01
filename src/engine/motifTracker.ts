import {
  detectLanguagePack,
  isPackFunctionWord,
  normalizeForPack,
  segmentLine,
  type LanguagePack,
} from "./languages";

export interface MotifWinner {
  phrase: string;
  tokens: string[];
  count: number;
}

export interface MotifWordLike {
  text: string;
  xOffset: number;
  width: number;
  isParen: boolean;
}

export interface MotifSpan {
  startX: number;
  endX: number;
  startWordIdx: number;
}

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "but", "or", "so", "to", "of", "in", "on", "at",
  "for", "with", "is", "it", "be", "as", "by", "from", "that", "this", "i",
  "you", "me", "my", "we", "our", "they", "them", "their", "he", "him", "his",
  "she", "her", "im", "dont", "cant", "its", "was", "were", "are", "isnt",
  "arent", "wasnt", "werent", "not", "no", "nor", "just", "like", "yeah", "yea",
  "yes", "oh", "ooh", "uh", "ah", "ayy", "aye", "hey", "la", "na", "da", "woah",
  "whoa", "youre", "thats", "wont", "aint", "ive", "ill", "id", "yall", "gonna",
  "wanna", "gotta", "did", "does", "do", "have", "has", "had", "will", "would",
  "could", "should", "can", "may", "might", "if", "when", "then", "than", "up",
  "out", "all", "one", "get", "got", "let", "now", "how", "what", "who", "why",
  "where", "which", "your", "us", "too", "very", "much", "more", "some", "any",
  "into", "over", "back", "down", "here", "there", "been", "being", "about",
  "because", "before", "after", "while", "through", "between", "even", "still",
  "well", "only", "also", "then", "know", "said", "say", "make", "made",
]);

function normalizeToken(raw: string): string {
  // Strip quotes/punctuation; collapse apostrophes so contractions filter cleanly ("don't" -> "dont")
  return raw
    .toLowerCase()
    .replace(/['’‘]/g, "")
    .replace(/^[^a-z0-9\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff\u0900-\u097f\u0980-\u09ff\u4e00-\u9fff]+|[^a-z0-9\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff\u0900-\u097f\u0980-\u09ff\u4e00-\u9fff]+$/g, "");
}

function isMeaningfulToken(tok: string, pack?: LanguagePack): boolean {
  const activePack = pack;
  const minLen =
    activePack?.script === "cjk"
      ? 1
      : activePack && activePack.script !== "latin" && activePack.script !== "cyrillic"
        ? 2
        : 3;
  if (tok.length < minLen) return false;
  if (activePack && activePack.code !== "en") {
    return !isPackFunctionWord(tok, activePack);
  }
  return !STOP_WORDS.has(tok);
}

/**
 * Strips parenthetical ad-libs and returns normalized lowercase word tokens.
 */
export function normalizeLineTokens(rawLine: string): string[] {
  const withoutParens = rawLine.replace(/\([^)]*\)/g, " ");
  return withoutParens
    .split(/\s+/)
    .map(normalizeToken)
    .filter((t) => t.length > 0);
}

const MIN_MOTIF_COUNT = 3; // must appear MORE than twice (> 2)

/**
 * Tracks word and 2–4 word phrase repetitions across the active track and selects
 * at most ONE winning motif to receive the graphite-pencil underline.
 */
export class MotifTracker {
  private counts = new Map<string, { tokens: string[]; count: number }>();
  private winner: MotifWinner | null = null;
  private lastLoggedKey = "";

  reset(): void {
    this.counts.clear();
    this.winner = null;
    this.lastLoggedKey = "";
  }

  getWinner(): MotifWinner | null {
    return this.winner;
  }

  observeLine(rawLine: string): MotifWinner | null {
    const pack = detectLanguagePack(rawLine);
    const withoutParens = rawLine.replace(/\([^)]*\)/g, " ");
    const tokens = (pack.code === "en"
      ? normalizeLineTokens(rawLine)
      : segmentLine(withoutParens, pack).map((t) => normalizeForPack(t, pack)).filter(Boolean));
    if (tokens.length === 0) return this.winner;

    // Count unique n-grams (1..4) once per line so one line repeating "la la la" doesn't flood counts
    const seenOnLine = new Set<string>();

    // Single meaningful words
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (!isMeaningfulToken(t, pack)) continue;
      const key = t;
      if (!seenOnLine.has(key)) {
        seenOnLine.add(key);
        const prev = this.counts.get(key);
        if (prev) prev.count += 1;
        else this.counts.set(key, { tokens: [t], count: 1 });
      }
    }

    // 2–4 word phrases containing at least one meaningful word, trimmed of bare glue edges
    for (let n = 2; n <= 4; n++) {
      for (let i = 0; i <= tokens.length - n; i++) {
        const slice = tokens.slice(i, i + n);
        if (!isMeaningfulToken(slice[0], pack) || !isMeaningfulToken(slice[n - 1], pack)) continue;
        const key = slice.join(" ");
        if (!seenOnLine.has(key)) {
          seenOnLine.add(key);
          const prev = this.counts.get(key);
          if (prev) prev.count += 1;
          else this.counts.set(key, { tokens: slice, count: 1 });
        }
      }
    }

    this.recomputeWinner();
    return this.winner;
  }

  private recomputeWinner(): void {
    const candidates: { key: string; tokens: string[]; count: number }[] = [];
    for (const [key, entry] of this.counts.entries()) {
      if (entry.count >= MIN_MOTIF_COUNT) {
        candidates.push({ key, tokens: entry.tokens, count: entry.count });
      }
    }

    if (candidates.length === 0) {
      this.winner = null;
      return;
    }

    // Primary sort by count desc; secondary by phrase length desc
    candidates.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return b.tokens.length - a.tokens.length;
    });

    // If a longer phrase nearly matches or ties the top count (>= 85%), prefer the hook phrase
    let chosen = candidates[0];
    if (chosen.tokens.length === 1) {
      const topWord = chosen.tokens[0];
      const topCount = chosen.count;
      const betterPhrase = candidates.find(
        (c) =>
          c.tokens.length >= 2 &&
          c.count >= Math.max(MIN_MOTIF_COUNT, Math.ceil(topCount * 0.85)) &&
          c.tokens.includes(topWord)
      );
      if (betterPhrase) {
        chosen = betterPhrase;
      }
    }

    this.winner = {
      phrase: chosen.key,
      tokens: chosen.tokens,
      count: chosen.count,
    };

    const logKey = `${chosen.key}|${chosen.count}`;
    if (logKey !== this.lastLoggedKey) {
      this.lastLoggedKey = logKey;
      console.debug(`[motif] "${chosen.key}" (${chosen.count}x)`);
    }
  }
}

/**
 * Finds the first contiguous match of `motifTokens` inside a row's non-paren words,
 * trimming trailing punctuation from `endX` so the underline sits cleanly under letters.
 */
export function findMotifSpanOnRow(
  rowWords: readonly MotifWordLike[],
  motifTokens: readonly string[],
  measureText: (s: string) => number
): MotifSpan | null {
  const mLen = motifTokens.length;
  if (mLen === 0 || rowWords.length < mLen) return null;

  for (let i = 0; i <= rowWords.length - mLen; i++) {
    let matched = true;
    for (let j = 0; j < mLen; j++) {
      const wm = rowWords[i + j];
      if (wm.isParen) {
        matched = false;
        break;
      }
      if (normalizeToken(wm.text) !== motifTokens[j]) {
        matched = false;
        break;
      }
    }
    if (!matched) continue;

    const first = rowWords[i];
    const last = rowWords[i + mLen - 1];

    // Trim leading quotes/punctuation from startX
    const leadMatch = /^[^a-zA-Z0-9\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff\u0900-\u097f\u0980-\u09ff\u4e00-\u9fff]+/.exec(first.text);
    const leadTrimW = leadMatch ? measureText(leadMatch[0]) : 0;

    // Trim trailing punctuation/quotes from endX
    const trailMatch = /[^a-zA-Z0-9\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff\u0900-\u097f\u0980-\u09ff\u4e00-\u9fff]+$/.exec(last.text);
    const trailTrimW = trailMatch ? measureText(trailMatch[0]) : 0;

    const startX = first.xOffset + Math.min(first.width * 0.25, leadTrimW);
    const endX = last.xOffset + last.width - Math.min(last.width * 0.35, trailTrimW);
    if (endX <= startX + 4) continue;

    return { startX, endX, startWordIdx: i };
  }

  return null;
}

// Cached graphite-tooth CanvasPatterns keyed by fgHex (zero per-frame pixel loops)
const graphitePatternCache = new Map<string, CanvasPattern | null>();

function getGraphitePattern(ctx: CanvasRenderingContext2D, fgHex: string): CanvasPattern | null {
  const cached = graphitePatternCache.get(fgHex);
  if (cached !== undefined) return cached;

  const size = 64;
  const tile = document.createElement("canvas");
  tile.width = size;
  tile.height = size;
  const tctx = tile.getContext("2d");
  if (!tctx) {
    graphitePatternCache.set(fgHex, null);
    return null;
  }

  // Parse hex color cleanly
  const clean = fgHex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean;
  const n = Number.parseInt(full, 16);
  const r = Number.isNaN(n) ? 244 : (n >> 16) & 255;
  const g = Number.isNaN(n) ? 242 : (n >> 8) & 255;
  const b = Number.isNaN(n) ? 238 : n & 255;

  const img = tctx.createImageData(size, size);
  const data = img.data;
  let seed = 0x51a7c3d9;
  for (let i = 0; i < data.length; i += 4) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const v = (seed >>> 24) & 0xff;
    // Organic paper-tooth break-up: mostly solid pigment with soft tiny grain voids
    const alpha = v < 46 ? 95 : v < 95 ? 185 : 255;
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = alpha;
  }
  tctx.putImageData(img, 0, 0);

  const pat = ctx.createPattern(tile, "repeat");
  graphitePatternCache.set(fgHex, pat);
  return pat;
}

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) | 0;
    return ((s >>> 0) % 10000) / 10000;
  };
}

/**
 * Draws a thicker, static hand-drawn graphite-pencil underline synced left-to-right
 * to the lyric sweep (`drawProgress` in [0, 1]).
 */
export function drawGraphiteUnderline(
  ctx: CanvasRenderingContext2D,
  startX: number,
  endX: number,
  y: number,
  fontSize: number,
  fgHex: string,
  drawProgress: number,
  seed: number,
  isRtl = false
): void {
  const p = Math.max(0, Math.min(1, drawProgress));
  if (p <= 0.01) return;

  const spanW = endX - startX;
  if (spanW < 6) return;

  const rand = seededRand(seed);

  // Slight natural pencil overshoot on both ends
  const x0 = startX - Math.min(8, fontSize * 0.05);
  const x1 = endX + Math.min(10, fontSize * 0.065);
  const drawSpan = x1 - x0;

  const segCount = Math.max(7, Math.min(18, Math.round(spanW / 24)));
  const arch = (rand() - 0.5) * Math.min(5.5, fontSize * 0.045);
  const slant = (rand() - 0.5) * Math.min(4.5, fontSize * 0.038);
  const wobbleAmp = Math.min(3.5, Math.max(1.4, fontSize * 0.028));
  const startFlick = (rand() - 0.5) * Math.min(3.5, fontSize * 0.025);
  const endFlick = (rand() - 0.5) * Math.min(4.0, fontSize * 0.03);

  const basePts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= segCount; i++) {
    const t = i / segCount;
    const x = x0 + drawSpan * t + (i > 0 && i < segCount ? (rand() - 0.5) * 3.0 : 0);
    const archOffset = Math.sin(t * Math.PI) * arch;
    const slantOffset = (t - 0.5) * slant;
    const wobble =
      i === 0 ? startFlick : i === segCount ? endFlick : (rand() - 0.5) * wobbleAmp * 2;
    basePts.push({
      x,
      y: y + archOffset + slantOffset + wobble,
    });
  }

  const baseThickness = Math.max(3.2, Math.min(7.6, fontSize * 0.062));
  const pat = getGraphitePattern(ctx, fgHex);

  ctx.save();
  // Stepped reading-direction sweep reveal clip (LTR or RTL)
  const clipW = (x1 - x0 + 12) * p;
  const clipX = isRtl ? x1 + 6 - clipW : x0 - 6;
  ctx.beginPath();
  ctx.rect(clipX, y - baseThickness * 5 - 18, clipW, baseThickness * 10 + 36);
  ctx.clip();

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = pat ?? fgHex;

  // 3 overlapping hand-drawn graphite passes for chunky pencil texture & double-sketched weight
  const passes = [
    { dy: 0, widthMul: 1.0, alpha: 0.72, drift: 0, trimStart: 0, trimEnd: 0 },
    { dy: baseThickness * 0.32, widthMul: 0.72, alpha: 0.44, drift: 1.8, trimStart: 1, trimEnd: 1 },
    { dy: -baseThickness * 0.26, widthMul: 0.52, alpha: 0.30, drift: 1.4, trimStart: 0, trimEnd: 0 },
  ];

  for (let i = 0; i < passes.length; i++) {
    const pass = passes[i];
    const startIdx = Math.min(basePts.length - 2, pass.trimStart);
    const endIdx = Math.max(startIdx + 1, basePts.length - 1 - pass.trimEnd);
    const pts: Array<{ x: number; y: number }> = [];
    for (let j = startIdx; j <= endIdx; j++) {
      const dx = pass.drift > 0 ? (rand() - 0.5) * pass.drift : 0;
      const dy = pass.dy + (pass.drift > 0 ? (rand() - 0.5) * pass.drift : 0);
      pts.push({ x: basePts[j].x + dx, y: basePts[j].y + dy });
    }
    if (pts.length < 2) continue;

    ctx.save();
    ctx.globalAlpha *= pass.alpha;
    ctx.lineWidth = baseThickness * pass.widthMul;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let j = 1; j < pts.length - 1; j++) {
      const midX = (pts[j].x + pts[j + 1].x) * 0.5;
      const midY = (pts[j].y + pts[j + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[j].x, pts[j].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}
