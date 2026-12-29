import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { createDebugHud } from "./scenes/bareSync";
import { createControlPill, type OffsetScope } from "./scenes/controlPill";
import { createKineticStage } from "./scenes/kineticStage";
import { createSettingsSidebar } from "./ui/settingsSidebar";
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
  const dragFrame = document.createElement("div");
  dragFrame.setAttribute("data-tauri-drag-region", "");
  dragFrame.style.position = "fixed";
  dragFrame.style.inset = "0";
  dragFrame.style.zIndex = "100";
  dragFrame.style.display = "none";
  dragFrame.style.boxSizing = "border-box";
  dragFrame.style.border = "2px dashed rgba(244, 242, 238, 0.72)";
  dragFrame.style.borderRadius = "8px";
  dragFrame.style.background = "rgba(0, 0, 0, 0.25)";
  dragFrame.style.cursor = "grab";

  const dragBadge = document.createElement("span");
  dragBadge.setAttribute("data-tauri-drag-region", "");
  dragBadge.textContent = "Drag to move";
  dragBadge.style.position = "absolute";
  dragBadge.style.top = "8px";
  dragBadge.style.left = "10px";
  dragBadge.style.padding = "2px 8px";
  dragBadge.style.borderRadius = "4px";
  dragBadge.style.background = "rgba(0, 0, 0, 0.55)";
  dragBadge.style.color = "#f4f2ee";
  dragBadge.style.fontFamily = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  dragBadge.style.fontSize = "11px";
  dragBadge.style.letterSpacing = "0.04em";
  dragBadge.style.pointerEvents = "none";
  dragFrame.appendChild(dragBadge);
  root.appendChild(dragFrame);

  dragFrame.addEventListener("mousedown", (e) => {
    if (e.button === 0) {
      dragFrame.style.cursor = "grabbing";
      void getCurrentWindow()
        .startDragging()
        .finally(() => {
          dragFrame.style.cursor = "grab";
        });
    }
  });

  void listen<boolean>("overlay-move-mode", (event) => {
    dragFrame.style.display = event.payload ? "block" : "none";
  });

  void listen<{ isBright: boolean; luma: number }>("overlay-backdrop-luminance", (event) => {
    stage.setOverlayBackdropBright(event.payload.isBright);
  });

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
  let overlayLocked = true;

  const debugHud = createDebugHud(root);

  const setStatus = (note: string) => {
    debugHud.setStatusNote(note);
    settingsSidebar.setStatusNote(note);
  };

  const reloadSample = () => {
    void invoke<string>("reload_sample_lrc")
      .then((msg) => setStatus(msg))
      .catch((err) => setStatus(`reload error: ${String(err)}`));
  };

  const settingsSidebar = createSettingsSidebar(root, {
    onToggleOverlay: () => {
      const target = !overlayEnabled;
      void invoke<boolean>("set_overlay_enabled", { enabled: target })
        .then((actual) => {
          overlayEnabled = actual;
          if (!actual) {
            overlayLocked = true;
          }
          setStatus(`overlay: ${actual ? "on" : "off"}`);
        })
        .catch((err) => {
          setStatus(`overlay error: ${String(err)}`);
        });
    },
    onToggleOverlayLock: () => {
      if (!overlayEnabled) return;
      const targetLocked = !overlayLocked;
      void invoke<boolean>("set_overlay_locked", { locked: targetLocked })
        .then((actualLocked) => {
          overlayLocked = actualLocked;
          setStatus(actualLocked ? "overlay: locked" : "overlay: move mode");
        })
        .catch((err) => {
          setStatus(`overlay lock error: ${String(err)}`);
        });
    },
    onSnapOverlay: (preset) => {
      if (!overlayEnabled) return;
      void invoke("snap_overlay", { preset })
        .then(() => {
          setStatus(`overlay snap: ${preset}`);
        })
        .catch((err) => {
          setStatus(`snap error: ${String(err)}`);
        });
    },
    onToggleNsfw: () => {
      const enabled = stage.toggleNsfw();
      setStatus(`nsfw: ${enabled ? "on" : "off"}`);
    },
    onToggleZoom: () => {
      const enabled = stage.toggleZoom();
      setStatus(`zoom: ${enabled ? "on" : "off"}`);
    },
    onTogglePageWipe: () => {
      const enabled = stage.togglePageWipe();
      setStatus(`wipe: ${enabled ? "on" : "off"}`);
    },
    onToggleInk: () => {
      const enabled = stage.toggleInk();
      setStatus(`ink blob: ${enabled ? "on" : "off"}`);
    },
    onToggleIcons: () => {
      const enabled = stage.toggleIcons();
      setStatus(`icons: ${enabled ? "on" : "off"}`);
    },
    onSelectPresetMode: (mode) => {
      stage.setPresetMode(mode);
      setStatus(`preset: ${mode}`);
    },
    onCycleFont: (step) => {
      const next = stage.cycleFont(step);
      setStatus(`font: ${next.label}`);
    },
    onToggleTelemetry: () => {
      const visible = debugHud.toggle();
      setStatus(`telemetry: ${visible ? "on" : "off"}`);
    },
    onReloadSample: reloadSample,
  });

  let lastKnownGlobalOffset = 0;

  const nudgeOffset = (scope: OffsetScope, deltaMs: number) => {
    if (scope === "global") {
      void invoke<[number, number]>("nudge_global_offset", { deltaMs }).then(
        ([globalOffset, total]) => {
          lastKnownGlobalOffset = globalOffset;
          setStatus(
            `global ${globalOffset >= 0 ? "+" : ""}${globalOffset}ms (total ${total >= 0 ? "+" : ""}${total}ms)`
          );
        }
      );
    } else {
      void invoke<number>("nudge_offset", { deltaMs }).then(() => {
        setStatus("");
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
      setStatus(`preset: ${mode}`);
    },
    onToggleInk: () => {
      const enabled = stage.toggleInk();
      setStatus(`ink blob: ${enabled ? "on" : "off"}`);
    },
    onToggleIcons: () => {
      const enabled = stage.toggleIcons();
      setStatus(`icons: ${enabled ? "on" : "off"}`);
    },
    onCycleFont: (step) => {
      const next = stage.cycleFont(step);
      setStatus(`font: ${next.label}`);
    },
    onToggleDebugHud: () => {
      debugHud.toggle();
    },
  });

  window.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
      return;
    }

    if (event.key === "Escape") {
      if (settingsSidebar.isOpen()) {
        settingsSidebar.setOpen(false);
      }
      return;
    }
    if (event.key === "s" || event.key === "S") {
      settingsSidebar.toggle();
      return;
    }

    if (event.key === "1") {
      stage.setPreset("poster-block");
      setStatus("preset: Poster Block");
    } else if (event.key === "2") {
      stage.setPreset("editorial-stack");
      setStatus("preset: Editorial Stack");
    } else if (event.key === "3") {
      stage.setPreset("high-contrast");
      setStatus("preset: High-Contrast");
    } else if (event.key === "Tab") {
      event.preventDefault();
      const next = stage.cyclePreset();
      setStatus(`preset: ${next}`);
    } else if (event.key === "d" || event.key === "D") {
      const visible = debugHud.toggle();
      setStatus(`telemetry: ${visible ? "on" : "off"}`);
    } else if (event.key === "f" || event.key === "F") {
      const next = stage.cycleFont(event.shiftKey ? -1 : 1);
      setStatus(`font: ${next.label}`);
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
      reloadSample();
    }
  });

  function tick(): void {
    try {
      const frame = getFrame();
      const bands = getBands();
      const theme = getTheme();
      const beat = consumeBeat();

      stage.render(frame, bands, theme, beat);
      const stageInfo = stage.getInfo();
      const telemetryVisible = debugHud.isVisible();
      const inkEnabled = stage.isInkEnabled();
      const iconsEnabled = stage.isIconsEnabled();
      const fontLabel = stage.getActiveFont().label;
      const presetMode = stage.getPresetMode();

      controlPill.updateState(
        frame.offsetMs,
        presetMode,
        telemetryVisible,
        inkEnabled,
        iconsEnabled,
        fontLabel
      );
      settingsSidebar.updateState({
        overlayEnabled,
        overlayLocked,
        nsfwEnabled: stageInfo.nsfwEnabled,
        zoomEnabled: stageInfo.zoomEnabled,
        pageWipeEnabled: stageInfo.pageWipeEnabled,
        inkEnabled,
        iconsEnabled,
        presetMode,
        fontLabel,
        telemetryEnabled: telemetryVisible,
      });
      if (telemetryVisible) {
        debugHud.render(frame, bands, theme, beat, stageInfo);
      }
    } catch (err) {
      console.error("[render] frame error:", err);
    }

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
}
