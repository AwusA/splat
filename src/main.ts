import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { createEffectsShowcase, SHOWCASE_BLOB_PALETTE } from "./demo/effectsShowcase";
import { createAudioAgc } from "./engine/audioAgc";
import { checkForSplatUpdate, type PendingUpdate } from "./engine/updater";
import { createDebugHud } from "./scenes/bareSync";
import { createKineticStage } from "./scenes/kineticStage";
import { createSettingsSidebar, type OffsetScope } from "./ui/settingsSidebar";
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

const searchParams = new URLSearchParams(window.location.search);
const isRecordMode = import.meta.env.DEV && searchParams.get("record") === "1";
const isOverlay = searchParams.get("window") === "overlay";

const root = document.getElementById("app");
if (!root) {
  throw new Error("Missing #app mount element");
}

if (isRecordMode) {
  document.documentElement.style.overflow = "hidden";
  document.body.style.overflow = "hidden";
  document.body.style.cursor = "none";
  root.style.overflow = "hidden";
  root.style.cursor = "none";

  const stage = createKineticStage(root, { overlayMode: false });
  const audioAgc = createAudioAgc();
  void import("./demo/recordHarness").then(({ initRecordHarness }) => {
    initRecordHarness({ stage, audioAgc });
  });
} else {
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

  let artSource: "ok" | "fallback" | "none" = "none";
  let artDataUrl: string | null = null;
  let liveBlobPalette: string[] | null = null;
  const showcase = createEffectsShowcase();

  const applyThemeOrigin = (payload?: {
    artSource?: string;
    artDataUrl?: string | null;
    blobPalette?: string[];
  }) => {
    const src = payload?.artSource;
    artSource = src === "ok" || src === "fallback" ? src : "none";
    artDataUrl = typeof payload?.artDataUrl === "string" ? payload.artDataUrl : null;
    liveBlobPalette = Array.isArray(payload?.blobPalette) ? payload.blobPalette : null;
    if (!showcase.isActive()) {
      stage.setBlobPalette(liveBlobPalette);
    }
    void stage.setArtwork(artDataUrl, artSource);
  };

  void listen<{ isYoutubeTranscript: boolean }>("lyric-origin", (event) => {
    stage.setIsYoutubeTranscript(Boolean(event.payload?.isYoutubeTranscript));
  });

  void listen<{ artSource?: string; artDataUrl?: string | null; blobPalette?: string[] }>(
    "theme-origin",
    (event) => {
      applyThemeOrigin(event.payload);
    }
  );

  void invoke<ThemeProfile>("get_theme_profile").then((theme) => {
    setTheme(theme);
  });

  void invoke<{ artSource?: string; artDataUrl?: string | null; blobPalette?: string[] }>(
    "get_theme_origin"
  ).then((origin) => {
    applyThemeOrigin(origin);
  });

  const START_IN_OVERLAY_KEY = "splat.startInOverlay";
  const TELEMETRY_KEY = "splat.telemetryEnabled";
  const OVERLAY_SCALE_KEY = "splat.overlayScale";
  const OVERLAY_INK_OPACITY_KEY = "splat.overlayInkOpacity";
  const AUDIO_SENSITIVITY_KEY = "splat.audioSensitivity";
  const TRACK_OFFSETS_KEY = "splat.trackOffsets.v1";
  const GLOBAL_OFFSET_KEY = "splat.globalOffsetMs";

  function normalizeTrackKeyPart(raw: string): string {
    return raw
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function makeTrackOffsetKey(artist: string, title: string): string | null {
    const t = normalizeTrackKeyPart(title);
    if (!t || t === "effects showcase") return null;
    const a = normalizeTrackKeyPart(artist);
    return `${a}::${t}`;
  }

  function loadTrackOffsetMap(): Record<string, number> {
    try {
      const raw = window.localStorage.getItem(TRACK_OFFSETS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      return parsed as Record<string, number>;
    } catch {
      return {};
    }
  }

  function loadTrackOffset(key: string): number | null {
    const map = loadTrackOffsetMap();
    const val = map[key];
    return typeof val === "number" && Number.isFinite(val)
      ? Math.max(-2000, Math.min(2000, Math.round(val)))
      : null;
  }

  function saveTrackOffset(key: string, offsetMs: number): void {
    try {
      const map = loadTrackOffsetMap();
      map[key] = Math.max(-2000, Math.min(2000, Math.round(offsetMs)));
      window.localStorage.setItem(TRACK_OFFSETS_KEY, JSON.stringify(map));
    } catch {
      // ignore storage quota errors
    }
  }

  function removeTrackOffset(key: string): void {
    try {
      const map = loadTrackOffsetMap();
      delete map[key];
      window.localStorage.setItem(TRACK_OFFSETS_KEY, JSON.stringify(map));
    } catch {
      // ignore storage errors
    }
  }

  function loadNumPref(key: string, fallback: number, min: number, max: number): number {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return fallback;
      const parsed = Number.parseFloat(raw);
      if (Number.isNaN(parsed)) return fallback;
      return Math.max(min, Math.min(max, parsed));
    } catch {
      return fallback;
    }
  }

  function loadBoolPref(key: string, fallback: boolean): boolean {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === "true") return true;
      if (raw === "false") return false;
      return fallback;
    } catch {
      return fallback;
    }
  }

  function savePref(key: string, val: string): void {
    try {
      window.localStorage.setItem(key, val);
    } catch {
      // ignore storage errors
    }
  }

  if (isOverlay) {
    stage.setOverlayPrefs(
      loadNumPref(OVERLAY_SCALE_KEY, 1.0, 0.7, 1.4),
      loadNumPref(OVERLAY_INK_OPACITY_KEY, 0.78, 0.0, 1.0)
    );

    const dragFrame = document.createElement("div");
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
    const updateDragBadge = () => {
      dragBadge.textContent = `Drag to move · Resize edges · ${window.innerWidth}×${window.innerHeight}`;
    };
    updateDragBadge();
    dragBadge.style.position = "absolute";
    dragBadge.style.top = "10px";
    dragBadge.style.left = "12px";
    dragBadge.style.padding = "3px 9px";
    dragBadge.style.borderRadius = "4px";
    dragBadge.style.background = "rgba(0, 0, 0, 0.62)";
    dragBadge.style.color = "#f4f2ee";
    dragBadge.style.fontFamily = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    dragBadge.style.fontSize = "11px";
    dragBadge.style.letterSpacing = "0.04em";
    dragBadge.style.pointerEvents = "none";
    dragFrame.appendChild(dragBadge);

    // 8-way resize handles so the overlay bounding box can be stretched cleanly from any edge/corner
    type ResizeDir =
      | "North"
      | "South"
      | "East"
      | "West"
      | "NorthWest"
      | "NorthEast"
      | "SouthWest"
      | "SouthEast";

    const makeResizeHandle = (
      dir: ResizeDir,
      cursor: string,
      styles: Partial<CSSStyleDeclaration>,
      cornerBracket?: Partial<CSSStyleDeclaration>
    ) => {
      const h = document.createElement("div");
      Object.assign(h.style, {
        position: "absolute",
        cursor,
        zIndex: "102",
        ...styles,
      });
      if (cornerBracket) {
        const bracket = document.createElement("div");
        Object.assign(bracket.style, {
          position: "absolute",
          width: "10px",
          height: "10px",
          pointerEvents: "none",
          borderColor: "#f4f2ee",
          borderStyle: "solid",
          borderWidth: "0",
          ...cornerBracket,
        });
        h.appendChild(bracket);
      }
      h.addEventListener("mousedown", (e) => {
        if (e.button === 0) {
          e.stopPropagation();
          e.preventDefault();
          void getCurrentWindow().startResizeDragging(dir);
        }
      });
      dragFrame.appendChild(h);
    };

    // Edge strips (10px thick)
    makeResizeHandle("North", "ns-resize", { top: "0", left: "18px", right: "18px", height: "10px" });
    makeResizeHandle("South", "ns-resize", { bottom: "0", left: "18px", right: "18px", height: "10px" });
    makeResizeHandle("West", "ew-resize", { left: "0", top: "18px", bottom: "18px", width: "10px" });
    makeResizeHandle("East", "ew-resize", { right: "0", top: "18px", bottom: "18px", width: "10px" });

    // Corner grips (18×18 hit targets with crisp cream L-brackets)
    makeResizeHandle(
      "NorthWest",
      "nwse-resize",
      { top: "0", left: "0", width: "18px", height: "18px" },
      { top: "2px", left: "2px", borderTopWidth: "3px", borderLeftWidth: "3px", borderTopLeftRadius: "4px" }
    );
    makeResizeHandle(
      "NorthEast",
      "nesw-resize",
      { top: "0", right: "0", width: "18px", height: "18px" },
      { top: "2px", right: "2px", borderTopWidth: "3px", borderRightWidth: "3px", borderTopRightRadius: "4px" }
    );
    makeResizeHandle(
      "SouthWest",
      "nesw-resize",
      { bottom: "0", left: "0", width: "18px", height: "18px" },
      { bottom: "2px", left: "2px", borderBottomWidth: "3px", borderLeftWidth: "3px", borderBottomLeftRadius: "4px" }
    );
    makeResizeHandle(
      "SouthEast",
      "nwse-resize",
      { bottom: "0", right: "0", width: "18px", height: "18px" },
      { bottom: "2px", right: "2px", borderBottomWidth: "3px", borderRightWidth: "3px", borderBottomRightRadius: "4px" }
    );

    root.appendChild(dragFrame);

    dragFrame.addEventListener("mousedown", (e) => {
      if (e.button === 0 && e.target === dragFrame) {
        dragFrame.style.cursor = "grabbing";
        void getCurrentWindow()
          .startDragging()
          .finally(() => {
            dragFrame.style.cursor = "grab";
          });
      }
    });

    window.addEventListener("resize", updateDragBadge);

    void listen<boolean>("overlay-move-mode", (event) => {
      if (event.payload) updateDragBadge();
      dragFrame.style.display = event.payload ? "block" : "none";
    });

    void listen<{ isBright: boolean; luma: number }>("overlay-backdrop-luminance", (event) => {
      stage.setOverlayBackdropBright(event.payload.isBright);
    });

    void listen<{ scale: number; inkOpacity: number }>("overlay-prefs", (event) => {
      stage.setOverlayPrefs(event.payload.scale, event.payload.inkOpacity);
    });

    const audioAgc = createAudioAgc();
    audioAgc.setSensitivity(loadNumPref(AUDIO_SENSITIVITY_KEY, 0.8, 0.35, 2.0));
    window.addEventListener("storage", (e) => {
      if (e.key === AUDIO_SENSITIVITY_KEY) {
        audioAgc.setSensitivity(loadNumPref(AUDIO_SENSITIVITY_KEY, 0.8, 0.35, 2.0));
      }
    });
    let lastOverlayTickMs = performance.now();
    function tickOverlay(): void {
      try {
        const now = performance.now();
        const dt = Math.min(0.1, Math.max(0.001, (now - lastOverlayTickMs) / 1000));
        lastOverlayTickMs = now;
        const frame = getFrame();
        const bands = getBands();
        const theme = getTheme();
        const beat = consumeBeat();
        const { bands: normBands, beat: normBeat } = audioAgc.update(
          dt,
          bands,
          frame.rms,
          beat,
          frame.isPlaying
        );
        stage.render(frame, normBands, theme, normBeat);
      } catch (err) {
        console.error("[overlay] frame error:", err);
      }
      requestAnimationFrame(tickOverlay);
    }
    requestAnimationFrame(tickOverlay);
  } else {
    let overlayEnabled = false;
    let overlayLocked = true;
    let startInOverlay = loadBoolPref(START_IN_OVERLAY_KEY, false);
    let overlayScale = loadNumPref(OVERLAY_SCALE_KEY, 1.0, 0.7, 1.4);
    let overlayInkOpacity = loadNumPref(OVERLAY_INK_OPACITY_KEY, 0.78, 0.0, 1.0);
    let audioSensitivity = loadNumPref(AUDIO_SENSITIVITY_KEY, 0.8, 0.35, 2.0);
    let lastKnownGlobalOffset = loadNumPref(GLOBAL_OFFSET_KEY, 0, -2000, 2000);
    let activeTrackKey: string | null = null;
    let lastAppliedTrackKey: string | null = null;
    let hasTrackOffsetOverride = false;

    const debugHud = createDebugHud(root);
    if (loadBoolPref(TELEMETRY_KEY, false)) {
      debugHud.setVisible(true);
    }

    const pushOverlayPrefs = () => {
      void invoke("set_overlay_prefs", {
        scale: overlayScale,
        inkOpacity: overlayInkOpacity,
      }).catch(() => {
        // ignore if command fails while window closes
      });
    };

    void listen<{ enabled: boolean; locked: boolean }>("overlay-state-changed", (event) => {
      overlayEnabled = event.payload.enabled;
      overlayLocked = event.payload.locked;
    });

    const setStatus = (note: string) => {
      debugHud.setStatusNote(note);
      settingsSidebar.setStatusNote(note);
    };

    const applyTrackOffsetDelta = (deltaMs: number) => {
      if (deltaMs === 0) return;
      void invoke<number>("nudge_offset", { deltaMs }).catch(() => {
        // ignore if command fails while closing
      });
    };

    const nudgeOffset = (scope: OffsetScope, deltaMs: number) => {
      if (scope === "global") {
        void invoke<[number, number]>("nudge_global_offset", { deltaMs }).then(
          ([globalOffset, total]) => {
            lastKnownGlobalOffset = globalOffset;
            savePref(GLOBAL_OFFSET_KEY, String(globalOffset));
            setStatus(
              `global ${globalOffset >= 0 ? "+" : ""}${globalOffset}ms (total ${total >= 0 ? "+" : ""}${total}ms)`
            );
          }
        );
      } else {
        void invoke<number>("nudge_offset", { deltaMs }).then((total) => {
          if (activeTrackKey && typeof total === "number" && Number.isFinite(total)) {
            saveTrackOffset(activeTrackKey, total);
            hasTrackOffsetOverride = true;
            setStatus(`track ${total >= 0 ? "+" : ""}${Math.round(total)}ms (saved)`);
          } else {
            setStatus("");
          }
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
        const clamped = Math.max(-2000, Math.min(2000, Math.round(targetMs)));
        if (activeTrackKey) {
          saveTrackOffset(activeTrackKey, clamped);
          hasTrackOffsetOverride = true;
        }
        const delta = Math.round(clamped - currentTotal);
        if (delta !== 0) {
          applyTrackOffsetDelta(delta);
        }
      }
    };

    const clearTrackOffset = () => {
      if (activeTrackKey) {
        removeTrackOffset(activeTrackKey);
      }
      hasTrackOffsetOverride = false;
      const currentTotal = getFrame().offsetMs;
      const delta = Math.round(lastKnownGlobalOffset - currentTotal);
      applyTrackOffsetDelta(delta);
      setStatus(
        `track offset cleared (global ${lastKnownGlobalOffset >= 0 ? "+" : ""}${lastKnownGlobalOffset}ms)`
      );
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
            } else {
              pushOverlayPrefs();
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
      onToggleStartInOverlay: () => {
        startInOverlay = !startInOverlay;
        savePref(START_IN_OVERLAY_KEY, String(startInOverlay));
        setStatus(`start in overlay: ${startInOverlay ? "on" : "off"}`);
      },
      onToggleOverlayTextBacking: () => {
        const enabled = stage.toggleOverlayTextBacking();
        setStatus(`text backing: ${enabled ? "on" : "off"}`);
      },
      onChangeOverlayScale: (scale) => {
        overlayScale = Math.max(0.7, Math.min(1.4, scale));
        savePref(OVERLAY_SCALE_KEY, overlayScale.toFixed(2));
        pushOverlayPrefs();
      },
      onChangeOverlayInkOpacity: (opacity) => {
        overlayInkOpacity = Math.max(0, Math.min(1, opacity));
        savePref(OVERLAY_INK_OPACITY_KEY, overlayInkOpacity.toFixed(2));
        pushOverlayPrefs();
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
      onNudgeOffset: nudgeOffset,
      onSetOffsetAbsolute: setOffsetAbsolute,
      onClearTrackOffset: clearTrackOffset,
      onToggleNsfw: () => {
        const enabled = stage.toggleNsfw();
        setStatus(`nsfw: ${enabled ? "on" : "off"}`);
      },
      onToggleZoom: () => {
        const enabled = stage.toggleZoom();
        setStatus(`zoom: ${enabled ? "on" : "off"}`);
      },
      onSelectTransitionMode: (mode) => {
        stage.setTransitionMode(mode);
        setStatus(`transition: ${mode}`);
      },
      onToggleInk: () => {
        const enabled = stage.toggleInk();
        setStatus(`ink blob: ${enabled ? "on" : "off"}`);
      },
      onChangeBlobSize: (size) => {
        stage.setBlobSize(size);
      },
      onChangeAudioSensitivity: (sensitivity) => {
        audioSensitivity = Math.max(0.35, Math.min(2.0, sensitivity));
        audioAgc.setSensitivity(audioSensitivity);
        savePref(AUDIO_SENSITIVITY_KEY, audioSensitivity.toFixed(2));
      },
      onToggleIcons: () => {
        const enabled = stage.toggleIcons();
        setStatus(`icons: ${enabled ? "on" : "off"}`);
      },
      onSelectPresetMode: (mode) => {
        stage.setPresetMode(mode);
        setStatus(`preset: ${mode}`);
      },
      onSelectSpokenWordMode: (mode) => {
        stage.setSpokenWordMode(mode);
        setStatus(`spoken word: ${mode}`);
      },
      onSelectFont: (id) => {
        const next = stage.setFont(id);
        setStatus(`font: ${next.label}`);
      },
      onCycleFont: (step) => {
        const next = stage.cycleFont(step);
        setStatus(`font: ${next.label}`);
      },
      onToggleTelemetry: () => {
        const visible = debugHud.toggle();
        savePref(TELEMETRY_KEY, String(visible));
        setStatus(`telemetry: ${visible ? "on" : "off"}`);
      },
      onReloadSample: reloadSample,
      onToggleShowcase: () => {
        if (showcase.isActive()) {
          showcase.stop();
          stage.setBlobPalette(liveBlobPalette);
          setStatus("showcase: stopped");
        } else {
          showcase.start();
          stage.setBlobPalette(SHOWCASE_BLOB_PALETTE);
          settingsSidebar.setOpen(false);
          setStatus("showcase: playing (Esc to stop)");
        }
      },
      onCheckOrInstallUpdate: () => {
        void runUpdateAction();
      },
    });

    let pendingUpdate: PendingUpdate | null = null;
    let updateBusy = false;

    const runUpdateAction = async () => {
      if (updateBusy) return;
      updateBusy = true;
      try {
        if (pendingUpdate) {
          settingsSidebar.setUpdateStatus(`Downloading ${pendingUpdate.version}...`, true, true);
          setStatus(`updating to v${pendingUpdate.version}...`);
          await pendingUpdate.install((pct) => {
            const label =
              pct !== null
                ? `Downloading ${pct}%...`
                : `Installing ${pendingUpdate?.version ?? ""}...`;
            settingsSidebar.setUpdateStatus(label, true, true);
          });
          return;
        }
        settingsSidebar.setUpdateStatus("Checking...", false, true);
        const res = await checkForSplatUpdate();
        if (res.available) {
          pendingUpdate = res;
          settingsSidebar.setUpdateStatus(`Install v${res.version}`, true, false);
          setStatus(`update available: v${res.version}`);
        } else {
          settingsSidebar.setUpdateStatus("Up to date", false, false);
          setStatus("up to date");
        }
      } catch (err) {
        console.warn("[updater] check/install failed:", err);
        settingsSidebar.setUpdateStatus("Check for Updates", Boolean(pendingUpdate), false);
        setStatus(`update error: ${String(err)}`);
      } finally {
        updateBusy = false;
      }
    };

    if (!isRecordMode) {
      window.setTimeout(() => {
        if (updateBusy || pendingUpdate) return;
        void checkForSplatUpdate()
          .then((res) => {
            if (res.available) {
              pendingUpdate = res;
              settingsSidebar.setUpdateStatus(`Install v${res.version}`, true, false);
              setStatus(`update available: v${res.version}`);
            }
          })
          .catch((err) => {
            console.warn("[updater] silent startup check failed:", err);
          });
      }, 4000);
    }

    if (startInOverlay) {
      void invoke<boolean>("set_overlay_enabled", { enabled: true })
        .then((actual) => {
          overlayEnabled = actual;
          if (actual) pushOverlayPrefs();
        })
        .catch((err) => setStatus(`overlay auto-start error: ${String(err)}`));
    }

    window.addEventListener("keydown", (event) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }

      if (event.key === "Escape") {
        if (settingsSidebar.isOpen()) {
          settingsSidebar.setOpen(false);
        } else if (showcase.isActive()) {
          showcase.stop();
          stage.setBlobPalette(liveBlobPalette);
          setStatus("showcase: stopped");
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
        savePref(TELEMETRY_KEY, String(visible));
        setStatus(`telemetry: ${visible ? "on" : "off"}`);
      } else if (event.key === "f" || event.key === "F") {
        const next = stage.cycleFont(event.shiftKey ? -1 : 1);
        setStatus(`font: ${next.label}`);
      } else if (event.key === "t" || event.key === "T") {
        const next = stage.cycleTransitionMode();
        setStatus(`transition: ${next}`);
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
      } else if (event.key === "a" || event.key === "A") {
        const ok = stage.replayArtworkIntro();
        setStatus(ok ? "art intro: replay" : "art intro: unavailable");
      }
    });

    const audioAgc = createAudioAgc();
    audioAgc.setSensitivity(audioSensitivity);
    let lastTickMs = performance.now();
    function tick(): void {
      try {
        const now = performance.now();
        const dt = Math.min(0.1, Math.max(0.001, (now - lastTickMs) / 1000));
        lastTickMs = now;
        const sample = showcase.isActive() ? showcase.sample(dt) : null;
        const frame = sample ? sample.frame : getFrame();
        const bands = sample ? sample.bands : getBands();
        const theme = sample ? sample.theme : getTheme();
        const beat = sample ? sample.beat : consumeBeat();

        // Auto-apply saved per-track offset on track change (fallback to global default)
        if (!sample) {
          const nextTrackKey = makeTrackOffsetKey(frame.artist, frame.trackTitle);
          activeTrackKey = nextTrackKey;
          if (nextTrackKey && nextTrackKey !== lastAppliedTrackKey) {
            lastAppliedTrackKey = nextTrackKey;
            const saved = loadTrackOffset(nextTrackKey);
            if (saved !== null) {
              hasTrackOffsetOverride = true;
              const delta = Math.round(saved - frame.offsetMs);
              if (delta !== 0) {
                applyTrackOffsetDelta(delta);
              }
            } else {
              hasTrackOffsetOverride = false;
              const delta = Math.round(lastKnownGlobalOffset - frame.offsetMs);
              if (delta !== 0) {
                applyTrackOffsetDelta(delta);
              }
            }
          }
        }

        const { bands: normBands, beat: normBeat } = audioAgc.update(
          dt,
          bands,
          frame.rms,
          beat,
          frame.isPlaying
        );

        stage.render(frame, normBands, theme, normBeat);
        const stageInfo = stage.getInfo();
        const telemetryVisible = debugHud.isVisible();
        const inkEnabled = stage.isInkEnabled();
        const iconsEnabled = stage.isIconsEnabled();
        const activeFont = stage.getActiveFont();
        const presetMode = stage.getPresetMode();

        settingsSidebar.updateState({
          overlayEnabled,
          overlayLocked,
          startInOverlay,
          overlayTextBacking: stage.isOverlayTextBackingEnabled(),
          overlayScale,
          overlayInkOpacity,
          offsetMs: frame.offsetMs,
          hasTrackOffsetOverride,
          nsfwEnabled: stageInfo.nsfwEnabled,
          zoomEnabled: stageInfo.zoomEnabled,
          transitionMode: stageInfo.transitionMode,
          inkEnabled,
          blobSize: stage.getBlobSize(),
          audioSensitivity,
          iconsEnabled,
          presetMode,
          spokenWordMode: stage.getSpokenWordMode(),
          fontId: activeFont.id,
          fontLabel: activeFont.label,
          telemetryEnabled: telemetryVisible,
          showcaseActive: showcase.isActive(),
        });
        if (telemetryVisible) {
          debugHud.render(
            frame,
            normBands,
            theme,
            normBeat,
            stageInfo,
            audioSensitivity,
            artSource,
            artDataUrl
          );
        }
      } catch (err) {
        console.error("[render] frame error:", err);
      }

      requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
  }
}
