import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createBareSyncHud } from "./scenes/bareSync";
import { consumeBeat, getBands, getFrame, getTheme, setBands, setFrame, setTheme } from "./state/frameStore";
import type { AudioBands, SyncFrame, ThemeProfile } from "./types/contracts";

const root = document.getElementById("app");
if (!root) {
  throw new Error("Missing #app mount element");
}

const hud = createBareSyncHud(root);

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
  if (event.key === "{" || (event.shiftKey && event.code === "BracketLeft")) {
    void invoke<[number, number]>("nudge_global_offset", { deltaMs: -50 }).then(([globalOffset, total]) => {
      hud.setStatusNote(`global ${globalOffset >= 0 ? "+" : ""}${globalOffset}ms (total ${total >= 0 ? "+" : ""}${total}ms)`);
    });
  } else if (event.key === "}" || (event.shiftKey && event.code === "BracketRight")) {
    void invoke<[number, number]>("nudge_global_offset", { deltaMs: 50 }).then(([globalOffset, total]) => {
      hud.setStatusNote(`global ${globalOffset >= 0 ? "+" : ""}${globalOffset}ms (total ${total >= 0 ? "+" : ""}${total}ms)`);
    });
  } else if (event.key === "[") {
    void invoke<number>("nudge_offset", { deltaMs: -50 }).then(() => {
      hud.setStatusNote("");
    });
  } else if (event.key === "]") {
    void invoke<number>("nudge_offset", { deltaMs: 50 }).then(() => {
      hud.setStatusNote("");
    });
  } else if (event.key === "r" || event.key === "R") {
    void invoke<string>("reload_sample_lrc")
      .then((msg) => hud.setStatusNote(msg))
      .catch((err) => hud.setStatusNote(`reload error: ${String(err)}`));
  }
});

function tick(): void {
  hud.render(getFrame(), getBands(), getTheme(), consumeBeat());
  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
