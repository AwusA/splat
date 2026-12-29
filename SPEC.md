# Project Specification: Live Audio-Synced Kinetic Typography Visualizer

**Document Version:** 2.2 (First-Play Feathered Line Sweep Architecture)
**Status:** Active Blueprint
**Target Platform:** Windows 10/11 (Primary)
**Stack:** Tauri v2 (Rust Backend + Vite / TypeScript Frontend) + Python CUDA Forced-Alignment Sidecar

---

## 1. Product Goal & Core Principles

Build a Windows desktop application that listens to system audio, displays synced lyrics using a **wide, soft horizontal feathered gradient sweep across `currentLine`** driven by line-level LRCLIB timestamps (working cleanly on the first play), and renders stylized, 60fps+ kinetic typography that adapts to the song and album.

**Timing model (important):** the primary display relies on line-level timestamps (`lineProgress` 0.0..1.0) so every song renders fluidly on the very first play with zero pre-alignment delay. Exact word tags are optional when available (cached or aligned behind playback by the optional CUDA sidecar).

### Core Engineering Principles
1. **First-Play Fluidity Over Fragile Word Popping:** Drive a wide, soft horizontal gradient sweep across `currentLine` from line-level timestamps so sync feels smooth immediately; exact word-level timing enhances playback when available but never gates rendering.
2. **Optional Non-Blocking Forced Alignment:** Known lyrics come from LRCLIB first. The Python CTC phoneme aligner (`wav2vec2` / MMS on CUDA) is optional and non-blocking—it never gates display or crashes playback if unavailable or low-confidence.
3. **Cache When Available:** Lyrics and any accepted aligned enhanced `.lrc` (`<mm:ss.xx>`) files are cached locally on disk for instant 0 ms replay.
4. **Decoupled Real-Time Clocks:** Playback timing (interpolated GSMTC clock + alignment corrections), reactive audio energy (WASAPI FFT), and rendering (`requestAnimationFrame`) run on separate paths. Never mutate the DOM inside IPC event callbacks.
5. **Local-First & Zero Bloat:** Local `.git` repository only (no remote assumptions). No Electron, no heavy frontend frameworks, no unrequested refactoring outside the active phase.

---

## 2. Tech Stack & Directory Tree

* **Desktop Shell & Backend:** Tauri v2 (Rust) — Windows GSMTC, WASAPI loopback capture, FFT energy extraction, disk caching, sidecar lifecycle, 60Hz frame emitter.
* **Alignment Sidecar (GPU):** Python 3.11+ with PyTorch CUDA (`torchaudio` `wav2vec2` / MMS CTC forced aligner) communicating with Rust over local stdin/stdout JSON-lines.
* **Frontend Renderer:** Plain TypeScript + Vite (Canvas 2D / WebGL + GPU-accelerated DOM transforms).

```text
/
├── SPEC.md                          # Single source of truth (this file)
├── AGENTS.md                        # Phase scope locks & guardrails for coding agents
├── package.json
├── tsconfig.json
├── vite.config.ts
├── index.html
├── src/                             # Frontend (Vite + TypeScript)
│   ├── main.ts                      # IPC listener -> mutable frameStore -> rAF loop
│   ├── types/
│   │   └── contracts.ts             # Locked TS mirrors of Rust structs
│   ├── state/
│   │   └── frameStore.ts            # Latest SyncFrame & AudioBands refs
│   ├── styles/
│   │   ├── theme.ts                 # ThemeProfile & album palette mapper
│   │   └── presets.ts               # Poster Block, Editorial Stack, Neon Tunnel
│   ├── engine/
│   │   ├── springs.ts               # Critically damped spring solver
│   │   ├── director.ts              # Layout switcher with cooldown rules
│   │   └── primitives.ts            # Block mask, stacked echo, ghost ad-lib, tile grid
│   └── scenes/
│       ├── bareSync.ts              # Phase 0/1 minimal word + debug HUD
│       ├── tunnelCanvas.ts          # Instrumental / drop WebGL or Canvas 2D fallback
│       └── grainOverlay.ts          # Static low-opacity texture overlay
├── aligner/                         # Python CUDA Forced-Alignment Sidecar (Phase 1+)
│   ├── requirements.txt
│   ├── server.py                    # Stdin/stdout JSON-lines loop loading wav2vec2 on CUDA
│   └── align.py                     # CTC / Viterbi forced alignment + silence trimming
├── src-tauri/                       # Rust Backend
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   └── src/
│       ├── main.rs
│       ├── lib.rs                   # AppState, commands, 60Hz emitter
│       ├── models.rs                # SyncFrame, AudioBands, ThemeProfile, IPC payloads
│       ├── clock.rs                 # GSMTC watcher, Apple Music normalizer, interpolated clock
│       ├── audio.rs                 # WASAPI loopback capture, 16kHz ring buffer, FFT bands
│       ├── aligner_bridge.rs        # Spawns & communicates with Python CUDA sidecar
│       ├── lrclib.rs                # LRCLIB fetch + enhanced .lrc disk cache
│       ├── lyrics.rs                # Enhanced <mm:ss.xx> parser & word lookup
│       └── palette.rs               # Album art quantization into ThemeProfile
└── test-assets/
    └── sample.lrc                   # Offline fixture (invented placeholder lines)
```

---

## 3. Locked Data Contracts

### 3.1 `SyncFrame` (Rust → Frontend @ ~60Hz)
```ts
export type WordSource = "exact" | "aligned_live" | "estimated" | "none";
export type LyricSource = "cache" | "lrclib" | "local" | "none";

export interface SyncFrame {
  trackTitle: string;
  artist: string;
  isPlaying: boolean;
  timeMs: number;          // Interpolated local playback clock
  anchorDriftMs: number;   // Diff between last GSMTC snapshot and local clock
  offsetMs: number;        // User latency nudge (-2000..+2000, default 0)
  currentWord: string;
  currentLine: string;
  nextLine: string;
  wordProgress: number;    // 0.0..1.0 within active word duration
  lineProgress: number;    // 0.0..1.0 normalized progress within active line
  wordSource: WordSource;
  lyricSource: LyricSource;
  alignerState: "idle" | "warming" | "ready" | "aligning" | "error";
  alignLatencyMs: number;  // Last GPU alignment pass duration
  rms: number;             // 0.0..1.0 live loopback level (needed by the Phase 0 HUD)
}
```

### 3.2 `AudioBands` (Rust → Frontend @ ~60Hz, Phase 2+)
```ts
export interface AudioBands {
  bass: number;            // 0.0..1.0 normalized (20–160 Hz)
  mid: number;             // 0.0..1.0 normalized (160–2000 Hz)
  high: number;            // 0.0..1.0 normalized (2000–12000 Hz)
  rms: number;             // Overall perceived energy
  isBeat: boolean;         // Transient onset trigger
}
```

### 3.3 `ThemeProfile` (Rust → Frontend on track change, Phase 2+)
```ts
export interface ThemeProfile {
  bg: string;              // Hex: Dominant deep tone (or off-white for bright tracks)
  fg: string;              // Hex: High-contrast primary text (>= 7:1 contrast vs bg)
  accent: string;          // Hex: Most vibrant album swatch (blocks, flashes)
  accent2: string;         // Hex: Secondary complementary swatch (chorus tiles)
  fontFamily: "grotesque" | "geometric" | "editorial";
  energyPreset: "neon-tunnel" | "poster-block" | "editorial-stack";
}
```

### 3.4 Sidecar IPC Protocol (Rust ↔ Python `aligner/server.py`, JSON-Lines)
* **Request (Rust → Python):**
  ```json
  {
    "id": 42,
    "type": "align_window",
    "sample_rate": 16000,
    "window_start_ms": 14800,
    "pcm_f32_b64": "<base64 float32 mono PCM>",
    "line_text": "Fingers in the blackbird pie"
  }
  ```
* **Response (Python → Rust):**
  ```json
  {
    "id": 42,
    "status": "ok",
    "latency_ms": 28,
    "words": [
      { "word": "Fingers", "start_ms": 15120, "end_ms": 15580, "confidence": 0.94 },
      { "word": "in", "start_ms": 15580, "end_ms": 15710, "confidence": 0.91 }
    ]
  }
  ```

---

## 4. The 3-Tier Sync & Audio Pipeline

### 4.1 Playback Clock & Metadata (`clock.rs`)
* Subscribe/poll Windows **GSMTC** for track title, artist, album, duration, playback status, and position. A reported position is only valid as of the timeline's `LastUpdatedTime`; add the age of that snapshot when anchoring.
* **Metadata Normalization:** Strip trailing `" — <album>"` / `" – <album>"` from Apple Music's combined artist string (preserving hyphenated names like `Jay-Z`).
* **Local Interpolation:** Record `(anchor_pos_ms, Instant)` on state updates, corrected for snapshot age. Return `anchor_pos_ms + elapsed` while playing; freeze when paused/stopped. Hard-snap when drift exceeds **250 ms**. Log raw GSMTC positions in Phase 0 to confirm how precise and frequent each player's updates are before relying on this threshold.

### 4.2 System Audio Loopback (`audio.rs`)
* Capture Windows output via **WASAPI loopback** on a dedicated high-priority thread.
* Downmix to mono and resample to **16 kHz** into a rolling **ring buffer** (keep the last 30 seconds). Stamp chunks with capture time so samples can be mapped to track time. Loopback may deliver no packets during silence, so fill gaps with zeros to keep the timeline continuous.
* Loopback hears all system sound. Notifications or other apps will degrade alignment.
* Never block the audio thread waiting for Python or UI IPC.

### 4.3 3-Tier Lyric Resolution Waterfall
1. **Tier 1 — Disk Cache (`%APPDATA%\visualizer\cache\lyrics\`):** Keyed by a hash of normalized `artist + title + duration` (keeps album, live and radio edits apart). Lines with word tags are served as `exact`; lines without are `estimated`.
2. **Tier 2 — LRCLIB Online Fetch:** Query `https://lrclib.net/api/get` (fallback `/api/search`, picking the closest duration) with a descriptive `User-Agent`. Guard in-flight requests with a monotonic `req_id`. LRCLIB results are treated as line-level. If only plain or no lyrics exist, use `wordSource: "none"`.
   * **Estimated pacing:** a line runs to the next timestamp, capped at 6 s. Split that time across words in proportion to character count.
3. **Tier 3 — Optional Non-Blocking GPU Forced Alignment (`aligner/`):**
   * **Optional / Non-Blocking:** Rendering never waits on or requires the Python CUDA sidecar. First-play display is driven smoothly by line-level timestamps (`lineProgress`).
   * When enabled and a loaded `.lrc` contains line-level (`estimated`) timestamps, after `line_end + 300ms` has been captured, Rust slices `line_start - 300ms` to `line_end + 300ms` from the ring buffer and sends it to the sidecar. Skip lines interrupted by a pause or seek.
   * The sidecar runs CTC forced alignment on the RTX 4060 Laptop GPU (target **< 60 ms per line**, model kept loaded) and returns per-word `start_ms` / `end_ms`.
   * Before alignment, normalize text to the model's character set (lowercase, strip punctuation, spell out numbers, skip parenthetical ad-libs) and map results back to the original words. Non-Latin lyrics stay `estimated` for now.
   * Rust stores accepted lines and writes the enhanced `<mm:ss.xx>` `.lrc` to the cache on track change or exit. `aligned_live` applies only if the line is heard again in the same session.
   * **Fallback & Safety:** If Python/CUDA is unavailable or alignment confidence is low, gracefully stay on weighted `estimated` pacing without crashing. Always preserve live user nudge hotkeys (`[` / `]` for `±50ms` `offsetMs`, saved per track if adjusted).

---

## 5. Visual System & Reference Style Presets

Once sync passes verification, render visuals using a `ThemeProfile` (`bg`, `fg`, `accent`, `accent2`, font pairing) derived from the album art, paired with three distinct presets:

1. **Poster Block:** Matte dark canvas, solid color-block rectangular masks behind words, hard cuts on beats, tilted reveals, and a 2×2 / 3×3 tiled chorus marquee grid during high-energy drops.
2. **Editorial Stack:** Clean warm off-white ↔ deep slate background flips on section energy changes, tight uppercase neo-grotesque stacking, horizontal echo/repeat trails, and faint oversized background ad-libs for parenthetical lyrics.
3. **Neon Tunnel:** High-saturation synth palette with subtle chromatic/glow accents and a lightweight WebGL/Canvas 2D perspective grid tunnel that fades in cleanly during instrumental gaps (`wordSource === "none"` > 2 s).

**Motion Rules:**
* Drive scale, position, and rotation with critically damped springs inside `requestAnimationFrame`—no linear CSS keyframes on word swaps.
* Pre-measure the next lyric line off-screen to avoid layout thrashing.
* Layer a single static, low-opacity film grain canvas over the viewport to unify vector blocks and shaders.
* Keep the **Director** on a short cooldown so it never repeats the same layout move twice in a row.

---

## 6. Phased Implementation Plan & Verification Gates

Stop and wait for explicit sign-off after each phase.

**Prerequisites:** Rust (MSVC toolchain) + Visual Studio C++ Build Tools, Node.js LTS, WebView2. Phase 1 also needs Python 3.11+, an NVIDIA driver, and CUDA builds of PyTorch and torchaudio with pinned versions.

### Phase 0 — Core Scaffold, GSMTC Clock & WASAPI Loopback
* **Scope:** Tauri v2 + Vite/TS scaffold; `clock.rs` (Apple Music normalization, interpolation, pause freeze, seek snap); `audio.rs` (WASAPI loopback writing 16 kHz mono ring buffer + RMS level readout); `lrclib.rs` + `lyrics.rs` (disk cache, LRCLIB fetch, enhanced `<mm:ss.xx>` parser, weighted fallback); bare `#0b0b0b` single-word HUD showing `timeMs`, `anchorDriftMs`, `offsetMs`, `wordSource`, `lyricSource`, and live `rms`.
* **Non-Goals:** No Python sidecar yet, no FFT bands, no animations/themes.
* **Gate:** `cargo test` & `npm run build` pass; playing a track shows non-zero live WASAPI `rms` moving with audio, instant pause freeze, and seek snap within < 300 ms.

### Phase 1 — First-Play Feathered Gradient Line Sweep & Optional Sidecar
* **Scope:** Add `lineProgress` (`0.0..1.0`) to `SyncFrame` and lyric lookup; update the minimal dark HUD (`bareSync.ts`) to display `currentLine` large and centered with a wide, soft horizontal feathered gradient sweep (`background-clip: text`, ~35–40% feather zone) driven by `lineProgress`, dimmer `nextLine` underneath, and smooth vertical/opacity line transitions; keep `[` / `]` / `R` hotkeys and `wordSource` / `lyricSource` visible. The Python CUDA forced-alignment sidecar (`aligner/server.py` + `aligner_bridge.rs`) remains optional and non-blocking (auto-caching enhanced `.lrc` files when accepted).
* **Non-Goals:** No FFT bands, album palettes, themes, or shaders yet.
* **Gate:** `cargo test`, `cargo check`, and `npm run build` pass; live playback verifies a smooth first-play `lineProgress` feathered sweep across `currentLine`, clean line transitions with dimmer `nextLine` underneath, and working `[` / `]` (`±50 ms`) offset nudging.

### Phase 2 — Real-Time FFT Audio Bands & Album Palette
* **Scope:** Add FFT band extraction (`bass`, `mid`, `high`, `isBeat`) inside `audio.rs` emitting `AudioBands`; add `palette.rs` extracting `ThemeProfile` (`bg`, `fg`, `accent`, `accent2`) from GSMTC album thumbnail.
* **Non-Goals:** No final kinetic typography templates yet.
* **Gate:** Minimal debug bar confirms kick/snare/hi-hat reactivity and accurate album color swatches updating on track change.

### Phase 3 — Kinetic Typography Engine, Director & Presets
* **Scope:** `springs.ts`, `primitives.ts`, `director.ts`, 3 reference presets (`1`/`2`/`3` or `Tab` to cycle), `D` to toggle debug HUD, `tunnelCanvas.ts` instrumental fallback, and `grainOverlay.ts`.
* **Gate:** Smooth 60fps+ playback on secondary monitor with crisp word slams, zero dropped frames during rapid choruses, and automatic instrumental fallback.

---

## 7. Git Discipline & Agent Guardrails

* **Local Git Only:** Initialize `.git` on `main` (do not assume or configure a remote/GitHub).
* **Atomic Commits:** Commit each logical milestone separately (e.g., `chore: scaffold tauri`, `feat(audio): wasapi 16khz loopback`, `feat(aligner): cuda wav2vec2 sidecar`).
* **Ignore Generated/Heavy Artifacts:** Add `src-tauri/gen/`, `src-tauri/target/`, `node_modules/`, `aligner/__pycache__/`, `.venv/`, and local model caches to `.gitignore`.
* **Strict Phase Locking:** Never install dependencies for, stub out, or refactor code belonging to future phases.

---

## 8. Orchestrator Kickoff Prompt (Phase 0)

Paste this into your orchestrator to start Phase 0 from a fresh repository containing this `SPEC.md`:

```text
Read `SPEC.md` in the repository root and treat it as the single source of truth.

Implement **Phase 0 ONLY**: Core Scaffold, GSMTC Clock, WASAPI Loopback (16kHz mono ring buffer + RMS readout), LRCLIB Fetch/Cache, and Bare Single-Word HUD.
Before coding, check the prerequisites in section 6 and tell me what is missing.

1. Initialize a local Git repository on `main` (no remote) and make clean atomic commits per milestone.
2. Build `clock.rs` (Apple Music ` — <album>` normalization, interpolated anchor clock, instant freeze on pause, >250ms seek snap), `audio.rs` (WASAPI loopback 16kHz mono ring buffer + live RMS level), `lrclib.rs` (cache + fetch guarded by monotonic `req_id`), and `lyrics.rs` (enhanced `<mm:ss.xx>` parser + weighted fallback).
3. Build the bare `#0b0b0b` single-word frontend HUD (`requestAnimationFrame` only, no DOM mutations in IPC listeners) showing `currentWord`, `trackTitle`, `isPlaying`, `timeMs`, `anchorDriftMs`, `offsetMs`, `wordSource`, `lyricSource`, and live `rms`. Bind `[` / `]` (`±50ms`) and `R` (reload `test-assets/sample.lrc`; write it with invented lines, not real lyrics).
4. Hard non-goals: Do NOT create `aligner/` or Python files yet, and do NOT add FFT bands, themes, animations, or shaders.

Run `cargo test`, `cargo check`, and `npm run build`, report results, and stop for my sign-off before Phase 1.
```