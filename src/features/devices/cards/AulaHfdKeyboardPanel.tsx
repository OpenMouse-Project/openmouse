import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  AULA_HFD_LIGHTING_MAX_BRIGHTNESS,
  AULA_HFD_LIGHTING_MAX_SPEED,
  AULA_HFD_LIGHTING_MODES,
  AULA_HFD_MINI60_HE_MAX_KEYS,
  AULA_HFD_POLLING_RATES,
  AULA_HFD_SOCD_MODES,
  type AulaHfdKeyBinding,
  type AulaHfdKeyLayoutEntry,
  type AulaHfdSocdModeCode,
} from "@openmouse/keyboard-protocol/aula-hfd";
import * as control from "../../../device/controller";
import type { AulaHfdWorkspace } from "../../../device/aula-hfd-workspace";
import type { ControlSnapshot } from "../../../device/types";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { displayText, t, tp, type I18nKey } from "../../../i18n/index";
import { ColorPicker } from "../../../shared/ColorPicker";
import { OptionMenu, RateSlider, Segmented, StepperSlider, SwitchRow } from "../../../shared/ui";

const DECK_ROWS = [0, 1, 2, 3, 4].map((row) => AULA_HFD_MINI60_HE_MAX_KEYS.filter((key) => key.row === row));
const KEY_INFO_BY_SLOT = new Map<number, AulaHfdKeyLayoutEntry>(
  AULA_HFD_MINI60_HE_MAX_KEYS.map((key) => [key.slot, key] as const),
);
const KEY_LABEL_BY_USAGE = new Map<number, string>(
  AULA_HFD_MINI60_HE_MAX_KEYS.filter((key) => key.defaultHidUsage > 0).map((key) => [key.defaultHidUsage, key.label] as const),
);
const HID_KEYS = AULA_HFD_MINI60_HE_MAX_KEYS.filter((key) => key.defaultHidUsage > 0);
const DEFAULT_KEY_SLOT = 49; // A
const DEFAULT_PARTNER_SLOT = 51; // D

const EFFECT_I18N_KEY: Readonly<Record<string, I18nKey>> = {
  Off: "kb.aulaEffectOff",
  Static: "kb.aulaEffectStatic",
  Breathing: "kb.aulaEffectBreathing",
  Ripple: "kb.aulaEffectRipple",
  Vortex: "kb.aulaEffectVortex",
  Custom: "kb.aulaEffectCustom",
};

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, "0")).join("")}`;
}

function hexToRgb(hex: string): { red: number; green: number; blue: number } {
  const clean = hex.replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) return { red: 255, green: 0, blue: 0 };
  return {
    red: Number.parseInt(clean.slice(0, 2), 16),
    green: Number.parseInt(clean.slice(2, 4), 16),
    blue: Number.parseInt(clean.slice(4, 6), 16),
  };
}

function formatMm(mm: number): string {
  return `${mm.toFixed(2)} mm`;
}

function summarizeSocdPairs(keymap: readonly AulaHfdKeyBinding[]): string[] {
  const socd = keymap.filter((b): b is Extract<AulaHfdKeyBinding, { kind: "socd" }> => b.kind === "socd");
  const used = new Set<number>();
  const labels: string[] = [];
  for (let i = 0; i < socd.length; i += 1) {
    const a = socd[i]!;
    if (used.has(a.slot)) continue;
    const b = socd.find((entry, idx) => idx > i && !used.has(entry.slot) && entry.mode === a.mode && entry.hidKey1 === a.hidKey1 && entry.hidKey2 === a.hidKey2);
    used.add(a.slot);
    if (b) used.add(b.slot);
    const l1 = KEY_LABEL_BY_USAGE.get(a.hidKey1) ?? KEY_INFO_BY_SLOT.get(a.slot)?.label ?? `#${a.slot}`;
    const l2 = KEY_LABEL_BY_USAGE.get(a.hidKey2) ?? (b ? KEY_INFO_BY_SLOT.get(b.slot)?.label ?? `#${b.slot}` : "?");
    labels.push(`${l1}/${l2}`);
  }
  return labels;
}

function MagneticDeckCard({
  locale,
  aulaHfd,
  disabled,
}: {
  locale: InterfaceLocale;
  aulaHfd: AulaHfdWorkspace;
  disabled: boolean;
}): ReactNode {
  const [selected, setSelected] = useState<readonly number[]>([DEFAULT_KEY_SLOT]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const rtMap = useMemo(() => new Map(aulaHfd.magneticRt.map((e) => [e.slot, e])), [aulaHfd.magneticRt]);

  const primarySlot = selected[0] ?? DEFAULT_KEY_SLOT;
  const primary = rtMap.get(primarySlot);

  const [actuationMm, setActuationMm] = useState(primary?.actuationMm && primary.actuationMm >= 0.1 ? primary.actuationMm : 1.0);
  const [rtEnabled, setRtEnabled] = useState(primary?.rapidTriggerEnabled ?? false);
  const [pressRtMm, setPressRtMm] = useState(primary?.pressRtMm && primary.pressRtMm >= 0.02 ? primary.pressRtMm : 0.1);
  const [releaseRtMm, setReleaseRtMm] = useState(primary?.releaseRtMm && primary.releaseRtMm >= 0.02 ? primary.releaseRtMm : 0.1);
  const [continuousRt, setContinuousRt] = useState(primary?.continuousRt ?? false);
  const [rampageMode, setRampageMode] = useState(primary?.rampageMode ?? false);

  useEffect(() => {
    if (!primary) return;
    setActuationMm(primary.actuationMm >= 0.1 ? primary.actuationMm : 1.0);
    setRtEnabled(primary.rapidTriggerEnabled);
    setPressRtMm(primary.pressRtMm >= 0.02 ? primary.pressRtMm : 0.1);
    setReleaseRtMm(primary.releaseRtMm >= 0.02 ? primary.releaseRtMm : 0.1);
    setContinuousRt(primary.continuousRt);
    setRampageMode(primary.rampageMode);
  }, [primarySlot, primary]);

  const toggleKey = (slot: number) => {
    setSelected((prev) => (prev.includes(slot) ? prev.filter((id) => id !== slot) : [...prev, slot]));
  };

  const configurableSlots = useMemo(
    () => AULA_HFD_MINI60_HE_MAX_KEYS.filter((k) => (rtMap.get(k.slot)?.axisType ?? 0) > 0).map((k) => k.slot),
    [rtMap],
  );
  const noSelection = selected.length === 0;

  return (
    <article id="keyboard-trigger-card" className="setting-card keyboard-workspace-card">
      <div className="setting-heading">
        <div>
          <h2>{t(locale, "kb.aulaTravelTitle")}</h2>
          <small className="setting-note">{t(locale, "kb.aulaHfdTravelNote")}</small>
        </div>
      </div>

      <div className="keyboard-key-deck">
        <div className="arbiter-deck" role="group" aria-label={t(locale, "kb.aulaTravelTitle")}>
          {DECK_ROWS.map((row, rowIndex) => (
            <div className="arbiter-deck-row" key={rowIndex}>
              {row.map((key) => {
                const isSelected = selectedSet.has(key.slot);
                const rt = rtMap.get(key.slot);
                const detail = rt && rt.axisType > 0 ? `${rt.actuationMm.toFixed(2)}${rt.rapidTriggerEnabled ? " RT" : ""}` : null;
                return (
                  <button
                    type="button"
                    key={key.slot}
                    disabled={disabled || (rt?.axisType ?? 0) === 0}
                    className={`keyboard-key arbiter-key${isSelected ? " is-selected" : ""}`}
                    style={{ flexGrow: key.width }}
                    aria-pressed={isSelected}
                    aria-label={displayText(locale, detail ? `${key.label} · ${detail}` : key.label)}
                    onClick={() => toggleKey(key.slot)}
                  >
                    <span>{displayText(locale, key.label)}</span>
                    {detail ? <small>{detail}</small> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="keyboard-selection-actions">
          <span className="keyboard-selection-count">{tp(locale, "kb.selectedCount", { n: selected.length })}</span>
          <button
            type="button"
            className="om-btn is-sm"
            disabled={disabled || configurableSlots.length === 0}
            onClick={() => setSelected(configurableSlots)}
          >
            {t(locale, "kb.selectAll")}
          </button>
          <button
            type="button"
            className="om-btn is-sm"
            disabled={disabled || noSelection}
            onClick={() => setSelected([])}
          >
            {t(locale, "kb.clearSelection")}
          </button>
        </div>
      </div>

      <StepperSlider
        id="aula-hfd-actuation"
        label={t(locale, "kb.aulaActuation")}
        value={actuationMm}
        min={0.1}
        max={3.8}
        step={0.01}
        scale={["0.10", "", "3.80"]}
        formatValue={formatMm}
        disabled={disabled || noSelection}
        onCommit={setActuationMm}
      />
      <SwitchRow
        id="aula-hfd-rt-enabled"
        label={t(locale, "kb.aulaRtEnabled")}
        value={rtEnabled}
        disabled={disabled || noSelection}
        onChange={setRtEnabled}
      />
      <StepperSlider
        id="aula-hfd-rt-press"
        label={t(locale, "kb.aulaRtPress")}
        value={pressRtMm}
        min={0.02}
        max={2.0}
        step={0.01}
        scale={["0.02", "", "2.00"]}
        formatValue={formatMm}
        disabled={disabled || noSelection || !rtEnabled}
        onCommit={setPressRtMm}
      />
      <StepperSlider
        id="aula-hfd-rt-release"
        label={t(locale, "kb.aulaRtRelease")}
        value={releaseRtMm}
        min={0.02}
        max={2.0}
        step={0.01}
        scale={["0.02", "", "2.00"]}
        formatValue={formatMm}
        disabled={disabled || noSelection || !rtEnabled}
        onCommit={setReleaseRtMm}
      />
      <SwitchRow
        id="aula-hfd-rt-continuous"
        label={t(locale, "kb.aulaHfdContinuousRt")}
        value={continuousRt}
        disabled={disabled || noSelection || !rtEnabled}
        onChange={setContinuousRt}
      />
      <SwitchRow
        id="aula-hfd-rampage"
        label={t(locale, "kb.aulaHfdRampage")}
        value={rampageMode}
        disabled={disabled || noSelection}
        onChange={setRampageMode}
      />
      <button
        type="button"
        className="om-btn is-primary"
        disabled={disabled || noSelection}
        onClick={() => void control.applyKeyboardCommand({
          kind: "aulaHfdMagneticRt",
          updates: selected.map((slot) => ({
            slot,
            actuationMm,
            rapidTriggerEnabled: rtEnabled,
            ...(rtEnabled ? { pressRtMm, releaseRtMm, continuousRt } : {}),
            rampageMode,
          })),
        })}
      >
        {t(locale, "kb.aulaApplyRt")}
      </button>
    </article>
  );
}

function RemapAndSocdCards({
  locale,
  aulaHfd,
  disabled,
}: {
  locale: InterfaceLocale;
  aulaHfd: AulaHfdWorkspace;
  disabled: boolean;
}): ReactNode {
  const [selectedSlot, setSelectedSlot] = useState<number>(DEFAULT_KEY_SLOT);
  const bindingMap = useMemo(() => new Map(aulaHfd.keymap.map((b) => [b.slot, b])), [aulaHfd.keymap]);
  const currentBinding = bindingMap.get(selectedSlot);

  const encodingValueFor = (binding: AulaHfdKeyBinding | undefined): number => {
    if (!binding || binding.kind === "default") return -1;
    if (binding.kind === "disabled") return 0;
    if (binding.kind === "keyboard" && binding.modMask === 0) return binding.hidUsage;
    return -2;
  };

  const currentCode = encodingValueFor(currentBinding);
  const [draftCode, setDraftCode] = useState<number>(currentCode);

  useEffect(() => {
    setDraftCode(currentCode);
  }, [selectedSlot, currentCode, aulaHfd.keymapLayer]);

  const badgeText = (key: AulaHfdKeyLayoutEntry): string | null => {
    const b = bindingMap.get(key.slot);
    if (!b || b.kind === "default") return null;
    if (b.kind === "disabled") return t(locale, "kb.aulaRemapDisabled");
    if (b.kind === "socd") return "SOCD";
    if (b.kind === "keyboard" && b.modMask === 0) {
      return KEY_LABEL_BY_USAGE.get(b.hidUsage) ?? `0x${b.hidUsage.toString(16).toUpperCase()}`;
    }
    return b.kind;
  };

  const actionOptions = useMemo(() => [
    { value: -1, label: t(locale, "kb.aulaRemapReset") },
    { value: 0, label: t(locale, "kb.aulaRemapDisabled") },
    ...HID_KEYS.map((k) => ({ value: k.defaultHidUsage, label: displayText(locale, k.label) })),
  ], [locale]);

  const [socdSlot1, setSocdSlot1] = useState<number>(DEFAULT_KEY_SLOT);
  const [socdSlot2, setSocdSlot2] = useState<number>(DEFAULT_PARTNER_SLOT);
  const [socdMode, setSocdMode] = useState<AulaHfdSocdModeCode>(AULA_HFD_SOCD_MODES.lastInputPriority);

  const activeSocdLabels = useMemo(() => summarizeSocdPairs(aulaHfd.keymap), [aulaHfd.keymap]);

  const applySelectedRemap = (code: number) => {
    const binding: AulaHfdKeyBinding = code === -1
      ? { slot: selectedSlot, kind: "default" }
      : code === 0
        ? { slot: selectedSlot, kind: "disabled" }
        : { slot: selectedSlot, kind: "keyboard", hidUsage: code, modMask: 0 };
    void control.applyKeyboardCommand({ kind: "aulaHfdKeymap", layer: aulaHfd.keymapLayer, bindings: [binding] });
  };

  const socdKeyOptions = useMemo(
    () => HID_KEYS.map((k) => ({ value: k.slot, label: displayText(locale, k.label) })),
    [locale],
  );

  return (
    <>
      <article className="setting-card keyboard-workspace-card">
        <div className="setting-heading">
          <div>
            <h2>{t(locale, "kb.aulaRemapTitle")}</h2>
            <small className="setting-note">{t(locale, "kb.aulaHfdRemapNote")}</small>
          </div>
        </div>

        <Segmented
          id="aula-hfd-keymap-layer"
          ariaLabel={t(locale, "kb.aulaLayerTitle")}
          disabled={disabled}
          value={aulaHfd.keymapLayer}
          options={[
            { value: "main" as const, label: t(locale, "kb.aulaLayerNormal") },
            { value: "fn" as const, label: t(locale, "kb.aulaHfdLayerFn") },
          ]}
          onChange={(layer) => void control.applyKeyboardCommand({ kind: "aulaHfdKeymapLayer", layer })}
        />

        <div className="keyboard-key-deck">
          <div className="arbiter-deck" role="group" aria-label={t(locale, "kb.aulaRemapTitle")}>
            {DECK_ROWS.map((row, rowIndex) => (
              <div className="arbiter-deck-row" key={rowIndex}>
                {row.map((key) => {
                  const isSelected = key.slot === selectedSlot;
                  const badge = badgeText(key);
                  return (
                    <button
                      type="button"
                      key={key.slot}
                      disabled={disabled}
                      className={`keyboard-key arbiter-key${isSelected ? " is-selected" : ""}`}
                      style={{ flexGrow: key.width }}
                      aria-pressed={isSelected}
                      aria-label={displayText(locale, badge ? `${key.label} · ${badge}` : key.label)}
                      onClick={() => setSelectedSlot(key.slot)}
                    >
                      <span>{displayText(locale, key.label)}</span>
                      {badge ? <small>{displayText(locale, badge)}</small> : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <div className="keyboard-fields">
          <label className="keyboard-field">
            <span>{t(locale, "kb.aulaRemapAction")}</span>
            <OptionMenu
              id="aula-hfd-remap-action"
              ariaLabel={t(locale, "kb.aulaRemapAction")}
              value={draftCode}
              disabled={disabled}
              options={actionOptions}
              onChange={(value) => setDraftCode(Number(value))}
            />
          </label>
        </div>

        <div className="keyboard-selection-actions">
          <button
            type="button"
            className="om-btn is-primary"
            disabled={disabled || draftCode < -1}
            onClick={() => applySelectedRemap(draftCode)}
          >
            {t(locale, "kb.aulaRemapApply")}
          </button>
          <button
            type="button"
            className="om-btn"
            disabled={disabled || currentBinding?.kind === "default"}
            onClick={() => applySelectedRemap(-1)}
          >
            {t(locale, "kb.aulaRemapReset")}
          </button>
        </div>
      </article>

      <article className="setting-card keyboard-workspace-card">
        <div className="setting-heading">
          <div>
            <h2>{t(locale, "kb.aulaHfdSocdTitle")}</h2>
            <small className="setting-note">{t(locale, "kb.aulaHfdSocdNote")}</small>
          </div>
        </div>
        <p className="setting-note">
          {tp(locale, "kb.aulaHfdSocdActive", {
            pairs: activeSocdLabels.length > 0 ? activeSocdLabels.join(", ") : t(locale, "kb.aulaHfdSocdNone"),
          })}
        </p>
        <div className="keyboard-fields">
          <label className="keyboard-field">
            <span>{t(locale, "kb.aulaHfdSocdFirstKey")}</span>
            <OptionMenu
              id="aula-hfd-socd-key1"
              ariaLabel={t(locale, "kb.aulaHfdSocdFirstKey")}
              value={socdSlot1}
              disabled={disabled}
              options={socdKeyOptions}
              onChange={(v) => setSocdSlot1(Number(v))}
            />
          </label>
          <label className="keyboard-field">
            <span>{t(locale, "kb.aulaHfdSocdSecondKey")}</span>
            <OptionMenu
              id="aula-hfd-socd-key2"
              ariaLabel={t(locale, "kb.aulaHfdSocdSecondKey")}
              value={socdSlot2}
              disabled={disabled}
              options={socdKeyOptions}
              onChange={(v) => setSocdSlot2(Number(v))}
            />
          </label>
          <label className="keyboard-field">
            <span>{t(locale, "kb.aulaHfdSocdMode")}</span>
            <OptionMenu
              id="aula-hfd-socd-mode"
              ariaLabel={t(locale, "kb.aulaHfdSocdMode")}
              value={socdMode}
              disabled={disabled}
              options={[
                { value: AULA_HFD_SOCD_MODES.key1Priority, label: t(locale, "kb.aulaHfdSocdMode1") },
                { value: AULA_HFD_SOCD_MODES.key2Priority, label: t(locale, "kb.aulaHfdSocdMode2") },
                { value: AULA_HFD_SOCD_MODES.lastInputPriority, label: t(locale, "kb.aulaHfdSocdMode3") },
                { value: AULA_HFD_SOCD_MODES.cancel, label: t(locale, "kb.aulaHfdSocdMode4") },
              ]}
              onChange={(v) => setSocdMode(Number(v) as AulaHfdSocdModeCode)}
            />
          </label>
        </div>
        <div className="keyboard-selection-actions">
          <button
            type="button"
            className="om-btn is-primary"
            disabled={disabled || socdSlot1 === socdSlot2}
            onClick={() => {
              const k1 = KEY_INFO_BY_SLOT.get(socdSlot1);
              const k2 = KEY_INFO_BY_SLOT.get(socdSlot2);
              if (!k1 || !k2) return;
              void control.applyKeyboardCommand({
                kind: "aulaHfdSocdPair",
                pair: {
                  slot1: socdSlot1,
                  slot2: socdSlot2,
                  hidKey1: k1.defaultHidUsage,
                  hidKey2: k2.defaultHidUsage,
                  mode: socdMode,
                },
              });
            }}
          >
            {t(locale, "kb.aulaHfdSocdApply")}
          </button>
          <button
            type="button"
            className="om-btn"
            disabled={disabled || activeSocdLabels.length === 0}
            onClick={() => void control.applyKeyboardCommand({ kind: "aulaHfdClearSocd" })}
          >
            {t(locale, "kb.aulaHfdSocdClear")}
          </button>
        </div>
      </article>
    </>
  );
}

function LightingCards({
  locale,
  aulaHfd,
  disabled,
}: {
  locale: InterfaceLocale;
  aulaHfd: AulaHfdWorkspace;
  disabled: boolean;
}): ReactNode {
  const light = aulaHfd.state.lighting;
  const [mode, setMode] = useState(light.mode);
  const [brightness, setBrightness] = useState(light.brightness);
  const [speed, setSpeed] = useState(light.speed);
  const [direction, setDirection] = useState(light.direction === 1);
  const [randomColor, setRandomColor] = useState(light.randomColor);
  const [color, setColor] = useState(rgbToHex(light.red, light.green, light.blue));

  useEffect(() => {
    setMode(light.mode);
    setBrightness(light.brightness);
    setSpeed(light.speed);
    setDirection(light.direction === 1);
    setRandomColor(light.randomColor);
    setColor(rgbToHex(light.red, light.green, light.blue));
  }, [light]);

  const [selected, setSelected] = useState<readonly number[]>([DEFAULT_KEY_SLOT]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const ledMap = useMemo(() => new Map(aulaHfd.customLed.map((e) => [e.slot, e])), [aulaHfd.customLed]);
  const primaryLed = ledMap.get(selected[0] ?? DEFAULT_KEY_SLOT);
  const [keyColor, setKeyColor] = useState(primaryLed ? rgbToHex(primaryLed.red, primaryLed.green, primaryLed.blue) : "#ff0000");

  useEffect(() => {
    if (primaryLed && (primaryLed.red || primaryLed.green || primaryLed.blue)) {
      setKeyColor(rgbToHex(primaryLed.red, primaryLed.green, primaryLed.blue));
    }
  }, [primaryLed]);

  const toggleKey = (slot: number) => {
    setSelected((prev) => (prev.includes(slot) ? prev.filter((id) => id !== slot) : [...prev, slot]));
  };

  const noSelection = selected.length === 0;

  return (
    <>
      <article className="setting-card keyboard-workspace-card">
        <div className="setting-heading">
          <div><h2>{t(locale, "kb.aulaMainLightTitle")}</h2></div>
        </div>
        <div className="keyboard-fields">
          <label className="keyboard-field">
            <span>{t(locale, "kb.aulaLightMode")}</span>
            <OptionMenu
              id="aula-hfd-light-mode"
              ariaLabel={t(locale, "kb.aulaLightMode")}
              value={mode}
              disabled={disabled}
              options={AULA_HFD_LIGHTING_MODES.map((label, index) => ({
                value: index,
                label: EFFECT_I18N_KEY[label] ? t(locale, EFFECT_I18N_KEY[label]!) : displayText(locale, label),
              }))}
              onChange={(value) => setMode(Number(value))}
            />
          </label>
        </div>
        <SwitchRow
          id="aula-hfd-random-color"
          label={t(locale, "kb.aulaHfdRandomColor")}
          value={randomColor}
          disabled={disabled || mode === 0}
          onChange={setRandomColor}
        />
        {!randomColor && mode !== 0 ? (
          <div className="keyboard-fields">
            <div className="keyboard-field">
              <span>{t(locale, "kb.aulaLightColor")}</span>
              <ColorPicker
                id="aula-hfd-light-color"
                ariaLabel={t(locale, "kb.aulaLightColor")}
                value={color}
                disabled={disabled}
                onChange={setColor}
              />
            </div>
          </div>
        ) : null}
        <SwitchRow
          id="aula-hfd-light-direction"
          label={t(locale, "kb.aulaHfdLightDirection")}
          value={direction}
          disabled={disabled || mode === 0}
          onChange={setDirection}
        />
        <StepperSlider
          id="aula-hfd-light-brightness"
          label={t(locale, "kb.aulaLightBrightness")}
          value={brightness}
          min={0}
          max={AULA_HFD_LIGHTING_MAX_BRIGHTNESS}
          step={1}
          scale={["0", "", String(AULA_HFD_LIGHTING_MAX_BRIGHTNESS)]}
          formatValue={(v) => String(v)}
          disabled={disabled || mode === 0}
          onCommit={setBrightness}
        />
        <StepperSlider
          id="aula-hfd-light-speed"
          label={t(locale, "kb.aulaLightSpeed")}
          value={speed}
          min={0}
          max={AULA_HFD_LIGHTING_MAX_SPEED}
          step={1}
          scale={["0", "", String(AULA_HFD_LIGHTING_MAX_SPEED)]}
          formatValue={(v) => String(v)}
          disabled={disabled || mode === 0}
          onCommit={setSpeed}
        />
        <button
          type="button"
          className="om-btn is-primary"
          disabled={disabled}
          onClick={() => {
            const rgb = hexToRgb(color);
            void control.applyKeyboardCommand({
              kind: "aulaHfdLighting",
              patch: {
                mode,
                brightness,
                speed,
                direction: direction ? 1 : 0,
                randomColor,
                ...rgb,
              },
            });
          }}
        >
          {t(locale, "kb.aulaApplyLight")}
        </button>
      </article>

      <article className="setting-card keyboard-workspace-card">
        <div className="setting-heading">
          <div>
            <h2>{t(locale, "kb.aulaPerKeyTitle")}</h2>
            <small className="setting-note">{t(locale, "kb.aulaPerKeyNote")}</small>
          </div>
        </div>

        <div className="keyboard-key-deck">
          <div className="arbiter-deck" role="group" aria-label={t(locale, "kb.aulaPerKeyTitle")}>
            {DECK_ROWS.map((row, rowIndex) => (
              <div className="arbiter-deck-row" key={rowIndex}>
                {row.map((key) => {
                  const isSelected = selectedSet.has(key.slot);
                  const c = ledMap.get(key.slot);
                  const hasColor = Boolean(c && (c.red > 0 || c.green > 0 || c.blue > 0));
                  const hex = c ? rgbToHex(c.red, c.green, c.blue) : "";
                  return (
                    <button
                      type="button"
                      key={key.slot}
                      disabled={disabled}
                      className={`keyboard-key arbiter-key${isSelected ? " is-selected" : ""}`}
                      style={hasColor ? { flexGrow: key.width, boxShadow: `inset 0 -3px 0 ${hex}` } : { flexGrow: key.width }}
                      aria-pressed={isSelected}
                      aria-label={displayText(locale, hasColor ? `${key.label} · ${hex}` : key.label)}
                      onClick={() => toggleKey(key.slot)}
                    >
                      <span>{displayText(locale, key.label)}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="keyboard-selection-actions">
            <span className="keyboard-selection-count">{tp(locale, "kb.selectedCount", { n: selected.length })}</span>
            <button
              type="button"
              className="om-btn is-sm"
              disabled={disabled}
              onClick={() => setSelected(AULA_HFD_MINI60_HE_MAX_KEYS.map((k) => k.slot))}
            >
              {t(locale, "kb.selectAll")}
            </button>
            <button
              type="button"
              className="om-btn is-sm"
              disabled={disabled || noSelection}
              onClick={() => setSelected([])}
            >
              {t(locale, "kb.clearSelection")}
            </button>
          </div>
        </div>

        <div className="keyboard-fields">
          <div className="keyboard-field">
            <span>{t(locale, "kb.aulaLightColor")}</span>
            <ColorPicker
              id="aula-hfd-per-key-color"
              ariaLabel={t(locale, "kb.aulaLightColor")}
              value={keyColor}
              disabled={disabled || noSelection}
              onChange={setKeyColor}
            />
          </div>
        </div>

        <button
          type="button"
          className="om-btn is-primary"
          disabled={disabled || noSelection}
          onClick={() => {
            const rgb = hexToRgb(keyColor);
            void control.applyKeyboardCommand({
              kind: "aulaHfdCustomLed",
              entries: selected.map((slot) => ({ slot, ...rgb })),
            });
          }}
        >
          {t(locale, "kb.aulaPerKeyApply")}
        </button>
      </article>
    </>
  );
}

export function AulaHfdKeyboardPanel({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const keyboard = snapshot.keyboard;
  if (!keyboard || keyboard.family !== "aula-hfd") return null;
  const locale = snapshot.preferences.locale;
  const aulaHfd = keyboard.workspace.aulaHfd;
  const busy = keyboard.trigger.busy;
  const faulted = Boolean(keyboard.faulted);
  const disabled = busy || faulted || !aulaHfd;
  const notReported = t(locale, "kb.notReported");

  const info = aulaHfd?.state.deviceInfo;
  const gm = aulaHfd?.state.gameMode;

  const batteryText = info
    ? info.charging
      ? tp(locale, "kb.aulaBatteryCharging", { percent: info.batteryPercent })
      : info.batteryPercent === 100
        ? tp(locale, "kb.aulaBatteryFull", { percent: info.batteryPercent })
        : tp(locale, "kb.aulaBatteryPercent", { percent: info.batteryPercent })
    : notReported;

  return (
    <section className="keyboard-panel" data-workspace-host role="tabpanel" aria-labelledby={`workspace-tab-${snapshot.workspaceTab}`}>
      {keyboard.trigger.statusText ? <output className="keyboard-status" role="status">{displayText(locale, keyboard.trigger.statusText)}</output> : null}
      {faulted ? (
        <div className="mchose-fault" role="alert">
          <p className="setting-note">{t(locale, "kb.mchFaulted")}</p>
          <button type="button" className="om-btn" disabled={busy} onClick={() => void control.reconnectKeyboard()}>
            {t(locale, "kb.mchReconnect")}
          </button>
        </div>
      ) : null}

      {snapshot.workspaceTab === "overview" ? (
        <>
          <article id="keyboard-card" className="setting-card keyboard-identity-card keyboard-workspace-card">
            <div className="setting-heading">
              <div>
                <h2>{keyboard.name}</h2>
                <small className="setting-note">{t(locale, "kb.aulaHfdNote")}</small>
              </div>
            </div>
            <dl className="keyboard-identity">
              <div><dt>{t(locale, "kb.identityFirmware")}</dt><dd>{displayText(locale, keyboard.identity.firmwareVersion ?? notReported)}</dd></div>
              <div><dt>{t(locale, "kb.aulaHfdConnection")}</dt><dd>{displayText(locale, aulaHfd?.connectionDetail ?? notReported)}</dd></div>
              <div><dt>{t(locale, "kb.aulaBattery")}</dt><dd>{batteryText}</dd></div>
            </dl>
            <button
              type="button"
              className="om-btn"
              disabled={busy || faulted}
              onClick={() => void control.applyKeyboardCommand({ kind: "refresh" })}
            >
              {t(locale, "kb.refresh")}
            </button>
          </article>

          {aulaHfd && gm ? (
            <>
              <article className="setting-card keyboard-workspace-card">
                <div className="setting-heading">
                  <div><h2>{t(locale, "kb.aulaSystemTitle")}</h2></div>
                </div>
                <Segmented
                  id="aula-hfd-system"
                  ariaLabel={t(locale, "kb.aulaSystemTitle")}
                  disabled={disabled}
                  value={gm.systemMode}
                  options={[
                    { value: "windows" as const, label: t(locale, "kb.aulaSystemWin") },
                    { value: "macos" as const, label: t(locale, "kb.aulaSystemMac") },
                  ]}
                  onChange={(systemMode) => void control.applyKeyboardCommand({ kind: "aulaHfdGameMode", patch: { systemMode } })}
                />
                <StepperSlider
                  id="aula-hfd-sleep"
                  label={t(locale, "kb.aulaHfdSleep")}
                  value={gm.sleepMinutes}
                  min={0}
                  max={30}
                  step={1}
                  scale={["0", "", "30"]}
                  formatValue={(v) => tp(locale, "kb.aulaHfdMinutes", { n: v })}
                  disabled={disabled}
                  onCommit={(sleepMinutes) => void control.applyKeyboardCommand({ kind: "aulaHfdGameMode", patch: { sleepMinutes } })}
                />
              </article>

              <article className="setting-card keyboard-workspace-card">
                <div className="setting-heading">
                  <div><h2>{t(locale, "kb.aulaHfdGameModeTitle")}</h2></div>
                </div>
                <SwitchRow
                  id="aula-hfd-win-lock"
                  label={t(locale, "kb.aulaHfdWinLock")}
                  value={gm.disableWinKey}
                  disabled={disabled}
                  onChange={(disableWinKey) => void control.applyKeyboardCommand({ kind: "aulaHfdGameMode", patch: { disableWinKey } })}
                />
                <SwitchRow
                  id="aula-hfd-alt-tab"
                  label={t(locale, "kb.aulaHfdAltTab")}
                  value={gm.disableAltTab}
                  disabled={disabled}
                  onChange={(disableAltTab) => void control.applyKeyboardCommand({ kind: "aulaHfdGameMode", patch: { disableAltTab } })}
                />
                <SwitchRow
                  id="aula-hfd-alt-f4"
                  label={t(locale, "kb.aulaHfdAltF4")}
                  value={gm.disableAltF4}
                  disabled={disabled}
                  onChange={(disableAltF4) => void control.applyKeyboardCommand({ kind: "aulaHfdGameMode", patch: { disableAltF4 } })}
                />
                <SwitchRow
                  id="aula-hfd-nkro"
                  label={t(locale, "kb.aulaHfdNkro")}
                  value={gm.nkroEnabled}
                  disabled={disabled}
                  onChange={(nkroEnabled) => void control.applyKeyboardCommand({ kind: "aulaHfdGameMode", patch: { nkroEnabled } })}
                />
                <SwitchRow
                  id="aula-hfd-stability"
                  label={t(locale, "kb.aulaHfdStability")}
                  value={gm.stabilityMode}
                  disabled={disabled}
                  onChange={(stabilityMode) => void control.applyKeyboardCommand({ kind: "aulaHfdGameMode", patch: { stabilityMode } })}
                />
                <SwitchRow
                  id="aula-hfd-autocal"
                  label={t(locale, "kb.aulaHfdAutoCal")}
                  value={gm.autoCalibration}
                  disabled={disabled}
                  onChange={(autoCalibration) => void control.applyKeyboardCommand({ kind: "aulaHfdGameMode", patch: { autoCalibration } })}
                />
                <StepperSlider
                  id="aula-hfd-top-dz"
                  label={t(locale, "kb.aulaDzTop")}
                  value={gm.topDeadzoneMm}
                  min={0}
                  max={1.0}
                  step={0.01}
                  scale={["0.00", "", "1.00"]}
                  formatValue={formatMm}
                  disabled={disabled}
                  onCommit={(topDeadzoneMm) => void control.applyKeyboardCommand({ kind: "aulaHfdGameMode", patch: { topDeadzoneMm } })}
                />
                <StepperSlider
                  id="aula-hfd-bottom-dz"
                  label={t(locale, "kb.aulaDzBottom")}
                  value={gm.bottomDeadzoneMm}
                  min={0}
                  max={1.0}
                  step={0.01}
                  scale={["0.00", "", "1.00"]}
                  formatValue={formatMm}
                  disabled={disabled}
                  onCommit={(bottomDeadzoneMm) => void control.applyKeyboardCommand({ kind: "aulaHfdGameMode", patch: { bottomDeadzoneMm } })}
                />
              </article>
            </>
          ) : null}
        </>
      ) : null}

      {snapshot.workspaceTab === "performance" && aulaHfd ? (
        <>
          <article id="keyboard-polling-card" className="setting-card keyboard-workspace-card">
            <div className="setting-heading">
              <div>
                <h2>{t(locale, "kb.pollingRate")}</h2>
                <small className="setting-note">{t(locale, "kb.aulaHfdPollingNote")}</small>
              </div>
            </div>
            <RateSlider
              id="aula-hfd-polling"
              locale={locale}
              options={[...AULA_HFD_POLLING_RATES]}
              valueHz={gm?.pollingRateHz ?? 1000}
              label={t(locale, "kb.pollingRate")}
              disabled={disabled}
              onChange={(hz) => void control.applyKeyboardCommand({ kind: "aulaHfdPolling", hz })}
            />
          </article>

          <MagneticDeckCard locale={locale} aulaHfd={aulaHfd} disabled={disabled} />
        </>
      ) : null}

      {snapshot.workspaceTab === "buttons" && aulaHfd ? (
        <RemapAndSocdCards locale={locale} aulaHfd={aulaHfd} disabled={disabled} />
      ) : null}

      {snapshot.workspaceTab === "lighting" && aulaHfd ? (
        <LightingCards locale={locale} aulaHfd={aulaHfd} disabled={disabled} />
      ) : null}
    </section>
  );
}
