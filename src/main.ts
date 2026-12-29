import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createBareSyncHud } from "./scenes/bareSync";
import { getFrame, setFrame } from "./state/frameStore";
import type { SyncFrame } from "./types/contracts";

const root = document.getElementById("app");
if (!root) {
  throw new Error("Missing #app mount element");
}

const hud = createBareSyncHud(root);

// Decoupled real-time clock: IPC callbacks only update the mutable store, never the DOM.
void listen<SyncFrame>("sync-frame", (event) => {
  setFrame(event.payload);
});

window.addEventListener("keydown", (event) => {
  if (event.key === "[") {
    void invoke<number>("nudge_offset", { deltaMs: -50 }).then((offset) => {
      hud.setStatusNote(`offset ${offset >= 0 ? "+" : ""}${offset}ms`);
    });
  } else if (event.key === "]") {
    void invoke<number>("nudge_offset", { deltaMs: 50 }).then((offset) => {
      hud.setStatusNote(`offset ${offset >= 0 ? "+" : ""}${offset}ms`);
    });
  } else if (event.key === "r" || event.key === "R") {
    void invoke<string>("reload_sample_lrc")
      .then((msg) => hud.setStatusNote(msg))
      .catch((err) => hud.setStatusNote(`reload error: ${String(err)}`));
  }
});

function tick(): void {
  hud.render(getFrame());
  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
