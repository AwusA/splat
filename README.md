# Splat

**A tactile, audio-reactive kinetic typography and live lyrics visualizer for Windows.**

Built with **Tauri v2**, **Rust**, **TypeScript**, and **WebGL2**, Splat follows whatever is playing on your PC, syncs lyrics automatically, pulls color palettes from album artwork, and renders smooth 60fps print-inspired poster typography over swirling liquid ink.

![Splat full-frame poster typography with color-word tinting and parenthetical ad-lib over marbled liquid ink](docs/screenshots/hero-high-contrast.png)

> [!WARNING]
> **Photosensitivity & Epilepsy Warning**  
> Splat is a music-reactive visualizer that includes sudden brightness shifts, color-polarity flips, beat-drop flashes, and rapid text motion. It may trigger seizures in viewers with photosensitive epilepsy or cause discomfort for those with light sensitivity. Viewer discretion is advised.

## Features

### Liquid Ink, Staggered Layouts & Paper Cutout Icons

- **WebGL2 liquid ink backdrop:** Domain-warped fBM shader featuring a main blob (viscous bass press, harmonic swell, and mid-high roughness) plus three satellite blobs each tracking its own audio band (highs/hi-hats, mids/guitars, and bass). Driven by rolling per-band **Auto-Gain Normalization (AGC)** so quiet Windows/app volumes stay expressive, improved monochrome/warm album-art palette extraction, and a 5-signal mood engine—boosting reactivity during instrumental breaks and blooming bolder on repeated chorus lines.
- **Drop-triggered flashlight backlight:** Detects big beat drops above a rolling energy baseline and fires a restrained, IGN-dithered radial backlight wash behind the lyrics (respecting light/dark polarity and Overlay Mode).
- **Cardstock paper cutout icons:** Filled-only local Iconify index (`@iconify-json/mdi` + `@iconify-json/game-icons`) textured as tactile cardstock cutouts and animated "on 3s" (8 fps) with playful falling-paper physics.

![Staggered Cascade layout with warm liquid ink and a deckled cardstock rip on BREAK](docs/screenshots/staggered-cascade.png)
*Staggered Cascade layout over album-art liquid ink with a deckled cardstock rip effect tearing across `BREAK`.*

### Editorial Typography, Transitions & Word Effects

- **Verse transitions:** Choose between **Blob Melt** (WebGL2 liquid ink dissolve), **Fade**, and **Wipe**.
- **Sweep-synced word effects:** One-per-line gags including heat/burn (slow WebGL2 ember dissolve into textured charcoal cardstock), freeze (frost + lock), slow 180° inverted vertical-axis turn, stretch/squeeze, heavy drop, ghost fade, electric micro-jitter, wet ink drip, echo peel, snap-split, sharp cut, paired air-quotes, elastic `?`/`!`, desaturated colour-word tinting, and optional NSFW cardstock sticker redaction.
- **Print polish:** Per-track **graphite-pencil motif underlines** for the most repeated meaningful word or phrase, 50%-scale dim parenthetical ad-libs, smooth Oklab palette & polarity cross-fades with a polarity-flip cooldown, and clean intro/gap title cards with split metadata subtitles.
- **International & font support:** Detects Arabic/Hebrew RTL per line (preserving ligatures with right-to-left sweeps and lazy-loaded **Cairo**), splits extra-long rapid verses cleanly, and ships with **Caprasimo** (SIL OFL 1.1) plus on-demand Google Fonts.

![Inverted light cardstock surface with WebGL2 ember burn effect on FIRE](docs/screenshots/light-editorial.png)
*Inverted light cardstock polarity pairing crisp black display type with a live WebGL2 ember-burn dissolve on `FIRE`.*

### Zero-Setup Sync, YouTube Fallback & Desktop Overlay

- **Live playback & audio sync:** Hooks directly into Windows Media Session (GSMTC) and WASAPI loopback audio—just hit play in Apple Music, Spotify, or your browser.
- **Automatic lyrics & YouTube fallback:** Fetches synced LRC lyrics from **LRCLIB** with local caching, uses piecewise character-weighted timing for enhanced word tags (with smooth feathered line-level sweeps as fallback), and automatically falls back to **YouTube transcripts** for browser videos and podcasts—engaging **Spoken Word Mode** (`Auto`, `ON`, or `OFF` in Settings → Display) to group 2–3 sentences per slide while keeping all word effects active.
- **Desktop Overlay Mode:** Transparent, always-on-top, click-through secondary window with drag & 8-way resize handles, `Top`/`Mid`/`Bot` snap presets, adaptive bright/dark backdrop text flipping (Windows GDI luminance sampling with hysteresis), togglable **Text Backing** (text-hugging feathered scrim, soft glyph halo, and subtle behind-fill outline for legibility over busy video/desktops), saved bounds, text scale, ink opacity, and system tray controls.

### Floating Settings & Live Telemetry

- **Settings card (`S`):** Compact printed cardstock card with zero-scroll **Display**, **Overlay**, and **Timing** tabs for presets, fonts, transitions, blob sizing, **Audio Sensitivity**, **Spoken Word** mode, **Overlay Text Backing**, overlay framing, and per-track/global sync offset nudging.

![Floating cardstock Settings card over live playback](docs/screenshots/settings-card.png)
*Floating cardstock **Settings** card (`S`) shown on the Timing tab without obscuring the stage.*

- **Telemetry dock (`D`):** Toggleable 4-column floating dock displaying live playback & drift status, stage/effect state with semantic icon matches and tracked underlined **motif**, mood engine signals, live blob deformation readouts, audio band meters with sensitivity (`SENS`) and drop/beat pills, extracted album palette swatches, and album-art source (`ART ok`/`fallback`/`none`).

![Floating 4-column cardstock Telemetry dock](docs/screenshots/telemetry-dock.png)
*4-column **Telemetry** dock (`D`) capturing a live `LUCK → mdi:clover (0.88)` icon match, mood breakdown, and album palette.*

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
- Bundled font (**Caprasimo**, SIL OFL 1.1) and icon pack attributions (**Nieobie Free Icon Pack**, **Material Design Icons**, **Game Icons**) are listed in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
- Optional proprietary local fonts in `public/fonts/` are gitignored and not redistributed in this repository.

## AI Disclosure

AI tools were used to assist in the design and development of this project.

## Credits

- Primary icon pack: [Nieobie's Free Icons](https://nieobie.itch.io/free-icons) (`no-padding` SVG set), released under [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/).
