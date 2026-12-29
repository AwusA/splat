import { PRESET_MODES, type PresetMode } from "../styles/presets";

export type OffsetScope = "track" | "global";

export interface ControlPillCallbacks {
  onNudgeOffset(scope: OffsetScope, deltaMs: number): void;
  onSetOffsetAbsolute(scope: OffsetScope, targetMs: number): void;
  onSelectPresetMode(mode: PresetMode): void;
  onToggleInk(): void;
  onToggleIcons(): void;
  onCycleFont(step: 1 | -1): void;
  onToggleDebugHud(): void;
}

export interface ControlPill {
  reveal(): void;
  toggle(): void;
  updateState(
    offsetMs: number,
    presetMode: PresetMode,
    debugVisible: boolean,
    inkEnabled: boolean,
    iconsEnabled: boolean,
    fontLabel: string
  ): void;
  destroy(): void;
}

const AUTO_HIDE_MS = 2_500;

/**
 * Interactive auto-hiding bottom floating control pill.
 * 100% hidden when idle; reveals on mousemove or pressing `O`.
 */
export function createControlPill(root: HTMLElement, cb: ControlPillCallbacks): ControlPill {
  const pill = document.createElement("div");
  pill.style.position = "fixed";
  pill.style.left = "50%";
  pill.style.bottom = "24px";
  pill.style.transform = "translate3d(-50%, 16px, 0)";
  pill.style.opacity = "0";
  pill.style.pointerEvents = "none";
  pill.style.transition = "opacity 220ms ease, transform 220ms ease";
  pill.style.zIndex = "60";
  pill.style.display = "flex";
  pill.style.flexWrap = "wrap";
  pill.style.alignItems = "center";
  pill.style.justifyContent = "center";
  pill.style.gap = "8px";
  pill.style.padding = "10px 14px";
  pill.style.background = "rgba(14, 14, 16, 0.86)";
  pill.style.backdropFilter = "blur(12px)";
  pill.style.border = "1px solid rgba(255, 255, 255, 0.16)";
  pill.style.borderRadius = "999px";
  pill.style.fontFamily = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  pill.style.fontSize = "11px";
  pill.style.color = "#f2f2f0";
  pill.style.boxShadow = "0 12px 32px rgba(0, 0, 0, 0.45)";
  pill.style.maxWidth = "96vw";

  const makeBtn = (label: string, onClick: () => void): HTMLButtonElement => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.style.background = "rgba(255, 255, 255, 0.08)";
    btn.style.color = "#f2f2f0";
    btn.style.border = "1px solid rgba(255, 255, 255, 0.14)";
    btn.style.borderRadius = "999px";
    btn.style.padding = "5px 9px";
    btn.style.fontFamily = "inherit";
    btn.style.fontSize = "11px";
    btn.style.cursor = "pointer";
    btn.style.whiteSpace = "nowrap";
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick();
      resetHideTimer();
    });
    return btn;
  };

  const makeDivider = (): HTMLSpanElement => {
    const d = document.createElement("span");
    d.style.width = "1px";
    d.style.height = "18px";
    d.style.background = "rgba(255, 255, 255, 0.18)";
    return d;
  };

  let scope: OffsetScope = "track";
  let isHovered = false;
  let isDragging = false;
  let isVisible = false;
  let hideTimer: number | null = null;
  let lastOffset = 0;

  const btnM100 = makeBtn("-100", () => cb.onNudgeOffset(scope, -100));
  const btnM50 = makeBtn("-50", () => cb.onNudgeOffset(scope, -50));

  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = "-2000";
  slider.max = "2000";
  slider.step = "10";
  slider.value = "0";
  slider.style.width = "128px";
  slider.style.accentColor = "#f4f1ea";
  slider.style.cursor = "pointer";

  slider.addEventListener("pointerdown", () => {
    isDragging = true;
    clearHideTimer();
  });
  slider.addEventListener("pointerup", () => {
    isDragging = false;
    resetHideTimer();
  });
  slider.addEventListener("input", () => {
    const target = Number.parseInt(slider.value, 10);
    if (!Number.isNaN(target)) {
      offsetReadout.textContent = `${target >= 0 ? "+" : ""}${target}ms`;
      cb.onSetOffsetAbsolute(scope, target);
    }
    resetHideTimer();
  });

  const btnP50 = makeBtn("+50", () => cb.onNudgeOffset(scope, 50));
  const btnP100 = makeBtn("+100", () => cb.onNudgeOffset(scope, 100));

  const offsetReadout = document.createElement("span");
  offsetReadout.textContent = "+0ms";
  offsetReadout.style.minWidth = "56px";
  offsetReadout.style.textAlign = "right";
  offsetReadout.style.color = "#ffffff";

  const scopeBtn = makeBtn("Track", () => {
    scope = scope === "track" ? "global" : "track";
    scopeBtn.textContent = scope === "track" ? "Track" : "Global";
    scopeBtn.style.background =
      scope === "global" ? "#f4f1ea" : "rgba(255, 255, 255, 0.08)";
    scopeBtn.style.color = scope === "global" ? "#111111" : "#f2f2f0";
  });

  const presetBtns = new Map<PresetMode, HTMLButtonElement>();
  const presetWrap = document.createElement("div");
  presetWrap.style.display = "inline-flex";
  presetWrap.style.gap = "4px";
  for (const pm of PRESET_MODES) {
    const b = makeBtn(pm.label, () => cb.onSelectPresetMode(pm.id));
    presetBtns.set(pm.id, b);
    presetWrap.appendChild(b);
  }

  const fontBtn = makeBtn("Font: Default", () => {});
  // Override click to pass Shift+Click direction cleanly.
  fontBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    cb.onCycleFont(e.shiftKey ? -1 : 1);
    resetHideTimer();
  });

  const inkBtn = makeBtn("Ink", () => cb.onToggleInk());
  const iconsBtn = makeBtn("Icons", () => cb.onToggleIcons());
  const debugBtn = makeBtn("Debug HUD (D)", () => cb.onToggleDebugHud());

  pill.append(
    btnM100,
    btnM50,
    slider,
    btnP50,
    btnP100,
    offsetReadout,
    scopeBtn,
    makeDivider(),
    presetWrap,
    makeDivider(),
    fontBtn,
    inkBtn,
    iconsBtn,
    debugBtn
  );
  root.appendChild(pill);

  const clearHideTimer = () => {
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
  };

  const setVisibility = (show: boolean) => {
    isVisible = show;
    pill.style.opacity = show ? "1" : "0";
    pill.style.pointerEvents = show ? "auto" : "none";
    pill.style.transform = show ? "translate3d(-50%, 0, 0)" : "translate3d(-50%, 16px, 0)";
  };

  const resetHideTimer = () => {
    clearHideTimer();
    if (!isHovered && !isDragging) {
      hideTimer = window.setTimeout(() => {
        setVisibility(false);
      }, AUTO_HIDE_MS);
    }
  };

  const reveal = () => {
    setVisibility(true);
    resetHideTimer();
  };

  const onMouseMove = () => {
    reveal();
  };

  pill.addEventListener("pointerenter", () => {
    isHovered = true;
    clearHideTimer();
  });
  pill.addEventListener("pointerleave", () => {
    isHovered = false;
    resetHideTimer();
  });
  window.addEventListener("mousemove", onMouseMove);

  return {
    reveal,
    toggle(): void {
      if (isVisible) {
        clearHideTimer();
        setVisibility(false);
      } else {
        reveal();
      }
    },
    updateState(offsetMs, presetMode, debugVisible, inkEnabled, iconsEnabled, fontLabel): void {
      lastOffset = Math.round(offsetMs);
      if (!isDragging) {
        const valStr = String(Math.max(-2000, Math.min(2000, lastOffset)));
        if (slider.value !== valStr) slider.value = valStr;
        const readout = `${lastOffset >= 0 ? "+" : ""}${lastOffset}ms`;
        if (offsetReadout.textContent !== readout) offsetReadout.textContent = readout;
      }

      presetBtns.forEach((btn, id) => {
        const active = id === presetMode;
        btn.style.background = active ? "#f4f1ea" : "rgba(255, 255, 255, 0.08)";
        btn.style.color = active ? "#111111" : "#f2f2f0";
      });

      const nextFontText = `Font: ${fontLabel}`;
      if (fontBtn.textContent !== nextFontText) fontBtn.textContent = nextFontText;

      inkBtn.style.background = inkEnabled ? "#f4f1ea" : "rgba(255, 255, 255, 0.08)";
      inkBtn.style.color = inkEnabled ? "#111111" : "#f2f2f0";

      iconsBtn.style.background = iconsEnabled ? "#f4f1ea" : "rgba(255, 255, 255, 0.08)";
      iconsBtn.style.color = iconsEnabled ? "#111111" : "#f2f2f0";

      debugBtn.style.background = debugVisible ? "#f4f1ea" : "rgba(255, 255, 255, 0.08)";
      debugBtn.style.color = debugVisible ? "#111111" : "#f2f2f0";
    },
    destroy(): void {
      clearHideTimer();
      window.removeEventListener("mousemove", onMouseMove);
    },
  };
}
