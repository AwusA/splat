# Splat

A lightweight, audio-reactive kinetic lyrics visualizer and transparent desktop overlay for Windows, built with **Tauri v2**, **Rust**, **TypeScript**, and **WebGL2**.

Play music in Apple Music, Spotify, or your browser and Splat automatically follows playback via Windows Media Session (GSMTC), reacts to live WASAPI loopback audio, pulls synced lyrics from LRCLIB, extracts album-art color palettes, and renders smooth 60fps poster typography over a swirling liquid-ink backdrop.

## Highlights

- **Zero-setup playback sync:** Hooks directly into Windows GSMTC + WASAPI loopback; fetches and caches synced lyrics from LRCLIB automatically.
- **Word-level timing with smooth fallback:** Uses piecewise character-weighted progress for enhanced `<mm:ss.xx>` LRC word tags, falling back seamlessly to line-level feathered sweeps.
- **Audio-reactive liquid ink blob:** WebGL2 domain-warped fBM shader colored from album artwork, driven by smoothed bass/mid/high/RMS bands and a 5-signal mood engine. Boosts reactivity during instrumental breaks and blooms bolder on repeated chorus lines.
- **Cardstock paper cutout icons:** Local filled-only Iconify index (`@iconify-json/mdi` + `@iconify-json/game-icons`) rendered on 3s (8 fps) with procedural cardstock texture and 3D tumble physics.
- **International & Arabic RTL support:** Detects script per line, preserves ligatures with `0px` tracking, lazily loads **Cairo** for Arabic, and sweeps right-to-left cleanly.
- **Rapid-verse splitting:** Automatically splits long lines into 2 sequential poster segments so typography stays bold and readable.
- **Desktop Overlay Mode:** Transparent, always-on-top, click-through secondary window with adaptive bright/dark text flipping (GDI backdrop luminance sampling with hysteresis), drag/resize unlock, position/size persistence, text scale, ink opacity, and system tray controls.
- **Curated font picker:** Ships with **Caprasimo** (SIL OFL 1.1) as the offline default, plus on-demand Google Fonts (*Syne*, *Anton*, *Archivo Black*, *Bricolage Grotesque*, *Instrument Serif*, *Space Grotesk*, *Rubik Mono One*, *Cairo*).

## Requirements

- **Windows 10 / 11** (WebView2 Runtime — preinstalled on Windows 11 and most Windows 10 systems)
- For building from source: Node.js 18+, Rust toolchain, and MSVC Build Tools

## Development & Build

```bash
npm install
npm run tauri dev      # Run live dev app
npm run build          # Type-check and build frontend
npm run tauri build    # Build Windows release .exe, MSI, and NSIS installers
```

## Hotkeys

| Shortcut | Action |
| :--- | :--- |
| `S` | Open / close Settings sidebar |
| `Esc` | Close Settings sidebar |
| `D` | Toggle Developer Telemetry HUD |
| `F` / `Shift+F` | Next / previous display font |
| `1` / `2` / `3` / `Tab` | Switch or cycle visual presets |
| `[` / `]` | Nudge current track offset `±50ms` |
| `Shift+[` / `Shift+]` | Nudge global offset `±50ms` |
| `Ctrl+Shift+M` | Global hotkey: toggle Overlay Drag / Resize mode |
| `R` | Reload `test-assets/sample.lrc` |

## Licensing

- Source code is released under the [MIT License](LICENSE).
- Bundled font (**Caprasimo**) and icon pack attributions are documented in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
- Optional proprietary local fonts in `public/fonts/` are gitignored and excluded from repository redistribution.
