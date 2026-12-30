import { DISPLAY_FONTS, type DisplayFontId } from "../styles/fonts";
import type { TransitionMode } from "../scenes/kineticStage";
import type { PresetMode } from "../styles/presets";

export type OverlaySnapPreset = "top" | "mid" | "bot";
export type OffsetScope = "track" | "global";

export interface SettingsSidebarCallbacks {
  onToggleOverlay(): void;
  onToggleOverlayLock(): void;
  onToggleStartInOverlay(): void;
  onChangeOverlayScale(scale: number): void;
  onChangeOverlayInkOpacity(opacity: number): void;
  onSnapOverlay(preset: OverlaySnapPreset): void;
  onNudgeOffset(scope: OffsetScope, deltaMs: number): void;
  onSetOffsetAbsolute(scope: OffsetScope, targetMs: number): void;
  onToggleNsfw(): void;
  onToggleZoom(): void;
  onSelectTransitionMode(mode: TransitionMode): void;
  onToggleInk(): void;
  onChangeBlobSize(size: number): void;
  onToggleIcons(): void;
  onSelectPresetMode(mode: PresetMode): void;
  onSelectFont(id: DisplayFontId): void;
  onCycleFont(step: 1 | -1): void;
  onToggleTelemetry(): void;
  onReloadSample(): void;
}

export interface SettingsSidebarState {
  overlayEnabled: boolean;
  overlayLocked: boolean;
  startInOverlay: boolean;
  overlayScale: number;
  overlayInkOpacity: number;
  offsetMs: number;
  nsfwEnabled: boolean;
  zoomEnabled: boolean;
  transitionMode: TransitionMode;
  inkEnabled: boolean;
  blobSize: number;
  iconsEnabled: boolean;
  presetMode: PresetMode;
  fontId: DisplayFontId;
  fontLabel: string;
  telemetryEnabled: boolean;
}

export interface SettingsSidebar {
  isOpen(): boolean;
  setOpen(open: boolean): void;
  toggle(): boolean;
  setStatusNote(note: string): void;
  updateState(state: SettingsSidebarState): void;
}

const SIDEBAR_PRESET_OPTIONS: readonly { id: PresetMode; label: string }[] = [
  { id: "auto", label: "Auto" },
  { id: "poster-block", label: "Poster" },
  { id: "editorial-stack", label: "Editorial" },
  { id: "high-contrast", label: "Contrast" },
];

const CREAM = "#efe9dc";
const CHARCOAL_PANEL = "rgba(14, 14, 16, 0.94)";
const BORDER_SUBTLE = "rgba(239, 233, 220, 0.14)";
const BORDER_STRONG = "rgba(239, 233, 220, 0.28)";
const TEXT_MUTED = "rgba(239, 233, 220, 0.56)";
const MONO_FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/**
 * Collapsible right-edge editorial Settings sidebar for the main window.
 * Never mounted inside the transparent overlay window.
 */
export function createSettingsSidebar(
  root: HTMLElement,
  cb: SettingsSidebarCallbacks
): SettingsSidebar {
  let open = false;
  let lastNote = "";
  let cachedKey = "";
  let offsetScope: OffsetScope = "track";
  let isDraggingOffset = false;
  let lastRenderedOffset = Number.NaN;

  // Minimal unobtrusive top-right corner trigger
  const triggerBtn = document.createElement("button");
  triggerBtn.type = "button";
  triggerBtn.setAttribute("aria-label", "Toggle settings sidebar");
  triggerBtn.setAttribute("aria-expanded", "false");
  triggerBtn.textContent = "Settings";
  triggerBtn.title = "Open settings sidebar (S)";
  Object.assign(triggerBtn.style, {
    position: "fixed",
    top: "18px",
    right: "20px",
    zIndex: "75",
    padding: "6px 12px",
    borderRadius: "6px",
    border: `1px solid ${BORDER_SUBTLE}`,
    background: "rgba(14, 14, 16, 0.78)",
    backdropFilter: "blur(10px)",
    color: CREAM,
    fontFamily: MONO_FONT,
    fontSize: "11px",
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    cursor: "pointer",
    opacity: "0.55",
    transition: "opacity 180ms ease, background 180ms ease, border-color 180ms ease",
  });
  triggerBtn.addEventListener("pointerenter", () => {
    triggerBtn.style.opacity = "1";
    triggerBtn.style.borderColor = BORDER_STRONG;
  });
  triggerBtn.addEventListener("pointerleave", () => {
    if (!open) {
      triggerBtn.style.opacity = "0.55";
      triggerBtn.style.borderColor = BORDER_SUBTLE;
    }
  });
  triggerBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    triggerBtn.blur();
    setOpen(!open);
  });

  // Right-edge collapsible panel
  const panel = document.createElement("aside");
  panel.setAttribute("aria-label", "Settings");
  Object.assign(panel.style, {
    position: "fixed",
    top: "0",
    right: "0",
    bottom: "0",
    width: "292px",
    maxWidth: "88vw",
    zIndex: "70",
    display: "flex",
    flexDirection: "column",
    boxSizing: "border-box",
    padding: "18px 18px 14px",
    gap: "16px",
    background: CHARCOAL_PANEL,
    backdropFilter: "blur(14px)",
    borderLeft: `1px solid ${BORDER_SUBTLE}`,
    color: CREAM,
    fontFamily: MONO_FONT,
    fontSize: "11px",
    boxShadow: "-12px 0 36px rgba(0, 0, 0, 0.45)",
    transform: "translate3d(100%, 0, 0)",
    opacity: "0",
    pointerEvents: "none",
    transition: "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease",
    overflowY: "auto",
  });

  // Prevent mouse clicks inside panel from leaking
  panel.addEventListener("click", (e) => e.stopPropagation());

  // Header
  const header = document.createElement("div");
  Object.assign(header.style, {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: "10px",
    borderBottom: `1px solid ${BORDER_SUBTLE}`,
  });

  const title = document.createElement("span");
  title.textContent = "SETTINGS";
  Object.assign(title.style, {
    fontSize: "12px",
    fontWeight: "600",
    letterSpacing: "0.14em",
    color: CREAM,
  });

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.textContent = "×";
  closeBtn.title = "Close (S or Esc)";
  closeBtn.setAttribute("aria-label", "Close settings");
  Object.assign(closeBtn.style, {
    width: "26px",
    height: "26px",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "5px",
    border: `1px solid ${BORDER_SUBTLE}`,
    background: "transparent",
    color: CREAM,
    fontFamily: MONO_FONT,
    fontSize: "16px",
    lineHeight: "1",
    cursor: "pointer",
  });
  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    closeBtn.blur();
    setOpen(false);
  });

  header.append(title, closeBtn);

  const makeSection = (heading: string): HTMLElement => {
    const sec = document.createElement("section");
    Object.assign(sec.style, {
      display: "flex",
      flexDirection: "column",
      gap: "8px",
      paddingBottom: "14px",
      borderBottom: `1px solid ${BORDER_SUBTLE}`,
    });
    const h = document.createElement("div");
    h.textContent = heading;
    Object.assign(h.style, {
      fontSize: "10px",
      letterSpacing: "0.14em",
      textTransform: "uppercase",
      color: TEXT_MUTED,
      marginBottom: "2px",
    });
    sec.appendChild(h);
    return sec;
  };

  const makeActionBtn = (label: string, onClick: () => void): HTMLButtonElement => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    Object.assign(btn.style, {
      padding: "5px 10px",
      borderRadius: "4px",
      border: `1px solid ${BORDER_SUBTLE}`,
      background: "rgba(239, 233, 220, 0.05)",
      color: CREAM,
      fontFamily: MONO_FONT,
      fontSize: "11px",
      letterSpacing: "0.04em",
      cursor: "pointer",
      whiteSpace: "nowrap",
      transition: "background 140ms ease, color 140ms ease, border-color 140ms ease, opacity 140ms ease",
    });
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      btn.blur();
      onClick();
    });
    return btn;
  };

  const makeHint = (text: string): HTMLDivElement => {
    const hint = document.createElement("div");
    hint.textContent = text;
    Object.assign(hint.style, {
      fontSize: "10.5px",
      lineHeight: "1.35",
      color: "rgba(239, 233, 220, 0.48)",
      marginTop: "-3px",
    });
    return hint;
  };

  const makeToggleRow = (
    label: string,
    onClick: () => void,
    tooltip?: string
  ): { row: HTMLDivElement; btn: HTMLButtonElement } => {
    const row = document.createElement("div");
    Object.assign(row.style, {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: "10px",
      minHeight: "28px",
    });
    const lbl = document.createElement("span");
    lbl.textContent = label;
    lbl.style.color = "rgba(239, 233, 220, 0.88)";
    const btn = makeActionBtn("OFF", onClick);
    btn.style.minWidth = "72px";
    btn.style.textAlign = "center";
    if (tooltip) {
      row.title = tooltip;
      btn.title = tooltip;
    }
    row.append(lbl, btn);
    return { row, btn };
  };

  const styleToggleBtn = (
    btn: HTMLButtonElement,
    active: boolean,
    label: string,
    activeBg = CREAM,
    activeFg = "#121214",
    activeBorder = CREAM
  ) => {
    btn.textContent = label;
    btn.style.background = active ? activeBg : "rgba(239, 233, 220, 0.05)";
    btn.style.color = active ? activeFg : "rgba(239, 233, 220, 0.72)";
    btn.style.borderColor = active ? activeBorder : BORDER_SUBTLE;
  };

  // --- Section 1: Overlay Mode ---
  const overlaySec = makeSection("Overlay Mode");
  const overlayRow = makeToggleRow(
    "Overlay",
    cb.onToggleOverlay,
    "Open or close the transparent click-through desktop overlay window"
  );
  const dragRow = makeToggleRow(
    "Overlay Drag",
    cb.onToggleOverlayLock,
    "Unlock to drag the overlay into position, then lock for click-through"
  );
  dragRow.btn.style.minWidth = "78px";

  const snapRow = document.createElement("div");
  Object.assign(snapRow.style, {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "10px",
    minHeight: "28px",
  });
  const snapLbl = document.createElement("span");
  snapLbl.textContent = "Snap";
  snapLbl.style.color = "rgba(239, 233, 220, 0.88)";

  const snapGroup = document.createElement("div");
  Object.assign(snapGroup.style, {
    display: "flex",
    gap: "4px",
  });
  const snapTopBtn = makeActionBtn("Top", () => cb.onSnapOverlay("top"));
  const snapMidBtn = makeActionBtn("Mid", () => cb.onSnapOverlay("mid"));
  const snapBotBtn = makeActionBtn("Bot", () => cb.onSnapOverlay("bot"));
  for (const b of [snapTopBtn, snapMidBtn, snapBotBtn]) {
    b.style.padding = "4px 9px";
    b.style.fontSize = "10px";
  }
  snapGroup.append(snapTopBtn, snapMidBtn, snapBotBtn);
  snapRow.append(snapLbl, snapGroup);

  const startOverlayRow = makeToggleRow(
    "Start in Overlay",
    cb.onToggleStartInOverlay,
    "Automatically open the desktop overlay when Splat launches."
  );

  const makeOverlaySlider = (
    label: string,
    min: number,
    max: number,
    step: number,
    initial: number,
    formatVal: (v: number) => string,
    tooltip: string,
    onChange: (v: number) => void
  ) => {
    const wrap = document.createElement("div");
    wrap.title = tooltip;
    Object.assign(wrap.style, {
      display: "flex",
      flexDirection: "column",
      gap: "3px",
      marginTop: "2px",
    });
    const top = document.createElement("div");
    Object.assign(top.style, {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      fontSize: "10.5px",
    });
    const lbl = document.createElement("span");
    lbl.textContent = label;
    lbl.style.color = "rgba(239, 233, 220, 0.82)";
    const val = document.createElement("span");
    val.textContent = formatVal(initial);
    val.style.color = CREAM;
    val.style.fontVariantNumeric = "tabular-nums";
    top.append(lbl, val);

    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(initial);
    Object.assign(slider.style, {
      width: "100%",
      accentColor: CREAM,
      cursor: "pointer",
      margin: "0",
    });
    slider.addEventListener("input", () => {
      const parsed = Number.parseFloat(slider.value);
      if (!Number.isNaN(parsed)) {
        val.textContent = formatVal(parsed);
        onChange(parsed);
      }
    });
    wrap.append(top, slider);
    return { wrap, slider, val, formatVal };
  };

  const scaleCtrl = makeOverlaySlider(
    "Text Scale",
    0.7,
    1.4,
    0.05,
    1.0,
    (v) => `${v.toFixed(2)}x`,
    "Scale lyric text size inside the floating desktop overlay.",
    cb.onChangeOverlayScale
  );
  const inkOpCtrl = makeOverlaySlider(
    "Ink Opacity",
    0,
    1,
    0.05,
    0.78,
    (v) => `${Math.round(v * 100)}%`,
    "Adjust liquid ink blob transparency behind overlay lyrics.",
    cb.onChangeOverlayInkOpacity
  );

  overlaySec.append(
    overlayRow.row,
    dragRow.row,
    makeHint("Unlock to drag or resize · Lock for click-through (Ctrl+Shift+M)"),
    snapRow,
    startOverlayRow.row,
    scaleCtrl.wrap,
    inkOpCtrl.wrap
  );

  // --- Section 1b: Sync Offset ---
  const offsetSec = makeSection("Sync Offset");

  const offsetHeaderRow = document.createElement("div");
  Object.assign(offsetHeaderRow.style, {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "8px",
    minHeight: "26px",
  });

  const scopeBtn = makeActionBtn("Track (song)", () => {
    offsetScope = offsetScope === "track" ? "global" : "track";
    styleToggleBtn(
      scopeBtn,
      offsetScope === "global",
      offsetScope === "global" ? "Global (all)" : "Track (song)"
    );
  });
  scopeBtn.style.minWidth = "86px";
  scopeBtn.style.padding = "3px 8px";
  scopeBtn.style.fontSize = "10px";
  scopeBtn.title = "Toggle between this track only and a global offset for all tracks.";

  const offsetRightGroup = document.createElement("div");
  Object.assign(offsetRightGroup.style, {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
  });

  const offsetReadout = document.createElement("span");
  offsetReadout.textContent = "+0ms";
  Object.assign(offsetReadout.style, {
    fontSize: "12px",
    fontWeight: "600",
    color: CREAM,
    fontVariantNumeric: "tabular-nums",
    textAlign: "right",
  });

  const resetOffsetBtn = makeActionBtn("Reset", () => {
    offsetReadout.textContent = "+0ms";
    lastRenderedOffset = 0;
    offsetSlider.value = "0";
    cb.onSetOffsetAbsolute(offsetScope, 0);
  });
  resetOffsetBtn.style.padding = "2px 6px";
  resetOffsetBtn.style.fontSize = "10px";
  resetOffsetBtn.title = "Reset offset to 0ms";

  offsetRightGroup.append(offsetReadout, resetOffsetBtn);
  offsetHeaderRow.append(scopeBtn, offsetRightGroup);

  const offsetSlider = document.createElement("input");
  offsetSlider.type = "range";
  offsetSlider.min = "-2000";
  offsetSlider.max = "2000";
  offsetSlider.step = "10";
  offsetSlider.value = "0";
  Object.assign(offsetSlider.style, {
    width: "100%",
    accentColor: CREAM,
    cursor: "pointer",
    margin: "2px 0",
  });
  offsetSlider.addEventListener("pointerdown", () => {
    isDraggingOffset = true;
  });
  const endOffsetDrag = () => {
    isDraggingOffset = false;
  };
  offsetSlider.addEventListener("pointerup", endOffsetDrag);
  offsetSlider.addEventListener("pointercancel", endOffsetDrag);
  offsetSlider.addEventListener("blur", endOffsetDrag);
  offsetSlider.addEventListener("input", () => {
    const target = Number.parseInt(offsetSlider.value, 10);
    if (!Number.isNaN(target)) {
      offsetReadout.textContent = `${target >= 0 ? "+" : ""}${target}ms`;
      lastRenderedOffset = target;
      cb.onSetOffsetAbsolute(offsetScope, target);
    }
  });

  const nudgeRow = document.createElement("div");
  Object.assign(nudgeRow.style, {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: "4px",
  });
  for (const delta of [-100, -50, 50, 100]) {
    const b = makeActionBtn(delta > 0 ? `+${delta}` : String(delta), () => {
      cb.onNudgeOffset(offsetScope, delta);
    });
    b.style.padding = "4px 4px";
    b.style.fontSize = "10px";
    nudgeRow.appendChild(b);
  }

  offsetSec.append(
    offsetHeaderRow,
    offsetSlider,
    nudgeRow,
    makeHint("Lyrics early? Move left (-). Late? Move right (+).")
  );

  // --- Section 2: Content & Display ---
  const displaySec = makeSection("Content & Display");
  const nsfwRow = makeToggleRow(
    "NSFW Mode",
    cb.onToggleNsfw,
    "OFF censors explicit words with a cardstock sticker; ON shows them uncensored."
  );
  const zoomRow = makeToggleRow(
    "Word Zoom",
    cb.onToggleZoom,
    "Gently zooms toward emotionally emphasized words."
  );

  // Transition mode selector (Blob Melt / Clean Fade / Page Wipe)
  const TRANSITION_OPTIONS: readonly { id: TransitionMode; label: string; tip: string }[] = [
    { id: "blob-melt", label: "Melt", tip: "Blob Melt — outgoing letters melt into liquid ink (hotkey T)." },
    { id: "fade", label: "Fade", tip: "Clean Fade — smooth opacity dissolve with no effects (hotkey T)." },
    { id: "wipe", label: "Wipe", tip: "Page Wipe — geometric shutter wipe between lines (hotkey T)." },
  ];
  const transitionWrap = document.createElement("div");
  Object.assign(transitionWrap.style, {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
    marginTop: "2px",
  });
  const transitionLbl = document.createElement("span");
  transitionLbl.textContent = "Transition";
  transitionLbl.style.color = "rgba(239, 233, 220, 0.88)";
  transitionLbl.title = "Choose how outgoing lyrics exit (hotkey T cycles modes).";

  const transitionGrid = document.createElement("div");
  Object.assign(transitionGrid.style, {
    display: "grid",
    gridTemplateColumns: "repeat(3, 1fr)",
    gap: "4px",
  });
  const transitionBtns = new Map<TransitionMode, HTMLButtonElement>();
  for (const opt of TRANSITION_OPTIONS) {
    const b = makeActionBtn(opt.label, () => cb.onSelectTransitionMode(opt.id));
    b.style.padding = "5px 4px";
    b.style.fontSize = "10px";
    b.title = opt.tip;
    transitionBtns.set(opt.id, b);
    transitionGrid.appendChild(b);
  }
  transitionWrap.append(transitionLbl, transitionGrid);
  const inkRow = makeToggleRow(
    "Ink Blob",
    cb.onToggleInk,
    "Shows the audio-reactive liquid ink shape behind lyrics."
  );
  const blobSizeCtrl = makeOverlaySlider(
    "Blob Size",
    0.5,
    1.3,
    0.05,
    1.0,
    (v) => `${v.toFixed(2)}x`,
    "Scale the liquid ink blobs up or down.",
    cb.onChangeBlobSize
  );
  const iconsRow = makeToggleRow(
    "Paper Icons",
    cb.onToggleIcons,
    "Drops cardstock cutout icons matched to lyric words."
  );

  // Preset selector
  const PRESET_TOOLTIPS: Record<PresetMode, string> = {
    auto: "Picks a visual style automatically from album art and energy.",
    "poster-block": "Bold full-frame poster typography on a dark canvas.",
    "editorial-stack": "Alternating warm-paper and slate staggered editorial stack.",
    "high-contrast": "High-contrast yellow and black impact typography.",
  };

  const presetWrap = document.createElement("div");
  Object.assign(presetWrap.style, {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
    marginTop: "2px",
  });
  const presetLbl = document.createElement("span");
  presetLbl.textContent = "Preset";
  presetLbl.style.color = "rgba(239, 233, 220, 0.88)";
  presetLbl.title = "Choose a visual typography style or let Auto pick from the track.";

  const presetGrid = document.createElement("div");
  Object.assign(presetGrid.style, {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "4px",
  });
  const presetBtns = new Map<PresetMode, HTMLButtonElement>();
  for (const opt of SIDEBAR_PRESET_OPTIONS) {
    const b = makeActionBtn(opt.label, () => cb.onSelectPresetMode(opt.id));
    b.style.padding = "5px 6px";
    b.style.fontSize = "10px";
    b.title = PRESET_TOOLTIPS[opt.id];
    presetBtns.set(opt.id, b);
    presetGrid.appendChild(b);
  }
  presetWrap.append(presetLbl, presetGrid);

  // Display font selector (Caprasimo bundled default + curated Google Fonts)
  const fontWrap = document.createElement("div");
  fontWrap.title = "Pick a font (Caprasimo bundled; others load from Google Fonts). Hotkey: F.";
  Object.assign(fontWrap.style, {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
    marginTop: "2px",
  });
  const fontLbl = document.createElement("span");
  fontLbl.textContent = "Display Font";
  fontLbl.style.color = "rgba(239, 233, 220, 0.88)";

  const fontCycle = document.createElement("div");
  Object.assign(fontCycle.style, {
    display: "grid",
    gridTemplateColumns: "28px 1fr 28px",
    gap: "4px",
    alignItems: "center",
  });
  const fontPrevBtn = makeActionBtn("<", () => cb.onCycleFont(-1));
  fontPrevBtn.style.padding = "4px 0";
  fontPrevBtn.title = "Previous font";

  const fontSelect = document.createElement("select");
  fontSelect.setAttribute("aria-label", "Display font");
  Object.assign(fontSelect.style, {
    width: "100%",
    fontSize: "10px",
    fontFamily: MONO_FONT,
    color: CREAM,
    background: "#18181b",
    padding: "5px 6px",
    borderRadius: "4px",
    border: `1px solid ${BORDER_SUBTLE}`,
    cursor: "pointer",
    outline: "none",
  });
  for (const f of DISPLAY_FONTS) {
    const opt = document.createElement("option");
    opt.value = f.id;
    opt.textContent = f.label;
    opt.style.background = "#18181b";
    opt.style.color = CREAM;
    fontSelect.appendChild(opt);
  }
  fontSelect.addEventListener("change", (e) => {
    e.stopPropagation();
    const id = fontSelect.value as DisplayFontId;
    fontSelect.blur();
    cb.onSelectFont(id);
  });

  const fontNextBtn = makeActionBtn(">", () => cb.onCycleFont(1));
  fontNextBtn.style.padding = "4px 0";
  fontNextBtn.title = "Next font (hotkey F)";

  fontCycle.append(fontPrevBtn, fontSelect, fontNextBtn);
  fontWrap.append(fontLbl, fontCycle);

  displaySec.append(
    nsfwRow.row,
    makeHint("OFF: blurs & redacts · ON: uncensored"),
    zoomRow.row,
    transitionWrap,
    inkRow.row,
    blobSizeCtrl.wrap,
    iconsRow.row,
    presetWrap,
    fontWrap
  );

  // --- Section 3: Developer / Telemetry ---
  const devSec = makeSection("Developer / Telemetry");
  devSec.style.borderBottom = "none";
  const telemetryRow = makeToggleRow(
    "Telemetry HUD",
    cb.onToggleTelemetry,
    "Shows live sync, audio band, and mood stats (hotkey D)."
  );
  const reloadBtn = makeActionBtn("Reload sample.lrc", cb.onReloadSample);
  reloadBtn.title = "Reloads the local test-assets/sample.lrc test lyrics file (hotkey R).";
  reloadBtn.style.width = "100%";
  reloadBtn.style.textAlign = "center";
  reloadBtn.style.marginTop = "2px";

  devSec.append(telemetryRow.row, reloadBtn);

  // Subtle footer status readout & hotkey hint
  const footer = document.createElement("div");
  Object.assign(footer.style, {
    marginTop: "auto",
    paddingTop: "10px",
    borderTop: `1px solid ${BORDER_SUBTLE}`,
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  });

  const statusEl = document.createElement("div");
  statusEl.textContent = "Ready";
  Object.assign(statusEl.style, {
    fontSize: "10px",
    color: "rgba(239, 233, 220, 0.72)",
    minHeight: "14px",
    wordBreak: "break-word",
  });

  const hintEl = document.createElement("div");
  hintEl.textContent = "S sidebar · D telemetry · Esc close";
  Object.assign(hintEl.style, {
    fontSize: "10px",
    color: TEXT_MUTED,
    letterSpacing: "0.02em",
  });

  footer.append(statusEl, hintEl);

  panel.append(header, overlaySec, offsetSec, displaySec, devSec, footer);
  root.append(panel, triggerBtn);

  const setOpen = (next: boolean) => {
    open = next;
    triggerBtn.setAttribute("aria-expanded", String(open));
    triggerBtn.style.display = open ? "none" : "inline-flex";
    triggerBtn.style.opacity = open ? "1" : "0.55";
    panel.style.transform = open ? "translate3d(0, 0, 0)" : "translate3d(100%, 0, 0)";
    panel.style.opacity = open ? "1" : "0";
    panel.style.pointerEvents = open ? "auto" : "none";
  };

  return {
    isOpen(): boolean {
      return open;
    },
    setOpen,
    toggle(): boolean {
      setOpen(!open);
      return open;
    },
    setStatusNote(note: string): void {
      if (note !== lastNote) {
        lastNote = note;
        statusEl.textContent = note || "Ready";
      }
    },
    updateState(s: SettingsSidebarState): void {
      if (!isDraggingOffset) {
        const rounded = Math.round(s.offsetMs);
        if (rounded !== lastRenderedOffset) {
          lastRenderedOffset = rounded;
          const clamped = Math.max(-2000, Math.min(2000, rounded));
          offsetSlider.value = String(clamped);
          offsetReadout.textContent = `${rounded >= 0 ? "+" : ""}${rounded}ms`;
        }
      }

      const nextKey = [
        s.overlayEnabled ? 1 : 0,
        s.overlayLocked ? 1 : 0,
        s.startInOverlay ? 1 : 0,
        s.overlayScale.toFixed(2),
        s.overlayInkOpacity.toFixed(2),
        s.nsfwEnabled ? 1 : 0,
        s.zoomEnabled ? 1 : 0,
        s.transitionMode,
        s.inkEnabled ? 1 : 0,
        s.blobSize.toFixed(2),
        s.iconsEnabled ? 1 : 0,
        s.presetMode,
        s.fontId,
        s.telemetryEnabled ? 1 : 0,
      ].join("|");
      if (nextKey === cachedKey) return;
      cachedKey = nextKey;

      styleToggleBtn(overlayRow.btn, s.overlayEnabled, s.overlayEnabled ? "ON" : "OFF");
      styleToggleBtn(startOverlayRow.btn, s.startInOverlay, s.startInOverlay ? "ON" : "OFF");

      scaleCtrl.slider.value = s.overlayScale.toFixed(2);
      scaleCtrl.val.textContent = scaleCtrl.formatVal(s.overlayScale);
      inkOpCtrl.slider.value = s.overlayInkOpacity.toFixed(2);
      inkOpCtrl.val.textContent = inkOpCtrl.formatVal(s.overlayInkOpacity);

      const moveMode = s.overlayEnabled && !s.overlayLocked;
      styleToggleBtn(
        dragRow.btn,
        moveMode,
        moveMode ? "MOVE" : "LOCKED",
        "#e0b861",
        "#121214",
        "#e0b861"
      );
      dragRow.btn.disabled = !s.overlayEnabled;
      dragRow.btn.style.opacity = s.overlayEnabled ? "1" : "0.4";
      dragRow.btn.style.cursor = s.overlayEnabled ? "pointer" : "not-allowed";

      for (const b of [snapTopBtn, snapMidBtn, snapBotBtn]) {
        b.disabled = !s.overlayEnabled;
        b.style.opacity = s.overlayEnabled ? "1" : "0.4";
        b.style.cursor = s.overlayEnabled ? "pointer" : "not-allowed";
      }

      styleToggleBtn(
        nsfwRow.btn,
        s.nsfwEnabled,
        s.nsfwEnabled ? "ON" : "OFF",
        "#8c3b3b",
        "#f4f1ea",
        "#b66b6b"
      );
      styleToggleBtn(zoomRow.btn, s.zoomEnabled, s.zoomEnabled ? "ON" : "OFF");
      transitionBtns.forEach((btn, id) => {
        styleToggleBtn(btn, id === s.transitionMode, btn.textContent || id);
      });
      styleToggleBtn(inkRow.btn, s.inkEnabled, s.inkEnabled ? "ON" : "OFF");
      blobSizeCtrl.slider.value = s.blobSize.toFixed(2);
      blobSizeCtrl.val.textContent = blobSizeCtrl.formatVal(s.blobSize);
      styleToggleBtn(iconsRow.btn, s.iconsEnabled, s.iconsEnabled ? "ON" : "OFF");
      styleToggleBtn(telemetryRow.btn, s.telemetryEnabled, s.telemetryEnabled ? "ON" : "OFF");

      presetBtns.forEach((btn, id) => {
        styleToggleBtn(btn, id === s.presetMode, btn.textContent || id);
      });

      if (fontSelect.value !== s.fontId) {
        fontSelect.value = s.fontId;
      }
      fontSelect.title = s.fontLabel;
    },
  };
}
