# Splat

**A tactile, audio-reactive kinetic typography and live lyrics visualizer for Windows.**

Built with **Tauri v2**, **Rust**, **TypeScript**, and **WebGL2**, Splat follows whatever is playing on your PC, syncs lyrics automatically, pulls color palettes from album artwork, and renders smooth 60fps print-inspired poster typography over swirling liquid ink.

> [!WARNING]
> **Photosensitivity & Epilepsy Warning**  
> Splat is a music-reactive visualizer that includes sudden brightness shifts, color-polarity flips, beat-drop flashes, and rapid text motion. It may trigger seizures in viewers with photosensitive epilepsy or cause discomfort for those with light sensitivity. Viewer discretion is advised.

## Screenshots

![Splat full-frame poster typography with High-Contrast leading sweep](docs/screenshots/hero-high-contrast.png)
*Full-frame poster typography with High-Contrast leading sweep over swirling WebGL2 ink blobs.*

![Splat Staggered Cascade layout with falling cardstock icon](docs/screenshots/staggered-cascade.png)
*Staggered Cascade layout with vibrant album-art liquid ink and a falling cardstock cutout icon.*

![Splat inverted light cardstock surface with dim parenthetical ad-libs](docs/screenshots/light-editorial.png)
*Inverted light cardstock surface with 50%-scale dim parenthetical ad-libs.*

![Splat floating cardstock Settings card](docs/screenshots/settings-card.png)
*Floating cardstock **Settings** card (`S`) over live playback.*

![Splat 4-column cardstock Telemetry dock](docs/screenshots/telemetry-dock.png)
*Floating 4-column **Telemetry** dock (`D`) with live sync, icon match, mood signals, audio meters, and palette swatches.*

## Features

- **Zero-setup playback & audio sync:** Hooks into Windows Media Session (GSMTC) and WASAPI loopback audio—just hit play in Apple Music, Spotify, or your browser.
- **Automatic lyrics & YouTube fallback:** Fetches synced LRC lyrics from **LRCLIB** with local caching, and automatically falls back to **YouTube transcripts** for browser videos and podcasts.
- **Word-level timing with smooth sweeps:** Uses piecewise character-weighted progress for enhanced word tags and falls back cleanly to feathered line-level sweeps.
- **WebGL2 liquid ink backdrop:** Domain-warped fBM shader featuring a main blob plus three reactive satellite blobs colored from album artwork, driven by smoothed audio bands and a 5-signal mood engine. Boosts reactivity during instrumental breaks and blooms bolder on repeated chorus lines.
- **Drop-triggered flashlight backlight:** Detects big beat drops above a rolling energy baseline and fires a restrained, IGN-dithered radial backlight wash behind the lyrics (respecting light/dark polarity and Overlay Mode).
- **Cardstock-and-ink transitions & word effects:**
  - Three selectable verse transitions: **Blob Melt** (WebGL2 liquid ink dissolve), **Fade**, and **Wipe**.
  - One-per-line sweep-synced word effects: heat (ember + smoke wisps), freeze (frost + lock), slow vertical-axis turn, stretch/squeeze, heavy drop, ghost fade, electric micro-jitter, wet ink drip, echo peel, snap-split, sharp cut, paired air-quotes, elastic `?`/`!`, desaturated colour-word tinting, and optional NSFW cardstock sticker redaction.
  - **Graphite-pencil motif underline:** Highlights the single most repeated meaningful word or short phrase per track.
- **Paper cutout icons:** Filled-only local Iconify index (`@iconify-json/mdi` + `@iconify-json/game-icons`) textured as tactile cardstock cutouts and animated "on 3s" (8 fps) with playful falling-paper physics.
- **Desktop Overlay Mode:** Transparent, always-on-top, click-through secondary window with drag & 8-way resize handles, `Top`/`Mid`/`Bot` snap presets, adaptive bright/dark backdrop text flipping (Windows GDI luminance sampling with hysteresis), saved bounds, text scale, ink opacity, and system tray controls.
- **International & font support:** Detects Arabic/Hebrew RTL per line (preserving ligatures with right-to-left sweeps and lazy-loaded **Cairo**), splits extra-long rapid verses cleanly, and ships with **Caprasimo** (SIL OFL 1.1) plus on-demand Google Fonts.
- **Floating Settings & Telemetry panels:** Printed cardstock-style **Settings** card (`Display` / `Overlay` / `Timing` tabs) and a 4-column **Telemetry** dock (`D`) with live sync, mood, audio, drop, and palette readouts.

## Install & Run

### Windows Installer (Recommended)

1. Download the latest `Splat_<version>_x64_en-US.msi` installer from the [Releases](../../releases) page.
2. Run the `.msi` and follow the setup wizard.
3. Launch **Splat** and play music or a video on Windows.

**Requirements:** Windows 10 or Windows 11 with **Microsoft Edge WebView2 Runtime** (preinstalled on Windows 11 and most Windows 10 systems).

### Local Development

Prerequisites: Node.js 18+, Rust toolchain, and MSVC Build Tools.

```bash
npm install
npm run tauri dev      # Launch live development window
npm run build          # Type-check and build frontend bundle
npm run tauri build    # Build release .exe, .msi, and NSIS installers
```

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `S` | Open / close Settings card |
| `Esc` | Close Settings card |
| `D` | Toggle Telemetry dock |
| `1` / `2` / `3` / `Tab` | Switch or cycle visual presets |
| `F` / `Shift+F` | Next / previous display font |
| `T` | Cycle verse transition (`Melt` / `Fade` / `Wipe`) |
| `[` / `]` | Nudge current track sync offset `±50ms` |
| `Shift+[` / `Shift+]` | Nudge global sync offset `±50ms` |
| `Ctrl+Shift+M` | Global hotkey: toggle Overlay Drag / Resize mode |
| `R` | Reload `test-assets/sample.lrc` |

## Licensing

- Source code is licensed under the [MIT License](LICENSE).
- Bundled font (**Caprasimo**, SIL OFL 1.1) and icon pack attributions (**Material Design Icons**, **Game Icons**) are listed in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
- Optional proprietary local fonts in `public/fonts/` are gitignored and not redistributed in this repository.

## AI Disclosure

AI tools were used to assist in the design and development of this project.
