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
    .replace(/^[^a-z0-9\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff]+|[^a-z0-9\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff]+$/g, "");
}

function isMeaningfulToken(tok: string): boolean {
  return tok.length >= 3 && !STOP_WORDS.has(tok);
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
    const tokens = normalizeLineTokens(rawLine);
    if (tokens.length === 0) return this.winner;

    // Count unique n-grams (1..4) once per line so one line repeating "la la la" doesn't flood counts
    const seenOnLine = new Set<string>();

    // Single meaningful words
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (!isMeaningfulToken(t)) continue;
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
        if (!isMeaningfulToken(slice[0]) || !isMeaningfulToken(slice[n - 1])) continue;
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
    const leadMatch = /^[^a-zA-Z0-9\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff]+/.exec(first.text);
    const leadTrimW = leadMatch ? measureText(leadMatch[0]) : 0;

    // Trim trailing punctuation/quotes from endX
    const trailMatch = /[^a-zA-Z0-9\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff]+$/.exec(last.text);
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
 * Draws a smooth, slightly bowed, deterministic graphite-pencil underline synced
 * left-to-right to the feathered lyric sweep (`drawProgress` in [0, 1]).
 */
export function drawGraphiteUnderline(
  ctx: CanvasRenderingContext2D,
  startX: number,
  endX: number,
  y: number,
  fontSize: number,
  fgHex: string,
  drawProgress: number,
  seed: number
): void {
  const p = Math.max(0, Math.min(1, drawProgress));
  if (p <= 0.01) return;

  const spanW = endX - startX;
  if (spanW < 6) return;

  const rand = seededRand(seed);
  const bow = (rand() - 0.5) * Math.min(6, fontSize * 0.055);
  const endDrop = (rand() - 0.5) * Math.min(4, fontSize * 0.032);
  const cp1x = startX + spanW * (0.28 + (rand() - 0.5) * 0.08);
  const cp1y = y + bow + (rand() - 0.5) * 2.2;
  const cp2x = startX + spanW * (0.72 + (rand() - 0.5) * 0.08);
  const cp2y = y - bow * 0.55 + endDrop * 0.5 + (rand() - 0.5) * 2.2;

  const baseThickness = Math.max(2.0, Math.min(5.2, fontSize * 0.042));
  const pat = getGraphitePattern(ctx, fgHex);

  ctx.save();
  // Smooth left-to-right sweep reveal clip
  ctx.beginPath();
  ctx.rect(startX - 4, y - baseThickness * 4 - 6, (spanW + 8) * p, baseThickness * 8 + 16);
  ctx.clip();

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = pat ?? fgHex;

  // 3 tight overlapping graphite passes for natural pencil texture & weight
  const passes = [
    { dy: 0, widthMul: 1.0, alpha: 0.54 },
    { dy: baseThickness * 0.36, widthMul: 0.68, alpha: 0.34 },
    { dy: -baseThickness * 0.28, widthMul: 0.52, alpha: 0.26 },
  ];

  for (let i = 0; i < passes.length; i++) {
    const pass = passes[i];
    const jitterStart = (rand() - 0.5) * 1.4;
    const jitterEnd = (rand() - 0.5) * 1.4;
    ctx.save();
    ctx.globalAlpha *= pass.alpha;
    ctx.lineWidth = baseThickness * pass.widthMul;
    ctx.beginPath();
    ctx.moveTo(startX + jitterStart, y + pass.dy);
    ctx.bezierCurveTo(
      cp1x,
      cp1y + pass.dy,
      cp2x,
      cp2y + pass.dy,
      endX + jitterEnd,
      y + endDrop + pass.dy * 0.7
    );
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}
