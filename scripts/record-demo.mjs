import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { chromium } from "playwright";

const VIEWPORT_WIDTH = 1280;
const VIEWPORT_HEIGHT = 720;
const MAX_OUTPUT_BYTES = Math.floor(9.4 * 1024 * 1024); // Stay safely under 9.5 MB
const AUDIO_SAMPLE_RATE = 16000;
const AUDIO_BAND_FPS = 60;
const FFT_SIZE = 1024;

function printHelp() {
  console.log(`
Usage:
  npm run record:demo -- --lrc <path> [options]

Options:
  --lrc <path>          Path to .lrc file (prompted interactively if omitted)
  --start <seconds>     Start offset in seconds (default: 0)
  --duration <seconds>  Clip duration in seconds (default: full .lrc + 1.5s)
  --audio <path>        Optional .mp3/.wav audio file (drives bands + muxed into demo.mp4)
  --bpm <number>        Procedural beat tempo when --audio is omitted (default: 100)
  --art <path>          Optional cover art image for palette extraction
  --preset <name>       Preset override: auto | poster-block | editorial-stack | high-contrast
  --font <name>         Display font id or name override (e.g. caprasimo, syne, anton, space-grotesk)
  --out <dir>           Output directory (default: recordings/)
  -h, --help            Show this help message
`.trim());
}

function parseArgs(argv) {
  const args = {
    lrc: undefined,
    start: 0,
    duration: undefined,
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

// ==================== FFMPEG EXPORT ====================

function exportMp4({ rawWebmPath, outputPath, trimStartSec, durationSec, audioPath, audioStartSec }) {
  const buildArgs = (crf, videoBitrateKbps) => {
    const ffArgs = ["-ss", trimStartSec.toFixed(3), "-i", rawWebmPath];
    if (audioPath) {
      ffArgs.push("-ss", audioStartSec.toFixed(3), "-t", durationSec.toFixed(3), "-i", audioPath);
    }
    ffArgs.push("-t", durationSec.toFixed(3), "-map", "0:v:0");
    if (audioPath) {
      ffArgs.push("-map", "1:a:0");
    }
    ffArgs.push(
      "-vf",
      `fps=30,scale=${VIEWPORT_WIDTH}:${VIEWPORT_HEIGHT}:flags=lanczos`,
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-pix_fmt",
      "yuv420p"
    );
    if (videoBitrateKbps !== null) {
      ffArgs.push(
        "-b:v",
        `${videoBitrateKbps}k`,
        "-maxrate",
        `${Math.round(videoBitrateKbps * 1.15)}k`,
        "-bufsize",
        `${Math.round(videoBitrateKbps * 2)}k`
      );
    } else {
      ffArgs.push("-crf", String(crf));
    }
    ffArgs.push("-movflags", "+faststart");
    if (audioPath) {
      ffArgs.push("-c:a", "aac", "-b:a", "128k", "-shortest");
    } else {
      ffArgs.push("-an");
    }
    ffArgs.push(outputPath);
    return ffArgs;
  };

  runFfmpeg(buildArgs(20, null), "mp4 initial encode");
  let size = fs.statSync(outputPath).size;
  if (size > MAX_OUTPUT_BYTES) {
    const audioBits = audioPath ? 128_000 * durationSec : 0;
    const targetVideoBytes = Math.max(500_000, MAX_OUTPUT_BYTES * 0.9 - audioBits / 8);
    const targetKbps = Math.max(250, Math.floor((targetVideoBytes * 8) / Math.max(1, durationSec) / 1000));
    console.log(`demo.mp4 was ${formatMb(size)} MB (> 9.4 MB), re-encoding at ${targetKbps} kbps...`);
    runFfmpeg(buildArgs(20, targetKbps), "mp4 size-capped encode");
    size = fs.statSync(outputPath).size;
  }
  return size;
}

function exportWebp({ rawWebmPath, outputPath, trimStartSec, durationSec }) {
  const ladder = [
    { width: 1280, fps: 22, quality: 75 },
    { width: 960, fps: 20, quality: 68 },
    { width: 800, fps: 20, quality: 58 },
    { width: 640, fps: 18, quality: 48 },
    { width: 480, fps: 15, quality: 40 },
  ];

  let size = 0;
  for (const step of ladder) {
    runFfmpeg(
      [
        "-ss",
        trimStartSec.toFixed(3),
        "-t",
        durationSec.toFixed(3),
        "-i",
        rawWebmPath,
        "-vf",
        `fps=${step.fps},scale=${step.width}:-2:flags=lanczos`,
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
      `webp ${step.width}w @${step.fps}fps q${step.quality}`
    );
    size = fs.statSync(outputPath).size;
    if (size <= MAX_OUTPUT_BYTES) break;
    console.log(`demo.webp (${step.width}w q${step.quality}) was ${formatMb(size)} MB, stepping down...`);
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

  let lrcInput = args.lrc;
  if (!lrcInput) {
    lrcInput = await promptForLrcPath();
  }
  if (!lrcInput) {
    throw new Error("No .lrc file path provided.");
  }

  const lrcPath = path.resolve(stripQuotes(lrcInput));
  if (!fs.existsSync(lrcPath)) {
    throw new Error(`LRC file not found: ${lrcPath}`);
  }
  const lrcText = await fsp.readFile(lrcPath, "utf8");

  const audioPath = args.audio ? path.resolve(stripQuotes(args.audio)) : undefined;
  if (audioPath && !fs.existsSync(audioPath)) {
    throw new Error(`Audio file not found: ${audioPath}`);
  }

  const artPath = args.art ? path.resolve(stripQuotes(args.art)) : undefined;
  if (artPath && !fs.existsSync(artPath)) {
    throw new Error(`Cover art file not found: ${artPath}`);
  }

  const outDir = path.resolve(args.out);
  await fsp.mkdir(outDir, { recursive: true });

  const hasFfmpeg = hasCommand("ffmpeg");
  const hasFfprobe = hasCommand("ffprobe");

  let audioBands = null;
  if (audioPath) {
    if (hasFfmpeg) {
      console.log(`Extracting real audio bands from ${path.basename(audioPath)}...`);
      audioBands = extractAudioBands(audioPath, args.start, args.duration);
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

    console.log("Launching Playwright Chromium (1280x720, WebGL2)...");
    browser = await launchChromium();
    const context = await browser.newContext({
      viewport: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
      deviceScaleFactor: 1,
      recordVideo: {
        dir: tmpDir,
        size: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
      },
    });

    const pageCreatedMs = Date.now();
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
      }
    );

    console.log(
      `Loaded "${loaded.trackTitle}"${loaded.artist ? ` — ${loaded.artist}` : ""} ` +
        `(${loaded.lineCount} lines, ${loaded.durationSec.toFixed(2)}s, font: ${loaded.fontLabel}, preset: ${loaded.presetMode})`
    );
    console.log(
      `Theme: bg=${loaded.theme.bg} fg=${loaded.theme.fg} accent=${loaded.theme.accent} accent2=${loaded.theme.accent2}`
    );

    const trimStartSec = Math.max(0, (Date.now() - pageCreatedMs) / 1000);
    await page.evaluate(() => window.__splatDemo.start());
    console.log("Recording...");

    const finishInfo = await page.evaluate(() => window.__splatDemo.waitForFinish());
    await page.waitForTimeout(250);

    const video = page.video();
    await page.close();
    await context.close();

    if (!video) {
      throw new Error("Playwright did not produce a recorded video.");
    }
    const rawWebmPath = await video.path();
    const effectiveFps = finishInfo.renderedFrames / Math.max(0.001, finishInfo.elapsedMs / 1000);
    console.log(
      `Captured ${finishInfo.renderedFrames} rendered frames in ${(finishInfo.elapsedMs / 1000).toFixed(2)}s (~${effectiveFps.toFixed(1)} fps).`
    );

    if (!hasFfmpeg) {
      const rawOutPath = path.join(outDir, "demo.webm");
      await fsp.copyFile(rawWebmPath, rawOutPath);
      const rawSize = fs.statSync(rawOutPath).size;
      console.log(`\nffmpeg not found on PATH. Saved raw capture:`);
      console.log(`  ${rawOutPath} (${formatMb(rawSize)} MB)`);
      console.log("\nConvert manually with:");
      const audioOpt = audioPath
        ? `-ss ${args.start} -t ${loaded.durationSec.toFixed(2)} -i "${audioPath}" -c:a aac -b:a 128k -shortest`
        : "-an";
      console.log(
        `  ffmpeg -y -ss ${trimStartSec.toFixed(3)} -t ${loaded.durationSec.toFixed(2)} -i "${rawOutPath}" ${audioOpt} -vf "fps=30,scale=1280:720" -c:v libx264 -crf 20 -pix_fmt yuv420p -movflags +faststart "${path.join(outDir, "demo.mp4")}"`
      );
      console.log(
        `  ffmpeg -y -ss ${trimStartSec.toFixed(3)} -t ${loaded.durationSec.toFixed(2)} -i "${rawOutPath}" -vf "fps=22,scale=1280:-2" -c:v libwebp -lossless 0 -q:v 75 -loop 0 -an "${path.join(outDir, "demo.webp")}"`
      );
      return;
    }

    const rawDuration = getMediaDurationSec(rawWebmPath, hasFfprobe);
    const safeTrimStart =
      rawDuration !== null
        ? Math.max(0, Math.min(trimStartSec, Math.max(0, rawDuration - loaded.durationSec)))
        : trimStartSec;
    const exportDuration =
      rawDuration !== null
        ? Math.max(0.5, Math.min(loaded.durationSec, rawDuration - safeTrimStart))
        : loaded.durationSec;

    const mp4Path = path.join(outDir, "demo.mp4");
    const webpPath = path.join(outDir, "demo.webp");

    console.log("Exporting demo.mp4...");
    const mp4Size = exportMp4({
      rawWebmPath,
      outputPath: mp4Path,
      trimStartSec: safeTrimStart,
      durationSec: exportDuration,
      audioPath,
      audioStartSec: args.start,
    });

    console.log("Exporting demo.webp...");
    const webpSize = exportWebp({
      rawWebmPath,
      outputPath: webpPath,
      trimStartSec: safeTrimStart,
      durationSec: exportDuration,
    });

    console.log("\nDone! Showcase files:");
    console.log(`  MP4:  ${mp4Path} (${formatMb(mp4Size)} MB)`);
    console.log(`  WebP: ${webpPath} (${formatMb(webpSize)} MB)`);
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
