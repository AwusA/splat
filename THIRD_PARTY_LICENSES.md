# Third-Party Licenses & Attributions

This repository includes or extracts the following third-party assets.

---

## Caprasimo (Font)
- **File:** `public/fonts/Caprasimo-Regular.ttf`
- **Copyright:** Copyright 2023 The Caprasimo Project Authors (`https://github.com/docrepair-fonts/caprasimo-fonts`)
- **Designers:** The DocRepair Project, Phaedra Charles, Flavia Zimbardi
- **License:** SIL Open Font License, Version 1.1 (`OFL-1.1`) — `https://scripts.sil.org/OFL`
- **Full License Text:** See `public/fonts/OFL-Caprasimo.txt`.

> Other optional display fonts referenced in `src/styles/fonts.ts` (`Dextor`, `Amorpho`, and `Movement`) are intentionally gitignored and excluded from this repository. On a fresh clone without those local files, `src/styles/fonts.ts` falls back gracefully to system sans fonts (`Bahnschrift Condensed`, `Impact`, `Arial Black`, `Helvetica Neue`, `sans-serif`).

---

## Material Design Icons (`mdi:*`)
- **Package:** `@iconify-json/mdi` (`devDependencies`)
- **Embedded Assets:** Extracted solid SVG path strings in `src/generated/icon-index.json`
- **Author:** Pictogrammers (`https://github.com/Templarian/MaterialDesign`)
- **License:** Apache License, Version 2.0 (`Apache-2.0`) — `https://www.apache.org/licenses/LICENSE-2.0`
- **Source License:** `https://github.com/Templarian/MaterialDesign/blob/master/LICENSE`

---

## Game Icons (`game:*`)
- **Package:** `@iconify-json/game-icons` (`devDependencies`)
- **Embedded Assets:** Extracted SVG path strings in `src/generated/icon-index.json`
- **Authors:** Game-icons.net contributors (`https://game-icons.net`, `https://github.com/game-icons/icons`)
- **License:** Creative Commons Attribution 3.0 Unported (`CC BY 3.0`) — `https://creativecommons.org/licenses/by/3.0/`
- **Source License:** `https://github.com/game-icons/icons/blob/master/license.txt`
- **Modifications:** SVG `<path>` data was extracted from Iconify JSON, filtered to solid filled single-path silhouettes, and coordinate-rounded for compact bundling by `scripts/build-icon-index.mjs`.
