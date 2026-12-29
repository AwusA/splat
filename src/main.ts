import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createDebugHud } from "./scenes/bareSync";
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
import type { AudioBands, SyncFrame, ThemeProfile } from "./types/contracts";

const root = document.getElementById("app");
if (!root) {
  throw new Error("Missing #app mount element");
}

const stage = createKineticStage(root);
const debugHud = createDebugHud(root);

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

window.addEventListener("keydown", (event) => {
  if (event.key === "1") {
    stage.setPreset("poster-block");
    debugHud.setStatusNote("preset: Poster Block");
  } else if (event.key === "2") {
    stage.setPreset("editorial-stack");
    debugHud.setStatusNote("preset: Editorial Stack");
  } else if (event.key === "3") {
    stage.setPreset("neon-tunnel");
    debugHud.setStatusNote("preset: Neon Tunnel");
  } else if (event.key === "Tab") {
    event.preventDefault();
    const next = stage.cyclePreset();
    debugHud.setStatusNote(`preset: ${next}`);
  } else if (event.key === "d" || event.key === "D") {
    debugHud.toggle();
  } else if (event.key === "{" || (event.shiftKey && event.code === "BracketLeft")) {
    void invoke<[number, number]>("nudge_global_offset", { deltaMs: -50 }).then(
      ([globalOffset, total]) => {
        debugHud.setStatusNote(
          `global ${globalOffset >= 0 ? "+" : ""}${globalOffset}ms (total ${total >= 0 ? "+" : ""}${total}ms)`
        );
      }
    );
  } else if (event.key === "}" || (event.shiftKey && event.code === "BracketRight")) {
    void invoke<[number, number]>("nudge_global_offset", { deltaMs: 50 }).then(
      ([globalOffset, total]) => {
        debugHud.setStatusNote(
          `global ${globalOffset >= 0 ? "+" : ""}${globalOffset}ms (total ${total >= 0 ? "+" : ""}${total}ms)`
        );
      }
    );
  } else if (event.key === "[") {
    void invoke<number>("nudge_offset", { deltaMs: -50 }).then(() => {
      debugHud.setStatusNote("");
    });
  } else if (event.key === "]") {
    void invoke<number>("nudge_offset", { deltaMs: 50 }).then(() => {
      debugHud.setStatusNote("");
    });
  } else if (event.key === "r" || event.key === "R") {
    void invoke<string>("reload_sample_lrc")
      .then((msg) => debugHud.setStatusNote(msg))
      .catch((err) => debugHud.setStatusNote(`reload error: ${String(err)}`));
  }
});

function tick(): void {
  const frame = getFrame();
  const bands = getBands();
  const theme = getTheme();
  const beat = consumeBeat();

  stage.render(frame, bands, theme, beat);
  if (debugHud.isVisible()) {
    debugHud.render(frame, bands, theme, beat, stage.getInfo());
  }

  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
