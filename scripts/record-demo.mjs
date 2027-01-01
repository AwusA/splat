import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { chromium } from "playwright";

const DEFAULT_VIEWPORT_WIDTH = 1280;
const DEFAULT_VIEWPORT_HEIGHT = 720;
const SHORTS_WIDTH = 1080;
const SHORTS_HEIGHT = 1920;
const MAX_OUTPUT_BYTES = Math.floor(9.4 * 1024 * 1024); // Stay safely under 9.5 MB
const AUDIO_SAMPLE_RATE = 16000;
const AUDIO_BAND_FPS = 60;
const FFT_SIZE = 1024;
const CACHE_ROOT = path.join(os.tmpdir(), "splat-demo-cache");

function printHelp() {
  console.log(`
Usage:
  npm run record:demo -- --lrc <path> [options]
  npm run record:demo -- --youtube <url> [options]

Options:
  --youtube <url>       YouTube / YouTube Music URL (alias: --yt); auto-fetches audio, cover art & LRCLIB lyrics
  --yt <url>            Alias for --youtube
  --artist <name>       Optional artist override for metadata & LRCLIB lookup
  --title <name>        Optional track title override for metadata & LRCLIB lookup
  --keep-temp           Keep temporary downloaded files for debugging
  --fast                Fast mode: cache YouTube assets by video ID (cached full audio), JPEG q85, faster encode
  --clear-cache         Wipe cached YouTube downloads (${CACHE_ROOT})
  --lrc <path>          Path to .lrc file (overrides LRCLIB when used with --youtube; prompted if neither given)
  --start <seconds>     Start offset in seconds (default: 0)
  --duration <seconds>  Clip duration in seconds (default: full .lrc + 1.5s)
  --fps <number>        Output MP4 frame rate (default: 60)
  --width <number>      Output viewport/video width in pixels, even (default: 1280)
  --height <number>     Output viewport/video height in pixels, even (default: 720)
  --shorts              Convenience preset for 9:16 YouTube Shorts (1080x1920)
  --format <jpeg|png>   Screenshot capture format (default: jpeg @ quality 93)
  --encoder <mode>      Video encoder: auto | nvenc | x264 (default: auto)
  --max-mb <number>     Single-pass target MP4 size cap in MB (no forced re-encode for clips > 30s when omitted)
  --webp                Also export an animated .webp alongside the .mp4 (opt-in)
  --no-zoom             Disable focal word zoom during recording
  --audio <path>        Optional .mp3/.wav audio file (overrides YouTube audio; drives bands + muxed into mp4)
  --bpm <number>        Procedural beat tempo when --audio is omitted (default: 100)
  --art <path>          Optional cover art image for palette extraction (overrides YouTube thumbnail)
  --preset <name>       Preset override: auto | poster-block | editorial-stack | high-contrast
  --font <name>         Display font id or name override (e.g. caprasimo, syne, anton, space-grotesk)
  --out <dir>           Output directory (default: recordings/)
  -h, --help            Show this help message

Example:
  npm run record:demo -- --youtube "https://music.youtube.com/watch?v=..." --start 25 --duration 20
`.trim());
}

function parseArgs(argv) {
  const args = {
    youtube: undefined,
    artist: undefined,
    title: undefined,
    keepTemp: false,
    fast: false,
    clearCache: false,
    lrc: undefined,
    start: 0,
    duration: undefined,
    fps: 60,
    width: DEFAULT_VIEWPORT_WIDTH,
    height: DEFAULT_VIEWPORT_HEIGHT,
    format: "jpeg",
    encoder: "auto",
    maxMb: undefined,
    webp: false,
    noZoom: false,
    audio: undefined,
    bpm: 100,
    art: undefined,
    preset: undefined,
    font: undefined,
    out: "recordings",
    help: false,
  };

  const takeValue = (i, flag, inlineValue) => {
    if (inlineValue !== undefined) return { value: inlineValue, nextIndex: i };
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("-")) {
      throw new Error(`Missing value for ${flag}`);
    }
    return { value: next, nextIndex: i + 1 };
  };

  for (let i = 0; i < argv.length; i += 1) {
    const raw = argv[i];
    if (raw === "-h" || raw === "--help") {
      args.help = true;
      continue;
    }
    if (!raw.startsWith("--")) continue;

    const eqIdx = raw.indexOf("=");
    const flag = eqIdx >= 0 ? raw.slice(0, eqIdx) : raw;
    const inlineVal = eqIdx >= 0 ? raw.slice(eqIdx + 1) : undefined;

    switch (flag) {
      case "--youtube":
      case "--yt": {
        const res = takeValue(i, flag, inlineVal);
        args.youtube = res.value;
        i = res.nextIndex;
        break;
      }
      case "--artist": {
        const res = takeValue(i, flag, inlineVal);
        args.artist = res.value;
        i = res.nextIndex;
        break;
      }
      case "--title": {
        const res = takeValue(i, flag, inlineVal);
        args.title = res.value;
        i = res.nextIndex;
        break;
      }
      case "--keep-temp": {
        args.keepTemp = true;
        break;
      }
      case "--fast": {
        args.fast = true;
        break;
      }
      case "--clear-cache": {
        args.clearCache = true;
        break;
      }
      case "--lrc": {
        const res = takeValue(i, flag, inlineVal);
        args.lrc = res.value;
        i = res.nextIndex;
        break;
      }
      case "--start": {
        const res = takeValue(i, flag, inlineVal);
        const num = Number.parseFloat(res.value);
        if (!Number.isFinite(num) || num < 0) {
          throw new Error(`Invalid --start value: ${res.value}`);
        }
        args.start = num;
        i = res.nextIndex;
        break;
      }
      case "--duration": {
        const res = takeValue(i, flag, inlineVal);
        const num = Number.parseFloat(res.value);
        if (!Number.isFinite(num) || num <= 0) {
          throw new Error(`Invalid --duration value: ${res.value}`);
        }
        args.duration = num;
        i = res.nextIndex;
        break;
      }
      case "--fps": {
        const res = takeValue(i, flag, inlineVal);
        const num = Number.parseFloat(res.value);
        if (!Number.isFinite(num) || num <= 0 || num > 120) {
          throw new Error(`Invalid --fps value: ${res.value}`);
        }
        args.fps = Math.round(num);
        i = res.nextIndex;
        break;
      }
      case "--width": {
        const res = takeValue(i, flag, inlineVal);
        const num = Number.parseInt(res.value, 10);
        if (!Number.isFinite(num) || num < 2 || num > 7680 || num % 2 !== 0) {
          throw new Error(`Invalid --width value: ${res.value} (expected an even integer between 2 and 7680)`);
        }
        args.width = num;
        i = res.nextIndex;
        break;
      }
      case "--height": {
        const res = takeValue(i, flag, inlineVal);
        const num = Number.parseInt(res.value, 10);
        if (!Number.isFinite(num) || num < 2 || num > 7680 || num % 2 !== 0) {
          throw new Error(`Invalid --height value: ${res.value} (expected an even integer between 2 and 7680)`);
        }
        args.height = num;
        i = res.nextIndex;
        break;
      }
      case "--shorts": {
        args.width = SHORTS_WIDTH;
        args.height = SHORTS_HEIGHT;
        break;
      }
      case "--format": {
        const res = takeValue(i, flag, inlineVal);
        const fmt = res.value.trim().toLowerCase();
        if (fmt !== "jpeg" && fmt !== "jpg" && fmt !== "png") {
          throw new Error(`Invalid --format value: ${res.value} (expected jpeg or png)`);
        }
        args.format = fmt === "png" ? "png" : "jpeg";
        i = res.nextIndex;
        break;
      }
      case "--encoder": {
        const res = takeValue(i, flag, inlineVal);
        const enc = res.value.trim().toLowerCase();
        if (enc !== "auto" && enc !== "nvenc" && enc !== "x264") {
          throw new Error(`Invalid --encoder value: ${res.value} (expected auto, nvenc, or x264)`);
        }
        args.encoder = enc;
        i = res.nextIndex;
        break;
      }
      case "--max-mb": {
        const res = takeValue(i, flag, inlineVal);
        const num = Number.parseFloat(res.value);
        if (!Number.isFinite(num) || num <= 0) {
          throw new Error(`Invalid --max-mb value: ${res.value}`);
        }
        args.maxMb = num;
        i = res.nextIndex;
        break;
      }
      case "--webp": {
        args.webp = true;
        break;
      }
      case "--no-zoom": {
        args.noZoom = true;
        break;
      }
      case "--audio": {
        const res = takeValue(i, flag, inlineVal);
        args.audio = res.value;
        i = res.nextIndex;
        break;
      }
      case "--bpm": {
        const res = takeValue(i, flag, inlineVal);
        const num = Number.parseFloat(res.value);
        if (!Number.isFinite(num) || num <= 0) {
          throw new Error(`Invalid --bpm value: ${res.value}`);
        }
        args.bpm = num;
        i = res.nextIndex;
        break;
      }
      case "--art": {
        const res = takeValue(i, flag, inlineVal);
        args.art = res.value;
        i = res.nextIndex;
        break;
      }
      case "--preset": {
        const res = takeValue(i, flag, inlineVal);
        args.preset = res.value;
        i = res.nextIndex;
        break;
      }
      case "--font": {
        const res = takeValue(i, flag, inlineVal);
        args.font = res.value;
        i = res.nextIndex;
        break;
      }
      case "--out": {
        const res = takeValue(i, flag, inlineVal);
        args.out = res.value;
        i = res.nextIndex;
        break;
      }
      default:
        throw new Error(`Unknown flag: ${flag}. Run with --help for usage.`);
    }
  }

  return args;
}

function stripQuotes(value) {
  return value.trim().replace(/^["']|["']$/g, "").trim();
}

async function promptForLrcPath() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    const answer = await rl.question("Path to .lrc file: ");
    return stripQuotes(answer);
  } finally {
    rl.close();
  }
}

function hasCommand(cmd, checkArgs = ["-version"]) {
  const res = spawnSync(cmd, checkArgs, { stdio: "ignore" });
  return res.status === 0;
}

function getMediaDurationSec(filePath, hasFfprobe) {
  if (!hasFfprobe) return null;
  const res = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      filePath,
    ],
    { encoding: "utf8" }
  );
  if (res.status !== 0) return null;
  const parsed = Number.parseFloat((res.stdout || "").trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function runFfmpeg(ffmpegArgs, label) {
  const res = spawnSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...ffmpegArgs], {
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "utf8",
  });
  if (res.status !== 0) {
    throw new Error(`ffmpeg (${label}) failed:\n${res.stderr || res.stdout || "unknown error"}`);
  }
}

function mimeTypeForImage(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  if (ext === ".bmp") return "image/bmp";
  return "image/jpeg";
}

// ==================== YOUTUBE & LRCLIB PIPELINE ====================

function cleanArtistName(raw) {
  if (!raw) return "";
  return String(raw)
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/VEVO$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanTrackTitle(raw) {
  if (!raw) return "";
  let s = String(raw).trim();
  const noiseParens =
    /\s*[\(\[](?:[^)\]]*\b(?:official|video|audio|lyric|lyrics|visualizer|mv|hd|4k|remaster(?:ed)?|live|explicit|clean|radio edit|bonus track|album version|music video|feat\.?|ft\.?|prod\.?)\b[^)\]]*)[\)\]]/gi;
  s = s.replace(noiseParens, "");
  s = s.replace(/\s+(?:feat\.?|ft\.?)\s+.+$/i, "");
  s = s.replace(/\s+-\s*(?:Single|EP)$/i, "");
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

function fetchYouTubeMetadata(url) {
  if (!hasCommand("yt-dlp", ["--version"])) {
    throw new Error(
      "yt-dlp not found on PATH. Install it with:\n  winget install yt-dlp.yt-dlp"
    );
  }
  const res = spawnSync(
    "yt-dlp",
    ["--dump-json", "--no-playlist", "--no-warnings", url],
    {
      encoding: "utf8",
      maxBuffer: 25 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
  if (res.status !== 0) {
    throw new Error(`yt-dlp metadata fetch failed:\n${res.stderr || res.stdout || "unknown error"}`);
  }
  const firstLine = (res.stdout || "").trim().split(/\r?\n/)[0];
  if (!firstLine) {
    throw new Error("yt-dlp returned empty metadata JSON.");
  }
  return JSON.parse(firstLine);
}

function resolveYouTubeTrackInfo(meta, artistOverride, titleOverride) {
  let artist = "";
  let title = "";

  const metaArtist =
    (typeof meta.artist === "string" && meta.artist.trim()) ||
    (Array.isArray(meta.artists) && typeof meta.artists[0] === "string" && meta.artists[0].trim()) ||
    "";
  const metaTrack = typeof meta.track === "string" ? meta.track.trim() : "";

  if (metaArtist && metaTrack) {
    artist = cleanArtistName(metaArtist.split(",")[0]);
    title = cleanTrackTitle(metaTrack);
  } else {
    const rawTitle = typeof meta.title === "string" ? meta.title.trim() : "";
    const splitMatch = rawTitle.match(/^(.+?)\s+[–—-]\s+(.+)$/);
    if (splitMatch) {
      artist = cleanArtistName(splitMatch[1]);
      title = cleanTrackTitle(splitMatch[2]);
    } else {
      title = cleanTrackTitle(rawTitle);
      artist = cleanArtistName(meta.uploader || meta.channel || "");
    }
  }

  if (artistOverride) artist = artistOverride.trim();
  if (titleOverride) title = titleOverride.trim();

  const durationSec = Number.isFinite(meta.duration) && meta.duration > 0 ? Math.round(meta.duration) : null;
  return { artist, title, durationSec };
}

function extractYouTubeVideoId(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = u.pathname.split("/").filter(Boolean)[0];
      if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) return id;
    }
    const vParam = u.searchParams.get("v");
    if (vParam && /^[A-Za-z0-9_-]{6,20}$/.test(vParam)) return vParam;
    const match = u.pathname.match(/\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{6,20})/);
    if (match) return match[1];
  } catch {
    // fall back to hash
  }
  return crypto.createHash("sha1").update(String(url)).digest("hex").slice(0, 12);
}

function downloadYouTubeAudio(url, targetDir, hasFfmpeg, options = {}) {
  const { outBasename = "yt-audio" } = options;
  const rawPrefix = `${outBasename}.raw`;
  const outTemplate = path.join(targetDir, `${rawPrefix}.%(ext)s`);
  const ytArgs = ["-f", "bestaudio", "--no-playlist", "--no-warnings", "-o", outTemplate, url];

  const res = spawnSync("yt-dlp", ytArgs, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (res.status !== 0) {
    throw new Error(`yt-dlp audio download failed:\n${res.stderr || res.stdout || "unknown error"}`);
  }
  const files = fs
    .readdirSync(targetDir)
    .filter((f) => f.startsWith(`${rawPrefix}.`) && !f.endsWith(".part"));
  if (files.length === 0) {
    throw new Error(`yt-dlp completed but no ${rawPrefix} file was found.`);
  }
  const downloadedPath = path.join(targetDir, files[0]);
  if (!hasFfmpeg || path.extname(downloadedPath).toLowerCase() === ".wav") {
    const finalWav = path.join(targetDir, `${outBasename}.wav`);
    if (downloadedPath !== finalWav) fs.renameSync(downloadedPath, finalWav);
    return finalWav;
  }
  const wavPath = path.join(targetDir, `${outBasename}.wav`);
  runFfmpeg(["-i", downloadedPath, "-vn", "-acodec", "pcm_s16le", "-ar", "44100", wavPath], "yt-audio-wav");
  try {
    fs.unlinkSync(downloadedPath);
  } catch {
    // ignore cleanup error
  }
  return wavPath;
}

function extFromContentTypeOrUrl(contentType, url) {
  const ct = (contentType || "").toLowerCase();
  if (ct.includes("png")) return ".png";
  if (ct.includes("webp")) return ".webp";
  if (ct.includes("jpeg") || ct.includes("jpg")) return ".jpg";
  try {
    const ext = path.extname(new URL(url).pathname).toLowerCase();
    if ([".png", ".webp", ".jpg", ".jpeg", ".bmp"].includes(ext)) return ext;
  } catch {
    // ignore
  }
  return ".jpg";
}

function pickBestThumbnail(meta) {
  const thumbs = Array.isArray(meta.thumbnails)
    ? meta.thumbnails.filter((t) => t && typeof t.url === "string" && t.url.startsWith("http"))
    : [];

  const withDims = thumbs.filter((t) => Number(t.width) > 0 && Number(t.height) > 0);
  const squares = withDims
    .filter((t) => {
      const w = Number(t.width);
      const h = Number(t.height);
      return Math.abs(w - h) / Math.max(w, h) <= 0.08;
    })
    .sort((a, b) => Number(b.width) * Number(b.height) - Number(a.width) * Number(a.height));

  if (squares.length > 0) {
    return { url: squares[0].url, isSquare: true };
  }

  const largest = withDims.sort(
    (a, b) => Number(b.width) * Number(b.height) - Number(a.width) * Number(a.height)
  );
  if (largest.length > 0) {
    const w = Number(largest[0].width);
    const h = Number(largest[0].height);
    return { url: largest[0].url, isSquare: Math.abs(w - h) / Math.max(w, h) <= 0.08 };
  }

  if (typeof meta.thumbnail === "string" && meta.thumbnail.startsWith("http")) {
    return { url: meta.thumbnail, isSquare: false };
  }
  if (thumbs.length > 0) {
    return { url: thumbs[thumbs.length - 1].url, isSquare: false };
  }
  return null;
}

async function downloadYouTubeArt(meta, tmpDir, hasFfmpeg) {
  const picked = pickBestThumbnail(meta);
  if (!picked) {
    console.warn("No thumbnail URL found in YouTube metadata; continuing without cover art.");
    return undefined;
  }

  const resp = await fetch(picked.url, {
    headers: { "User-Agent": "Splat-DemoRecorder/0.2.0" },
  });
  if (!resp.ok) {
    console.warn(`Failed to download thumbnail (${resp.status}); continuing without cover art.`);
    return undefined;
  }
  const bytes = Buffer.from(await resp.arrayBuffer());
  const ext = extFromContentTypeOrUrl(resp.headers.get("content-type"), picked.url);
  const rawThumbPath = path.join(tmpDir, `yt-thumb${ext}`);
  await fsp.writeFile(rawThumbPath, bytes);

  if (picked.isSquare || !hasFfmpeg) {
    return rawThumbPath;
  }

  const squarePath = path.join(tmpDir, "yt-thumb-square.png");
  runFfmpeg(
    ["-i", rawThumbPath, "-vf", "crop=min(iw\\,ih):min(iw\\,ih)", "-frames:v", "1", squarePath],
    "yt-art-crop"
  );
  return squarePath;
}

async function lrclibFetchJson(url) {
  const resp = await fetch(url, {
    headers: { "User-Agent": "Splat-DemoRecorder/0.2.0 (https://github.com/AwusA/splat)" },
  });
  if (resp.status === 404) return null;
  if (!resp.ok) return null;
  return resp.json();
}

function pickBestLrclibCandidate(candidates, targetDurationSec) {
  if (!Array.isArray(candidates)) return null;
  const synced = candidates.filter(
    (c) => c && typeof c.syncedLyrics === "string" && c.syncedLyrics.trim().length > 0
  );
  if (synced.length === 0) return null;
  if (!targetDurationSec) return synced[0];
  synced.sort((a, b) => {
    const da = Number.isFinite(a.duration) ? Math.abs(a.duration - targetDurationSec) : 9999;
    const db = Number.isFinite(b.duration) ? Math.abs(b.duration - targetDurationSec) : 9999;
    return da - db;
  });
  return synced[0];
}

async function fetchLrclibSyncedLyrics({ artist, title, durationSec }, tmpDir) {
  const attempted = [];
  let match = null;

  if (artist && title) {
    const params = new URLSearchParams({ artist_name: artist, track_name: title });
    if (durationSec) params.set("duration", String(durationSec));
    const getUrl = `https://lrclib.net/api/get?${params.toString()}`;
    attempted.push(getUrl);
    const getRes = await lrclibFetchJson(getUrl);
    if (getRes && typeof getRes.syncedLyrics === "string" && getRes.syncedLyrics.trim()) {
      match = getRes;
    }
  }

  if (!match && title) {
    const params = new URLSearchParams({ track_name: title });
    if (artist) params.set("artist_name", artist);
    const searchUrl = `https://lrclib.net/api/search?${params.toString()}`;
    attempted.push(searchUrl);
    const list = await lrclibFetchJson(searchUrl);
    match = pickBestLrclibCandidate(list, durationSec);
  }

  if (!match && (artist || title)) {
    const q = [artist, title].filter(Boolean).join(" ");
    const qUrl = `https://lrclib.net/api/search?${new URLSearchParams({ q }).toString()}`;
    attempted.push(qUrl);
    const list = await lrclibFetchJson(qUrl);
    match = pickBestLrclibCandidate(list, durationSec);
  }

  if (!match) {
    throw new Error(
      `No synced lyrics found on LRCLIB for artist="${artist}", title="${title}"` +
        `${durationSec ? `, duration=${durationSec}s` : ""}.\n` +
        `Tried:\n  ${attempted.join("\n  ")}\n` +
        `Supply --lrc <path> or override with --artist "..." --title "...".`
    );
  }

  let lrcContent = match.syncedLyrics.trim();
  const resolvedTitle = match.trackName || title;
  const resolvedArtist = match.artistName || artist;
  const headers = [];
  if (resolvedTitle && !/^\[ti:/im.test(lrcContent)) headers.push(`[ti:${resolvedTitle}]`);
  if (resolvedArtist && !/^\[ar:/im.test(lrcContent)) headers.push(`[ar:${resolvedArtist}]`);
  if (headers.length > 0) {
    lrcContent = `${headers.join("\n")}\n${lrcContent}`;
  }

  const lrcPath = path.join(tmpDir, "yt-lyrics.lrc");
  await fsp.writeFile(lrcPath, `${lrcContent}\n`, "utf8");
  console.log(
    `Fetched synced lyrics from LRCLIB: "${resolvedTitle}"${resolvedArtist ? ` — ${resolvedArtist}` : ""}` +
      `${Number.isFinite(match.duration) ? ` (${Math.round(match.duration)}s)` : ""}.`
  );
  return lrcPath;
}

// ==================== RADIX-2 FFT AUDIO BANDS ====================

function fftRadix2(re, im) {
  const n = re.length;
  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wLenR = Math.cos(angle);
    const wLenI = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let wR = 1;
      let wI = 0;
      for (let j = 0; j < half; j += 1) {
        const uR = re[i + j];
        const uI = im[i + j];
        const vR = re[i + j + half] * wR - im[i + j + half] * wI;
        const vI = re[i + j + half] * wI + im[i + j + half] * wR;
        re[i + j] = uR + vR;
        im[i + j] = uI + vI;
        re[i + j + half] = uR - vR;
        im[i + j + half] = uI - vI;
        const nextWR = wR * wLenR - wI * wLenI;
        wI = wR * wLenI + wI * wLenR;
        wR = nextWR;
      }
    }
  }
}

function extractAudioBands(audioPath, startSec, durationSec) {
  const ffArgs = ["-v", "error"];
  if (startSec > 0) ffArgs.push("-ss", String(startSec));
  if (durationSec !== undefined) ffArgs.push("-t", String(durationSec + 1.0));
  ffArgs.push("-i", audioPath, "-ac", "1", "-ar", String(AUDIO_SAMPLE_RATE), "-f", "f32le", "pipe:1");

  const res = spawnSync("ffmpeg", ffArgs, {
    maxBuffer: 128 * 1024 * 1024,
  });
  if (res.status !== 0 || !res.stdout || res.stdout.length < 4) {
    throw new Error(`Failed to decode audio from ${audioPath}: ${res.stderr?.toString() || "empty output"}`);
  }

  const buf = res.stdout;
  const sampleCount = Math.floor(buf.length / 4);
  const samples = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    samples[i] = buf.readFloatLE(i * 4);
  }

  const hann = new Float32Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i += 1) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
  }

  const hzPerBin = AUDIO_SAMPLE_RATE / FFT_SIZE;
  const bassStart = Math.max(1, Math.floor(20 / hzPerBin));
  const bassEnd = Math.ceil(160 / hzPerBin);
  const midStart = bassEnd + 1;
  const midEnd = Math.ceil(2000 / hzPerBin);
  const highStart = midEnd + 1;
  const highEnd = Math.min(FFT_SIZE / 2 - 1, Math.ceil(12000 / hzPerBin));

  const hop = AUDIO_SAMPLE_RATE / AUDIO_BAND_FPS;
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);

  const rawFrames = [];
  let maxBass = 0.001;
  let maxMid = 0.001;
  let maxHigh = 0.001;
  let maxRms = 0.001;

  for (let pos = 0; pos + FFT_SIZE <= sampleCount; pos += Math.round(hop)) {
    let sumSq = 0;
    for (let i = 0; i < FFT_SIZE; i += 1) {
      const s = samples[pos + i];
      sumSq += s * s;
      re[i] = s * hann[i];
      im[i] = 0;
    }
    const rms = Math.sqrt(sumSq / FFT_SIZE);

    fftRadix2(re, im);

    let bassSum = 0;
    let bassN = 0;
    let midSum = 0;
    let midN = 0;
    let highSum = 0;
    let highN = 0;

    for (let b = bassStart; b <= bassEnd; b += 1) {
      bassSum += Math.hypot(re[b], im[b]);
      bassN += 1;
    }
    for (let b = midStart; b <= midEnd; b += 1) {
      midSum += Math.hypot(re[b], im[b]);
      midN += 1;
    }
    for (let b = highStart; b <= highEnd; b += 1) {
      highSum += Math.hypot(re[b], im[b]);
      highN += 1;
    }

    const bass = bassN > 0 ? bassSum / bassN / (FFT_SIZE * 0.25) : 0;
    const mid = midN > 0 ? midSum / midN / (FFT_SIZE * 0.14) : 0;
    const high = highN > 0 ? highSum / highN / (FFT_SIZE * 0.06) : 0;

    if (bass > maxBass) maxBass = bass;
    if (mid > maxMid) maxMid = mid;
    if (high > maxHigh) maxHigh = high;
    if (rms > maxRms) maxRms = rms;

    rawFrames.push({ bass, mid, high, rms });
  }

  let avgBass = 0;
  let prevBass = 0;
  let cooldownFrames = 0;
  const frames = rawFrames.map((f) => {
    const bass = Math.min(1, f.bass / Math.max(0.08, maxBass * 0.92));
    const mid = Math.min(1, f.mid / Math.max(0.05, maxMid * 0.92));
    const high = Math.min(1, f.high / Math.max(0.025, maxHigh * 0.92));
    const rms = Math.min(1, f.rms / Math.max(0.04, maxRms * 0.92));

    const flux = bass - prevBass;
    prevBass = bass;
    let isBeat = false;
    if (cooldownFrames > 0) {
      cooldownFrames -= 1;
    } else if (bass > 0.36 && flux > 0.075 && bass > avgBass * 1.25) {
      isBeat = true;
      cooldownFrames = Math.round(AUDIO_BAND_FPS * 0.2);
    }
    avgBass = avgBass * 0.92 + bass * 0.08;

    return { bass, mid, high, rms, isBeat };
  });

  return { fps: AUDIO_BAND_FPS, frames };
}

// ==================== VITE SERVER ====================

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        server.close(() => reject(new Error("Could not allocate free port")));
        return;
      }
      const { port } = addr;
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

async function waitForServer(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Retry until ready
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for Vite dev server at ${url}`);
}

function findCachedChromiumExecutable() {
  const bases = [];
  if (process.env.LOCALAPPDATA) {
    bases.push(path.join(process.env.LOCALAPPDATA, "ms-playwright"));
  }
  bases.push(path.join(os.homedir(), ".cache", "ms-playwright"));

  const candidates = [];
  for (const base of bases) {
    if (!fs.existsSync(base)) continue;
    for (const entry of fs.readdirSync(base)) {
      if (!entry.startsWith("chromium-")) continue;
      const rev = Number.parseInt(entry.slice("chromium-".length), 10) || 0;
      const subPaths = [
        path.join(base, entry, "chrome-win64", "chrome.exe"),
        path.join(base, entry, "chrome-win", "chrome.exe"),
        path.join(base, entry, "chrome-linux", "chrome"),
      ];
      for (const p of subPaths) {
        if (fs.existsSync(p)) {
          candidates.push({ rev, path: p });
        }
      }
    }
  }
  candidates.sort((a, b) => b.rev - a.rev);
  return candidates[0]?.path;
}

async function launchChromium() {
  const launchArgs = [
    "--ignore-gpu-blocklist",
    "--enable-webgl",
    "--use-gl=angle",
    "--autoplay-policy=no-user-gesture-required",
  ];

  try {
    return await chromium.launch({ headless: true, args: launchArgs });
  } catch (err) {
    const cachedExe = findCachedChromiumExecutable();
    if (!cachedExe) throw err;
    console.log(`Using cached Chromium: ${cachedExe}`);
    return await chromium.launch({
      headless: true,
      executablePath: cachedExe,
      args: launchArgs,
    });
  }
}

function formatMb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2);
}

function slugify(text) {
  const cleaned = String(text || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72)
    .replace(/-+$/g, "");
  return cleaned || "splat-demo";
}

function formatSecTag(sec) {
  const rounded = Math.round(sec * 10) / 10;
  return `${Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)}s`;
}

function resolveOutputPaths({ outRoot, artist, title, lrcPath, startSec, durationSec, includeWebp }) {
  const cleanTitle = title && title !== "Splat Demo" ? title : "";
  let slugSource = "";
  if (artist && cleanTitle) {
    slugSource = `${artist} ${cleanTitle}`;
  } else if (cleanTitle) {
    slugSource = cleanTitle;
  } else if (lrcPath) {
    slugSource = path.basename(lrcPath, path.extname(lrcPath));
  } else {
    slugSource = "splat-demo";
  }

  const songSlug = slugify(slugSource);
  const songDir = path.join(outRoot, songSlug);
  const durTag = formatSecTag(durationSec);
  const baseStem =
    startSec > 0 ? `${songSlug}_${formatSecTag(startSec)}-${durTag}` : `${songSlug}_${durTag}`;

  let stem = baseStem;
  let suffix = 2;
  while (
    fs.existsSync(path.join(songDir, `${stem}.mp4`)) ||
    (includeWebp && fs.existsSync(path.join(songDir, `${stem}.webp`)))
  ) {
    stem = `${baseStem}-${suffix}`;
    suffix += 1;
  }

  return {
    songDir,
    mp4Path: path.join(songDir, `${stem}.mp4`),
    webpPath: path.join(songDir, `${stem}.webp`),
    stem,
  };
}

// ==================== FFMPEG EXPORT ====================

function detectVideoEncoder(requested) {
  if (requested === "x264") return "libx264";

  const list = spawnSync("ffmpeg", ["-hide_banner", "-encoders"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const hasNvencListed = list.status === 0 && /\bh264_nvenc\b/.test(list.stdout || "");
  if (hasNvencListed) {
    const probe = spawnSync(
      "ffmpeg",
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=256x256:d=0.05",
        "-c:v",
        "h264_nvenc",
        "-preset",
        "p4",
        "-cq",
        "21",
        "-pix_fmt",
        "yuv420p",
        "-f",
        "null",
        "-",
      ],
      { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" }
    );
    if (probe.status === 0) return "h264_nvenc";
  }

  if (requested === "nvenc") {
    throw new Error("h264_nvenc encoder is not available or failed initialization on this machine.");
  }
  return "libx264";
}

function computeTargetVideoKbps(maxMb, durationSec, hasAudio) {
  if (maxMb === undefined || maxMb === null) return null;
  const maxBytes = maxMb * 1024 * 1024;
  const audioBytes = hasAudio ? (128_000 * durationSec) / 8 : 0;
  const targetVideoBytes = Math.max(500_000, maxBytes * 0.9 - audioBytes);
  return Math.max(300, Math.floor((targetVideoBytes * 8) / Math.max(1, durationSec) / 1000));
}

function buildPipedMp4Args({
  fps,
  width,
  height,
  format,
  encoder,
  fast,
  targetKbps,
  durationSec,
  audioPath,
  audioStartSec,
  outputPath,
}) {
  const inputCodec = format === "png" ? "png" : "mjpeg";
  const ffArgs = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "image2pipe",
    "-vcodec",
    inputCodec,
    "-framerate",
    String(fps),
    "-i",
    "pipe:0",
  ];
  if (audioPath) {
    ffArgs.push("-ss", audioStartSec.toFixed(3), "-t", durationSec.toFixed(3), "-i", audioPath);
  }
  ffArgs.push("-map", "0:v:0");
  if (audioPath) {
    ffArgs.push("-map", "1:a:0");
  }
  ffArgs.push("-vf", `scale=${width}:${height}:flags=lanczos`, "-r", String(fps));

  if (encoder === "h264_nvenc") {
    ffArgs.push("-c:v", "h264_nvenc", "-preset", fast ? "p1" : "p4");
    if (targetKbps !== null) {
      ffArgs.push(
        "-rc",
        "vbr",
        "-b:v",
        `${targetKbps}k`,
        "-maxrate",
        `${Math.round(targetKbps * 1.15)}k`,
        "-bufsize",
        `${Math.round(targetKbps * 2)}k`
      );
    } else {
      ffArgs.push("-cq", fast ? "24" : "21");
    }
  } else {
    ffArgs.push("-c:v", "libx264", "-preset", fast ? "ultrafast" : "veryfast");
    if (targetKbps !== null) {
      ffArgs.push(
        "-b:v",
        `${targetKbps}k`,
        "-maxrate",
        `${Math.round(targetKbps * 1.15)}k`,
        "-bufsize",
        `${Math.round(targetKbps * 2)}k`
      );
    } else {
      ffArgs.push("-crf", fast ? "22" : "19");
    }
  }

  ffArgs.push("-pix_fmt", "yuv420p", "-movflags", "+faststart");
  if (audioPath) {
    ffArgs.push("-c:a", "aac", "-b:a", "128k", "-shortest");
  } else {
    ffArgs.push("-an");
  }
  ffArgs.push(outputPath);
  return ffArgs;
}

function capMp4SizeIfNeeded({ mp4Path, tmpDir, fps, encoder, fast, durationSec, hasAudio }) {
  let size = fs.statSync(mp4Path).size;
  if (size <= MAX_OUTPUT_BYTES) return size;

  const targetKbps = computeTargetVideoKbps(MAX_OUTPUT_BYTES / (1024 * 1024), durationSec, hasAudio);
  console.log(
    `${path.basename(mp4Path)} was ${formatMb(size)} MB (> 9.4 MB), re-encoding at ${targetKbps} kbps (${encoder}, ${fps} fps)...`
  );

  const srcCopy = path.join(tmpDir, "mp4-precapped.mp4");
  fs.copyFileSync(mp4Path, srcCopy);
  const ffArgs = ["-i", srcCopy, "-map", "0:v:0", "-r", String(fps)];
  if (encoder === "h264_nvenc") {
    ffArgs.push("-c:v", "h264_nvenc", "-preset", fast ? "p1" : "p4", "-rc", "vbr");
  } else {
    ffArgs.push("-c:v", "libx264", "-preset", fast ? "ultrafast" : "veryfast");
  }
  ffArgs.push(
    "-pix_fmt",
    "yuv420p",
    "-b:v",
    `${targetKbps}k`,
    "-maxrate",
    `${Math.round(targetKbps * 1.15)}k`,
    "-bufsize",
    `${Math.round(targetKbps * 2)}k`,
    "-movflags",
    "+faststart"
  );
  if (hasAudio) {
    ffArgs.push("-map", "0:a:0", "-c:a", "copy");
  } else {
    ffArgs.push("-an");
  }
  ffArgs.push(mp4Path);

  runFfmpeg(ffArgs, "mp4 size-capped encode");
  size = fs.statSync(mp4Path).size;
  return size;
}

function exportWebpFromMp4({ mp4Path, outputPath, maxWidth = DEFAULT_VIEWPORT_WIDTH }) {
  const ladder = [
    { width: 1280, fps: 22, quality: 75 },
    { width: 960, fps: 20, quality: 68 },
    { width: 800, fps: 20, quality: 58 },
    { width: 640, fps: 18, quality: 48 },
    { width: 480, fps: 15, quality: 40 },
  ];

  let size = 0;
  for (const step of ladder) {
    const targetWidth = Math.min(step.width, maxWidth);
    runFfmpeg(
      [
        "-i",
        mp4Path,
        "-vf",
        `fps=${step.fps},scale=${targetWidth}:-2:flags=lanczos`,
        "-c:v",
        "libwebp",
        "-lossless",
        "0",
        "-compression_level",
        "4",
        "-q:v",
        String(step.quality),
        "-loop",
        "0",
        "-an",
        outputPath,
      ],
      `webp ${targetWidth}w @${step.fps}fps q${step.quality}`
    );
    size = fs.statSync(outputPath).size;
    if (size <= MAX_OUTPUT_BYTES) break;
    console.log(
      `${path.basename(outputPath)} (${targetWidth}w q${step.quality}) was ${formatMb(size)} MB, stepping down...`
    );
  }
  return size;
}

// ==================== MAIN ====================

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  if (args.clearCache) {
    await fsp.rm(CACHE_ROOT, { recursive: true, force: true });
    console.log(`Cleared YouTube demo cache: ${CACHE_ROOT}`);
    if (!args.youtube && !args.lrc) {
      return;
    }
  }

  const hasFfmpeg = hasCommand("ffmpeg");
  if (!hasFfmpeg) {
    throw new Error("ffmpeg is required on PATH for deterministic 60 fps piped capture.");
  }
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "splat-demo-"));
  let viteProc = null;
  let browser = null;

  const cleanup = async () => {
    if (browser) {
      try {
        await browser.close();
      } catch {
        // ignore
      }
      browser = null;
    }
    if (viteProc && !viteProc.killed) {
      viteProc.kill();
      viteProc = null;
    }
    if (args.keepTemp) {
      console.log(`Keeping temporary directory: ${tmpDir}`);
      return;
    }
    try {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  };

  const onSignal = () => {
    void cleanup().finally(() => process.exit(130));
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  try {
    let lrcPath;
    let resolvedArtist = args.artist ? args.artist.trim() : "";
    let resolvedTitle = args.title ? args.title.trim() : "";
    let audioPath = args.audio ? path.resolve(stripQuotes(args.audio)) : undefined;
    let audioStartSec = args.start;
    let artPath = args.art ? path.resolve(stripQuotes(args.art)) : undefined;

    if (audioPath && !fs.existsSync(audioPath)) {
      throw new Error(`Audio file not found: ${audioPath}`);
    }
    if (artPath && !fs.existsSync(artPath)) {
      throw new Error(`Cover art file not found: ${artPath}`);
    }
    if (args.lrc) {
      lrcPath = path.resolve(stripQuotes(args.lrc));
      if (!fs.existsSync(lrcPath)) {
        throw new Error(`LRC file not found: ${lrcPath}`);
      }
    }

    if (args.youtube) {
      const videoId = extractYouTubeVideoId(args.youtube);
      const useCache = args.fast;
      const videoCacheDir = useCache ? path.join(CACHE_ROOT, videoId) : null;
      if (videoCacheDir) {
        await fsp.mkdir(videoCacheDir, { recursive: true });
      }

      const cachedMetaPath = videoCacheDir ? path.join(videoCacheDir, "meta.json") : null;
      let meta;
      if (cachedMetaPath && fs.existsSync(cachedMetaPath)) {
        meta = JSON.parse(await fsp.readFile(cachedMetaPath, "utf8"));
        console.log(`Loaded cached YouTube metadata (${videoId}).`);
      } else {
        console.log("Fetching YouTube metadata via yt-dlp...");
        meta = fetchYouTubeMetadata(args.youtube);
        if (cachedMetaPath) {
          await fsp.writeFile(cachedMetaPath, JSON.stringify(meta, null, 2), "utf8");
        }
      }

      const trackInfo = resolveYouTubeTrackInfo(meta, args.artist, args.title);
      if (!resolvedArtist) resolvedArtist = trackInfo.artist;
      if (!resolvedTitle) resolvedTitle = trackInfo.title;
      console.log(
        `Resolved track: "${trackInfo.title}"${trackInfo.artist ? ` — ${trackInfo.artist}` : ""}` +
          `${trackInfo.durationSec ? ` (${trackInfo.durationSec}s)` : ""}`
      );

      if (!audioPath) {
        if (videoCacheDir) {
          const fullCachedWav = path.join(videoCacheDir, "audio-full.wav");
          if (fs.existsSync(fullCachedWav)) {
            audioPath = fullCachedWav;
            audioStartSec = args.start;
            console.log(`Reusing cached full audio: ${path.basename(audioPath)}`);
          } else {
            console.log("Downloading full audio track to cache via yt-dlp...");
            audioPath = downloadYouTubeAudio(args.youtube, videoCacheDir, hasFfmpeg, {
              outBasename: "audio-full",
            });
            audioStartSec = args.start;
            console.log(`Audio cached: ${path.basename(audioPath)}`);
          }
        } else {
          console.log("Downloading audio track via yt-dlp...");
          audioPath = downloadYouTubeAudio(args.youtube, tmpDir, hasFfmpeg);
          audioStartSec = args.start;
          console.log(`Audio ready: ${path.basename(audioPath)}`);
        }
      }

      if (!artPath) {
        if (videoCacheDir) {
          const cachedArt = ["art.png", "art.jpg", "art.webp"]
            .map((name) => path.join(videoCacheDir, name))
            .find((p) => fs.existsSync(p));
          if (cachedArt) {
            artPath = cachedArt;
            console.log(`Reusing cached cover art: ${path.basename(artPath)}`);
          } else {
            console.log("Downloading cover art...");
            const fetchedArt = await downloadYouTubeArt(meta, videoCacheDir, hasFfmpeg);
            if (fetchedArt) {
              const ext = path.extname(fetchedArt).toLowerCase() || ".png";
              const targetArt = path.join(videoCacheDir, `art${ext}`);
              if (fetchedArt !== targetArt) fs.renameSync(fetchedArt, targetArt);
              artPath = targetArt;
              console.log(`Cover art cached: ${path.basename(artPath)}`);
            }
          }
        } else {
          console.log("Downloading cover art...");
          artPath = await downloadYouTubeArt(meta, tmpDir, hasFfmpeg);
          if (artPath) console.log(`Cover art ready: ${path.basename(artPath)}`);
        }
      }

      if (!lrcPath) {
        const lrcKey = slugify(`${trackInfo.artist} ${trackInfo.title}`);
        const cachedLrcPath = videoCacheDir ? path.join(videoCacheDir, `lyrics_${lrcKey}.lrc`) : null;
        if (cachedLrcPath && fs.existsSync(cachedLrcPath)) {
          lrcPath = cachedLrcPath;
          console.log(`Reusing cached LRCLIB lyrics: ${path.basename(lrcPath)}`);
        } else {
          console.log("Searching LRCLIB for synced lyrics...");
          lrcPath = await fetchLrclibSyncedLyrics(trackInfo, tmpDir);
          if (cachedLrcPath) {
            await fsp.copyFile(lrcPath, cachedLrcPath);
          }
        }
      }
    } else if (!lrcPath) {
      const lrcInput = await promptForLrcPath();
      if (!lrcInput) {
        throw new Error("No .lrc file path provided (or pass --youtube <url>).");
      }
      lrcPath = path.resolve(stripQuotes(lrcInput));
      if (!fs.existsSync(lrcPath)) {
        throw new Error(`LRC file not found: ${lrcPath}`);
      }
    }

    const lrcText = await fsp.readFile(lrcPath, "utf8");

    const outDir = path.resolve(args.out);
    await fsp.mkdir(outDir, { recursive: true });

    let audioBands = null;
    if (audioPath) {
      if (hasFfmpeg) {
        console.log(`Extracting real audio bands from ${path.basename(audioPath)}...`);
        audioBands = extractAudioBands(audioPath, audioStartSec, args.duration);
        console.log(`Extracted ${audioBands.frames.length} band frames @ ${audioBands.fps} Hz.`);
      } else {
        console.warn("ffmpeg not found on PATH: skipping audio band extraction, using procedural envelope.");
      }
    }

    let artDataUrl = null;
    if (artPath) {
      const rawArt = await fsp.readFile(artPath);
      artDataUrl = `data:${mimeTypeForImage(artPath)};base64,${rawArt.toString("base64")}`;
    }

    const port = await getFreePort();
    const viteBin = path.resolve("node_modules/vite/bin/vite.js");
    if (!fs.existsSync(viteBin)) {
      throw new Error(`Vite binary not found at ${viteBin}. Run npm install first.`);
    }

    console.log(`Starting temporary Vite server on http://127.0.0.1:${port}...`);
    viteProc = spawn(
      process.execPath,
      [viteBin, "--port", String(port), "--strictPort", "--host", "127.0.0.1"],
      {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      }
    );

    let viteStderr = "";
    viteProc.stderr?.on("data", (chunk) => {
      viteStderr += chunk.toString();
    });

    const serverUrl = `http://127.0.0.1:${port}/`;
    try {
      await waitForServer(serverUrl);
    } catch (err) {
      throw new Error(`${err.message}\n${viteStderr}`);
    }

    console.log(`Launching Playwright Chromium (${args.width}x${args.height}, WebGL2, ${args.fps} fps stepped)...`);
    browser = await launchChromium();
    const context = await browser.newContext({
      viewport: { width: args.width, height: args.height },
      deviceScaleFactor: 1,
    });

    const page = await context.newPage();
    page.on("pageerror", (err) => {
      console.error("[pageerror]", err.message);
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        console.error("[browser]", msg.text());
      }
    });

    await page.goto(`${serverUrl}?record=1`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Boolean(window.__splatDemo && window.__splatDemo.ready), {
      timeout: 20000,
    });

    const hasWebGL2 = await page.evaluate(() => {
      const c = document.createElement("canvas");
      return Boolean(c.getContext("webgl2"));
    });
    console.log(`WebGL2 enabled: ${hasWebGL2 ? "yes" : "NO"}`);

    const loaded = await page.evaluate(
      (cfg) => window.__splatDemo.load(cfg),
      {
        lrcText,
        startSec: args.start,
        durationSec: args.duration,
        bpm: args.bpm,
        audioBands,
        artDataUrl,
        preset: args.preset,
        font: args.font,
        zoom: !args.noZoom,
      }
    );

    console.log(
      `Loaded "${loaded.trackTitle}"${loaded.artist ? ` — ${loaded.artist}` : ""} ` +
        `(${loaded.lineCount} lines, ${loaded.durationSec.toFixed(2)}s, font: ${loaded.fontLabel}, preset: ${loaded.presetMode})`
    );
    console.log(
      `Theme: bg=${loaded.theme.bg} fg=${loaded.theme.fg} accent=${loaded.theme.accent} accent2=${loaded.theme.accent2}`
    );

    const encoder = detectVideoEncoder(args.encoder);
    const targetKbps = computeTargetVideoKbps(args.maxMb, loaded.durationSec, Boolean(audioPath));
    const { songDir, mp4Path, webpPath } = resolveOutputPaths({
      outRoot: outDir,
      artist: resolvedArtist || loaded.artist,
      title: resolvedTitle || loaded.trackTitle,
      lrcPath,
      startSec: args.start,
      durationSec: loaded.durationSec,
      includeWebp: args.webp,
    });
    await fsp.mkdir(songDir, { recursive: true });

    if (audioPath) {
      console.log(
        `Audio sync: seek=${audioStartSec.toFixed(2)}s | duration=${loaded.durationSec.toFixed(2)}s | lyricsStart=${(loaded.startMs / 1000).toFixed(2)}s | file=${path.basename(audioPath)}`
      );
    }

    const cdp = await context.newCDPSession(page);
    const { totalFrames } = await page.evaluate((fps) => window.__splatDemo.beginStepped(fps), args.fps);
    const jpegQuality = args.fast ? 85 : 93;
    const fmtLabel = args.format === "png" ? "png" : `jpeg q${jpegQuality}`;
    const modeLabel = args.fast ? ", fast" : "";
    const bitrateLabel = targetKbps !== null ? `, target ${targetKbps} kbps` : "";
    console.log(
      `Capturing ${totalFrames} frames @ ${args.fps} fps (${fmtLabel}, ${encoder}${modeLabel}${bitrateLabel}) -> ${path.relative(process.cwd(), mp4Path)}...`
    );

    const ffArgs = buildPipedMp4Args({
      fps: args.fps,
      width: args.width,
      height: args.height,
      format: args.format,
      encoder,
      fast: args.fast,
      targetKbps,
      durationSec: loaded.durationSec,
      audioPath,
      audioStartSec,
      outputPath: mp4Path,
    });
    const ffProc = spawn("ffmpeg", ffArgs, {
      stdio: ["pipe", "ignore", "pipe"],
      windowsHide: true,
    });
    let ffStderr = "";
    ffProc.stderr?.on("data", (chunk) => {
      ffStderr += chunk.toString();
    });
    const ffDone = new Promise((resolve, reject) => {
      ffProc.once("error", reject);
      ffProc.once("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg piped encode exited with code ${code}:\n${ffStderr}`));
      });
    });

    const screenshotParams =
      args.format === "png" ? { format: "png" } : { format: "jpeg", quality: jpegQuality };
    const reportEvery = Math.max(1, Math.min(60, args.fps));
    const captureStartMs = Date.now();
    try {
      for (let i = 0; i < totalFrames; i += 1) {
        await page.evaluate(() => window.__splatDemo.stepFrame());
        const { data } = await cdp.send("Page.captureScreenshot", screenshotParams);
        const frameBuf = Buffer.from(data, "base64");
        if (!ffProc.stdin.write(frameBuf)) {
          await new Promise((resolve) => ffProc.stdin.once("drain", resolve));
        }
        const done = i + 1;
        if (done % reportEvery === 0 || done === totalFrames) {
          const elapsedSec = Math.max(0.001, (Date.now() - captureStartMs) / 1000);
          const fpsEff = done / elapsedSec;
          const etaSec = (totalFrames - done) / Math.max(0.01, fpsEff);
          const pct = ((done / totalFrames) * 100).toFixed(0);
          process.stdout.write(
            `\r  Frame ${done}/${totalFrames} (${pct}%) | ${elapsedSec.toFixed(1)}s elapsed | ${fpsEff.toFixed(1)} fps | ETA ${etaSec.toFixed(0)}s   `
          );
        }
      }
      process.stdout.write("\n");
    } finally {
      await page.evaluate(() => window.__splatDemo.endStepped()).catch(() => {});
      ffProc.stdin.end();
    }

    await ffDone;
    const captureSec = (Date.now() - captureStartMs) / 1000;
    console.log(`Captured ${totalFrames} frames in ${captureSec.toFixed(1)}s.`);

    await page.close();
    await context.close();

    const shouldAutoCap = args.maxMb === undefined && loaded.durationSec <= 30;
    const mp4Size = shouldAutoCap
      ? capMp4SizeIfNeeded({
          mp4Path,
          tmpDir,
          fps: args.fps,
          encoder,
          fast: args.fast,
          durationSec: loaded.durationSec,
          hasAudio: Boolean(audioPath),
        })
      : fs.statSync(mp4Path).size;

    let webpSize = null;
    if (args.webp) {
      console.log(`Exporting ${path.basename(webpPath)}...`);
      webpSize = exportWebpFromMp4({
        mp4Path,
        outputPath: webpPath,
        maxWidth: args.width,
      });
    }

    console.log("\nDone! Showcase files:");
    console.log(`  MP4:  ${mp4Path} (${formatMb(mp4Size)} MB, ${args.fps} fps, ${encoder})`);
    if (webpSize !== null) {
      console.log(`  WebP: ${webpPath} (${formatMb(webpSize)} MB)`);
    }
  } finally {
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
    await cleanup();
  }
}

main().catch((err) => {
  console.error(`\nError: ${err.message || err}`);
  process.exitCode = 1;
});
