import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createDebugHud } from "./scenes/bareSync";
import { createControlPill, type OffsetScope } from "./scenes/controlPill";
import { createKineticStage } from "./scenes/kineticStage";
import {
  consumeBeat,
  getBands,
  getFrame,
  getTheme,
  setBands,
  setFrame,
  setTheme,
} from "./state/frameStore";
import { injectLocalFontStyles } from "./styles/fonts";
import type { AudioBands, SyncFrame, ThemeProfile } from "./types/contracts";

injectLocalFontStyles();

const isOverlay = new URLSearchParams(window.location.search).get("window") === "overlay";

const root = document.getElementById("app");
if (!root) {
  throw new Error("Missing #app mount element");
}

if (isOverlay) {
  document.documentElement.style.background = "transparent";
  document.body.style.background = "transparent";
  root.style.background = "transparent";
}

const stage = createKineticStage(root, { overlayMode: isOverlay });

// Decoupled real-time clocks: IPC callbacks only update the mutable store, never the DOM.
void listen<SyncFrame>("sync-frame", (event) => {
  setFrame(event.payload);
});

void listen<AudioBands>("audio-bands", (event) => {
  setBands(event.payload);
});

void listen<ThemeProfile>("theme-profile", (event) => {
  setTheme(event.payload);
});

void invoke<ThemeProfile>("get_theme_profile").then((theme) => {
  setTheme(theme);
});

if (isOverlay) {
  function tickOverlay(): void {
    try {
      const frame = getFrame();
      const bands = getBands();
      const theme = getTheme();
      const beat = consumeBeat();
      stage.render(frame, bands, theme, beat);
    } catch (err) {
      console.error("[overlay] frame error:", err);
    }
    requestAnimationFrame(tickOverlay);
  }
  requestAnimationFrame(tickOverlay);
} else {
  let overlayEnabled = false;

  const debugHud = createDebugHud(root, {
    onTogglePageWipe: () => {
      const enabled = stage.togglePageWipe();
      debugHud.setStatusNote(`wipe: ${enabled ? "on" : "off"}`);
    },
    onToggleNsfw: () => {
      const enabled = stage.toggleNsfw();
      debugHud.setStatusNote(`nsfw: ${enabled ? "on" : "off"}`);
    },
    onToggleZoom: () => {
      const enabled = stage.toggleZoom();
      debugHud.setStatusNote(`zoom: ${enabled ? "on" : "off"}`);
    },
    onToggleOverlay: () => {
      const target = !overlayEnabled;
      void invoke<boolean>("set_overlay_enabled", { enabled: target })
        .then((actual) => {
          overlayEnabled = actual;
          debugHud.setOverlayEnabled(actual);
          debugHud.setStatusNote(`overlay: ${actual ? "on" : "off"}`);
        })
        .catch((err) => {
          debugHud.setStatusNote(`overlay error: ${String(err)}`);
        });
    },
  });

  let lastKnownGlobalOffset = 0;

  const nudgeOffset = (scope: OffsetScope, deltaMs: number) => {
    if (scope === "global") {
      void invoke<[number, number]>("nudge_global_offset", { deltaMs }).then(
        ([globalOffset, total]) => {
          lastKnownGlobalOffset = globalOffset;
          debugHud.setStatusNote(
            `global ${globalOffset >= 0 ? "+" : ""}${globalOffset}ms (total ${total >= 0 ? "+" : ""}${total}ms)`
          );
        }
      );
    } else {
      void invoke<number>("nudge_offset", { deltaMs }).then(() => {
        debugHud.setStatusNote("");
      });
    }
  };

  const setOffsetAbsolute = (scope: OffsetScope, targetMs: number) => {
    const currentTotal = getFrame().offsetMs;
    if (scope === "global") {
      const delta = Math.round(targetMs - lastKnownGlobalOffset);
      if (delta !== 0) {
        nudgeOffset("global", delta);
      }
    } else {
      const delta = Math.round(targetMs - currentTotal);
      if (delta !== 0) {
        nudgeOffset("track", delta);
      }
    }
  };

  const controlPill = createControlPill(root, {
    onNudgeOffset: nudgeOffset,
    onSetOffsetAbsolute: setOffsetAbsolute,
    onSelectPresetMode: (mode) => {
      stage.setPresetMode(mode);
      debugHud.setStatusNote(`preset: ${mode}`);
    },
    onToggleInk: () => {
      const enabled = stage.toggleInk();
      debugHud.setStatusNote(`ink blob: ${enabled ? "on" : "off"}`);
    },
    onToggleIcons: () => {
      const enabled = stage.toggleIcons();
      debugHud.setStatusNote(`icons: ${enabled ? "on" : "off"}`);
    },
    onCycleFont: (step) => {
      const next = stage.cycleFont(step);
      debugHud.setStatusNote(`font: ${next.label}`);
    },
    onToggleDebugHud: () => {
      debugHud.toggle();
    },
  });

  window.addEventListener("keydown", (event) => {
    if (event.key === "1") {
      stage.setPreset("poster-block");
      debugHud.setStatusNote("preset: Poster Block");
    } else if (event.key === "2") {
      stage.setPreset("editorial-stack");
      debugHud.setStatusNote("preset: Editorial Stack");
    } else if (event.key === "3") {
      stage.setPreset("high-contrast");
      debugHud.setStatusNote("preset: High-Contrast");
    } else if (event.key === "Tab") {
      event.preventDefault();
      const next = stage.cyclePreset();
      debugHud.setStatusNote(`preset: ${next}`);
    } else if (event.key === "d" || event.key === "D") {
      debugHud.toggle();
    } else if (event.key === "f" || event.key === "F") {
      const next = stage.cycleFont(event.shiftKey ? -1 : 1);
      debugHud.setStatusNote(`font: ${next.label}`);
    } else if (event.key === "o" || event.key === "O") {
      controlPill.toggle();
    } else if (event.key === "{" || (event.shiftKey && event.code === "BracketLeft")) {
      nudgeOffset("global", -50);
    } else if (event.key === "}" || (event.shiftKey && event.code === "BracketRight")) {
      nudgeOffset("global", 50);
    } else if (event.key === "[") {
      nudgeOffset("track", -50);
    } else if (event.key === "]") {
      nudgeOffset("track", 50);
    } else if (event.key === "r" || event.key === "R") {
      void invoke<string>("reload_sample_lrc")
        .then((msg) => debugHud.setStatusNote(msg))
        .catch((err) => debugHud.setStatusNote(`reload error: ${String(err)}`));
    }
  });

  function tick(): void {
    try {
      const frame = getFrame();
      const bands = getBands();
      const theme = getTheme();
      const beat = consumeBeat();

      stage.render(frame, bands, theme, beat);
      controlPill.updateState(
        frame.offsetMs,
        stage.getPresetMode(),
        debugHud.isVisible(),
        stage.isInkEnabled(),
        stage.isIconsEnabled(),
        stage.getActiveFont().label
      );
      if (debugHud.isVisible()) {
        debugHud.render(frame, bands, theme, beat, stage.getInfo());
      }
    } catch (err) {
      console.error("[render] frame error:", err);
    }

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
}
