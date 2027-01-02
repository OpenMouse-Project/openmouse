import {
  Ban,
  MicOff,
  Play,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Sun,
  SunDim,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import * as control from "../../../device/controller";
import {
  DAREU_EK75_BACKLIGHT_EFFECT_IDS,
  DAREU_EK75_CANVAS_HEIGHT,
  DAREU_EK75_CANVAS_WIDTH,
  DAREU_EK75_KEYS,
  DAREU_HID_USAGE_LABELS,
  DAREU_LIGHT_EFFECTS,
  DAREU_MEDIA_ACTIONS,
  DAREU_POLLING_MAP as DAREU_POLLING_RATES,
  DAREU_SHORTCUT_PRESETS,
  encodeDareuMacroEvents,
  type DareuKeyBinding,
  type DareuLayoutKey,
  type DareuLedRegionState,
  type DareuMacroEvent,
  type DareuMacroInfo,
} from "@openmouse/keyboard-protocol/dareu";
import type { ControlSnapshot } from "../../../device/types";
import { displayText, t } from "../../../i18n/index";
import {
  DAREU_KEY_EXTRA_ACTIONS,
  DAREU_KEY_MOUSE_BUTTONS,
  DAREU_LED_EFFECT_ACTION,
  dareuBindingLabel,
  dareuMacroBinding,
  dareuMacroCount,
  dareuMacroMode,
  debounceMacroEvents,
  hidUsageToWinVk,
  textToMacroEvents,
  type DareuMacroMode,
} from "./dareu-key-actions";
import "./dareu-keyboard.css";

const EFFECT_NAME_BY_ID = new Map(DAREU_LIGHT_EFFECTS.map((item) => [item.id, item.name]));
const SPEED_DISABLED_EFFECTS = new Set([0, 1, 4, 6]); // Off, Static, Reactive, Raindrop (matches dr.dareu.com)
// Exact CustomEffectList from 0101.json for Region 1 (Key Backlight), minus effects
// verified on EK75 PRO (PID 0046) hardware to ignore custom colors (5 = Wave,
// 6 = Raindrop, 9 = Running Light). Effects NOT in this list use colorList = [].
const CUSTOM_COLOR_EFFECTS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]);
const KEY_PICKER_USAGES: readonly number[] = Object.keys(DAREU_HID_USAGE_LABELS)
  .map(Number)
  .sort((a, b) => a - b);

const COLOR_SWATCHES: readonly { name: string; hex: string }[] = [
  { name: "White", hex: "#ffffff" },
  { name: "Emerald", hex: "#5dde89" },
  { name: "Ice Blue", hex: "#67d8ff" },
  { name: "Purple", hex: "#a855f7" },
  { name: "Cyber Pink", hex: "#ff4da6" },
  { name: "Crimson", hex: "#ff4d4f" },
  { name: "Sunset", hex: "#ff7a1a" },
  { name: "Gold", hex: "#f2b84b" },
];

const CODE_TO_HID_USAGE: Readonly<Record<string, number>> = {
  KeyA: 0x04, KeyB: 0x05, KeyC: 0x06, KeyD: 0x07, KeyE: 0x08, KeyF: 0x09,
  KeyG: 0x0a, KeyH: 0x0b, KeyI: 0x0c, KeyJ: 0x0d, KeyK: 0x0e, KeyL: 0x0f,
  KeyM: 0x10, KeyN: 0x11, KeyO: 0x12, KeyP: 0x13, KeyQ: 0x14, KeyR: 0x15,
  KeyS: 0x16, KeyT: 0x17, KeyU: 0x18, KeyV: 0x19, KeyW: 0x1a, KeyX: 0x1b,
  KeyY: 0x1c, KeyZ: 0x1d,
  Digit1: 0x1e, Digit2: 0x1f, Digit3: 0x20, Digit4: 0x21, Digit5: 0x22,
  Digit6: 0x23, Digit7: 0x24, Digit8: 0x25, Digit9: 0x26, Digit0: 0x27,
  Enter: 0x28, Escape: 0x29, Backspace: 0x2a, Tab: 0x2b, Space: 0x2c,
  Minus: 0x2d, Equal: 0x2e, BracketLeft: 0x2f, BracketRight: 0x30, Backslash: 0x31,
  Semicolon: 0x33, Quote: 0x34, Backquote: 0x35, Comma: 0x36, Period: 0x37, Slash: 0x38,
  CapsLock: 0x39,
  F1: 0x3a, F2: 0x3b, F3: 0x3c, F4: 0x3d, F5: 0x3e, F6: 0x3f,
  F7: 0x40, F8: 0x41, F9: 0x42, F10: 0x43, F11: 0x44, F12: 0x45,
  ArrowRight: 0x4f, ArrowLeft: 0x50, ArrowDown: 0x51, ArrowUp: 0x52,
  Insert: 0x49, Home: 0x4a, PageUp: 0x4b, Delete: 0x4c, End: 0x4d, PageDown: 0x4e,
  ControlLeft: 0xe0, ShiftLeft: 0xe1, AltLeft: 0xe2, MetaLeft: 0xe3,
  ControlRight: 0xe4, ShiftRight: 0xe5, AltRight: 0xe6, MetaRight: 0xe7,
};

function toHexColor([r, g, b]: readonly [number, number, number]): string {
  return `#${[r, g, b].map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, "0")).join("")}`;
}

function fromHexColor(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  if (clean.length !== 6) return [255, 255, 255];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function sameBinding(
  a: { functionId: number; data: readonly number[] },
  b: { functionId: number; data: readonly number[] },
): boolean {
  if (a.functionId !== b.functionId) return false;
  for (let i = 0; i < 5; i++) {
    if ((a.data[i] ?? 0) !== (b.data[i] ?? 0)) return false;
  }
  return true;
}

const EK75_PRO_VERIFIED_EFFECT_IDS = [0, 1, 2, 3, 4, 5, 6, 10, 11, 20, 21, 22] as const;

function FloatingApplyBar({
  visible,
  label,
  applyLabel,
  discardLabel = "Discard",
  busy,
  onApply,
  onDiscard,
}: {
  visible: boolean;
  label: string;
  applyLabel: string;
  discardLabel?: string;
  busy?: boolean;
  onApply: () => void;
  onDiscard: () => void;
}): ReactNode {
  if (!visible) return null;
  return (
    <div
      role="region"
      aria-label={label}
      style={{
        position: "fixed",
        bottom: "24px",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 60,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: "18px",
        minWidth: "min(560px, calc(100vw - 32px))",
        padding: "14px 20px",
        borderRadius: "16px",
        background: "var(--surface-2)",
        backdropFilter: "blur(16px)",
        border: "1.5px solid var(--accent)",
        boxShadow: "0 16px 44px rgba(0, 0, 0, 0.65)",
        maxWidth: "calc(100vw - 32px)",
      }}
    >
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "10px",
          fontSize: "14px",
          fontWeight: 600,
          color: "var(--text-1)",
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: "10px",
            height: "10px",
            borderRadius: "999px",
            background: "var(--warn)",
            flexShrink: 0,
          }}
        />
        {label}
      </span>
      <div style={{ display: "inline-flex", alignItems: "center", gap: "10px", marginLeft: "auto" }}>
        <button
          type="button"
          className="om-btn"
          style={{ padding: "8px 16px", fontSize: "13px", fontWeight: 600 }}
          disabled={busy}
          onClick={onDiscard}
        >
          {discardLabel}
        </button>
        <button
          type="button"
          className="om-btn is-primary"
          style={{ padding: "8px 18px", fontSize: "13px", fontWeight: 600 }}
          disabled={busy}
          onClick={onApply}
        >
          {applyLabel}
        </button>
      </div>
    </div>
  );
}

function ConfirmModal({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}): ReactNode {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dareu-confirm-title"
      onClick={onCancel}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 80,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
        background: "rgba(0, 0, 0, 0.58)",
        backdropFilter: "blur(6px)",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: "380px",
          borderRadius: "14px",
          padding: "18px 20px",
          background: "var(--surface-1)",
          border: "1px solid var(--line-2)",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.55)",
          display: "grid",
          gap: "12px",
        }}
      >
        <h3 id="dareu-confirm-title" style={{ margin: 0, fontSize: "15px", fontWeight: 600, color: "var(--text-1)" }}>
          {title}
        </h3>
        <p style={{ margin: 0, fontSize: "13px", lineHeight: 1.5, color: "var(--text-2)" }}>
          {message}
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "4px" }}>
          <button type="button" className="om-btn" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className="om-btn is-primary"
            style={{ background: "var(--bad)", borderColor: "var(--bad)", color: "var(--text-1)" }}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function RegionCard({
  region,
  title,
  busy,
  locale,
  onApplied,
}: {
  region: DareuLedRegionState;
  title: string;
  busy: boolean;
  locale: ControlSnapshot["preferences"]["locale"];
  onApplied?: () => void;
}): ReactNode {
  const [effect, setEffect] = useState(region.effect);
  const [flag, setFlag] = useState(region.flag);
  const [speed, setSpeed] = useState(region.speed === 0 ? 2 : region.speed);
  const [brightnessPct, setBrightnessPct] = useState(Math.round((region.brightness / 255) * 100));
  const [rainbow, setRainbow] = useState(region.colorList.length === 0);
  const [colorHex, setColorHex] = useState(toHexColor(region.color));
  const [syncToMain, setSyncToMain] = useState(false);

  useEffect(() => {
    setEffect(region.effect);
    setFlag(region.flag);
    setSpeed(region.speed === 0 ? 2 : Math.max(1, Math.min(3, region.speed)));
    setBrightnessPct(Math.round((region.brightness / 255) * 100));
    setRainbow(region.colorList.length === 0);
    setColorHex(toHexColor(region.color));
  }, [
    region.regionId,
    region.effect,
    region.flag,
    region.speed,
    region.brightness,
    region.colorList.length,
    region.color[0],
    region.color[1],
    region.color[2],
  ]);

  const availableEffects = useMemo(() => {
    const baseIds =
      region.regionId === 1
        ? EK75_PRO_VERIFIED_EFFECT_IDS
        : region.effectList.length
          ? region.effectList
          : DAREU_EK75_BACKLIGHT_EFFECT_IDS;
    const ids = new Set<number>([0, ...baseIds]);
    return Array.from(ids)
      .sort((a, b) => a - b)
      .map((id) => ({ id, name: EFFECT_NAME_BY_ID.get(id) ?? `Effect #${id}` }));
  }, [region.effectList, region.regionId]);

  const brightnessDisabled = effect === 0;
  const speedDisabled = SPEED_DISABLED_EFFECTS.has(effect);
  const directionSupported = effect === 5; // Wave
  const customColorSupported = region.regionId !== 4 && CUSTOM_COLOR_EFFECTS.has(effect);

  const selectEffect = (nextId: number): void => {
    setEffect(nextId);
    if (nextId !== 5) setFlag(0);
    if (region.regionId === 4 || !CUSTOM_COLOR_EFFECTS.has(nextId)) {
      setRainbow(true);
    }
  };

  const applyChanges = (): void => {
    const byteBrightness = Math.max(0, Math.min(255, Math.round((brightnessPct / 100) * 255)));
    const nextFlag = effect === 5 ? (flag ? 2 : 0) : 0;
    const nextSpeed = SPEED_DISABLED_EFFECTS.has(effect) ? 0 : Math.max(1, Math.min(3, speed));
    const nextColorList =
      region.regionId === 4 || rainbow || !CUSTOM_COLOR_EFFECTS.has(effect)
        ? []
        : [fromHexColor(colorHex)];
    if (region.regionId === 1 || syncToMain) {
      onApplied?.();
    }
    void control.applyKeyboardCommand({
      kind: "dareuSetLighting",
      regionId: region.regionId,
      effect,
      flag: nextFlag,
      speed: nextSpeed,
      brightness: byteBrightness,
      colorList: nextColorList,
      syncToMain: region.regionId !== 1 ? syncToMain : false,
    });
  };

  const discardChanges = (): void => {
    setEffect(region.effect);
    setFlag(region.flag);
    setSpeed(region.speed === 0 ? 2 : Math.max(1, Math.min(3, region.speed)));
    setBrightnessPct(Math.round((region.brightness / 255) * 100));
    setRainbow(region.colorList.length === 0);
    setColorHex(toHexColor(region.color));
  };

  const savedBrightnessPct = Math.round((region.brightness / 255) * 100);
  const savedSpeed = region.speed === 0 ? 2 : Math.max(1, Math.min(3, region.speed));
  const savedRainbow = region.colorList.length === 0;
  const savedColorHex = toHexColor(region.color).toLowerCase();
  const dirty =
    effect !== region.effect ||
    brightnessPct !== savedBrightnessPct ||
    (!speedDisabled && speed !== savedSpeed) ||
    (directionSupported && (flag ? 2 : 0) !== (region.flag ? 2 : 0)) ||
    (customColorSupported &&
      (rainbow !== savedRainbow || (!rainbow && colorHex.toLowerCase() !== savedColorHex)));

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    applyChanges();
  };

  return (
    <article className="setting-card">
      <div className="setting-heading">
        <div>
          <h2>{title}</h2>
          <small className="setting-note">
            {t(locale, "kb.dareu.region")} {region.regionId} · {EFFECT_NAME_BY_ID.get(region.effect) ?? `Effect #${region.effect}`} · {Math.round((region.brightness / 255) * 100)}%
          </small>
        </div>
        {region.regionId !== 1 ? (
          <label className="dareu-check-row">
            <input
              type="checkbox"
              checked={syncToMain}
              disabled={busy}
              onChange={(e) => setSyncToMain(e.currentTarget.checked)}
            />
            <span>{t(locale, "kb.dareu.syncToKeyBacklight")}</span>
          </label>
        ) : null}
      </div>

      <form className="dareu-stack" onSubmit={submit}>
        <div className="dareu-led-preview" aria-hidden="true">
          <div
            className="dareu-led-preview-scale"
            style={{ opacity: effect === 0 ? 0 : Math.max(0.12, brightnessPct / 100) }}
          >
            <div
              className={`dareu-led-preview-bar${
                effect === 2
                  ? " is-breathe"
                  : effect === 5 || effect === 20 || effect === 21 || effect === 22
                    ? flag !== 0
                      ? " is-wave-rev"
                      : " is-wave"
                    : ""
              }`}
              style={{
                background:
                  effect === 0
                    ? "transparent"
                    : region.regionId === 4 || rainbow || effect === 20 || effect === 3
                      ? "var(--dareu-rainbow)"
                      : colorHex,
                animationDuration:
                  effect === 2 || effect === 5 || effect === 20 || effect === 21 || effect === 22
                    ? `${speed === 3 ? 1.4 : speed === 2 ? 2.6 : 4.2}s`
                    : undefined,
              }}
            />
          </div>
          <span className="dareu-led-preview-label">
            {EFFECT_NAME_BY_ID.get(effect) ?? `Effect #${effect}`} · {effect === 0 ? "Off" : `${brightnessPct}%`}
          </span>
        </div>

        <div className="dareu-control-row">
          <div className="dareu-control-head">
            <span>{t(locale, "kb.dareu.effect")}</span>
            <span className="dareu-control-val">{EFFECT_NAME_BY_ID.get(effect) ?? `#${effect}`}</span>
          </div>
          <div className="dareu-effect-grid" role="group" aria-label={`${title} effects`}>
            {availableEffects.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`dareu-effect-chip${effect === item.id ? " is-active" : ""}`}
                disabled={busy}
                onClick={() => selectEffect(item.id)}
              >
                {item.name}
              </button>
            ))}
          </div>
        </div>

        {effect === 0 ? (
          <small className="setting-note">
            {t(locale, "kb.dareu.lightingIsTurnedOffPickAnEffec")}
          </small>
        ) : (
          <>
            <div className="dareu-control-row">
              <div className="dareu-control-head">
                <span>{t(locale, "kb.dareu.brightness")}</span>
                <span className="dareu-control-val">{brightnessPct}%</span>
              </div>
              <input
                type="range"
                className="dareu-range"
                style={{ "--fill": `${brightnessPct}%` } as CSSProperties}
                min={0}
                max={100}
                step={1}
                value={brightnessPct}
                disabled={busy || brightnessDisabled}
                onChange={(e) => setBrightnessPct(Number(e.currentTarget.value))}
              />
            </div>

            {!speedDisabled || customColorSupported || directionSupported ? (
              <div className="dareu-inline-controls">
                {!speedDisabled ? (
                  <div className="dareu-control-row">
                    <span className="dareu-control-head">{t(locale, "kb.dareu.speed")}</span>
                    <div className="dareu-segmented" role="group" aria-label={`${title} speed`}>
                      {[
                        { val: 1, label: "Slow" },
                        { val: 2, label: "Normal" },
                        { val: 3, label: "Fast" },
                      ].map((s) => (
                        <button
                          key={s.val}
                          type="button"
                          className={`dareu-seg-btn${speed === s.val ? " is-active" : ""}`}
                          disabled={busy}
                          onClick={() => setSpeed(s.val)}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {customColorSupported ? (
                  <div className="dareu-control-row">
                    <span className="dareu-control-head">{t(locale, "kb.dareu.colorMode")}</span>
                    <div className="dareu-segmented" role="group" aria-label={`${title} color mode`}>
                      <button
                        type="button"
                        className={`dareu-seg-btn${rainbow ? " is-active" : ""}`}
                        disabled={busy}
                        onClick={() => setRainbow(true)}
                      >
                        {t(locale, "kb.dareu.rainbow")}</button>
                      <button
                        type="button"
                        className={`dareu-seg-btn${!rainbow ? " is-active" : ""}`}
                        disabled={busy}
                        onClick={() => setRainbow(false)}
                      >
                        {t(locale, "kb.dareu.singleColor")}</button>
                    </div>
                  </div>
                ) : null}

                {customColorSupported && !rainbow ? (
                  <div className="dareu-control-row">
                    <span className="dareu-control-head">{t(locale, "kb.dareu.color")}</span>
                    <div className="dareu-swatch-row">
                      <input
                        type="color"
                        className="dareu-color-input"
                        value={colorHex}
                        disabled={busy}
                        onChange={(e) => setColorHex(e.currentTarget.value)}
                      />
                      {COLOR_SWATCHES.map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          className={`dareu-swatch${colorHex.toLowerCase() === sw.hex ? " is-active" : ""}`}
                          style={{ background: sw.hex }}
                          title={sw.name}
                          aria-label={sw.name}
                          disabled={busy}
                          onClick={() => setColorHex(sw.hex)}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}

                {directionSupported ? (
                  <div className="dareu-control-row">
                    <span className="dareu-control-head">{t(locale, "kb.dareu.direction")}</span>
                    <div className="dareu-segmented" role="group" aria-label={`${title} direction`}>
                      <button
                        type="button"
                        className={`dareu-seg-btn${flag === 0 ? " is-active" : ""}`}
                        disabled={busy}
                        onClick={() => setFlag(0)}
                      >
                        {t(locale, "kb.dareu.forward")}</button>
                      <button
                        type="button"
                        className={`dareu-seg-btn${flag !== 0 ? " is-active" : ""}`}
                        disabled={busy}
                        onClick={() => setFlag(2)}
                      >
                        {t(locale, "kb.dareu.backward")}</button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        )}

      </form>
      <FloatingApplyBar
        visible={dirty}
        label={`${title} · Unsaved changes`}
        applyLabel={t(locale, "kb.dareu.applyLighting")}
        busy={busy}
        onApply={applyChanges}
        onDiscard={discardChanges}
      />
    </article>
  );
}

const KNOB_IDS = new Set([170, 171, 172]);
// Verified from dr.dareu.com Fn Mode map on EK75 PRO (PID 0046 / 0101):
// Red = hardware-reserved / locked in Fn Mode (Fn+Esc = Factory Reset, Fn+F12 6s = Win/Mac switch).
const FN_LOCKED_KEY_IDS = new Set([1, 13, 17, 18, 19, 20, 28, 29, 40, 92, 98, 102, 106, 107, 110, 111, 112, 170, 171, 172]);
// Amber/orange = default Fn-layer functions (still visible as assigned in Fn Mode).
const FN_BOUND_KEY_IDS = new Set([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 47, 48, 49, 50, 68, 69]);

function renderKnobIcon(
  fnId: number,
  data: readonly number[],
  _fallbackId: number,
): ReactNode {
  const b0 = data[0] ?? 0;
  const b1 = data[1] ?? 0;
  if (fnId === 0) return <Ban size={16} strokeWidth={2.2} />;
  if (fnId === 8) {
    if (b0 === 0 && b1 === 0xea) return <Volume1 size={18} strokeWidth={2.2} />;
    if (b0 === 0 && b1 === 0xe2) return <VolumeX size={18} strokeWidth={2.2} />;
    if (b0 === 0 && b1 === 0xe9) return <Volume2 size={18} strokeWidth={2.2} />;
    if (b0 === 0 && b1 === 0x0b) return <MicOff size={16} strokeWidth={2.2} />;
    if (b0 === 0 && b1 === 0xb6) return <SkipBack size={16} strokeWidth={2.2} />;
    if (b0 === 0 && b1 === 0xcd) return <Play size={16} strokeWidth={2.2} />;
    if (b0 === 0 && b1 === 0xb5) return <SkipForward size={16} strokeWidth={2.2} />;
    if (b0 === 0 && b1 === 0x70) return <SunDim size={17} strokeWidth={2.2} />;
    if (b0 === 0 && b1 === 0x6f) return <Sun size={17} strokeWidth={2.2} />;
  }
  if (fnId === 6 && ((b0 === 0x0c && b1 === 0x0e) || (b0 === 0 && b1 === 0x6f))) {
    return <MicOff size={16} strokeWidth={2.2} />;
  }
  if (fnId === 53 || fnId === 54 || fnId === 55) {
    return <Sparkles size={16} strokeWidth={2.2} />;
  }
  if (fnId === 39) return b0 === 1 ? <SunDim size={17} strokeWidth={2.2} /> : <Sun size={17} strokeWidth={2.2} />;
  if (fnId === 40) return <Sparkles size={16} strokeWidth={2.2} />;
  return <SlidersHorizontal size={15} strokeWidth={2.2} />;
}

function RotaryKnob({
  selectedKeyId,
  activeMap,
  layer,
  onSelect,
}: {
  selectedKeyId: number;
  activeMap: Record<number, DareuKeyBinding>;
  layer: 0 | 1;
  onSelect: (id: number) => void;
}): ReactNode {
  const getKey = (id: number) => DAREU_EK75_KEYS.find((k) => k.id === id);
  const getDefault = (k: DareuLayoutKey) =>
    layer === 0
      ? { functionId: k.defaultFnId, data: k.defaultData }
      : { functionId: k.defaultFnLayerId, data: k.defaultFnLayerData };
  const isMod = (id: number) => {
    const k = getKey(id);
    const live = activeMap[id];
    if (!k || !live) return false;
    return !sameBinding(live, getDefault(k));
  };
  const partTitle = (id: number, fallback: string) => {
    const k = getKey(id);
    if (!k) return fallback;
    const eff = activeMap[id] ?? getDefault(k);
    return `${fallback} (ID ${id}) -> ${dareuBindingLabel(eff.functionId, eff.data)}`;
  };
  const handleKey = (id: number) => (e: KeyboardEvent<SVGElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(id);
    }
  };

  // Geometry in 100x100 viewBox: center circle r=22, left/right outer arcs r=27..47 with clean gap.
  const leftArc = "M 47 3.1 A 47 47 0 0 0 47 96.9 L 47 76.8 A 27 27 0 0 1 47 23.2 Z";
  const rightArc = "M 53 3.1 A 47 47 0 0 1 53 96.9 L 53 76.8 A 27 27 0 0 0 53 23.2 Z";
  const partBinding = (id: number) => {
    const k = getKey(id);
    if (!k) return { functionId: 0, data: [0, 0, 0, 0, 0] as const };
    return activeMap[id] ?? getDefault(k);
  };
  const b172 = partBinding(172);
  const b170 = partBinding(170);
  const b171 = partBinding(171);
  const fnLockedClass = layer === 1 ? " is-fn-locked" : "";

  return (
    <div
      className="dareu-knob-wrap"
      style={{
        left: `${(585 / DAREU_EK75_CANVAS_WIDTH) * 100}%`,
        top: `${(0 / DAREU_EK75_CANVAS_HEIGHT) * 100}%`,
        width: `${(46 / DAREU_EK75_CANVAS_WIDTH) * 100}%`,
        height: `${(46 / DAREU_EK75_CANVAS_HEIGHT) * 100}%`,
      }}
      role="group"
      aria-label="Volume rotary knob"
    >
      <svg className="dareu-knob-svg" viewBox="0 0 100 100">
        <path
          d={leftArc}
          className={`dareu-knob-part${fnLockedClass}${selectedKeyId === 172 ? " is-selected" : ""}${isMod(172) ? " is-modified" : ""}`}
          role="button"
          tabIndex={0}
          aria-label="Volume Down"
          onClick={() => onSelect(172)}
          onKeyDown={handleKey(172)}
        >
          <title>{partTitle(172, "Volume Down")}</title>
        </path>
        <path
          d={rightArc}
          className={`dareu-knob-part${fnLockedClass}${selectedKeyId === 171 ? " is-selected" : ""}${isMod(171) ? " is-modified" : ""}`}
          role="button"
          tabIndex={0}
          aria-label="Volume Up"
          onClick={() => onSelect(171)}
          onKeyDown={handleKey(171)}
        >
          <title>{partTitle(171, "Volume Up")}</title>
        </path>
        <circle
          cx="50"
          cy="50"
          r="21"
          className={`dareu-knob-part${fnLockedClass}${selectedKeyId === 170 ? " is-selected" : ""}${isMod(170) ? " is-modified" : ""}`}
          role="button"
          tabIndex={0}
          aria-label="Mute"
          onClick={() => onSelect(170)}
          onKeyDown={handleKey(170)}
        >
          <title>{partTitle(170, "Mute")}</title>
        </circle>
        <g transform="translate(5, 41)" className={`dareu-knob-icon${selectedKeyId === 172 ? " is-selected" : ""}`}>
          {renderKnobIcon(b172.functionId, b172.data, 172)}
        </g>
        <g transform="translate(41, 41)" className={`dareu-knob-icon${selectedKeyId === 170 ? " is-selected" : ""}`}>
          {renderKnobIcon(b170.functionId, b170.data, 170)}
        </g>
        <g transform="translate(77, 41)" className={`dareu-knob-icon${selectedKeyId === 171 ? " is-selected" : ""}`}>
          {renderKnobIcon(b171.functionId, b171.data, 171)}
        </g>
      </svg>
    </div>
  );
}

const MAC_KEY_LABELS: Readonly<Record<number, string>> = {
  31: "⌫ Del",    // Backspace
  53: "Fwd Del",  // Delete
  73: "Return",   // Enter
  98: "⌥ Opt",    // L-Win position on Mac mode
  99: "⌘ Cmd",    // L-Alt position on Mac mode
  106: "⌘ Cmd",   // R-Alt position on Mac mode
  109: "⌃ Ctrl",  // R-Ctrl
  97: "⌃ Ctrl",   // L-Ctrl
};

function formatKeyLabel(key: DareuLayoutKey, isMac: boolean): string {
  if (isMac) {
    const mac = MAC_KEY_LABELS[key.id];
    if (mac) return mac;
  }
  return key.label;
}

const KEY_LED_CELL: Readonly<Record<number, readonly [number, number] | readonly (readonly [number, number])[]>> = {
  1: [0, 0], 2: [0, 1], 3: [0, 2], 4: [0, 3], 5: [0, 4], 6: [0, 5], 7: [0, 6], 8: [0, 7], 9: [0, 8], 10: [0, 9], 11: [0, 10], 12: [0, 11], 13: [0, 12],
  17: [1, 0], 18: [1, 1], 19: [1, 2], 20: [1, 3], 21: [1, 4], 22: [1, 5], 23: [1, 6], 24: [1, 7], 25: [1, 8], 26: [1, 9], 27: [1, 10], 28: [1, 11], 29: [1, 12], 31: [1, 13], 34: [1, 14],
  39: [2, 0], 40: [2, 1], 41: [2, 2], 42: [2, 3], 43: [2, 4], 44: [2, 5], 45: [2, 6], 46: [2, 7], 47: [2, 8], 48: [2, 9], 49: [2, 10], 50: [2, 11], 51: [2, 12], 52: [2, 13], 53: [2, 14],
  60: [3, 0], 61: [3, 1], 62: [3, 2], 63: [3, 3], 64: [3, 4], 65: [3, 5], 66: [3, 6], 67: [3, 7], 68: [3, 8], 69: [3, 9], 70: [3, 10], 71: [3, 11], 73: [3, 13], 55: [3, 14],
  78: [4, 0], 80: [4, 1], 81: [4, 2], 82: [4, 3], 83: [4, 4], 84: [4, 5], 85: [4, 6], 86: [4, 7], 87: [4, 8], 88: [4, 9], 89: [4, 10], 91: [4, 11], 92: [4, 12],
  97: [5, 0], 98: [5, 1], 99: [5, 2],
  102: [5, 5],
  106: [5, 9], 107: [5, 10], 109: [5, 11], 110: [5, 12], 111: [5, 13], 112: [5, 14],
};

function getKeyLedCells(keyId: number): readonly (readonly [number, number])[] {
  const entry = KEY_LED_CELL[keyId];
  if (!entry) return [];
  return typeof entry[0] === "number" ? [entry as readonly [number, number]] : (entry as readonly (readonly [number, number])[]);
}

function hslToRgbTuple(hueDeg: number): readonly [number, number, number] {
  const h = ((hueDeg % 360) + 360) % 360 / 60;
  const x = Math.round((1 - Math.abs((h % 2) - 1)) * 255);
  if (h < 1) return [255, x, 0];
  if (h < 2) return [x, 255, 0];
  if (h < 3) return [0, 255, x];
  if (h < 4) return [0, x, 255];
  if (h < 5) return [x, 0, 255];
  return [255, 0, x];
}

type SoftEffectMode =
  | "manual"
  | "custom_timeline"
  | "custom_sparkle"
  | "aurora"
  | "fire"
  | "cyberpunk"
  | "plasma"
  | "heartbeat"
  | "breathing"
  | "wave"
  | "scanner"
  | "rain"
  | "ocean"
  | "sunset"
  | "disco"
  | "meteor"
  | "volcano"
  | "neon_matrix"
  | "ripple";

const SOFT_MODE_I18N_KEY = {
  manual: "kb.dareu.fxManual",
  custom_timeline: "kb.dareu.fxCustomStudio",
  custom_sparkle: "kb.dareu.fxCustomSparkle",
  aurora: "kb.dareu.fxAurora",
  fire: "kb.dareu.fxCampfire",
  cyberpunk: "kb.dareu.fxCyberpunk",
  plasma: "kb.dareu.fxPlasma",
  heartbeat: "kb.dareu.fxHeartbeat",
  breathing: "kb.dareu.fxBreathing",
  wave: "kb.dareu.fxRainbowWave",
  scanner: "kb.dareu.fxScanner",
  rain: "kb.dareu.fxMatrixRain",
  ocean: "kb.dareu.fxOceanWave",
  sunset: "kb.dareu.fxSunsetGlow",
  disco: "kb.dareu.fxDiscoParty",
  meteor: "kb.dareu.fxMeteorShower",
  volcano: "kb.dareu.fxLavaFlow",
  neon_matrix: "kb.dareu.fxNeonMatrix",
  ripple: "kb.dareu.fxRipple",
} as const satisfies Record<SoftEffectMode, string>;

type CustomTimelineFrame = {
  durationMs: number;
  grid: (readonly [number, number, number])[][];
};

function makeBlankGrid(): (readonly [number, number, number])[][] {
  return Array.from({ length: 6 }, () =>
    Array.from({ length: 15 }, (): readonly [number, number, number] => [0, 0, 0]),
  );
}

const CODE_TO_CELL: Readonly<Record<string, readonly [number, number]>> = {
  Escape: [0, 0], F1: [0, 1], F2: [0, 2], F3: [0, 3], F4: [0, 4], F5: [0, 5], F6: [0, 6], F7: [0, 7], F8: [0, 8], F9: [0, 9], F10: [0, 10], F11: [0, 11], F12: [0, 12],
  Backquote: [1, 0], Digit1: [1, 1], Digit2: [1, 2], Digit3: [1, 3], Digit4: [1, 4], Digit5: [1, 5], Digit6: [1, 6], Digit7: [1, 7], Digit8: [1, 8], Digit9: [1, 9], Digit0: [1, 10], Minus: [1, 11], Equal: [1, 12], Backspace: [1, 13], PageUp: [1, 14],
  Tab: [2, 0], KeyQ: [2, 1], KeyW: [2, 2], KeyE: [2, 3], KeyR: [2, 4], KeyT: [2, 5], KeyY: [2, 6], KeyU: [2, 7], KeyI: [2, 8], KeyO: [2, 9], KeyP: [2, 10], BracketLeft: [2, 11], BracketRight: [2, 12], Backslash: [2, 13], Delete: [2, 14],
  CapsLock: [3, 0], KeyA: [3, 1], KeyS: [3, 2], KeyD: [3, 3], KeyF: [3, 4], KeyG: [3, 5], KeyH: [3, 6], KeyJ: [3, 7], KeyK: [3, 8], KeyL: [3, 9], Semicolon: [3, 10], Quote: [3, 11], Enter: [3, 13], PageDown: [3, 14],
  ShiftLeft: [4, 0], KeyZ: [4, 1], KeyX: [4, 2], KeyC: [4, 3], KeyV: [4, 4], KeyB: [4, 5], KeyN: [4, 6], KeyM: [4, 7], Comma: [4, 8], Period: [4, 9], Slash: [4, 10], ShiftRight: [4, 11], ArrowUp: [4, 12],
  ControlLeft: [5, 0], MetaLeft: [5, 1], AltLeft: [5, 2], Space: [5, 5], AltRight: [5, 9], ContextMenu: [5, 10], ControlRight: [5, 11], ArrowLeft: [5, 12], ArrowDown: [5, 13], ArrowRight: [5, 14],
};

const VIVID_SWATCHES = [
  "#d90429",
  "#e85d04",
  "#e09f00",
  "#00a838",
  "#0096c7",
  "#0035c5",
  "#7209b7",
  "#c9184a",
  "#d8dee9",
] as const;

function richRgb(r: number, g: number, b: number, colorDepth = 35): readonly [number, number, number] {
  const gamma = 1.0 + (Math.max(0, Math.min(100, colorDepth)) / 100) * 0.9;
  const lift = (v: number, scale = 1) =>
    Math.round(Math.pow(Math.max(0, Math.min(255, v)) / 255, gamma) * 255 * scale);
  return [lift(r, 0.82), lift(g), lift(b)];
}

type SavedDareuPreset = {
  id: string;
  name: string;
  mode: SoftEffectMode;
  color: string;
  brightness: number;
  speed: number;
  customGrid: readonly (readonly [number, number, number])[][];
  timelineFrames: CustomTimelineFrame[];
  timelineFade: boolean;
};

const SAVED_PRESETS_KEY = "openmouse.dareu.savedPresets.v1";

function PerKeyPainterCard({
  busy,
  stopEpoch,
  profileId,
  winMacMode,
  locale,
  onBridgeActiveChange,
}: {
  busy: boolean;
  stopEpoch: number;
  profileId: number;
  winMacMode: 0 | 1 | null;
  locale: ControlSnapshot["preferences"]["locale"];
  onBridgeActiveChange?: (active: boolean) => void;
}) {
  const [brushHex, setBrushHex] = useState("#d90429");
  const [softMode, setSoftMode] = useState<SoftEffectMode>("manual");
  const [softSpeed, setSoftSpeed] = useState<number>(2);
  const [softBrightness, setSoftBrightness] = useState<number>(100);
  const [colorDepth, setColorDepth] = useState<number>(35);
  const [bridgeOnline, setBridgeOnline] = useState<boolean | null>(null);
  const [bridgeActiveMode, setBridgeActiveMode] = useState<string>("off");
  useEffect(() => {
    onBridgeActiveChange?.(bridgeActiveMode !== "off" && bridgeActiveMode !== "manual");
  }, [bridgeActiveMode, onBridgeActiveChange]);
  const [presetName, setPresetName] = useState<string>("My EK75 Preset");
  const [savedPresets, setSavedPresets] = useState<SavedDareuPreset[]>(() => {
    try {
      const raw = window.localStorage.getItem(SAVED_PRESETS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedDareuPreset[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [shareCodeInput, setShareCodeInput] = useState<string>("");
  const [shareStatus, setShareStatus] = useState<string>("");
  const importFileRef = useRef<HTMLInputElement | null>(null);
  const [grid, setGrid] = useState<readonly (readonly [number, number, number])[][]>(() =>
    Array.from({ length: 6 }, () => Array.from({ length: 15 }, (): readonly [number, number, number] => [0, 0, 0])),
  );
  const [customGrid, setCustomGrid] = useState<readonly (readonly [number, number, number])[][]>(() => {
    try {
      const raw = window.localStorage.getItem("openmouse.dareu.customGrid.v1");
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed) && parsed.length === 6) {
          return parsed as (readonly [number, number, number])[][];
        }
      }
    } catch {
      // ignore
    }
    return makeBlankGrid();
  });
  const [timelineFrames, setTimelineFrames] = useState<CustomTimelineFrame[]>(() => {
    try {
      const raw = window.localStorage.getItem("openmouse.dareu.customTimeline.v1");
      if (raw) {
        const parsed = JSON.parse(raw) as { frames?: CustomTimelineFrame[] };
        if (Array.isArray(parsed.frames) && parsed.frames.length > 0) return parsed.frames;
      }
    } catch {
      // ignore
    }
    const f1 = makeBlankGrid();
    f1[2][2] = [255, 20, 60];
    f1[3][1] = [255, 20, 60];
    f1[3][2] = [255, 20, 60];
    f1[3][3] = [255, 20, 60];
    const f2 = makeBlankGrid();
    f2[4][12] = [0, 220, 255];
    f2[5][12] = [0, 220, 255];
    f2[5][13] = [0, 220, 255];
    f2[5][14] = [0, 220, 255];
    return [
      { durationMs: 350, grid: f1 },
      { durationMs: 350, grid: f2 },
    ];
  });
  const [activeFrameIdx, setActiveFrameIdx] = useState(0);
  const [timelineFade, setTimelineFade] = useState<boolean>(false);
  const ripplesRef = useRef<Array<{ r: number; c: number; t0: number; color: readonly [number, number, number] }>>([]);
  const rainDropsRef = useRef<number[]>(Array.from({ length: 15 }, (_, c) => -((c * 2) % 7)));
  const stateRef = useRef({ brushHex, softSpeed, softBrightness, colorDepth, customGrid, timelineFrames, timelineFade });
  stateRef.current = { brushHex, softSpeed, softBrightness, colorDepth, customGrid, timelineFrames, timelineFade };

  useEffect(() => {
    try {
      window.localStorage.setItem(
        "openmouse.dareu.customTimeline.v1",
        JSON.stringify({ frames: timelineFrames }),
      );
    } catch {
      // ignore
    }
  }, [timelineFrames]);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [appliedLiveSig, setAppliedLiveSig] = useState<string | null>(null);
  const configRef = useRef({ softMode, softBrightness, softSpeed, brushHex });
  configRef.current = { softMode, softBrightness, softSpeed, brushHex };
  const bridgeSyncEpochRef = useRef(0);
  const currentLiveSig =
    softMode === "manual"
      ? "manual"
      : `${softMode}:${softBrightness}:${softSpeed}:${timelineFade}:${timelineFrames.length}:${brushHex}`;
  const liveDirty = softMode !== "manual" && appliedLiveSig !== currentLiveSig;

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_PRESETS_KEY, JSON.stringify(savedPresets));
    } catch {
      // ignore
    }
  }, [savedPresets]);

  // Sync current Bridge background effect when opening tab
  useEffect(() => {
    let alive = true;
    const initialConfig = { softMode, softBrightness, softSpeed, brushHex };
    void fetch("http://127.0.0.1:17846/v1/dareu/live-effect")
      .then(async (res) => {
        if (!res.ok) throw new Error("offline");
        return (await res.json()) as { mode?: string; color?: [number, number, number]; brightness?: number; speed?: number };
      })
      .then((data) => {
        if (!alive) return;
        setBridgeOnline(true);
        const current = configRef.current;
        // A slow initial read must not undo a setting the user changed meanwhile.
        if (current.softMode !== initialConfig.softMode
          || current.softBrightness !== initialConfig.softBrightness
          || current.softSpeed !== initialConfig.softSpeed
          || current.brushHex !== initialConfig.brushHex) return;
        const mode = (data.mode ?? "off").toLowerCase();
        setBridgeActiveMode(mode);
        if (mode !== "off" && mode !== "manual") {
          const nextBri = typeof data.brightness === "number" ? data.brightness : softBrightness;
          const nextSpd = typeof data.speed === "number" ? data.speed : softSpeed;
          let nextHex = brushHex;
          setSoftMode(mode as SoftEffectMode);
          if (typeof data.brightness === "number") setSoftBrightness(data.brightness);
          if (typeof data.speed === "number") setSoftSpeed(data.speed);
          if (Array.isArray(data.color) && data.color.length === 3) {
            nextHex = `#${data.color.map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0")).join("")}`;
            setBrushHex(nextHex);
          }
          setAppliedLiveSig(`${mode}:${nextBri}:${nextSpd}:${timelineFade}:${timelineFrames.length}:${nextHex}`);
        }
      })
      .catch(() => {
        if (alive) setBridgeOnline(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (stopEpoch > 0) {
      setSoftMode("manual");
      setBridgeActiveMode("off");
    }
  }, [stopEpoch]);

  const applyToBridge = async (
    mode: SoftEffectMode,
    overrideGrid?: readonly (readonly [number, number, number])[][],
    overrideFrames?: CustomTimelineFrame[],
    overrideFade?: boolean,
  ): Promise<boolean> => {
    const payloadMode = mode === "manual" || mode === "ripple" ? "off" : mode;
    const isCustomAnim = mode === "custom_sparkle";
    const isTimeline = mode === "custom_timeline";
    const framesToSend = overrideFrames ?? timelineFrames;
    try {
      const res = await fetch("http://127.0.0.1:17846/v1/dareu/live-effect", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: payloadMode,
          profile_id: profileId,
          color: fromHexColor(brushHex),
          brightness: softBrightness,
          speed: softSpeed,
          ...(isCustomAnim ? { custom_grid: overrideGrid ?? customGrid } : {}),
          ...(isTimeline
            ? {
                custom_frames: framesToSend.map((f) => ({ duration_ms: f.durationMs, grid: f.grid })),
                custom_fade: overrideFade ?? timelineFade,
              }
            : {}),
        }),
      });
      setBridgeOnline(res.ok);
      if (res.ok) setBridgeActiveMode(payloadMode);
      return res.ok;
    } catch {
      setBridgeOnline(false);
      return false;
    }
  };

  const prevSoftModeRef = useRef<SoftEffectMode>(softMode);
  useEffect(() => {
    const prev = prevSoftModeRef.current;
    prevSoftModeRef.current = softMode;
    if (prev === "manual" || softMode !== "manual") return;
    void applyToBridge("manual");
  }, [softMode]);

  const scaleGrid = (
    rawGrid: readonly (readonly [number, number, number])[][],
    brightnessPct: number,
    depthPct = colorDepth,
  ): (readonly [number, number, number])[][] => {
    const scale = Math.max(0.1, Math.min(1, brightnessPct / 100));
    return rawGrid.map((row) =>
      row.map(([r, g, b]) => richRgb(Math.round(r * scale), Math.round(g * scale), Math.round(b * scale), depthPct)),
    );
  };

  const sendManualGrid = (nextGrid: readonly (readonly [number, number, number])[][], persist = true) => {
    if (persist) {
      setCustomGrid(nextGrid);
      try {
        window.localStorage.setItem("openmouse.dareu.customGrid.v1", JSON.stringify(nextGrid));
      } catch {
        // ignore
      }
    }
    const scaled = scaleGrid(nextGrid, softBrightness);
    setGrid(scaled);
    void control.streamDareuPerKeyFrame(scaled);
  };

  const sendGrid = (nextGrid: readonly (readonly [number, number, number])[][]) => {
    if (softMode === "custom_timeline") {
      const safeIdx = Math.min(activeFrameIdx, Math.max(0, timelineFrames.length - 1));
      setTimelineFrames((prev) =>
        prev.map((f, i) => (i === safeIdx ? { ...f, grid: nextGrid.map((r) => r.slice()) } : f)),
      );
      setGrid(nextGrid);
      void control.streamDareuPerKeyFrame(nextGrid);
      return;
    }
    setCustomGrid(nextGrid);
    try {
      window.localStorage.setItem("openmouse.dareu.customGrid.v1", JSON.stringify(nextGrid));
    } catch {
      // ignore
    }
    if (softMode === "custom_sparkle") {
      setGrid(nextGrid);
      void applyToBridge(softMode, nextGrid);
    } else {
      const scaled = scaleGrid(nextGrid, softBrightness);
      setGrid(scaled);
      void control.streamDareuPerKeyFrame(scaled);
    }
  };

  useEffect(() => {
    if (softMode !== "manual") return;
    const hasLit = customGrid.some((row) => row.some(([r, g, b]) => r > 0 || g > 0 || b > 0));
    if (!hasLit) return;
    const scaled = scaleGrid(customGrid, softBrightness);
    setGrid(scaled);
    void control.streamDareuPerKeyFrame(scaled);
  }, [softBrightness, profileId]);

  useEffect(() => {
    if (softMode !== "ripple") return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      const cell = CODE_TO_CELL[e.code];
      if (!cell) return;
      const rgb = fromHexColor(brushHex);
      ripplesRef.current.push({ r: cell[0], c: cell[1], t0: performance.now(), color: rgb });
      if (ripplesRef.current.length > 8) ripplesRef.current.shift();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [softMode, brushHex]);

  // Keep virtual keyboard synced with active frame while editing Custom Studio
  useEffect(() => {
    if (softMode !== "custom_timeline") return;
    const f = timelineFrames[Math.min(activeFrameIdx, Math.max(0, timelineFrames.length - 1))];
    if (f) setGrid(f.grid);
  }, [softMode, activeFrameIdx, timelineFrames]);

  useEffect(() => {
    if (softMode === "manual" || softMode === "custom_timeline") return;
    let cancelled = false;
    let inFlight = false;
    let bridgeOwned = false;
    let timerId: number | undefined;
    let worker: Worker | null = null;
    let workerUrl: string | null = null;
    const startTime = performance.now();

    const bridgeSupported = softMode !== "ripple";
    const pushBridgeEffect = async (): Promise<boolean> => {
      if (!bridgeSupported) {
        await applyToBridge("manual");
        return false;
      }
      return applyToBridge(softMode);
    };

    let lastPreviewMs = 0;
    const tick = async () => {
      if (cancelled || inFlight) return;
      if (bridgeOwned && softMode !== "ripple") {
        const nowMs = performance.now();
        if (nowMs - lastPreviewMs < 120) return;
        lastPreviewMs = nowMs;
      }
      inFlight = true;
      const curState = stateRef.current;
      const now = performance.now();
      const speedMul = curState.softSpeed === 3 ? 1.65 : curState.softSpeed === 1 ? 0.6 : 1;
      const brightScale = Math.max(0.1, Math.min(1, curState.softBrightness / 100));
      const elapsedSec = ((now - startTime) / 1000) * speedMul;
      const [rawR, rawG, rawB] = fromHexColor(curState.brushHex);
      const br = rawR * brightScale;
      const bg = rawG * brightScale;
      const bb = rawB * brightScale;
      let next: (readonly [number, number, number])[][];

      if (softMode === "aurora") {
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            const w1 = Math.sin(c * 0.42 - elapsedSec * 1.9 + r * 0.35);
            const w2 = Math.cos(c * 0.28 + elapsedSec * 1.3 - r * 0.5);
            const hue = 145 + ((w1 + w2) * 0.5 + 0.5) * 140; // emerald -> cyan -> violet
            const [ar, ag, ab] = hslToRgbTuple(hue);
            const glow = 0.28 + 0.72 * ((w1 * w2 + 1) / 2);
            return [
              Math.round(ar * glow * brightScale),
              Math.round(ag * glow * brightScale),
              Math.round(ab * glow * brightScale),
            ] as const;
          }),
        );
      } else if (softMode === "fire") {
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            const baseHeat = Math.pow(r / 5, 1.25) * 0.85 + 0.08;
            const wave1 = Math.sin(c * 1.45 - elapsedSec * 6.8 + r * 1.25);
            const wave2 = Math.cos(c * 0.85 + elapsedSec * 4.9 - r * 0.9);
            const flicker = Math.max(0, Math.min(1, (wave1 + wave2) * 0.5 + 0.5));
            const heat = Math.max(0.04, Math.min(1, baseHeat + (flicker - 0.35) * 0.55));
            const fr = Math.round(255 * Math.min(1, heat * 1.15) * brightScale);
            const fg = Math.min(255, Math.round(210 * Math.pow(Math.max(0, heat - 0.38), 1.35) * 1.6 * brightScale));
            const fb = Math.min(255, Math.round(70 * Math.max(0, heat - 0.78) * 4.5 * brightScale));
            return [fr, fg, fb] as const;
          }),
        );
      } else if (softMode === "cyberpunk") {
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            const rawBand = (Math.sin((c * 0.58 + r * 0.72) - elapsedSec * 3.1) + 1) / 2;
            const band =
              rawBand > 0.5
                ? 0.5 + Math.pow((rawBand - 0.5) * 2, 0.45) * 0.5
                : 0.5 - Math.pow((0.5 - rawBand) * 2, 0.45) * 0.5;
            const cr = Math.round((255 * (1 - band) + 0 * band) * brightScale);
            const cg = Math.round((15 * (1 - band) + 245 * band) * brightScale);
            const cb = Math.round((135 * (1 - band) + 255 * band) * brightScale);
            return [cr, cg, cb] as const;
          }),
        );
      } else if (softMode === "plasma") {
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            const v =
              Math.sin(c * 0.45 + elapsedSec * 2.4) +
              Math.sin(r * 0.85 - elapsedSec * 1.9) +
              Math.sin((c + r) * 0.4 + elapsedSec * 1.7);
            const hue = ((v / 3 + 1) * 180 + elapsedSec * 45) % 360;
            const [pr, pg, pb] = hslToRgbTuple(hue);
            return [Math.round(pr * brightScale), Math.round(pg * brightScale), Math.round(pb * brightScale)] as const;
          }),
        );
      } else if (softMode === "heartbeat") {
        // Lub-dub double pulse every 1.15s expanding from center (2.5, 7)
        const period = 1.15;
        const p = (elapsedSec % period) / period;
        const pulse1 = Math.exp(-Math.pow((p - 0.14) / 0.065, 2));
        const pulse2 = 0.78 * Math.exp(-Math.pow((p - 0.31) / 0.075, 2));
        const amp = Math.min(1, pulse1 + pulse2);
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            const dist = Math.hypot((r - 2.5) * 1.3, c - 7) / 8.5;
            const local = Math.max(0.06, amp * Math.max(0.15, 1 - dist * 0.65));
            return [Math.round(br * local), Math.round(bg * local), Math.round(bb * local)] as const;
          }),
        );
      } else if (softMode === "breathing") {
        const amp = 0.08 + 0.92 * ((Math.sin(elapsedSec * 2.2) + 1) / 2);
        next = Array.from({ length: 6 }, () =>
          Array.from({ length: 15 }, () => [Math.round(br * amp), Math.round(bg * amp), Math.round(bb * amp)] as const),
        );
      } else if (softMode === "wave") {
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            const [wr, wg, wb] = hslToRgbTuple((c * 22 + r * 14 - elapsedSec * 180) % 360);
            return [Math.round(wr * brightScale), Math.round(wg * brightScale), Math.round(wb * brightScale)] as const;
          }),
        );
      } else if (softMode === "scanner") {
        const pos = ((Math.sin(elapsedSec * 2.8) + 1) / 2) * 14;
        next = Array.from({ length: 6 }, () =>
          Array.from({ length: 15 }, (_, c) => {
            const k = Math.max(0, 1 - Math.abs(c - pos) / 2.6);
            const gVal = k * k;
            return [Math.round(br * gVal), Math.round(bg * gVal), Math.round(bb * gVal)] as const;
          }),
        );
      } else if (softMode === "rain") {
        const drops = rainDropsRef.current;
        for (let c = 0; c < 15; c++) {
          drops[c] = drops[c] + 0.45 * speedMul;
          if (drops[c] > 8.5) drops[c] = -Math.random() * 5;
        }
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            const d = drops[c] - r;
            const k = d >= 0 && d < 3.2 ? 1 - d / 3.2 : 0;
            return [Math.round(br * k), Math.round(bg * k), Math.round(bb * k)] as const;
          }),
        );
      } else if (softMode === "custom_sparkle") {
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            const [kr, kg, kb] = curState.customGrid[r]?.[c] ?? [0, 0, 0];
            if (kr === 0 && kg === 0 && kb === 0) return [0, 0, 0] as const;
            const phase = r * 7 + c * 13;
            const s = (Math.sin(elapsedSec * 4.6 + phase) + 1) / 2;
            const k = 0.08 + 0.92 * Math.pow(s, 3);
            return [
              Math.round(kr * k * brightScale),
              Math.round(kg * k * brightScale),
              Math.round(kb * k * brightScale),
            ] as const;
          }),
        );
      } else if (softMode === "meteor") {
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            const diag = c + r * 1.4;
            const phase = (((diag - elapsedSec * 9.5) % 9.0) + 9.0) % 9.0;
            const head = Math.max(0, 1 - phase / 1.1);
            const tail = phase < 4.5 ? Math.pow(1 - phase / 4.5, 1.8) : 0;
            return [
              Math.min(255, Math.round((tail * 90 + head * 165) * brightScale)),
              Math.min(255, Math.round((tail * 170 + head * 85) * brightScale)),
              Math.min(255, Math.round((tail * 255 + head * 255) * brightScale)),
            ] as const;
          }),
        );
      } else if (softMode === "volcano") {
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            const v1 = Math.sin(c * 0.65 + elapsedSec * 1.1 + Math.sin(r * 0.9 - elapsedSec * 0.8));
            const v2 = Math.cos(r * 1.2 - elapsedSec * 1.4 + Math.cos(c * 0.5));
            const heat = Math.pow((v1 * v2 + 1) * 0.5, 1.9);
            return [
              Math.min(255, Math.round((35 + heat * 220) * brightScale)),
              Math.min(255, Math.round(Math.pow(heat, 1.7) * 145 * brightScale)),
              0,
            ] as const;
          }),
        );
      } else if (softMode === "neon_matrix") {
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            const colSpeed = 3.5 + ((c * 37) % 5) * 0.7;
            const colOffset = (c * 73) % 11;
            const stream = (((r - (elapsedSec * colSpeed + colOffset)) % 7.5) + 7.5) % 7.5;
            const head = Math.max(0, 1 - stream / 1.1);
            const tail = stream < 4.2 ? Math.pow(1 - stream / 4.2, 1.6) : 0;
            return [
              Math.min(255, Math.round(head * 130 * brightScale)),
              Math.min(255, Math.round(tail * 255 * brightScale)),
              Math.min(255, Math.round((tail * (c % 2 === 0 ? 160 : 40) + head * 180) * brightScale)),
            ] as const;
          }),
        );
      } else if (softMode === "ocean") {
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            const swell = (Math.sin(c * 0.45 - elapsedSec * 2.3 + Math.sin(r * 0.55) * 1.1) + 1) * 0.5;
            const crest = Math.pow(Math.max(0, swell - 0.58) / 0.42, 0.85);
            return [
              0,
              Math.min(255, Math.round((8 + crest * 247) * brightScale)),
              Math.min(255, Math.round((140 + swell * 115) * brightScale)),
            ] as const;
          }),
        );
      } else if (softMode === "sunset") {
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            const horizon = r / 5;
            const shimmer = (Math.sin(c * 0.4 + elapsedSec * 1.6) + 1) * 0.5;
            return [
              Math.min(255, Math.round((155 + horizon * 100) * brightScale)),
              Math.min(255, Math.round((Math.pow(horizon, 1.35) * 155 + shimmer * 18) * brightScale)),
              Math.min(255, Math.round(Math.pow(1 - horizon, 1.4) * 255 * brightScale)),
            ] as const;
          }),
        );
      } else if (softMode === "disco") {
        const beat = Math.floor(elapsedSec * 3.2);
        const pulse = 0.06 + 0.94 * Math.pow(1 - ((elapsedSec * 3.2) % 1), 2.0);
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            const hue = (((c * 53 + r * 97 + beat * 137) % 360) + 360) % 360;
            const [dr, dg, db] = hslToRgbTuple(hue);
            return [
              Math.round(dr * pulse * brightScale),
              Math.round(dg * pulse * brightScale),
              Math.round(db * pulse * brightScale),
            ] as const;
          }),
        );
      } else {
        // ripple
        ripplesRef.current = ripplesRef.current.filter((rp) => now - rp.t0 < 1200);
        next = Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 15 }, (_, c) => {
            let rr = 0;
            let gg = 0;
            let bbb = 0;
            for (const rp of ripplesRef.current) {
              const age = ((now - rp.t0) / 1000) * speedMul;
              const radius = age * 14;
              const dist = Math.hypot((r - rp.r) * 1.15, c - rp.c);
              const ring = Math.max(0, 1 - Math.abs(dist - radius) / 1.6) * Math.max(0, 1 - age / 1.1);
              rr = Math.min(255, rr + Math.round(rp.color[0] * brightScale * ring));
              gg = Math.min(255, gg + Math.round(rp.color[1] * brightScale * ring));
              bbb = Math.min(255, bbb + Math.round(rp.color[2] * brightScale * ring));
            }
            return [rr, gg, bbb] as const;
          }),
        );
      }

      try {
        if (!cancelled) {
          const richNext = next.map((row) => row.map(([r, g, b]) => richRgb(r, g, b, curState.colorDepth)));
          if (typeof document === "undefined" || !document.hidden) {
            setGrid(richNext);
          }
          if (!bridgeOwned) {
            await control.streamDareuPerKeyFrame(richNext);
          }
        }
      } catch {
        // ignore transient frame drop
      } finally {
        inFlight = false;
      }
    };

    void pushBridgeEffect().then((ok) => {
      if (cancelled) return;
      bridgeOwned = ok;
      try {
        const blob = new Blob(["setInterval(() => postMessage(0), 33);"], { type: "application/javascript" });
        workerUrl = URL.createObjectURL(blob);
        worker = new Worker(workerUrl);
        worker.onmessage = () => {
          void tick();
        };
      } catch {
        timerId = window.setInterval(() => void tick(), 33);
      }
      void tick();
    });

    return () => {
      cancelled = true;
      worker?.terminate();
      if (workerUrl) URL.revokeObjectURL(workerUrl);
      if (timerId !== undefined) window.clearInterval(timerId);
    };
  }, [softMode]);

  const paintKey = (keyId: number) => {
    const cells = getKeyLedCells(keyId);
    if (!cells.length) return;
    const rgb = fromHexColor(brushHex);
    const activeSource =
      softMode === "custom_timeline"
        ? (timelineFrames[Math.min(activeFrameIdx, Math.max(0, timelineFrames.length - 1))]?.grid ?? makeBlankGrid())
        : customGrid;
    const first = cells[0];
    const cur = first ? activeSource[first[0]]?.[first[1]] : undefined;
    const isSameColor = cur !== undefined && cur[0] === rgb[0] && cur[1] === rgb[1] && cur[2] === rgb[2];
    const targetRgb: readonly [number, number, number] = isSameColor ? [0, 0, 0] : rgb;
    const next = activeSource.map((row) => row.slice());
    for (const [r, c] of cells) {
      if (next[r] && c >= 0 && c < 15) {
        next[r][c] = targetRgb;
      }
    }
    sendGrid(next);
  };

  const applyFill = () => {
    const rgb = fromHexColor(brushHex);
    const next = Array.from({ length: 6 }, () =>
      Array.from({ length: 15 }, () => rgb),
    );
    sendManualGrid(next);
  };

  const buildPresetPayload = () => ({
    version: 1,
    device: "dareu-ek75-pro",
    name: presetName.trim() || "My EK75 Preset",
    mode: softMode,
    color: brushHex,
    brightness: softBrightness,
    speed: softSpeed,
    customGrid,
    timelineFrames,
    timelineFade,
  });

  const importPresetText = (rawText: string, sourceFileName?: string) => {
    try {
      const trimmed = rawText.trim();
      const jsonStr = trimmed.startsWith("EK75RGB1:")
        ? decodeURIComponent(escape(atob(trimmed.slice("EK75RGB1:".length))))
        : trimmed;
      const data = JSON.parse(jsonStr) as Partial<ReturnType<typeof buildPresetPayload>>;
      if (!data || typeof data !== "object") throw new Error("Invalid preset format");
      const validGrid = (g: unknown): g is (readonly [number, number, number])[][] =>
        Array.isArray(g) &&
        g.length === 6 &&
        g.every(
          (row) =>
            Array.isArray(row) &&
            row.length === 15 &&
            row.every(
              (cell) =>
                Array.isArray(cell) &&
                cell.length === 3 &&
                cell.every((v) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 255),
            ),
        );
      const fallbackFromFile = sourceFileName ? sourceFileName.replace(/\.json$/i, "").trim() : "";
      const importedName =
        typeof data.name === "string" && data.name.trim()
          ? data.name.trim()
          : fallbackFromFile || "Custom Preset";
      setPresetName(importedName);
      if (typeof data.color === "string" && /^#[0-9a-fA-F]{6}$/.test(data.color)) {
        setBrushHex(data.color);
      }
      if (typeof data.brightness === "number") {
        setSoftBrightness(Math.max(10, Math.min(100, Math.round(data.brightness))));
      }
      if (typeof data.speed === "number") {
        setSoftSpeed(Math.max(1, Math.min(3, Math.round(data.speed))));
      }
      if (typeof data.timelineFade === "boolean") {
        setTimelineFade(data.timelineFade);
      }
      if (validGrid(data.customGrid)) {
        setCustomGrid(data.customGrid);
        setGrid(data.customGrid);
      }
      let cleanedFrames: CustomTimelineFrame[] | undefined;
      if (Array.isArray(data.timelineFrames) && data.timelineFrames.length > 0) {
        const cleaned = data.timelineFrames
          .filter((f) => f && validGrid(f.grid))
          .map((f) => ({
            durationMs: Math.max(30, Math.min(10000, Number(f.durationMs) || 300)),
            grid: f.grid,
          }));
        if (cleaned.length > 0) {
          cleanedFrames = cleaned;
          setTimelineFrames(cleaned);
          setActiveFrameIdx(0);
        }
      }
      const nextMode = typeof data.mode === "string" ? (data.mode as SoftEffectMode) : "manual";
      const nextColor = typeof data.color === "string" && /^#[0-9a-fA-F]{6}$/.test(data.color) ? data.color : brushHex;
      const nextBri = typeof data.brightness === "number" ? Math.max(10, Math.min(100, Math.round(data.brightness))) : softBrightness;
      const nextSpd = typeof data.speed === "number" ? Math.max(1, Math.min(3, Math.round(data.speed))) : softSpeed;
      const nextFade = typeof data.timelineFade === "boolean" ? data.timelineFade : timelineFade;
      const nextCustomGrid = validGrid(data.customGrid) ? data.customGrid : customGrid;
      const nextFrames = cleanedFrames ?? timelineFrames;

      const newId = `preset-${Date.now()}`;
      const newPreset: SavedDareuPreset = {
        id: newId,
        name: importedName,
        mode: nextMode,
        color: nextColor,
        brightness: nextBri,
        speed: nextSpd,
        customGrid: nextCustomGrid,
        timelineFrames: nextFrames,
        timelineFade: nextFade,
      };
      setSavedPresets((prev) => [...prev.filter((p) => p.name !== importedName), newPreset]);
      setActivePresetId(newId);

      setSoftMode(nextMode);
      if (nextMode === "manual" && validGrid(data.customGrid)) {
        void control.streamDareuPerKeyFrame(data.customGrid);
      } else if (nextMode !== "manual" && nextMode !== "ripple") {
        void applyToBridge(
          nextMode,
          validGrid(data.customGrid) ? data.customGrid : undefined,
          cleanedFrames,
          typeof data.timelineFade === "boolean" ? data.timelineFade : undefined,
        );
      }
      setShareCodeInput("");
      setShareStatus(`Imported & added "${importedName}" button!`);
    } catch {
      setShareStatus("Invalid preset file or share code.");
    }
  };

  const exportPresetFile = () => {
    const payload = buildPresetPayload();
    const slug = payload.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "dareu-ek75pro-led-preset";
    const fileName = `${slug}.json`;
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    setShareStatus(`Exported ${fileName}`);
  };

  const copyShareCode = async () => {
    try {
      const json = JSON.stringify(buildPresetPayload());
      const code = `EK75RGB1:${btoa(unescape(encodeURIComponent(json)))}`;
      await navigator.clipboard.writeText(code);
      setShareStatus("Copied share code!");
    } catch {
      setShareStatus("Could not copy to clipboard.");
    }
  };

  const saveCurrentPresetButton = () => {
    const name = presetName.trim() || "My EK75 Preset";
    const newId = `preset-${Date.now()}`;
    const entry: SavedDareuPreset = {
      id: newId,
      name,
      mode: softMode,
      color: brushHex,
      brightness: softBrightness,
      speed: softSpeed,
      customGrid: customGrid.map((r) => r.slice()),
      timelineFrames: timelineFrames.map((f) => ({ durationMs: f.durationMs, grid: f.grid.map((r) => r.slice()) })),
      timelineFade,
    };
    setSavedPresets((prev) => [...prev.filter((p) => p.name !== name), entry]);
    setActivePresetId(newId);
    setShareStatus(`Saved "${name}" button!`);
  };

  const activateSavedPreset = (preset: SavedDareuPreset) => {
    setActivePresetId(preset.id);
    setPresetName(preset.name);
    setBrushHex(preset.color);
    setSoftBrightness(preset.brightness);
    setSoftSpeed(preset.speed);
    setCustomGrid(preset.customGrid);
    setGrid(preset.customGrid);
    setTimelineFrames(preset.timelineFrames);
    setTimelineFade(preset.timelineFade);
    setActiveFrameIdx(0);
    setSoftMode(preset.mode);
    if (preset.mode === "manual") {
      void applyToBridge("manual").then(() => {
        void control.streamDareuPerKeyFrame(preset.customGrid);
      });
    } else if (preset.mode !== "ripple") {
      void applyToBridge(preset.mode, preset.customGrid, preset.timelineFrames, preset.timelineFade);
    }
    setShareStatus(`Loaded "${preset.name}"!`);
  };

  const clearImportedPreset = () => {
    const blank = makeBlankGrid();
    setShareCodeInput("");
    setPresetName("My EK75 Preset");
    setSoftMode("manual");
    setTimelineFade(false);
    setTimelineFrames([
      { durationMs: 350, grid: makeBlankGrid() },
      { durationMs: 350, grid: makeBlankGrid() },
    ]);
    setActiveFrameIdx(0);
    setCustomGrid(blank);
    setGrid(blank);
    void applyToBridge("manual").then(() => {
      void control.streamDareuPerKeyFrame(blank);
    });
    setShareStatus("Cleared preset & turned off LEDs.");
  };

  const applyOff = () => {
    const next = Array.from({ length: 6 }, () =>
      Array.from({ length: 15 }, (): readonly [number, number, number] => [0, 0, 0]),
    );
    sendManualGrid(next);
  };

  return (
    <article className="setting-card">
      <div className="setting-heading dareu-toolbar" style={{ width: "100%", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <div>
          <h2>{t(locale, "kb.dareu.perKeyRgbTitle")}</h2>
          <small className="setting-note">
            {t(locale, "kb.dareu.perKeyRgbDesc")}
          </small>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px", width: "100%" }}>
          <div style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
            <button type="button" className="om-btn" disabled={busy} onClick={() => { setSoftMode("manual"); applyFill(); }}>
              {t(locale, "kb.dareu.presetFill")}
            </button>
            <button type="button" className="om-btn" disabled={busy} onClick={() => { setSoftMode("manual"); applyOff(); }}>
              {t(locale, "kb.dareu.presetOff")}
            </button>
            {softMode !== "manual" ? (
              <button
                type="button"
                className="om-btn"
                onClick={() => {
                  bridgeSyncEpochRef.current += 1;
                  setSoftMode("manual");
                  setAppliedLiveSig(null);
                  const blank = makeBlankGrid();
                  sendManualGrid(blank, false);
                  void applyToBridge("manual").then(() => {
                    void control.applyKeyboardCommand({ kind: "dareuRestorePerKeyLighting" });
                  });
                }}
              >
                {t(locale, "kb.dareu.stopEffect")}
              </button>
            ) : null}
          </div>
          <div style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: "8px", marginLeft: "auto" }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
              {VIVID_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  title={hex}
                  aria-label={`Color ${hex}`}
                  onClick={() => setBrushHex(hex)}
                  style={{
                    width: "18px",
                    height: "18px",
                    borderRadius: "999px",
                    padding: 0,
                    background: hex,
                    border: brushHex.toLowerCase() === hex ? "2px solid #fff" : "1px solid rgba(255,255,255,0.28)",
                    boxShadow: brushHex.toLowerCase() === hex ? `0 0 8px ${hex}` : "none",
                    cursor: "pointer",
                  }}
                />
              ))}
            </div>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                cursor: "pointer",
              }}
              title={`Pick brush color (${brushHex})`}
            >
              <span>{t(locale, "kb.dareu.color")}</span>
              <span
                style={{
                  width: "28px",
                  height: "28px",
                  borderRadius: "999px",
                  background: brushHex,
                  border: "2px solid rgba(255, 255, 255, 0.35)",
                  boxShadow: `0 0 10px ${brushHex}66`,
                  display: "inline-block",
                  position: "relative",
                  overflow: "hidden",
                }}
              >
                <input
                  type="color"
                  value={brushHex}
                  onChange={(e) => setBrushHex(e.currentTarget.value)}
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    opacity: 0,
                    cursor: "pointer",
                  }}
                />
              </span>
            </label>
          </div>
        </div>
      </div>

      <div className="dareu-control-row" style={{ marginTop: "14px" }}>
        <div className="dareu-control-head">
          <span>{t(locale, "kb.dareu.liveEffectsTitle")}</span>
          <span className="dareu-control-val">
            {softMode === "manual"
              ? t(locale, "kb.dareu.statusManual")
              : softMode === "ripple"
                ? t(locale, "kb.dareu.statusBrowserFocus")
                : bridgeOnline
                  ? bridgeActiveMode === softMode
                    ? t(locale, "kb.dareu.statusBridgeActive")
                    : t(locale, "kb.dareu.statusBridgeSyncing")
                  : t(locale, "kb.dareu.statusBridgeOffline")}
          </span>
        </div>
        <div
          role="note"
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: "8px",
            marginBottom: "10px",
            padding: "8px 12px",
            borderRadius: "8px",
            border: "1px solid var(--warn)",
            background: "var(--surface-2)",
            color: "var(--warn)",
            fontSize: "12px",
            lineHeight: 1.45,
          }}
        >
          <span aria-hidden="true">⚠</span>
          <span>
            {bridgeOnline === false
              ? t(locale, "kb.dareu.noteBridgeOffline")
              : softMode === "ripple"
                ? t(locale, "kb.dareu.noteRippleFocus")
                : t(locale, "kb.dareu.noteBridgeRequired")}
          </span>
        </div>
        <div className="dareu-effect-grid" role="group" aria-label="Live Per-Key Effects">
          {(
            [
              ["manual", t(locale, "kb.dareu.fxManual")],
              ["custom_timeline", t(locale, "kb.dareu.fxCustomStudio")],
              ["custom_sparkle", t(locale, "kb.dareu.fxCustomSparkle")],
              ["aurora", t(locale, "kb.dareu.fxAurora")],
              ["fire", t(locale, "kb.dareu.fxCampfire")],
              ["cyberpunk", t(locale, "kb.dareu.fxCyberpunk")],
              ["plasma", t(locale, "kb.dareu.fxPlasma")],
              ["heartbeat", t(locale, "kb.dareu.fxHeartbeat")],
              ["breathing", t(locale, "kb.dareu.fxBreathing")],
              ["wave", t(locale, "kb.dareu.fxRainbowWave")],
              ["scanner", t(locale, "kb.dareu.fxScanner")],
              ["rain", t(locale, "kb.dareu.fxMatrixRain")],
              ["ocean", t(locale, "kb.dareu.fxOceanWave")],
              ["sunset", t(locale, "kb.dareu.fxSunsetGlow")],
              ["disco", t(locale, "kb.dareu.fxDiscoParty")],
              ["meteor", t(locale, "kb.dareu.fxMeteorShower")],
              ["volcano", t(locale, "kb.dareu.fxLavaFlow")],
              ["neon_matrix", t(locale, "kb.dareu.fxNeonMatrix")],
              ["ripple", t(locale, "kb.dareu.fxRipple")],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className={`dareu-effect-chip${softMode === mode ? " is-active" : ""}`}
              onClick={() => {
                bridgeSyncEpochRef.current += 1;
                setSoftMode(mode);
                if (mode === "manual") {
                  const scaled = scaleGrid(customGrid, softBrightness);
                  setGrid(scaled);
                  void applyToBridge("manual").then(() => {
                    void control.streamDareuPerKeyFrame(scaled);
                  });
                } else if (mode === "custom_timeline") {
                  const safeIdx = Math.min(activeFrameIdx, Math.max(0, timelineFrames.length - 1));
                  const frameGrid = timelineFrames[safeIdx]?.grid ?? makeBlankGrid();
                  setGrid(frameGrid);
                  void applyToBridge("manual").then(() => {
                    void control.streamDareuPerKeyFrame(frameGrid);
                  });
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {savedPresets.length > 0 ? (
          <div style={{ marginTop: "10px" }}>
            <small className="setting-note" style={{ display: "block", marginBottom: "6px" }}>
              {t(locale, "kb.dareu.savedPresets")}
            </small>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
              {savedPresets.map((preset) => (
                <div key={preset.id} style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                  <button
                    type="button"
                    className={`dareu-effect-chip${activePresetId === preset.id ? " is-active" : ""}`}
                    style={{ width: "auto", padding: "6px 12px" }}
                    onClick={() => activateSavedPreset(preset)}
                  >
                    {preset.name}
                  </button>
                  <button
                    type="button"
                    className="om-btn"
                    title={`Remove ${preset.name}`}
                    style={{ padding: "4px 8px", minWidth: "auto" }}
                    onClick={() => {
                      setSavedPresets((prev) => prev.filter((p) => p.id !== preset.id));
                      if (activePresetId === preset.id) setActivePresetId(null);
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div
        className="dareu-inline-controls"
        style={{
          marginTop: "14px",
          display: "grid",
          gridTemplateColumns: softMode !== "manual" ? "minmax(0, 1fr) auto" : "minmax(0, 1fr)",
          gap: "20px",
          alignItems: "end",
          width: "100%",
        }}
      >
        <div className="dareu-control-row" style={{ width: "100%" }}>
          <div className="dareu-control-head">
            <span>{t(locale, "kb.dareu.brightness")}</span>
            <span className="dareu-control-val">{softBrightness}%</span>
          </div>
          <input
            type="range"
            className="dareu-range"
            style={{ "--fill": `${((softBrightness - 10) / 90) * 100}%`, width: "100%" } as CSSProperties}
            min={10}
            max={100}
            step={5}
            value={softBrightness}
            onChange={(e) => setSoftBrightness(Number(e.currentTarget.value))}
          />
        </div>

        <div className="dareu-control-row" style={{ width: "100%" }}>
          <div className="dareu-control-head">
            <span>{t(locale, "kb.dareu.colorDepth")}</span>
            <span className="dareu-control-val">{colorDepth}%</span>
          </div>
          <input
            type="range"
            className="dareu-range"
            style={{ "--fill": `${colorDepth}%`, width: "100%" } as CSSProperties}
            min={0}
            max={100}
            step={5}
            value={colorDepth}
            onChange={(e) => {
              const nextDepth = Number(e.currentTarget.value);
              setColorDepth(nextDepth);
              if (softMode === "manual") {
                const scaled = scaleGrid(customGrid, softBrightness, nextDepth);
                setGrid(scaled);
                void control.streamDareuPerKeyFrame(scaled);
              }
            }}
          />
        </div>

      {softMode !== "manual" ? (
          <div className="dareu-control-row">
            <span className="dareu-control-head">{t(locale, "kb.dareu.speed")}</span>
            <div className="dareu-segmented" role="group" aria-label="Live effect speed">
              {[
                { val: 1, label: t(locale, "kb.dareu.speedSlow") },
                { val: 2, label: t(locale, "kb.dareu.speedNormal") },
                { val: 3, label: t(locale, "kb.dareu.speedFast") },
              ].map((s) => (
                <button
                  key={s.val}
                  type="button"
                  className={`dareu-seg-btn${softSpeed === s.val ? " is-active" : ""}`}
                  onClick={() => setSoftSpeed(s.val)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {softMode === "custom_timeline" ? (
        <div
          style={{
            marginTop: "12px",
            padding: "10px 12px",
            borderRadius: "10px",
            border: "1px solid var(--border-1, rgba(255,255,255,0.12))",
            background: "var(--surface-2, rgba(255,255,255,0.03))",
            display: "grid",
            gap: "8px",
            width: "100%",
            minWidth: 0,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "12px", fontWeight: 600 }}>{t(locale, "kb.dareu.customStudioTitle")}</span>
              <span className="dareu-control-val" style={{ fontSize: "11px" }}>
                {timelineFrames.length} {timelineFrames.length === 1 ? "frame" : "frames"} · {timelineFrames.reduce((s, f) => s + f.durationMs, 0)} {t(locale, "kb.dareu.msLoop")}
              </span>
            </div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
              <button
                type="button"
                className="om-btn"
                style={{ padding: "4px 10px", fontSize: "12px" }}
                onClick={() => {
                  const blank = makeBlankGrid();
                  setTimelineFrames((prev) =>
                    prev.map((f, i) => (i === activeFrameIdx ? { ...f, grid: blank } : f)),
                  );
                  setGrid(blank);
                  void control.streamDareuPerKeyFrame(blank);
                }}
              >
                {t(locale, "kb.dareu.clearFrame")}
              </button>
              <button
                type="button"
                className="om-btn"
                style={{ padding: "4px 10px", fontSize: "12px" }}
                onClick={() => {
                  const cur = timelineFrames[activeFrameIdx];
                  const nextGrid = cur ? cur.grid.map((r) => r.slice()) : makeBlankGrid();
                  const nextFrames = [
                    ...timelineFrames,
                    {
                      durationMs: cur?.durationMs ?? 350,
                      grid: nextGrid,
                    },
                  ];
                  setTimelineFrames(nextFrames);
                  setActiveFrameIdx(nextFrames.length - 1);
                  setGrid(nextGrid);
                  void control.streamDareuPerKeyFrame(nextGrid);
                }}
              >
                {t(locale, "kb.dareu.addFrame")}
              </button>
              {timelineFrames.length > 1 ? (
                <button
                  type="button"
                  className="om-btn"
                  style={{ padding: "4px 10px", fontSize: "12px" }}
                  onClick={() => {
                    const nextFrames = timelineFrames.filter((_, i) => i !== activeFrameIdx);
                    const nextIdx = Math.max(0, activeFrameIdx - 1);
                    setTimelineFrames(nextFrames);
                    setActiveFrameIdx(nextIdx);
                    const targetGrid = nextFrames[nextIdx]?.grid ?? makeBlankGrid();
                    setGrid(targetGrid);
                    void control.streamDareuPerKeyFrame(targetGrid);
                  }}
                >
                  {t(locale, "kb.dareu.deleteFrame")}
                </button>
              ) : null}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "nowrap",
              gap: "6px",
              overflowX: "auto",
              paddingBottom: "4px",
              scrollbarWidth: "thin",
              minWidth: 0,
            }}
          >
            {timelineFrames.map((frame, i) => (
              <button
                key={i}
                type="button"
                className={`dareu-effect-chip${activeFrameIdx === i ? " is-active" : ""}`}
                style={{
                  width: "auto",
                  flexShrink: 0,
                  whiteSpace: "nowrap",
                  padding: "4px 10px",
                  fontSize: "12px",
                }}
                onClick={() => {
                  setActiveFrameIdx(i);
                  setGrid(frame.grid);
                  void control.streamDareuPerKeyFrame(frame.grid);
                }}
              >
                #{i + 1} · {frame.durationMs}ms
              </button>
            ))}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "10px", alignItems: "center", fontSize: "12px" }}>
            <label className="dareu-field" style={{ display: "inline-flex", alignItems: "center", gap: "8px", margin: 0 }}>
              <span>{t(locale, "kb.dareu.framePrefix")}{activeFrameIdx + 1} {t(locale, "kb.dareu.durationMs")}</span>
              <input
                type="number"
                min={30}
                max={10000}
                step={25}
                value={timelineFrames[activeFrameIdx]?.durationMs ?? 350}
                onChange={(e) => {
                  const val = Math.max(30, Math.min(10000, Number(e.currentTarget.value) || 350));
                  setTimelineFrames((prev) =>
                    prev.map((f, i) => (i === activeFrameIdx ? { ...f, durationMs: val } : f)),
                  );
                }}
                style={{ width: "76px", padding: "3px 8px", fontSize: "12px" }}
              />
            </label>
            <label className="dareu-check-row" style={{ display: "inline-flex", alignItems: "center", gap: "6px", margin: 0, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={timelineFade}
                onChange={(e) => setTimelineFade(e.currentTarget.checked)}
              />
              <span>{t(locale, "kb.dareu.smoothCrossfade")}</span>
            </label>
          </div>
        </div>
      ) : null}

      <FloatingApplyBar
        visible={liveDirty}
        label={`${t(locale, "kb.dareu.liveEffectsTitle")} · ${t(locale, SOFT_MODE_I18N_KEY[softMode])}`}
        applyLabel={t(locale, "kb.dareu.applyLiveEffect")}
        busy={busy}
        onApply={() => {
          setAppliedLiveSig(currentLiveSig);
          const modeLabel = t(locale, SOFT_MODE_I18N_KEY[softMode]);
          void applyToBridge(softMode).then((ok) => {
            setShareStatus(
              ok
                ? `Applied ${modeLabel} (${softBrightness}%, speed ${softSpeed}) to Bridge!`
                : "Bridge is offline — running in browser only.",
            );
          });
        }}
        onDiscard={() => {
          setSoftMode("manual");
          setAppliedLiveSig(null);
          applyOff();
        }}
      />

      {softMode === "manual" ? (
        <small className="setting-note" style={{ display: "block", marginTop: "12px", textAlign: "center" }}>
          {t(locale, "kb.dareu.paintHint")}
        </small>
      ) : null}

      <div
        className="dareu-keymap-board"
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: `${DAREU_EK75_CANVAS_WIDTH} / ${DAREU_EK75_CANVAS_HEIGHT}`,
          marginTop: "16px",
        }}
      >
        {DAREU_EK75_KEYS.filter((k) => !KNOB_IDS.has(k.id)).map((key) => {
          const cells = getKeyLedCells(key.id);
          const first = cells[0];
          const [r, g, b] = first ? grid[first[0]][first[1]] : [0, 0, 0];
          const isLit = r > 0 || g > 0 || b > 0;
          const lum = r * 0.299 + g * 0.587 + b * 0.114;
          const displayLabel = formatKeyLabel(key, winMacMode === 1);
          return (
            <button
              key={key.id}
              type="button"
              disabled={!cells.length}
              onClick={() => paintKey(key.id)}
              title={`${displayLabel} (ID ${key.id}${first ? ` -> R${first[0]}C${first[1]}` : ""})`}
              style={{
                position: "absolute",
                left: `${(key.x / DAREU_EK75_CANVAS_WIDTH) * 100}%`,
                top: `${(key.y / DAREU_EK75_CANVAS_HEIGHT) * 100}%`,
                width: `${((key.w - 3) / DAREU_EK75_CANVAS_WIDTH) * 100}%`,
                height: `${((key.h - 3) / DAREU_EK75_CANVAS_HEIGHT) * 100}%`,
                backgroundColor: isLit ? `rgb(${r}, ${g}, ${b})` : "var(--surface-2, #1e222a)",
                color: isLit ? (lum > 140 ? "#111" : "#fff") : "var(--text-2, #c8d0dc)",
                border: "1px solid var(--border-1, rgba(255,255,255,0.14))",
                borderRadius: "6px",
                fontSize: "10px",
                fontWeight: 600,
                cursor: cells.length ? "pointer" : "not-allowed",
                boxShadow: isLit ? `0 0 8px rgba(${r}, ${g}, ${b}, 0.55)` : "none",
              }}
            >
              {displayLabel}
            </button>
          );
        })}
      </div>

      <div
        style={{
          marginTop: "14px",
          paddingTop: "12px",
          borderTop: "1px solid var(--border-1, rgba(255,255,255,0.12))",
          display: "grid",
          gap: "10px",
          width: "100%",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
          <button
            type="button"
            className="om-btn"
            onClick={() => setShowAdvanced((v) => !v)}
          >
            {showAdvanced ? `▾ ${t(locale, "kb.dareu.advancedTools")}` : `▸ ${t(locale, "kb.dareu.advancedTools")}`}
          </button>
          {shareStatus ? <small className="setting-note">{shareStatus}</small> : null}
        </div>
        {showAdvanced ? (
          <>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", width: "100%" }}>
              <input
                type="text"
                placeholder="Preset name"
                aria-label="Custom LED preset name"
                value={presetName}
                onChange={(e) => setPresetName(e.currentTarget.value)}
                style={{ flex: "1 1 180px", minWidth: "150px" }}
              />
              <button type="button" className="om-btn" onClick={saveCurrentPresetButton}>
                {t(locale, "kb.dareu.savePreset")}
              </button>
              <button type="button" className="om-btn" onClick={exportPresetFile}>
                {t(locale, "kb.dareu.exportJson")}
              </button>
              <button type="button" className="om-btn" onClick={() => void copyShareCode()}>
                {t(locale, "kb.dareu.copyShareCode")}
              </button>
              <button type="button" className="om-btn" onClick={() => importFileRef.current?.click()}>
                {t(locale, "kb.dareu.importJson")}
              </button>
              <input
                ref={importFileRef}
                type="file"
                accept=".json,application/json"
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  if (!file) return;
                  void file.text().then((text) => importPresetText(text, file.name));
                  e.currentTarget.value = "";
                }}
              />
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", width: "100%" }}>
              <input
                type="text"
                placeholder="Paste EK75RGB1:... code or JSON"
                value={shareCodeInput}
                onChange={(e) => setShareCodeInput(e.currentTarget.value)}
                style={{ flex: "1 1 240px", minWidth: "200px" }}
              />
              <button
                type="button"
                className="om-btn"
                disabled={!shareCodeInput.trim()}
                onClick={() => importPresetText(shareCodeInput)}
              >
                {t(locale, "kb.dareu.loadCode")}
              </button>
              <button
                type="button"
                className="om-btn"
                onClick={clearImportedPreset}
              >
                {t(locale, "kb.dareu.clearPreset")}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </article>
  );
}

function KeymapEditor({
  keymapLayer0,
  keymapLayer1,
  macros,
  winMacMode,
  busy,
  locale,
  bridgeTextMacros,
  bridgeTextOnline,
  onSyncBridgeTextMacros,
}: {
  keymapLayer0: Record<number, DareuKeyBinding>;
  keymapLayer1: Record<number, DareuKeyBinding>;
  macros: readonly DareuMacroInfo[];
  winMacMode: 0 | 1 | null;
  busy: boolean;
  locale: ControlSnapshot["preferences"]["locale"];
  bridgeTextMacros: readonly BridgeTextMacroEntry[];
  bridgeTextOnline: boolean | null;
  onSyncBridgeTextMacros: (next: BridgeTextMacroEntry[]) => Promise<void>;
}): ReactNode {
  const [layer, setLayer] = useState<0 | 1>(0);
  const [selectedKeyId, setSelectedKeyId] = useState<number>(DAREU_EK75_KEYS[0]?.id ?? 1);
  const [pickerTab, setPickerTab] = useState<"common" | "keyboard" | "media" | "mouse" | "macro" | "extension">("common");
  const [modMask, setModMask] = useState<number>(0);
  const [macroRepeatMode, setMacroRepeatMode] = useState<DareuMacroMode>(0);
  const [macroRepeatCount, setMacroRepeatCount] = useState<number>(1);
  const [keySearch, setKeySearch] = useState<string>("");
  const [previewOs, setPreviewOs] = useState<"auto" | "win" | "mac">("auto");
  const [pendingMacroChoice, setPendingMacroChoice] = useState<
    | { kind: "none" }
    | { kind: "hw"; macroId: number; mode: 0 | 1 | 2; count: number }
    | { kind: "paste"; snippetId: string }
    | null
  >(null);

  useEffect(() => {
    setPendingMacroChoice(null);
  }, [selectedKeyId, layer]);
  const prevWinMacRef = useRef<0 | 1 | null>(winMacMode);
  useEffect(() => {
    if (prevWinMacRef.current !== winMacMode) {
      prevWinMacRef.current = winMacMode;
      setPreviewOs("auto");
    }
  }, [winMacMode]);
  const isMac = previewOs === "auto" ? winMacMode === 1 : previewOs === "mac";
  const filteredUsages = useMemo(() => {
    const q = keySearch.trim().toLowerCase();
    if (!q) return KEY_PICKER_USAGES;
    return KEY_PICKER_USAGES.filter((u) => (DAREU_HID_USAGE_LABELS[u] ?? "").toLowerCase().includes(q));
  }, [keySearch]);

  const toggleMod = (bit: number): void => {
    setModMask((prev) => prev ^ bit);
  };

  const activeMap = layer === 0 ? keymapLayer0 : keymapLayer1;
  const loadedCount = Object.keys(activeMap).length;
  const selectedKey: DareuLayoutKey | undefined = DAREU_EK75_KEYS.find((k) => k.id === selectedKeyId);

  const getDefaultForKey = (k: DareuLayoutKey): { functionId: number; data: readonly [number, number, number, number, number] } =>
    layer === 0
      ? { functionId: k.defaultFnId, data: k.defaultData }
      : { functionId: k.defaultFnLayerId, data: k.defaultFnLayerData };

  const currentBinding = selectedKey ? activeMap[selectedKey.id] : undefined;
  const effectiveBinding = selectedKey ? (currentBinding ?? getDefaultForKey(selectedKey)) : null;
  const savedMacroMode = currentBinding ? dareuMacroMode(currentBinding.functionId) : null;
  const savedMacroCount = currentBinding && savedMacroMode !== null ? (savedMacroMode === 0 ? dareuMacroCount(currentBinding.data) : 1) : null;
  useEffect(() => {
    if (savedMacroMode === null || savedMacroCount === null) {
      setMacroRepeatMode(0);
      setMacroRepeatCount(1);
      return;
    }
    setMacroRepeatMode(savedMacroMode);
    setMacroRepeatCount(savedMacroCount);
  }, [selectedKeyId, layer, savedMacroMode, savedMacroCount]);

  const assignKey = (
    functionId: number,
    data: readonly [number, number, number, number, number],
    preserveBridgePaste = false,
  ): void => {
    if (!selectedKey) return;
    setPendingMacroChoice(null);
    if (!preserveBridgePaste && layer === 0) {
      const keyVk = hidUsageToWinVk(selectedKey.defaultData[1] ?? 0);
      if (keyVk && bridgeTextMacros.some((s) => s.vk === keyVk)) {
        void onSyncBridgeTextMacros(bridgeTextMacros.map((s) => (s.vk === keyVk ? { ...s, vk: 0 } : s)));
      }
    }
    void control.applyKeyboardCommand({
      kind: "dareuSetKey",
      keyId: selectedKey.id,
      layer,
      functionId,
      data,
    });
  };

  const applyKnobPreset = async (mode: "volume" | "media" | "brightness"): Promise<void> => {
    if (layer === 1) return;
    const presets: Record<
      "volume" | "media" | "brightness",
      readonly [
        [number, readonly [number, number, number, number, number]],
        [number, readonly [number, number, number, number, number]],
        [number, readonly [number, number, number, number, number]],
      ]
    > = {
      volume: [
        [8, [0, 0xea, 0, 0, 0]], // Vol -
        [8, [0, 0xe2, 0, 0, 0]], // Mute
        [8, [0, 0xe9, 0, 0, 0]], // Vol +
      ],
      media: [
        [8, [0, 0xb6, 0, 0, 0]], // Prev
        [8, [0, 0xcd, 0, 0, 0]], // Play/Pause
        [8, [0, 0xb5, 0, 0, 0]], // Next
      ],
      brightness: [
        [8, [0, 0x70, 0, 0, 0]], // Screen Brightness -
        DAREU_LED_EFFECT_ACTION,
        [8, [0, 0x6f, 0, 0, 0]], // Screen Brightness +
      ],
    };
    const [left, center, right] = presets[mode];
    if (!(await control.runKeyboardCommand({ kind: "dareuSetKey", keyId: 172, layer, functionId: left[0], data: left[1] }))) return;
    if (!(await control.runKeyboardCommand({ kind: "dareuSetKey", keyId: 170, layer, functionId: center[0], data: center[1] }))) return;
    await control.runKeyboardCommand({ kind: "dareuSetKey", keyId: 171, layer, functionId: right[0], data: right[1] });
  };

  return (
    <div className="dareu-stack">
      <article className="setting-card">
        <div className="setting-heading dareu-toolbar">
          <div>
            <h2>{t(locale, "kb.dareu.ek75ProKeymap")}</h2>
            <small className="setting-note">
              {loadedCount > 0
                ? `Loaded ${loadedCount}/${DAREU_EK75_KEYS.length} keys from keyboard (${layer === 0 ? "Standard" : "Fn Mode"}).`
                : `Showing factory defaults. Click "Read from keyboard" to load live bindings (~9s over 2.4G).`}
            </small>
          </div>
          <div className="dareu-inline-controls">
            <div className="dareu-segmented" role="group" aria-label="OS keycap legends">
              <button
                type="button"
                className={`dareu-seg-btn${!isMac ? " is-active" : ""}`}
                onClick={() => setPreviewOs("win")}
              >
                {t(locale, "kb.dareu.win")}</button>
              <button
                type="button"
                className={`dareu-seg-btn${isMac ? " is-active" : ""}`}
                onClick={() => setPreviewOs("mac")}
              >
                {t(locale, "kb.dareu.mac")}</button>
            </div>
            <div className="dareu-segmented" role="group" aria-label="Keymap layer">
              <button
                type="button"
                className={`dareu-seg-btn${layer === 0 ? " is-active" : ""}`}
                disabled={busy}
                onClick={() => setLayer(0)}
              >
                {t(locale, "kb.dareu.standard")}</button>
              <button
                type="button"
                className={`dareu-seg-btn${layer === 1 ? " is-active" : ""}`}
                disabled={busy}
                onClick={() => setLayer(1)}
              >
                {t(locale, "kb.dareu.fnMode")}</button>
            </div>
            <button
              type="button"
              className="om-btn"
              disabled={busy}
              onClick={async () => {
                await control.applyKeyboardCommand({ kind: "refresh" });
                setPreviewOs("auto");
                await control.applyKeyboardCommand({ kind: "dareuReadKeymap", layer });
              }}
            >
              {t(locale, "kb.dareu.readFromKeyboard")}</button>
          </div>
        </div>

        <div className="dareu-board-shell">
          <div className="dareu-board" role="group" aria-label="EK75 PRO keyboard layout">
            {DAREU_EK75_KEYS.filter((k) => !KNOB_IDS.has(k.id)).map((key) => {
              const def = getDefaultForKey(key);
              const live = activeMap[key.id];
              const keyVk = layer === 0 ? hidUsageToWinVk(key.defaultData[1] ?? 0) : null;
              const pasteBinding = keyVk ? bridgeTextMacros.find((s) => s.enabled && s.vk === keyVk) : undefined;
              const isModified = (live ? !sameBinding(live, def) : false) || Boolean(pasteBinding);
              const isFnLocked = layer === 1 && FN_LOCKED_KEY_IDS.has(key.id);
              const isFnBound = layer === 1 && FN_BOUND_KEY_IDS.has(key.id);
              const displayLabel = formatKeyLabel(key, isMac);
              const subText = pasteBinding
                ? `Paste: ${pasteBinding.name}`
                : live
                  ? dareuBindingLabel(live.functionId, live.data)
                  : layer === 1
                    ? dareuBindingLabel(def.functionId, def.data)
                    : "";
              const showSub = subText !== "" && subText !== key.label && subText !== displayLabel;
              return (
                <button
                  key={key.id}
                  type="button"
                  className={`dareu-key${isFnLocked ? " is-fn-locked" : isFnBound ? " is-fn-bound" : ""}${selectedKeyId === key.id ? " is-selected" : ""}${isModified ? " is-modified" : ""}`}
                  style={{
                    left: `${((key.x + 1.5) / DAREU_EK75_CANVAS_WIDTH) * 100}%`,
                    top: `${((key.y + 1.5) / DAREU_EK75_CANVAS_HEIGHT) * 100}%`,
                    width: `${((key.w - 3) / DAREU_EK75_CANVAS_WIDTH) * 100}%`,
                    height: `${((key.h - 3) / DAREU_EK75_CANVAS_HEIGHT) * 100}%`,
                  }}
                  title={`${displayLabel} (ID ${key.id}) -> ${pasteBinding ? `Paste: ${pasteBinding.name}` : dareuBindingLabel((live ?? def).functionId, (live ?? def).data)}`}
                  onClick={() => setSelectedKeyId(key.id)}
                >
                  <span>{displayLabel}</span>
                  {showSub ? <span className="dareu-key-sub">{subText}</span> : null}
                </button>
              );
            })}
            <RotaryKnob
              selectedKeyId={selectedKeyId}
              activeMap={activeMap}
              layer={layer}
              onSelect={setSelectedKeyId}
            />
          </div>
        </div>
        <div className="dareu-toolbar" style={{ marginTop: "8px" }}>
          <div className="dareu-legend">
            {layer === 1 ? (
              <>
                <span>
                  <i className="dareu-legend-dot" style={{ background: "var(--bad)" }} />
                  {t(locale, "kb.dareu.locked")}</span>
                <span>
                  <i className="dareu-legend-dot" style={{ background: "var(--warn)" }} />
                  {t(locale, "kb.dareu.defaultFn")}</span>
              </>
            ) : null}
            <span>
              <i className="dareu-legend-dot" style={{ background: "var(--accent)" }} />
              {t(locale, "kb.dareu.modified")}</span>
          </div>
          <div className="dareu-inline-controls">
            <button type="button" className="dareu-picker-btn" disabled={busy || layer === 1} onClick={() => void applyKnobPreset("volume")}>
              {t(locale, "kb.dareu.volume")}</button>
            <button type="button" className="dareu-picker-btn" disabled={busy || layer === 1} onClick={() => void applyKnobPreset("media")}>
              {t(locale, "kb.dareu.media")}</button>
            <button type="button" className="dareu-picker-btn" disabled={busy || layer === 1} onClick={() => void applyKnobPreset("brightness")}>
              {t(locale, "kb.dareu.brightnessLed")}</button>
            <button
              type="button"
              className="dareu-picker-btn"
              disabled={busy || layer === 1}
              onClick={() => {
                if (layer === 1) return;
                void control.applyKeyboardCommand({ kind: "dareuSetKey", keyId: 170, layer, functionId: 6, data: [0x00, 0x6f, 0, 0, 0] });
              }}
            >
              {t(locale, "kb.dareu.centerMuteMicF20")}</button>
          </div>
        </div>
      </article>

      {selectedKey && effectiveBinding ? (
        <article className="setting-card">
          <div className="setting-heading dareu-toolbar">
            <div>
              <h2>
                {t(locale, "kb.dareu.key")} {formatKeyLabel(selectedKey, isMac)}{" "}
                <span className="dareu-badge">{t(locale, "kb.dareu.id")} {selectedKey.id}</span>
                {layer === 1 && FN_LOCKED_KEY_IDS.has(selectedKey.id) ? (
                  <span className="dareu-badge" style={{ marginLeft: "6px", borderColor: "var(--bad)", color: "var(--bad)" }}>
                    {t(locale, "kb.dareu.lockedInFnMode")}</span>
                ) : null}
                {loadedCount > 0 && !currentBinding ? (
                  <span className="dareu-badge" style={{ marginLeft: "6px", borderColor: "var(--warn)", color: "var(--warn)" }}>
                    {t(locale, "kb.dareu.unread")}</span>
                ) : null}
              </h2>
              <small className="setting-note">
                {t(locale, "kb.dareu.current")}{" "}
                {(() => {
                  const selectedKeyVk = layer === 0 ? hidUsageToWinVk(selectedKey.defaultData[1] ?? 0) : null;
                  const selectedPasteBinding = selectedKeyVk
                    ? bridgeTextMacros.find((s) => s.enabled && s.vk === selectedKeyVk)
                    : undefined;
                  if (selectedPasteBinding) return `Paste: ${selectedPasteBinding.name}`;
                  if (currentBinding) return dareuBindingLabel(currentBinding.functionId, currentBinding.data, macros);
                  if (loadedCount > 0) return t(locale, "kb.dareu.unread");
                  return dareuBindingLabel(effectiveBinding.functionId, effectiveBinding.data, macros);
                })()}{" "}
                {t(locale, "kb.dareu.default")}{" "}
                {dareuBindingLabel(getDefaultForKey(selectedKey).functionId, getDefaultForKey(selectedKey).data, macros)}
                {layer === 1 && selectedKey.id === 1 ? " · Hold Fn + Esc to Factory Reset" : ""}
                {layer === 1 && selectedKey.id === 13 ? ` · ${t(locale, "kb.dareu.holdFnF123s")}` : ""}
              </small>
            </div>
            <button
              type="button"
              className="om-btn"
              disabled={busy || (layer === 1 && FN_LOCKED_KEY_IDS.has(selectedKey.id))}
              onClick={() => {
                const def = getDefaultForKey(selectedKey);
                assignKey(def.functionId, def.data);
              }}
            >
              {t(locale, "kb.dareu.resetToDefault")}</button>
          </div>

          {layer === 1 && FN_LOCKED_KEY_IDS.has(selectedKey.id) ? (
            <div className="dareu-banner-warn">
              {t(locale, "kb.dareu.thisKeyIsHardwareReservedIn")} <strong>{t(locale, "kb.dareu.fnMode")}</strong> {t(locale, "kb.dareu.andCannotBeRemappedSwitchBackT")} <strong>{t(locale, "kb.dareu.standard")}</strong> {t(locale, "kb.dareu.layerToCustomizeIt")}</div>
          ) : (
            <div className="dareu-stack">
            <div className="dareu-segmented" role="group" aria-label="Action category">
              {(
                [
                  { id: "common", label: "Quick" },
                  { id: "keyboard", label: "Keys" },
                  { id: "media", label: "Media" },
                  { id: "mouse", label: "Mouse" },
                  { id: "macro", label: t(locale, "kb.dareu.macro") },
                  { id: "extension", label: "More" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`dareu-seg-btn${pickerTab === tab.id ? " is-active" : ""}`}
                  onClick={() => setPickerTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {pickerTab === "keyboard" ? (
              <div className="dareu-stack dareu-key-picker">
                <div className="dareu-key-picker-bar">
                  <div className="dareu-mod-pills" role="group" aria-label="Modifiers">
                    <span className="dareu-control-head">{t(locale, "kb.dareu.modifiers")}</span>
                    {[
                      { bit: 0x01, label: "Ctrl" },
                      { bit: 0x02, label: "Shift" },
                      { bit: 0x04, label: "Alt" },
                      { bit: 0x08, label: "Win" },
                    ].map((m) => {
                      const active = (modMask & m.bit) !== 0;
                      return (
                        <button
                          key={m.bit}
                          type="button"
                          className={`dareu-mod-chip${active ? " is-active" : ""}`}
                          aria-pressed={active}
                          disabled={busy}
                          onClick={() => toggleMod(m.bit)}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                    {modMask !== 0 ? (
                      <button
                        type="button"
                        className="dareu-mod-clear"
                        onClick={() => setModMask(0)}
                      >
                        {t(locale, "kb.dareu.clear")}
                      </button>
                    ) : null}
                  </div>
                  <input
                    type="search"
                    className="dareu-search-input dareu-search-soft"
                    value={keySearch}
                    placeholder="Filter keys..."
                    onChange={(e) => setKeySearch(e.currentTarget.value)}
                  />
                </div>
                <div className="dareu-key-groups">
                  {(
                    [
                      {
                        id: "letters",
                        label: t(locale, "kb.dareu.letters"),
                        items: filteredUsages.filter((u) => u >= 0x04 && u <= 0x1d),
                      },
                      {
                        id: "numbers",
                        label: t(locale, "kb.dareu.numbersSymbols"),
                        items: filteredUsages.filter((u) => (u >= 0x1e && u <= 0x27) || (u >= 0x2d && u <= 0x38)),
                      },
                      {
                        id: "function",
                        label: t(locale, "kb.dareu.function"),
                        items: filteredUsages.filter((u) => (u >= 0x3a && u <= 0x45) || u === 0x6f),
                      },
                      {
                        id: "nav",
                        label: t(locale, "kb.dareu.navigationEditing"),
                        items: filteredUsages.filter((u) => (u >= 0x28 && u <= 0x2c) || u === 0x39 || (u >= 0x46 && u <= 0x52)),
                      },
                      {
                        id: "mods",
                        label: t(locale, "kb.dareu.modifiers"),
                        items: filteredUsages.filter((u) => u >= 0xe0 && u <= 0xe7),
                      },
                    ] as const
                  )
                    .filter((g) => g.items.length > 0)
                    .map((group) => (
                      <section key={group.id} className="dareu-key-group">
                        <h4 className="dareu-key-group-head">{group.label}</h4>
                        <div className="dareu-keycap-list">
                          {group.items.map((usage) => {
                            const bindingData: readonly [number, number, number, number, number] =
                              usage >= 0xe0 && usage <= 0xe7
                                ? [modMask | (1 << (usage - 0xe0)), 0, 0, 0, 0]
                                : [modMask, usage, 0, 0, 0];
                            const isActive =
                              effectiveBinding.functionId === 6 &&
                              (effectiveBinding.data[0] ?? 0) === bindingData[0] &&
                              (effectiveBinding.data[1] ?? 0) === bindingData[1];
                            return (
                              <button
                                key={usage}
                                type="button"
                                className={`dareu-keycap-chip${isActive ? " is-active" : ""}`}
                                disabled={busy}
                                onClick={() => assignKey(6, bindingData)}
                              >
                                {DAREU_HID_USAGE_LABELS[usage]}
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    ))}
                </div>
              </div>
            ) : null}

            {pickerTab === "common" ? (
              <div className="dareu-key-groups">
                {(
                  [
                    {
                      id: "editing",
                      label: t(locale, "kb.dareu.editing"),
                      items: DAREU_SHORTCUT_PRESETS.filter((s) =>
                        ["Copy", "Cut", "Paste", "Undo", "Redo", "Select All", "Save", "Find"].includes(s.label),
                      ),
                    },
                    {
                      id: "tabs",
                      label: t(locale, "kb.dareu.browserTabs"),
                      items: DAREU_SHORTCUT_PRESETS.filter((s) =>
                        ["New Tab", "Close Tab", "Reopen Tab"].includes(s.label),
                      ),
                    },
                    {
                      id: "windows",
                      label: t(locale, "kb.dareu.windowsApps"),
                      items: DAREU_SHORTCUT_PRESETS.filter(
                        (s) =>
                          ![
                            "Copy", "Cut", "Paste", "Undo", "Redo", "Select All", "Save", "Find",
                            "New Tab", "Close Tab", "Reopen Tab",
                            "Mute Mic (Win)", "Mute Mic (F20)",
                          ].includes(s.label),
                      ),
                    },
                    {
                      id: "mic",
                      label: t(locale, "kb.dareu.microphone"),
                      items: DAREU_SHORTCUT_PRESETS.filter((s) =>
                        ["Mute Mic (Win)", "Mute Mic (F20)"].includes(s.label),
                      ),
                    },
                  ] as const
                ).map((group) => (
                  <section key={group.id} className="dareu-key-group">
                    <h4 className="dareu-key-group-head">{group.label}</h4>
                    <div className="dareu-keycap-list">
                      {group.items.map((item) => {
                        const isActive =
                          effectiveBinding.functionId === 6 &&
                          (effectiveBinding.data[0] ?? 0) === item.data[0] &&
                          (effectiveBinding.data[1] ?? 0) === item.data[1];
                        return (
                          <button
                            key={item.combo}
                            type="button"
                            className={`dareu-keycap-chip${isActive ? " is-active" : ""}`}
                            disabled={busy}
                            title={item.combo}
                            onClick={() => assignKey(6, item.data)}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            ) : null}

            {pickerTab === "media" ? (
              <div className="dareu-key-groups">
                {(
                  [
                    {
                      id: "audio",
                      label: t(locale, "kb.dareu.audioPlayback"),
                      items: DAREU_MEDIA_ACTIONS.filter(
                        (a) =>
                          (a.data[0] === 0 && a.data[1] !== 0x6f && a.data[1] !== 0x70) ||
                          (a.data[0] === 1 && a.data[1] === 0x83),
                      ),
                    },
                    {
                      id: "display",
                      label: t(locale, "kb.dareu.display"),
                      items: DAREU_MEDIA_ACTIONS.filter(
                        (a) => a.data[0] === 0 && (a.data[1] === 0x6f || a.data[1] === 0x70),
                      ),
                    },
                    {
                      id: "browser",
                      label: t(locale, "kb.dareu.browser"),
                      items: DAREU_MEDIA_ACTIONS.filter((a) => a.data[0] === 2),
                    },
                    {
                      id: "apps",
                      label: t(locale, "kb.dareu.systemApps"),
                      items: DAREU_MEDIA_ACTIONS.filter((a) => a.data[0] === 1 && a.data[1] !== 0x83),
                    },
                  ] as const
                ).map((group) => (
                  <section key={group.id} className="dareu-key-group">
                    <h4 className="dareu-key-group-head">{group.label}</h4>
                    <div className="dareu-keycap-list">
                      {group.items.map((item) => {
                        const isActive =
                          effectiveBinding.functionId === 8 &&
                          (effectiveBinding.data[0] ?? 0) === item.data[0] &&
                          (effectiveBinding.data[1] ?? 0) === item.data[1];
                        return (
                          <button
                            key={item.label}
                            type="button"
                            className={`dareu-keycap-chip${isActive ? " is-active" : ""}`}
                            disabled={busy}
                            onClick={() => assignKey(8, item.data)}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            ) : null}

            {pickerTab === "mouse" ? (
              <section className="dareu-key-group">
                <h4 className="dareu-key-group-head">{t(locale, "kb.dareu.mouseButtons")}</h4>
                <div className="dareu-keycap-list">
                  {DAREU_KEY_MOUSE_BUTTONS.map((item) => {
                    const isActive =
                      effectiveBinding.functionId === 1 &&
                      (effectiveBinding.data[0] ?? 0) === item.data[0];
                    return (
                      <button
                        key={item.label}
                        type="button"
                        className={`dareu-keycap-chip${isActive ? " is-active" : ""}`}
                        disabled={busy}
                        onClick={() => assignKey(1, item.data)}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {pickerTab === "macro" ? (
              <section className="dareu-key-group">
                <div className="dareu-toolbar">
                  <h4 className="dareu-key-group-head">{t(locale, "kb.dareu.savedMacros")}</h4>
                  <div className="dareu-inline-controls" style={{ gap: "6px" }}>
                    {dareuMacroMode(effectiveBinding.functionId) !== null ? (
                      <button
                        type="button"
                        className="dareu-picker-btn"
                        disabled={busy}
                        onClick={() => {
                          const def = getDefaultForKey(selectedKey);
                          assignKey(def.functionId, def.data);
                        }}
                      >
                        {t(locale, "kb.dareu.turnOffMacro")}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="dareu-picker-btn"
                      disabled={busy}
                      onClick={() => void control.applyKeyboardCommand({ kind: "dareuReadMacros" })}
                    >
                      {t(locale, "kb.dareu.readFromKeyboard")}
                    </button>
                  </div>
                </div>
                <div className="dareu-inline-controls" style={{ marginBottom: "8px" }}>
                  <label className="dareu-inline-controls" style={{ gap: "6px" }}>
                    <small className="setting-note">{t(locale, "kb.dareu.playbackMode")}</small>
                    <select
                      value={macroRepeatMode}
                      disabled={busy}
                      onChange={(e) => {
                        const nextMode = Number(e.currentTarget.value) as DareuMacroMode;
                        setMacroRepeatMode(nextMode);
                        setPendingMacroChoice((prev) => (prev?.kind === "hw" ? { ...prev, mode: nextMode } : prev));
                      }}
                    >
                      <option value={0}>{t(locale, "kb.dareu.repeatCount")}</option>
                      <option value={1}>{t(locale, "kb.dareu.holdToRepeat")}</option>
                      <option value={2}>{t(locale, "kb.dareu.toggleRepeat")}</option>
                    </select>
                  </label>
                  {macroRepeatMode === 0 ? (
                    <label className="dareu-inline-controls" style={{ gap: "6px" }}>
                      <small className="setting-note">{t(locale, "kb.dareu.times")}</small>
                      <input
                        type="number"
                        min={1}
                        max={255}
                        value={macroRepeatCount}
                        disabled={busy}
                        onChange={(e) => {
                          const nextCount = Math.max(1, Math.min(255, Math.round(Number(e.currentTarget.value) || 1)));
                          setMacroRepeatCount(nextCount);
                          setPendingMacroChoice((prev) => (prev?.kind === "hw" ? { ...prev, count: nextCount } : prev));
                        }}
                        style={{
                          width: "68px",
                          height: "30px",
                          padding: "0 8px",
                          borderRadius: "var(--r-sm)",
                          border: "1px solid var(--line-2)",
                          background: "var(--surface-2)",
                          color: "var(--text-1)",
                          fontFamily: "var(--font-mono)",
                        }}
                      />
                    </label>
                  ) : null}
                </div>
                <div className="dareu-keycap-list" style={{ marginBottom: "8px" }}>
                  {(() => {
                    const keyVk = layer === 0 && selectedKey ? hidUsageToWinVk(selectedKey.defaultData[1] ?? 0) : null;
                    const hasSavedHw = dareuMacroMode(effectiveBinding.functionId) !== null;
                    const hasSavedPaste = Boolean(keyVk && bridgeTextMacros.some((s) => s.enabled && s.vk === keyVk));
                    const isNoneActive = pendingMacroChoice
                      ? pendingMacroChoice.kind === "none"
                      : !hasSavedHw && !hasSavedPaste;
                    return (
                      <button
                        type="button"
                        className={`dareu-keycap-chip${isNoneActive ? " is-active" : ""}`}
                        disabled={busy}
                        onClick={() => setPendingMacroChoice({ kind: "none" })}
                      >
                        {t(locale, "kb.dareu.none")}
                      </button>
                    );
                  })()}
                </div>
                {macros.length ? (
                  <div className="dareu-keycap-list">
                    {macros.map((m) => {
                      const activeMode = dareuMacroMode(effectiveBinding.functionId);
                      const savedActive =
                        activeMode !== null &&
                        (effectiveBinding.data[0] ?? 0) === m.id &&
                        activeMode === macroRepeatMode &&
                        (macroRepeatMode !== 0 || dareuMacroCount(effectiveBinding.data) === macroRepeatCount);
                      const isActive = pendingMacroChoice
                        ? pendingMacroChoice.kind === "hw" && pendingMacroChoice.macroId === m.id
                        : savedActive;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          className={`dareu-keycap-chip${isActive ? " is-active" : ""}`}
                          disabled={busy}
                          onClick={() =>
                            setPendingMacroChoice({
                              kind: "hw",
                              macroId: m.id,
                              mode: macroRepeatMode,
                              count: macroRepeatCount,
                            })
                          }
                        >
                          #{m.id} {m.name}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <small className="setting-note">{t(locale, "kb.dareu.noMacrosLoadedClickRead")}</small>
                )}

                {bridgeTextMacros.length > 0 ? (
                  <div style={{ marginTop: "12px", paddingTop: "10px", borderTop: "1px solid var(--line-1)" }}>
                    <div className="dareu-toolbar" style={{ marginBottom: "8px" }}>
                      <h4 className="dareu-key-group-head">{t(locale, "kb.dareu.unicodePasteSnippets")}</h4>
                    </div>
                    <div className="dareu-keycap-list">
                      {bridgeTextMacros.map((s) => {
                        const keyVk = layer === 0 && selectedKey ? hidUsageToWinVk(selectedKey.defaultData[1] ?? 0) : null;
                        const savedActive = Boolean(keyVk && s.enabled && s.vk === keyVk);
                        const isActive = pendingMacroChoice
                          ? pendingMacroChoice.kind === "paste" && pendingMacroChoice.snippetId === s.id
                          : savedActive;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            className={`dareu-keycap-chip${isActive ? " is-active" : ""}`}
                            disabled={busy || !keyVk || bridgeTextOnline === false || layer === 1}
                            title={layer === 1 ? t(locale, "kb.dareu.fnMode") : !keyVk ? "Key not supported for Unicode Paste" : s.text}
                            onClick={() => setPendingMacroChoice({ kind: "paste", snippetId: s.id })}
                          >
                            {s.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </section>
            ) : null}

            {pickerTab === "extension" ? (
              <section className="dareu-key-group">
                <h4 className="dareu-key-group-head">{t(locale, "kb.dareu.systemSpecial")}</h4>
                <div className="dareu-keycap-list">
                  {DAREU_KEY_EXTRA_ACTIONS.map((item) => {
                    const isActive = effectiveBinding.functionId === item.functionId;
                    return (
                      <button
                        key={item.label}
                        type="button"
                        className={`dareu-keycap-chip${isActive ? " is-active" : ""}`}
                        disabled={busy}
                        onClick={() => assignKey(item.functionId, item.data)}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </div>
          )}
        </article>
      ) : null}
      <FloatingApplyBar
        visible={pendingMacroChoice !== null}
        label={
          pendingMacroChoice?.kind === "none"
            ? `${selectedKey?.label ?? "Key"} · None (Clear macro / paste)`
            : pendingMacroChoice?.kind === "hw"
              ? `${selectedKey?.label ?? "Key"} · Macro #${pendingMacroChoice.macroId}`
              : pendingMacroChoice?.kind === "paste"
                ? `${selectedKey?.label ?? "Key"} · ${
                    bridgeTextMacros.find((s) => s.id === pendingMacroChoice.snippetId)?.name ?? "Paste"
                  }`
                : ""
        }
        applyLabel={t(locale, "kb.dareu.apply")}
        busy={busy}
        onDiscard={() => setPendingMacroChoice(null)}
        onApply={() => {
          if (!selectedKey || !pendingMacroChoice) return;
          const keyVk = hidUsageToWinVk(selectedKey.defaultData[1] ?? 0);
          if (pendingMacroChoice.kind === "none") {
            const def = getDefaultForKey(selectedKey);
            assignKey(def.functionId, def.data);
          } else if (pendingMacroChoice.kind === "hw") {
            const [fnId, data] = dareuMacroBinding(
              pendingMacroChoice.macroId,
              pendingMacroChoice.mode,
              pendingMacroChoice.count,
            );
            assignKey(fnId, data);
          } else if (pendingMacroChoice.kind === "paste" && keyVk && layer === 0) {
            const def = getDefaultForKey(selectedKey);
            assignKey(def.functionId, def.data, true);
            const next = bridgeTextMacros.map((it) => {
              if (it.id === pendingMacroChoice.snippetId) return { ...it, vk: keyVk, enabled: true };
              if (it.vk === keyVk) return { ...it, vk: 0 };
              return it;
            });
            void onSyncBridgeTextMacros(next);
          }
          setPendingMacroChoice(null);
        }}
      />
    </div>
  );
}

export function DareuKeyboardPanel({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const keyboard = snapshot.keyboard;
  if (!keyboard) return null;
  const locale = snapshot.preferences.locale;
  const notReported = t(locale, "kb.notReported");
  const busy = keyboard.trigger.busy;
  const dareu = keyboard.workspace.dareu ?? null;

  const [sleepEnabled, setSleepEnabled] = useState<boolean>(dareu?.sleep?.enabled ?? false);
  const [softStopEpoch, setSoftStopEpoch] = useState(0);
  const [bridgeLiveRunning, setBridgeLiveRunning] = useState(false);
  const [sleepSeconds, setSleepSeconds] = useState<number>(dareu?.sleep?.seconds ?? 180);
  const sleepLoaded = dareu?.sleep != null;
  const [macroName, setMacroName] = useState("Macro 1");
  const [selectedMacroId, setSelectedMacroId] = useState<number | null>(null);
  const [draftEvents, setDraftEvents] = useState<DareuMacroEvent[]>([]);
  const [stepUsage, setStepUsage] = useState<number>(0x04); // A
  const [stepDelay, setStepDelay] = useState<number>(30);
  const [useFixedDelay, setUseFixedDelay] = useState<boolean>(false);
  const [mouseMask, setMouseMask] = useState<number>(1);
  const [renameText, setRenameText] = useState<string>("");
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [lastRecTime, setLastRecTime] = useState<number>(0);

  const draftDurationMs = useMemo(
    () => draftEvents.reduce((sum, ev) => sum + (ev.kind === "delay" ? ev.ms : 0), 0),
    [draftEvents],
  );
  const draftBytes = useMemo(() => {
    try {
      return encodeDareuMacroEvents(draftEvents).length;
    } catch {
      return 999;
    }
  }, [draftEvents]);

  const hasUnknownTail = useMemo(
    () => draftEvents.some((ev) => ev.kind === "raw" && ev.unknownLength),
    [draftEvents],
  );

  useEffect(() => {
    if (!isRecording) return;
    let lastTs = lastRecTime || performance.now();
    const ignoredCodes = new Set<string>();
    const recordedCodes = new Set<string>();
    const isFormControl = (target: EventTarget | null): boolean =>
      target instanceof HTMLInputElement ||
      target instanceof HTMLSelectElement ||
      target instanceof HTMLTextAreaElement;
    const onDown = (e: globalThis.KeyboardEvent): void => {
      if (isFormControl(e.target)) {
        ignoredCodes.add(e.code);
        return;
      }
      ignoredCodes.delete(e.code);
      const usage = CODE_TO_HID_USAGE[e.code];
      if (usage === undefined || e.repeat) return;
      e.preventDefault();
      recordedCodes.add(e.code);
      const now = performance.now();
      const delta = useFixedDelay ? Math.max(1, stepDelay) : Math.max(1, Math.min(5000, Math.round(now - lastTs)));
      lastTs = now;
      setLastRecTime(now);
      setDraftEvents((prev) =>
        prev.length > 0
          ? [...prev, { kind: "delay", ms: delta }, { kind: "keyDown", usage }]
          : [{ kind: "keyDown", usage }],
      );
    };
    const onUp = (e: globalThis.KeyboardEvent): void => {
      const wasRecorded = recordedCodes.delete(e.code);
      if (!wasRecorded && (ignoredCodes.delete(e.code) || isFormControl(e.target))) {
        return;
      }
      const usage = CODE_TO_HID_USAGE[e.code];
      if (usage === undefined) return;
      e.preventDefault();
      const now = performance.now();
      const delta = useFixedDelay ? Math.max(1, stepDelay) : Math.max(1, Math.min(5000, Math.round(now - lastTs)));
      lastTs = now;
      setLastRecTime(now);
      setDraftEvents((prev) => [...prev, { kind: "delay", ms: delta }, { kind: "keyUp", usage }]);
    };
    window.addEventListener("keydown", onDown, true);
    window.addEventListener("keyup", onUp, true);
    return () => {
      window.removeEventListener("keydown", onDown, true);
      window.removeEventListener("keyup", onUp, true);
    };
  }, [isRecording, useFixedDelay, stepDelay]);

  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);
  const [macroTextInput, setMacroTextInput] = useState("");
  const [macroSavedNotice, setMacroSavedNotice] = useState(false);
  const [bridgeTextMacros, setBridgeTextMacros] = useState<BridgeTextMacroEntry[]>([]);
  const [bridgeTextOnline, setBridgeTextOnline] = useState<boolean | null>(null);
  const [bridgeTextSaving, setBridgeTextSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetch("http://127.0.0.1:17846/v1/dareu/text-macros")
      .then(async (res) => {
        if (!res.ok) throw new Error("offline");
        return (await res.json()) as { macros?: BridgeTextMacroEntry[] };
      })
      .then((data) => {
        if (!alive) return;
        setBridgeTextOnline(true);
        setBridgeTextMacros(Array.isArray(data.macros) ? data.macros : []);
      })
      .catch(() => {
        if (alive) setBridgeTextOnline(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const syncBridgeTextMacros = async (next: BridgeTextMacroEntry[]): Promise<void> => {
    setBridgeTextSaving(true);
    try {
      const res = await fetch("http://127.0.0.1:17846/v1/dareu/text-macros", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ macros: next }),
      });
      if (!res.ok) throw new Error("offline");
      const data = (await res.json()) as { macros?: BridgeTextMacroEntry[] };
      setBridgeTextOnline(true);
      setBridgeTextMacros(Array.isArray(data.macros) ? data.macros : next);
    } catch {
      setBridgeTextOnline(false);
    } finally {
      setBridgeTextSaving(false);
    }
  };

  const selectedMacro = useMemo(
    () => (dareu?.macros ?? []).find((m) => m.id === selectedMacroId) ?? null,
    [dareu?.macros, selectedMacroId],
  );

  useEffect(() => {
    if (snapshot.workspaceTab !== "macro" || dareu?.connectionMode === "2.4g" || !selectedMacro) {
      setIsRecording(false);
    }
  }, [snapshot.workspaceTab, dareu?.connectionMode, selectedMacro]);

  const autoReadMacrosRef = useRef(false);
  useEffect(() => {
    if (snapshot.workspaceTab !== "macro") {
      autoReadMacrosRef.current = false;
      return;
    }
    if (dareu?.macrosStale === false || busy || autoReadMacrosRef.current) return;
    autoReadMacrosRef.current = true;
    void control.applyKeyboardCommand({ kind: "dareuReadMacros" });
  }, [snapshot.workspaceTab, dareu?.macrosStale, busy]);

  const nextMacroId = useMemo<number | null>(() => {
    const used = new Set((dareu?.macros ?? []).map((m) => m.id));
    for (let i = 1; i <= 32; i++) {
      if (!used.has(i)) return i;
    }
    return null;
  }, [dareu?.macros]);

  useEffect(() => {
    if (dareu?.sleep) {
      setSleepEnabled(dareu.sleep.enabled);
      setSleepSeconds(dareu.sleep.seconds);
    }
  }, [dareu?.sleep?.enabled, dareu?.sleep?.seconds]);

  // Poll keyboard workspace gently (6s) so hardware toggles (Fn + F12 6s Win/Mac) reflect
  // without colliding with Per-Key RGB / Bridge live LED streaming.
  const pollStateRef = useRef({ busy, isRecording, bridgeLiveRunning, tab: snapshot.workspaceTab });
  pollStateRef.current = { busy, isRecording, bridgeLiveRunning, tab: snapshot.workspaceTab };
  useEffect(() => {
    const poll = () => {
      if (document.visibilityState !== "visible") return;
      const { busy: b, isRecording: rec, bridgeLiveRunning: live, tab } = pollStateRef.current;
      if (b || rec || live || tab === "lighting") return;
      void control.applyKeyboardCommand({ kind: "dareuPollStatus" });
    };
    const timer = window.setInterval(poll, 6000);
    window.addEventListener("focus", poll);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", poll);
    };
  }, []);

  const submitSleep = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void control.applyKeyboardCommand({ kind: "dareuSetSleep", enabled: sleepEnabled, seconds: sleepSeconds });
  };

  return (
    <section className="keyboard-panel dareu-panel" data-workspace-host role="tabpanel" aria-labelledby={`workspace-tab-${snapshot.workspaceTab}`}>
      {keyboard.trigger.statusText ? <output className="keyboard-status" role="status">{displayText(locale, keyboard.trigger.statusText)}</output> : null}

      <article id="keyboard-card" className="setting-card keyboard-identity-card" hidden={snapshot.workspaceTab !== "overview"}>
        <div className="setting-heading">
          <div>
            <h2>{keyboard.name}</h2>
            <small className="setting-note">{t(locale, "kb.dareu.dareuTogranHidEk75Pro")}</small>
          </div>
          <button type="button" className="om-btn" disabled={busy} onClick={() => void control.applyKeyboardCommand({ kind: "refresh" })}>
            {t(locale, "kb.dareu.refresh")}</button>
        </div>
        <div className="dareu-kpi-grid">
          <div className="dareu-kpi">
            <span className="dareu-kpi-label">{t(locale, "kb.dareu.battery")}</span>
            <span className="dareu-kpi-val">
              {dareu?.battery ? `${Math.max(0, Math.min(100, dareu.battery.level))}%` : notReported}
            </span>
            {dareu?.battery ? (
              <div
                style={{
                  width: "100%",
                  height: "6px",
                  borderRadius: "999px",
                  background: "var(--surface-3)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${Math.max(0, Math.min(100, dareu.battery.level))}%`,
                    height: "100%",
                    background: dareu.battery.level <= 20 ? "var(--bad)" : dareu.battery.level <= 50 ? "var(--warn)" : "var(--ok)",
                    borderRadius: "999px",
                  }}
                />
              </div>
            ) : null}
          </div>
          <div className="dareu-kpi">
            <span className="dareu-kpi-label">{t(locale, "kb.dareu.connection")}</span>
            <span className="dareu-kpi-val">
              {dareu?.connectionMode === "2.4g" ? "2.4G RF" : dareu?.connectionMode === "usb" ? "USB" : notReported}
            </span>
            <small className="setting-note">{dareu?.pollingRateHz ? `${dareu.pollingRateHz} Hz` : notReported}</small>
          </div>
          <div className="dareu-kpi">
            <span className="dareu-kpi-label">{t(locale, "kb.dareu.osMode")}</span>
            <span className="dareu-kpi-val" style={dareu?.winMacMode === 1 ? { color: "var(--accent)" } : undefined}>
              {dareu?.winMacMode === 1 ? "⌘ macOS" : dareu?.winMacMode === 0 ? "Windows" : notReported}
            </span>
            <small className="setting-note">{t(locale, "kb.dareu.holdFnF123s")}</small>
          </div>
          <div className="dareu-kpi">
            <span className="dareu-kpi-label">{t(locale, "kb.dareu.firmware")}</span>
            <span className="dareu-kpi-val">{displayText(locale, keyboard.identity.firmwareVersion ?? notReported)}</span>
            <small className="setting-note">{t(locale, "kb.dareu.profile")} {dareu?.profileId ?? 1} {t(locale, "kb.dareu.sn")} {keyboard.identity.serial ?? notReported}</small>
          </div>
        </div>
      </article>

      <div hidden={snapshot.workspaceTab !== "buttons"}>
        <KeymapEditor
          keymapLayer0={dareu?.keymapLayer0 ?? {}}
          keymapLayer1={dareu?.keymapLayer1 ?? {}}
          macros={dareu?.macros ?? []}
          winMacMode={dareu?.winMacMode ?? null}
          busy={busy}
          locale={locale}
          bridgeTextMacros={bridgeTextMacros}
          bridgeTextOnline={bridgeTextOnline}
          onSyncBridgeTextMacros={syncBridgeTextMacros}
        />
      </div>

      <article className="setting-card" hidden={snapshot.workspaceTab !== "performance"}>
        <div className="setting-heading">
          <div>
            <h2>{t(locale, "kb.dareu.pollingRate")}</h2>
            <small className="setting-note">{t(locale, "kb.dareu.usb24gReportRate")}</small>
          </div>
        </div>
        <div className="keyboard-field-grid">
          <label className="keyboard-field">
            <span>{t(locale, "kb.dareu.pollingRate2")}</span>
            <select
              value={dareu?.pollingRateHz ?? ""}
              disabled={busy}
              onChange={(e) => {
                const hz = Number(e.currentTarget.value);
                if (!hz) return;
                void control.applyKeyboardCommand({ kind: "dareuSetPollingRate", hz });
              }}
            >
              {dareu?.pollingRateHz == null ? <option value="" disabled>{t(locale, "kb.dareu.unknown")}</option> : null}
              {DAREU_POLLING_RATES.map(([, hz]) => (
                <option key={hz} value={hz}>{hz} Hz</option>
              ))}
            </select>
          </label>
        </div>
      </article>

      <div className="dareu-stack" hidden={snapshot.workspaceTab !== "lighting"}>
        <PerKeyPainterCard
          busy={busy}
          stopEpoch={softStopEpoch}
          profileId={dareu?.profileId ?? 1}
          winMacMode={dareu?.winMacMode ?? null}
          locale={locale}
          onBridgeActiveChange={setBridgeLiveRunning}
        />
        {dareu?.regions.length ? (
          dareu.regions.map((region) => (
            <RegionCard
              key={region.regionId}
              region={region}
              title={region.regionId === 1 ? "Key Backlight" : region.regionId === 4 ? "Side LED" : `LED Region ${region.regionId}`}
              busy={busy}
              locale={locale}
              onApplied={() => setSoftStopEpoch((n) => n + 1)}
            />
          ))
        ) : (
          <article className="setting-card">
            <p className="setting-note">{t(locale, "kb.dareu.noLedRegionsReportedYetClickRe")}</p>
          </article>
        )}
      </div>

      <div className="dareu-stack" hidden={snapshot.workspaceTab !== "macro"}>
        <article className="setting-card">
          <div className="setting-heading dareu-toolbar">
            <div>
              <h2>{t(locale, "kb.dareu.onboardMacros")}</h2>
              <small className="setting-note">
                {t(locale, "kb.dareu.readCreateAndDeleteMacroSlotsS")}</small>
            </div>
            <div className="dareu-inline-controls" style={{ gap: "8px" }}>
              {macroSavedNotice ? (
                <span
                  className="dareu-badge"
                  style={{
                    background: "rgba(34, 197, 94, 0.16)",
                    borderColor: "rgba(34, 197, 94, 0.45)",
                    color: "#86efac",
                  }}
                >
                  {t(locale, "kb.dareu.savedBadge")}
                </span>
              ) : null}
              <button
                type="button"
                className="om-btn"
                disabled={busy}
                onClick={() => void control.applyKeyboardCommand({ kind: "dareuReadMacros" })}
              >
                {t(locale, "kb.dareu.readFromKeyboard")}</button>
            </div>
          </div>

          {dareu?.connectionMode === "2.4g" ? (
            <div className="dareu-banner-warn">
              {t(locale, "kb.dareu.macroEditingIsNotAvailableIn")} <strong>{t(locale, "kb.dareu.24gWireless")}</strong> {t(locale, "kb.dareu.modePleaseSwitchToA")} <strong>{t(locale, "kb.dareu.usbWired")}</strong> {t(locale, "kb.dareu.connectionBeforeCreatingEditingO")}</div>
          ) : null}

          <form
            className="dareu-inline-controls"
            onSubmit={(e) => {
              e.preventDefault();
              if (nextMacroId === null) return;
              void control.applyKeyboardCommand({ kind: "dareuCreateMacro", id: nextMacroId, name: macroName });
            }}
          >
            <input
              type="text"
              value={macroName}
              maxLength={24}
              disabled={busy || dareu?.connectionMode === "2.4g"}
              placeholder="Macro name"
              onChange={(e) => setMacroName(e.currentTarget.value)}
              style={{
                height: "32px",
                padding: "0 10px",
                borderRadius: "var(--r-sm)",
                border: "1px solid var(--line-2)",
                background: "var(--surface-2)",
                color: "var(--text-1)",
                fontSize: "var(--fs-meta)",
              }}
            />
            <button type="submit" className="om-btn is-primary" disabled={busy || dareu?.connectionMode === "2.4g" || nextMacroId === null}>
              {nextMacroId === null ? "Slots full (32/32)" : <>{t(locale, "kb.dareu.createMacro")}{nextMacroId}</>}
            </button>
          </form>

          {dareu?.macros?.length ? (
            <div className="dareu-stack">
              {dareu.macros.map((m) => {
                const isSel = selectedMacroId === m.id;
                return (
                  <div
                    key={m.id}
                    className="dareu-toolbar"
                    style={{
                      padding: "10px 14px",
                      borderRadius: "var(--r-sm)",
                      border: `1px solid ${isSel ? "var(--accent-line)" : "var(--line-2)"}`,
                      background: isSel ? "var(--accent-soft)" : "var(--surface-2)",
                    }}
                  >
                    <div className="dareu-inline-controls">
                      <span className="dareu-badge">#{m.id}</span>
                      <strong>{m.name}</strong>
                      <small className="setting-note">
                        {m.events.length} {t(locale, "kb.dareu.steps")} {m.sizeBytes} {t(locale, "kb.dareu.bytes")}</small>
                    </div>
                    <div className="dareu-inline-controls">
                      <button
                        type="button"
                        className={`om-btn${isSel ? " is-primary" : ""}`}
                        disabled={busy || isSel}
                        onClick={() => {
                          if (isSel) return;
                          setIsRecording(false);
                          setSelectedMacroId(m.id);
                          setDraftEvents(m.events);
                        }}
                      >
                        {isSel ? "Editing" : "Edit steps"}
                      </button>
                      <button
                        type="button"
                        className="om-btn"
                        disabled={busy || dareu?.connectionMode === "2.4g"}
                        onClick={() => {
                          setPendingConfirm({
                            title: t(locale, "kb.dareu.delete"),
                            message: displayText(locale, `Delete macro #${m.id} (${m.name})?`),
                            confirmLabel: t(locale, "kb.dareu.delete"),
                            onConfirm: () => {
                              if (selectedMacroId === m.id) {
                                setIsRecording(false);
                                setSelectedMacroId(null);
                              }
                              void control.applyKeyboardCommand({ kind: "dareuDeleteMacro", id: m.id });
                            },
                          });
                        }}
                      >
                        {t(locale, "kb.dareu.delete")}</button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="setting-note">
              {displayText(locale, 'No macros loaded yet. Click "Read from keyboard" or create a new macro above.')}</p>
          )}

          {selectedMacro ? (
            <div
              className="dareu-stack"
              style={{
                padding: "14px",
                borderRadius: "var(--r-md)",
                border: "1px solid var(--line-2)",
                background: "var(--well)",
              }}
            >
              <div className="dareu-toolbar">
                <div className="dareu-inline-controls">
                  <strong>
                    #{selectedMacro.id}: {selectedMacro.name}
                  </strong>
                  <span className="dareu-badge">
                    {draftEvents.length} {t(locale, "kb.dareu.steps")} {`${draftDurationMs}ms · ${draftBytes}/256 B`}
                  </span>
                  {macroSavedNotice ? (
                    <span
                      className="dareu-badge"
                      style={{
                        background: "rgba(34, 197, 94, 0.16)",
                        borderColor: "rgba(34, 197, 94, 0.45)",
                        color: "#86efac",
                      }}
                    >
                      {t(locale, "kb.dareu.savedBadge")}
                    </span>
                  ) : null}
                </div>
                <div className="dareu-inline-controls">
                  <button
                    type="button"
                    className={`om-btn${isRecording ? " is-primary" : ""}`}
                    disabled={busy || (!isRecording && (dareu?.connectionMode === "2.4g" || hasUnknownTail))}
                    onClick={() => {
                      setLastRecTime(performance.now());
                      setIsRecording((prev) => !prev);
                    }}
                  >
                    {isRecording ? <><span className="dareu-rec-dot" />{t(locale, "kb.dareu.stopRecording")}</> : "Record live"}
                  </button>
                  <button
                    type="button"
                    className="om-btn"
                    disabled={busy}
                    onClick={() => {
                      setIsRecording(false);
                      setDraftEvents([]);
                    }}
                  >
                    {t(locale, "kb.dareu.clear")}</button>
                  <button
                    type="button"
                    className="om-btn"
                    disabled={busy}
                    onClick={() => {
                      setIsRecording(false);
                      setSelectedMacroId(null);
                    }}
                  >
                    {t(locale, "kb.dareu.cancel")}
                  </button>
                  <button
                    type="button"
                    className="om-btn is-primary"
                    disabled={busy || dareu?.connectionMode === "2.4g" || draftBytes > 256}
                    onClick={() => {
                      setIsRecording(false);
                      setMacroSavedNotice(false);
                      void control
                        .runKeyboardCommand({
                          kind: "dareuSaveMacroData",
                          id: selectedMacro.id,
                          events: draftEvents,
                        })
                        .then((ok) => {
                          if (ok) {
                            setSelectedMacroId(null);
                            setMacroSavedNotice(true);
                            window.setTimeout(() => setMacroSavedNotice(false), 3000);
                          }
                        });
                    }}
                  >
                    {t(locale, "kb.dareu.saveToKeyboard")}</button>
                </div>
              </div>

              {hasUnknownTail ? (
                <div
                  role="note"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                    padding: "8px 12px",
                    borderRadius: "8px",
                    border: "1px solid rgba(245, 158, 11, 0.45)",
                    background: "rgba(245, 158, 11, 0.12)",
                    color: "#fcd34d",
                    fontSize: "12px",
                  }}
                >
                  <span>{t(locale, "kb.dareu.rawFlashWarning")}</span>
                  <button
                    type="button"
                    className="om-btn"
                    disabled={busy}
                    onClick={() => setDraftEvents([])}
                  >
                    {t(locale, "kb.dareu.clearAndEdit")}
                  </button>
                </div>
              ) : null}
              {draftBytes > 256 ? (
                <div
                  role="alert"
                  style={{
                    padding: "8px 12px",
                    borderRadius: "8px",
                    border: "1px solid rgba(239, 68, 68, 0.45)",
                    background: "rgba(239, 68, 68, 0.12)",
                    color: "#fca5a5",
                    fontSize: "12px",
                  }}
                >
                  {t(locale, "kb.dareu.exceeds256Prefix")}{draftBytes}{t(locale, "kb.dareu.exceeds256Suffix")}
                </div>
              ) : null}

              <div className="dareu-inline-controls">
                <input
                  type="text"
                  className="dareu-search-input"
                  value={renameText}
                  maxLength={24}
                  placeholder={selectedMacro.name}
                  disabled={busy || dareu?.connectionMode === "2.4g"}
                  onChange={(e) => setRenameText(e.currentTarget.value)}
                />
                <button
                  type="button"
                  className="dareu-picker-btn"
                  disabled={busy || dareu?.connectionMode === "2.4g" || !renameText.trim()}
                  onClick={() => {
                    void control.applyKeyboardCommand({
                      kind: "dareuRenameMacro",
                      id: selectedMacro.id,
                      name: renameText.trim(),
                    });
                    setRenameText("");
                  }}
                >
                  {t(locale, "kb.dareu.rename")}</button>
                <label className="dareu-check-row">
                  <input
                    type="checkbox"
                    checked={useFixedDelay}
                    onChange={(e) => setUseFixedDelay(e.currentTarget.checked)}
                  />
                  <span>{t(locale, "kb.dareu.fixedDelayWhileRecording")}{stepDelay}{t(locale, "kb.dareu.ms")}</span>
                </label>
              </div>

              <div className="dareu-inline-controls">
                <select
                  value={stepUsage}
                  disabled={busy}
                  onChange={(e) => setStepUsage(Number(e.currentTarget.value))}
                >
                  {KEY_PICKER_USAGES.map((u) => (
                    <option key={u} value={u}>
                      {DAREU_HID_USAGE_LABELS[u]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="dareu-picker-btn"
                  disabled={busy || hasUnknownTail}
                  onClick={() =>
                    setDraftEvents((prev) => [
                      ...prev,
                      { kind: "keyDown", usage: stepUsage },
                      { kind: "delay", ms: Math.max(1, stepDelay) },
                      { kind: "keyUp", usage: stepUsage },
                    ])
                  }
                >
                  {t(locale, "kb.dareu.tapKey")}</button>
                <button
                  type="button"
                  className="dareu-picker-btn"
                  disabled={busy || hasUnknownTail}
                  onClick={() => setDraftEvents((prev) => [...prev, { kind: "keyDown", usage: stepUsage }])}
                >
                  {t(locale, "kb.dareu.keyDown")}</button>
                <button
                  type="button"
                  className="dareu-picker-btn"
                  disabled={busy || hasUnknownTail}
                  onClick={() => setDraftEvents((prev) => [...prev, { kind: "keyUp", usage: stepUsage }])}
                >
                  {t(locale, "kb.dareu.keyUp")}</button>
                <select
                  value={mouseMask}
                  disabled={busy || hasUnknownTail}
                  onChange={(e) => setMouseMask(Number(e.currentTarget.value))}
                >
                  <option value={1}>{t(locale, "kb.dareu.leftClick")}</option>
                  <option value={2}>{t(locale, "kb.dareu.rightClick")}</option>
                  <option value={4}>{t(locale, "kb.dareu.middleClick")}</option>
                  <option value={8}>{t(locale, "kb.dareu.mouseBack")}</option>
                  <option value={16}>{t(locale, "kb.dareu.mouseForward")}</option>
                </select>
                <button
                  type="button"
                  className="dareu-picker-btn"
                  disabled={busy || hasUnknownTail}
                  onClick={() =>
                    setDraftEvents((prev) => [
                      ...prev,
                      { kind: "mouse", mask: mouseMask },
                      { kind: "delay", ms: Math.max(1, stepDelay) },
                      { kind: "mouse", mask: 0 },
                    ])
                  }
                >
                  {t(locale, "kb.dareu.mouseClick")}</button>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={stepDelay}
                  disabled={busy || hasUnknownTail}
                  onChange={(e) => setStepDelay(Math.max(1, Math.min(65535, Number(e.currentTarget.value) || 10)))}
                  style={{
                    width: "76px",
                    height: "32px",
                    padding: "0 8px",
                    borderRadius: "var(--r-sm)",
                    border: "1px solid var(--line-2)",
                    background: "var(--surface-2)",
                    color: "var(--text-1)",
                    fontFamily: "var(--font-mono)",
                  }}
                />
                <button
                  type="button"
                  className="dareu-picker-btn"
                  disabled={busy || hasUnknownTail}
                  onClick={() => setDraftEvents((prev) => [...prev, { kind: "delay", ms: Math.max(1, stepDelay) }])}
                >
                  {t(locale, "kb.dareu.delayMs")}</button>
              </div>

              <div className="dareu-inline-controls" style={{ width: "100%", gap: "8px" }}>
                <input
                  type="text"
                  className="dareu-search-input"
                  value={macroTextInput}
                  placeholder="Type or paste text to insert as keystrokes (A-Z, 0-9, symbols)..."
                  disabled={busy || hasUnknownTail}
                  style={{ flex: "1 1 240px" }}
                  onChange={(e) => setMacroTextInput(e.currentTarget.value)}
                />
                <button
                  type="button"
                  className="dareu-picker-btn"
                  disabled={busy || hasUnknownTail || !macroTextInput}
                  onClick={() => {
                    const generated = textToMacroEvents(macroTextInput, stepDelay);
                    if (!generated.length) return;
                    setDraftEvents((prev) => [...prev, ...generated]);
                    setMacroTextInput("");
                  }}
                >
                  {t(locale, "kb.dareu.insertText")}
                </button>
              </div>
              <small className="setting-note" style={{ display: "block" }}>
                {t(locale, "kb.dareu.telexHint")}
              </small>

              {draftEvents.length ? (
                <>
                  <div
                    className="dareu-toolbar"
                    style={{
                      padding: "8px 10px",
                      borderRadius: "var(--r-sm)",
                      border: "1px solid var(--line-1)",
                      background: "var(--surface-2)",
                      justifyContent: "space-between",
                      gap: "8px",
                    }}
                  >
                    <small className="setting-note" style={{ fontFamily: "var(--font-mono)" }}>
                      {draftEvents.length} {t(locale, "kb.dareu.stepsDot")}{" "}
                      {draftEvents.reduce((sum, ev) => sum + (ev.kind === "delay" ? ev.ms : 0), 0)} {t(locale, "kb.dareu.ms")}
                    </small>
                    <div className="dareu-inline-controls" style={{ gap: "6px" }}>
                      <button
                        type="button"
                        className="dareu-picker-btn"
                        disabled={busy || hasUnknownTail}
                        title="Scale all delays x0.5 (2x faster)"
                        onClick={() =>
                          setDraftEvents((prev) =>
                            prev.map((ev) =>
                              ev.kind === "delay" ? { kind: "delay", ms: Math.max(1, Math.round(ev.ms * 0.5)) } : ev,
                            ),
                          )
                        }
                      >
                        0.5×
                      </button>
                      <button
                        type="button"
                        className="dareu-picker-btn"
                        disabled={busy || hasUnknownTail}
                        title="Scale all delays x2 (2x slower)"
                        onClick={() =>
                          setDraftEvents((prev) =>
                            prev.map((ev) =>
                              ev.kind === "delay"
                                ? { kind: "delay", ms: Math.min(65535, Math.round(ev.ms * 2)) }
                                : ev,
                            ),
                          )
                        }
                      >
                        2×
                      </button>
                      <button
                        type="button"
                        className="dareu-picker-btn"
                        disabled={busy || hasUnknownTail}
                        title={`Set every delay step to ${stepDelay} ms`}
                        onClick={() =>
                          setDraftEvents((prev) =>
                            prev.map((ev) =>
                              ev.kind === "delay" ? { kind: "delay", ms: Math.max(1, stepDelay) } : ev,
                            ),
                          )
                        }
                      >
                        {t(locale, "kb.dareu.setAllDelaysPrefix")}{stepDelay}{t(locale, "kb.dareu.setAllDelaysSuffix")}
                      </button>
                      <button
                        type="button"
                        className="dareu-picker-btn"
                        disabled={busy || hasUnknownTail}
                        title="Remove duplicate chattered key events and clamp delays to at least 15ms"
                        onClick={() => setDraftEvents((prev) => debounceMacroEvents(prev, 15))}
                      >
                        {t(locale, "kb.dareu.debounceBtn")}
                      </button>
                    </div>
                  </div>
                  <div className="dareu-stack" style={{ gap: "6px", maxHeight: "320px", overflowY: "auto" }}>
                  {draftEvents.map((ev, idx) => (
                    <div
                      key={`${idx}-${ev.kind}`}
                      className="dareu-toolbar"
                      style={{
                        padding: "6px 10px",
                        borderRadius: "var(--r-sm)",
                        border: "1px solid var(--line-1)",
                        background: "var(--surface-2)",
                      }}
                    >
                      <div className="dareu-inline-controls" style={{ gap: "8px" }}>
                        <small className="setting-note" style={{ fontFamily: "var(--font-mono)", minWidth: "24px" }}>
                          {idx + 1}.
                        </small>
                        {ev.kind === "delay" ? (
                          <label className="dareu-inline-controls" style={{ gap: "6px" }}>
                            <span>{t(locale, "kb.dareu.delay")}</span>
                            <input
                              type="number"
                              min={1}
                              max={65535}
                              value={ev.ms}
                              disabled={busy}
                              onChange={(e) => {
                                const val = Math.max(1, Math.min(65535, Number(e.currentTarget.value) || 1));
                                setDraftEvents((prev) => prev.map((it, i) => (i === idx ? { kind: "delay", ms: val } : it)));
                              }}
                              style={{
                                width: "74px",
                                height: "26px",
                                padding: "0 6px",
                                borderRadius: "var(--r-xs)",
                                border: "1px solid var(--line-2)",
                                background: "var(--surface-1)",
                                color: "var(--text-1)",
                                fontFamily: "var(--font-mono)",
                              }}
                            />
                            <small className="setting-note">ms</small>
                          </label>
                        ) : ev.kind === "mouse" ? (
                          <span style={{ fontFamily: "var(--font-mono)", color: "var(--info)" }}>
                            {ev.mask === 0
                              ? "Mouse Release"
                              : `Mouse Down (${ev.mask === 1 ? "Left" : ev.mask === 2 ? "Right" : ev.mask === 4 ? "Middle" : ev.mask === 8 ? "Back" : ev.mask === 16 ? "Fwd" : `0x${ev.mask.toString(16)}`})`}
                          </span>
                        ) : ev.kind === "raw" ? (
                          <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-3)" }}>
                            {displayText(locale, `Raw event (${ev.bytes.length} B)`)}
                          </span>
                        ) : (
                          <div className="dareu-inline-controls" style={{ gap: "6px" }}>
                            <button
                              type="button"
                              className="dareu-picker-btn"
                              disabled={busy}
                              title="Toggle Down / Up"
                              style={{
                                minWidth: "58px",
                                padding: "2px 8px",
                                fontFamily: "var(--font-mono)",
                                color: ev.kind === "keyDown" ? "var(--ok)" : "var(--text-2)",
                              }}
                              onClick={() =>
                                setDraftEvents((prev) =>
                                  prev.map((it, i) =>
                                    i === idx && (it.kind === "keyDown" || it.kind === "keyUp")
                                      ? { kind: it.kind === "keyDown" ? "keyUp" : "keyDown", usage: it.usage }
                                      : it,
                                  ),
                                )
                              }
                            >
                              {ev.kind === "keyDown" ? "↓ Down" : "↑ Up"}
                            </button>
                            <select
                              value={ev.usage}
                              disabled={busy}
                              aria-label={`Key for step ${idx + 1}`}
                              onChange={(e) => {
                                const nextUsage = Number(e.currentTarget.value);
                                setDraftEvents((prev) =>
                                  prev.map((it, i) =>
                                    i === idx && (it.kind === "keyDown" || it.kind === "keyUp")
                                      ? { ...it, usage: nextUsage }
                                      : it,
                                  ),
                                );
                              }}
                              style={{ height: "26px", padding: "0 6px", fontSize: "12px" }}
                            >
                              {KEY_PICKER_USAGES.map((u) => (
                                <option key={u} value={u}>
                                  {DAREU_HID_USAGE_LABELS[u]}
                                </option>
                              ))}
                              {KEY_PICKER_USAGES.includes(ev.usage) ? null : (
                                <option value={ev.usage}>
                                  {DAREU_HID_USAGE_LABELS[ev.usage] ?? `0x${ev.usage.toString(16)}`}
                                </option>
                              )}
                            </select>
                          </div>
                        )}
                      </div>
                      <div className="dareu-inline-controls" style={{ gap: "4px" }}>
                        <button
                          type="button"
                          className="dareu-picker-btn"
                          disabled={busy || idx === 0 || (ev.kind === "raw" && Boolean(ev.unknownLength))}
                          title="Move up"
                          onClick={() =>
                            setDraftEvents((prev) => {
                              const next = [...prev];
                              [next[idx - 1], next[idx]] = [next[idx]!, next[idx - 1]!];
                              return next;
                            })
                          }
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="dareu-picker-btn"
                          disabled={
                            busy ||
                            idx === draftEvents.length - 1 ||
                            (() => {
                              const nextEv = draftEvents[idx + 1];
                              return nextEv?.kind === "raw" && Boolean(nextEv.unknownLength);
                            })()
                          }
                          title="Move down"
                          onClick={() =>
                            setDraftEvents((prev) => {
                              const next = [...prev];
                              [next[idx + 1], next[idx]] = [next[idx]!, next[idx + 1]!];
                              return next;
                            })
                          }
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="dareu-picker-btn"
                          disabled={busy || hasUnknownTail}
                          title="Duplicate"
                          onClick={() =>
                            setDraftEvents((prev) => [...prev.slice(0, idx + 1), { ...ev }, ...prev.slice(idx + 1)])
                          }
                        >
                          +
                        </button>
                        <button
                          type="button"
                          className="dareu-picker-btn"
                          disabled={busy}
                          title="Remove"
                          onClick={() => setDraftEvents((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                </>
              ) : (
                <small className="setting-note">{displayText(locale, 'Add steps or click "Record live" above, then click "Save to keyboard".')}</small>
              )}
            </div>
          ) : null}
        </article>
        <BridgeTextMacroCard
          macros={bridgeTextMacros}
          online={bridgeTextOnline}
          saving={bridgeTextSaving}
          locale={locale}
          onSync={syncBridgeTextMacros}
        />
      </div>

      <div className="dareu-stack" hidden={snapshot.workspaceTab !== "profiles"}>
        <article className="setting-card">
          <div className="setting-heading dareu-toolbar">
            <div>
              <h2>{t(locale, "kb.dareu.onboardProfiles")}</h2>
              <small className="setting-note">
                {t(locale, "kb.dareu.switchingProfilesReloadsLighting_")}</small>
            </div>
            <span className="dareu-badge">{t(locale, "kb.dareu.activeProfile")} {dareu?.profileId ?? 1}</span>
          </div>
          <div className="dareu-effect-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
            {[1, 2, 3].map((id) => {
              const active = (dareu?.profileId ?? 1) === id;
              return (
                <div
                  key={id}
                  className="setting-card"
                  style={{
                    padding: "14px",
                    gap: "10px",
                    borderColor: active ? "var(--accent-line)" : "var(--line-2)",
                    background: active ? "var(--accent-soft)" : "var(--surface-2)",
                  }}
                >
                  <div className="dareu-toolbar">
                    <strong>{t(locale, "kb.dareu.profile")} {id}</strong>
                    {active ? <span className="dareu-badge">{t(locale, "kb.dareu.active")}</span> : null}
                  </div>
                  <div className="dareu-inline-controls">
                    <button
                      type="button"
                      className={`om-btn${active ? " is-primary" : ""}`}
                      disabled={busy || active}
                      onClick={() => void control.applyKeyboardCommand({ kind: "dareuSetProfile", profileId: id })}
                    >
                      {active ? "In use" : "Activate"}
                    </button>
                    <button
                      type="button"
                      className="om-btn"
                      disabled={busy}
                      onClick={() => {
                        setPendingConfirm({
                          title: t(locale, "kb.dareu.reset"),
                          message: displayText(locale, `Reset Profile ${id} to factory defaults?`),
                          confirmLabel: t(locale, "kb.dareu.reset"),
                          onConfirm: () => {
                            void control.applyKeyboardCommand({ kind: "dareuResetProfile", profileId: id });
                          },
                        });
                      }}
                    >
                      {t(locale, "kb.dareu.reset")}</button>
                  </div>
                </div>
              );
            })}
          </div>
        </article>
      </div>
      <ConfirmModal
        open={pendingConfirm !== null}
        title={pendingConfirm?.title ?? ""}
        message={pendingConfirm?.message ?? ""}
        confirmLabel={pendingConfirm?.confirmLabel ?? "Confirm"}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => {
          const action = pendingConfirm?.onConfirm;
          setPendingConfirm(null);
          action?.();
        }}
      />

      <article className="setting-card" hidden={snapshot.workspaceTab !== "advanced"}>
        <div className="setting-heading">
          <div>
            <h2>{t(locale, "kb.dareu.powerSleep")}</h2>
            <small className="setting-note">{t(locale, "kb.dareu.wirelessAutoSleepTimeout")}</small>
          </div>
        </div>
        <form className="keyboard-fields" onSubmit={submitSleep}>
          <div className="keyboard-field-grid">
            <label className="keyboard-field">
              <span>{t(locale, "kb.dareu.autoSleep")}</span>
              <input
                type="checkbox"
                checked={sleepEnabled}
                disabled={busy || !sleepLoaded}
                onChange={(e) => setSleepEnabled(e.currentTarget.checked)}
              />
            </label>
            <label className="keyboard-field">
              <span>{t(locale, "kb.dareu.timeout")}</span>
              <select
                value={sleepSeconds}
                disabled={busy || !sleepLoaded || !sleepEnabled}
                onChange={(e) => setSleepSeconds(Number(e.currentTarget.value))}
              >
                <option value={60}>{t(locale, "kb.dareu.1Min")}</option>
                <option value={180}>{t(locale, "kb.dareu.3Min")}</option>
                <option value={300}>{t(locale, "kb.dareu.5Min")}</option>
                <option value={600}>{t(locale, "kb.dareu.10Min")}</option>
                <option value={1200}>{t(locale, "kb.dareu.20Min")}</option>
                <option value={1800}>{t(locale, "kb.dareu.30Min")}</option>
              </select>
            </label>
          </div>
          <button type="submit" className="om-btn is-primary" disabled={busy || !sleepLoaded}>{t(locale, "kb.dareu.apply")}</button>
        </form>
      </article>
      <article className="setting-card" hidden={snapshot.workspaceTab !== "advanced"}>
        <div className="setting-heading">
          <div>
            <h2>{t(locale, "kb.dareu.hardwareShortcuts")}</h2>
            <small className="setting-note">{t(locale, "kb.dareu.builtInEk75ProCombinations")}</small>
          </div>
        </div>
        <dl className="keyboard-identity">
          <div>
            <dt>{t(locale, "kb.dareu.factoryReset")}</dt>
            <dd><span className="dareu-badge">{t(locale, "kb.dareu.holdFnEsc")}</span></dd>
          </div>
          <div>
            <dt>{t(locale, "kb.dareu.windowsMac")}</dt>
            <dd><span className="dareu-badge">{t(locale, "kb.dareu.holdFnF123s")}</span></dd>
          </div>
        </dl>
      </article>
    </section>
  );
}

interface BridgeTextMacroEntry {
  id: string;
  name: string;
  vk: number;
  text: string;
  enabled: boolean;
}

function BridgeTextMacroCard({
  macros,
  online,
  saving,
  locale,
  onSync,
}: {
  macros: readonly BridgeTextMacroEntry[];
  online: boolean | null;
  saving: boolean;
  locale: ControlSnapshot["preferences"]["locale"];
  onSync: (next: BridgeTextMacroEntry[]) => Promise<void>;
}): ReactNode {
  const [name, setName] = useState("");
  const [text, setText] = useState("");

  const vkLabel = (vk: number): string => {
    if (!vk) return "Not assigned";
    const key = DAREU_EK75_KEYS.find((k) => hidUsageToWinVk(k.defaultData[1] ?? 0) === vk);
    return key ? `Key: ${key.label}` : `VK 0x${vk.toString(16)}`;
  };

  return (
    <article className="setting-card">
      <div className="setting-heading dareu-toolbar">
        <div>
          <h2>{t(locale, "kb.dareu.instantUnicodePaste")}</h2>
          <small className="setting-note">
            {t(locale, "kb.dareu.instantUnicodePasteDesc")}
          </small>
        </div>
        <div className="dareu-inline-controls" style={{ gap: "8px" }}>
          {macros.length > 0 ? (
            <button
              type="button"
              className="om-btn"
              disabled={saving}
              onClick={() => {
                const anyEnabled = macros.some((m) => m.enabled);
                void onSync(macros.map((m) => ({ ...m, enabled: !anyEnabled })));
              }}
            >
              {macros.some((m) => m.enabled) ? "Turn Off All" : "Turn On All"}
            </button>
          ) : null}
          <span className="dareu-badge">
            {online === true ? "OpenMouse-Bridge (Active)" : online === false ? "OpenMouse-Bridge Offline" : "Checking..."}
          </span>
        </div>
      </div>

      <div
        role="note"
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: "8px",
          padding: "8px 12px",
          borderRadius: "8px",
          border: "1px solid rgba(245, 158, 11, 0.45)",
          background: "rgba(245, 158, 11, 0.12)",
          color: "#fcd34d",
          fontSize: "12px",
          lineHeight: 1.45,
        }}
      >
        <span aria-hidden="true">⚠</span>
        <span>
          {t(locale, "kb.dareu.instantUnicodePasteNote")}
        </span>
      </div>

      <div className="dareu-inline-controls" style={{ width: "100%", gap: "8px", flexWrap: "wrap" }}>
        <input
          type="text"
          className="dareu-search-input"
          value={name}
          placeholder="Label (e.g. Lời chào)"
          disabled={saving || online === false}
          style={{ flex: "0 1 180px" }}
          onChange={(e) => setName(e.currentTarget.value)}
        />
        <input
          type="text"
          className="dareu-search-input"
          value={text}
          placeholder="Text to paste (e.g. Xin chào!)"
          disabled={saving || online === false}
          style={{ flex: "1 1 240px" }}
          onChange={(e) => setText(e.currentTarget.value)}
        />
        <button
          type="button"
          className="om-btn is-primary"
          disabled={saving || online === false || !text}
          onClick={() => {
            const entry: BridgeTextMacroEntry = {
              id: `${Date.now()}`,
              name: name.trim() || text.trim().slice(0, 20),
              vk: 0,
              text,
              enabled: true,
            };
            void onSync([...macros, entry]).then(() => {
              setName("");
              setText("");
            });
          }}
        >
          {t(locale, "kb.dareu.saveSnippet")}
        </button>
      </div>

      {macros.length > 0 ? (
        <div className="dareu-stack" style={{ gap: "8px" }}>
          {macros.map((m) => (
            <div
              key={m.id}
              className="dareu-toolbar"
              style={{
                padding: "8px 12px",
                borderRadius: "var(--r-sm)",
                border: "1px solid var(--line-1)",
                background: "var(--surface-2)",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: 1 }}>
                <strong>{m.name}</strong>
                <span className="dareu-badge">{vkLabel(m.vk)}</span>
                <span style={{ fontSize: "13px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--text-2)" }}>
                  {m.text}
                </span>
              </div>
              <div className="dareu-inline-controls" style={{ gap: "6px" }}>
                <button
                  type="button"
                  className={`om-btn${m.enabled ? " is-primary" : ""}`}
                  disabled={saving}
                  onClick={() =>
                    void onSync(macros.map((it) => (it.id === m.id ? { ...it, enabled: !it.enabled } : it)))
                  }
                >
                  {m.enabled ? "On" : "Off"}
                </button>
                <button
                  type="button"
                  className="om-btn"
                  disabled={saving}
                  onClick={() => void onSync(macros.filter((it) => it.id !== m.id))}
                >
                  {t(locale, "kb.dareu.deleteBtn")}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </article>
  );
}
