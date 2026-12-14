import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  AULA_HERO_68_XS_KEYS,
  AULA_LIGHTING_MAX_SPEED,
  AULA_MAIN_LIGHTING_MAX_BRIGHTNESS,
  AULA_MAIN_LIGHTING_MODES,
  AULA_POLLING_RATES,
  AULA_SIDE_LIGHTING_MAX_BRIGHTNESS,
  AULA_SIDE_LIGHTING_MODES,
  type AulaLightingState,
  type AulaLightingZone,
  type AulaSystemMode,
} from "@openmouse/keyboard-protocol/aula";
import * as control from "../../../device/controller";
import type { AulaWorkspace } from "../../../device/aula-workspace";
import type { ControlSnapshot } from "../../../device/types";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { connectionText, displayText, t, tp, type I18nKey } from "../../../i18n/index";
import { ColorPicker } from "../../../shared/ColorPicker";
import { OptionMenu, RateSlider, Segmented, StepperSlider, SwitchRow } from "../../../shared/ui";

const DECK_ROWS = [1, 2, 3, 4, 5].map((row) => AULA_HERO_68_XS_KEYS.filter((key) => key.row === row));
const KEYCODE_LABELS = new Map<number, string>(
  AULA_HERO_68_XS_KEYS.map((key) => [key.defaultKeycode, key.label] as const),
);
const KEY_INFO_BY_ID = new Map(AULA_HERO_68_XS_KEYS.map((key) => [key.keyId, key] as const));

const EFFECT_I18N_KEY: Readonly<Record<string, I18nKey>> = {
  Off: "kb.aulaEffectOff",
  Static: "kb.aulaEffectStatic",
  Breathing: "kb.aulaEffectBreathing",
  Rainbow: "kb.aulaEffectRainbow",
  Trigger: "kb.aulaEffectTrigger",
  Raindrop: "kb.aulaEffectRaindrop",
  "Rainbow Wheel": "kb.aulaEffectRainbowWheel",
  Ripple: "kb.aulaEffectRipple",
  Stars: "kb.aulaEffectStars",
  Snow: "kb.aulaEffectSnow",
  Flow: "kb.aulaEffectFlow",
  Wave: "kb.aulaEffectWave",
  Shadow: "kb.aulaEffectShadow",
  "Sine Wave": "kb.aulaEffectSineWave",
  "Left-Right Scan": "kb.aulaEffectLeftRightScan",
  Windmill: "kb.aulaEffectWindmill",
  Waterfall: "kb.aulaEffectWaterfall",
  Blossom: "kb.aulaEffectBlossom",
  Vortex: "kb.aulaEffectVortex",
  Custom: "kb.aulaEffectCustom",
  Marquee: "kb.aulaEffectMarquee",
};

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, "0")).join("")}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) return [255, 0, 0];
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function keyFlexGrow(label: string): number {
  switch (label) {
    case "Space": return 6.25;
    case "L-Shift": return 2.25;
    case "Enter": return 2.25;
    case "Backspace": return 2;
    case "CapsLock": return 1.75;
    case "R-Shift": return 1.75;
    case "Tab": return 1.5;
    case "\\": return 1.5;
    case "L-Ctrl":
    case "L-Win":
    case "L-Alt":
      return 1.25;
    default: return 1;
  }
}

function formatMm(um: number): string {
  return `${(um / 1000).toFixed(2)} mm`;
}

function LightingZoneCard({
  locale,
  zone,
  title,
  modes,
  maxBrightness,
  lighting,
  disabled,
}: {
  locale: InterfaceLocale;
  zone: AulaLightingZone;
  title: string;
  modes: readonly string[];
  maxBrightness: number;
  lighting: AulaLightingState | null;
  disabled: boolean;
}): ReactNode {
  const [mode, setMode] = useState(lighting?.mode ?? 0);
  const [colorful, setColorful] = useState(lighting?.colorful ?? true);
  const [color, setColor] = useState(lighting ? rgbToHex(lighting.r, lighting.g, lighting.b) : "#ff0000");
  const [brightness, setBrightness] = useState(lighting?.brightness ?? maxBrightness);
  const [speed, setSpeed] = useState(lighting?.speed ?? 2);

  useEffect(() => {
    if (!lighting) return;
    setMode(lighting.mode);
    setColorful(lighting.colorful);
    setColor(rgbToHex(lighting.r, lighting.g, lighting.b));
    setBrightness(lighting.brightness);
    setSpeed(lighting.speed);
  }, [lighting]);

  const apply = () => {
    const [r, g, b] = hexToRgb(color);
    void control.applyKeyboardCommand({
      kind: "aulaLighting",
      zone,
      state: { mode, colorful, r, g, b, brightness, speed },
    });
  };

  return (
    <article className="setting-card keyboard-workspace-card">
      <div className="setting-heading">
        <div><h2>{title}</h2></div>
      </div>
      <div className="keyboard-fields">
        <label className="keyboard-field">
          <span>{t(locale, "kb.aulaLightMode")}</span>
          <OptionMenu
            id={`aula-light-mode-${zone}`}
            ariaLabel={t(locale, "kb.aulaLightMode")}
            value={mode}
            disabled={disabled}
            options={modes.map((label, index) => ({
              value: index,
              label: EFFECT_I18N_KEY[label] ? t(locale, EFFECT_I18N_KEY[label]!) : displayText(locale, label),
            }))}
            onChange={(value) => setMode(Number(value))}
          />
        </label>
      </div>
      <SwitchRow
        id={`aula-light-colorful-${zone}`}
        label={t(locale, "kb.aulaLightColorful")}
        value={colorful}
        disabled={disabled || mode === 0}
        onChange={setColorful}
      />
      {!colorful && mode !== 0 ? (
        <div className="keyboard-fields">
          <div className="keyboard-field">
            <span>{t(locale, "kb.aulaLightColor")}</span>
            <ColorPicker
              id={`aula-light-color-${zone}`}
              ariaLabel={t(locale, "kb.aulaLightColor")}
              value={color}
              disabled={disabled}
              onChange={setColor}
            />
          </div>
        </div>
      ) : null}
      <StepperSlider
        id={`aula-light-brightness-${zone}`}
        label={t(locale, "kb.aulaLightBrightness")}
        value={brightness}
        min={0}
        max={maxBrightness}
        step={1}
        scale={["0", "", String(maxBrightness)]}
        formatValue={(v) => String(v)}
        disabled={disabled || mode === 0}
        onCommit={setBrightness}
      />
      <StepperSlider
        id={`aula-light-speed-${zone}`}
        label={t(locale, "kb.aulaLightSpeed")}
        value={speed}
        min={0}
        max={AULA_LIGHTING_MAX_SPEED}
        step={1}
        scale={["0", "", String(AULA_LIGHTING_MAX_SPEED)]}
        formatValue={(v) => String(v)}
        disabled={disabled || mode === 0}
        onCommit={setSpeed}
      />
      <button type="button" className="om-btn is-primary" disabled={disabled} onClick={apply}>
        {t(locale, "kb.aulaApplyLight")}
      </button>
    </article>
  );
}

function MagneticDeckCard({
  locale,
  aula,
  disabled,
}: {
  locale: InterfaceLocale;
  aula: AulaWorkspace;
  disabled: boolean;
}): ReactNode {
  const [selected, setSelected] = useState<readonly number[]>([0x0001]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const travelMap = useMemo(() => new Map(aula.travel.map((e) => [e.keyId, e.travelUm])), [aula.travel]);
  const rtMap = useMemo(() => new Map(aula.rapidTrigger.map((e) => [e.keyId, e])), [aula.rapidTrigger]);
  const dzMap = useMemo(() => new Map(aula.deadzone.map((e) => [e.keyId, e])), [aula.deadzone]);

  const primaryKey = selected[0] ?? 0x0001;
  const primaryTravel = travelMap.get(primaryKey) ?? 200;
  const primaryRt = rtMap.get(primaryKey);
  const primaryDz = dzMap.get(primaryKey);

  const [travelMm, setTravelMm] = useState(primaryTravel / 1000);
  const [rtEnabled, setRtEnabled] = useState(primaryRt?.enabled ?? false);
  const [rtPressMm, setRtPressMm] = useState((primaryRt?.pressUm || 100) / 1000);
  const [rtReleaseMm, setRtReleaseMm] = useState((primaryRt?.releaseUm || 100) / 1000);
  const [dzTopMm, setDzTopMm] = useState((primaryDz?.topUm ?? 26) / 1000);
  const [dzBottomMm, setDzBottomMm] = useState((primaryDz?.bottomUm ?? 25) / 1000);
  const [dzEnabled, setDzEnabled] = useState(primaryDz?.enabled ?? false);

  const contextKey = `${aula.activeProfile ?? ""}:${aula.state.systemMode ?? ""}`;

  useEffect(() => {
    setTravelMm(primaryTravel / 1000);
  }, [contextKey, primaryKey, primaryTravel]);

  useEffect(() => {
    setRtEnabled(primaryRt?.enabled ?? false);
    setRtPressMm((primaryRt?.pressUm || 100) / 1000);
    setRtReleaseMm((primaryRt?.releaseUm || 100) / 1000);
  }, [contextKey, primaryKey, primaryRt]);

  useEffect(() => {
    setDzTopMm((primaryDz?.topUm ?? 26) / 1000);
    setDzBottomMm((primaryDz?.bottomUm ?? 25) / 1000);
    setDzEnabled(primaryDz?.enabled ?? false);
  }, [contextKey, primaryKey, primaryDz]);

  const toggleKey = (keyId: number) => {
    setSelected((prev) => (prev.includes(keyId) ? prev.filter((id) => id !== keyId) : [...prev, keyId]));
  };

  const stepMm = Math.max(0.01, (aula.state.travelStepUm ?? 50) / 1000);
  const noSelection = selected.length === 0;

  return (
    <article id="keyboard-trigger-card" className="setting-card keyboard-workspace-card">
      <div className="setting-heading">
        <div>
          <h2>{t(locale, "kb.aulaTravelTitle")}</h2>
          <small className="setting-note">{t(locale, "kb.aulaTravelNote")}</small>
        </div>
      </div>

      <div className="keyboard-key-deck">
        <div className="arbiter-deck" role="group" aria-label={t(locale, "kb.aulaTravelTitle")}>
          {DECK_ROWS.map((row, rowIndex) => (
            <div className="arbiter-deck-row" key={rowIndex}>
              {row.map((key) => {
                const isSelected = selectedSet.has(key.keyId);
                const um = travelMap.get(key.keyId);
                const rt = rtMap.get(key.keyId);
                const detail = um !== undefined ? `${(um / 1000).toFixed(2)}${rt?.enabled ? " RT" : ""}` : null;
                return (
                  <button
                    type="button"
                    key={key.keyId}
                    disabled={disabled}
                    className={`keyboard-key arbiter-key${isSelected ? " is-selected" : ""}`}
                    style={{ flexGrow: keyFlexGrow(key.label) }}
                    aria-pressed={isSelected}
                    aria-label={displayText(locale, detail ? `${key.label} · ${detail}` : key.label)}
                    onClick={() => toggleKey(key.keyId)}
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
            disabled={disabled}
            onClick={() => setSelected(AULA_HERO_68_XS_KEYS.map((k) => k.keyId))}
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
        id="aula-actuation"
        label={t(locale, "kb.aulaActuation")}
        value={travelMm}
        min={0.1}
        max={3.4}
        step={stepMm}
        scale={["0.10", "", "3.40"]}
        formatValue={(v) => formatMm(Math.round(v * 1000))}
        disabled={disabled || noSelection}
        onCommit={setTravelMm}
      />
      <button
        type="button"
        className="om-btn is-primary"
        disabled={disabled || noSelection}
        onClick={() => void control.applyKeyboardCommand({
          kind: "aulaTravel",
          entries: selected.map((keyId) => ({ keyId, travelUm: Math.round(travelMm * 1000) })),
        })}
      >
        {t(locale, "kb.aulaApplyTravel")}
      </button>

      <SwitchRow
        id="aula-rt-enabled"
        label={t(locale, "kb.aulaRtEnabled")}
        value={rtEnabled}
        disabled={disabled || noSelection}
        onChange={setRtEnabled}
      />
      <StepperSlider
        id="aula-rt-press"
        label={t(locale, "kb.aulaRtPress")}
        value={rtPressMm}
        min={0.01}
        max={2.0}
        step={stepMm}
        scale={["0.01", "", "2.00"]}
        formatValue={(v) => formatMm(Math.round(v * 1000))}
        disabled={disabled || noSelection || !rtEnabled}
        onCommit={setRtPressMm}
      />
      <StepperSlider
        id="aula-rt-release"
        label={t(locale, "kb.aulaRtRelease")}
        value={rtReleaseMm}
        min={0.01}
        max={2.0}
        step={stepMm}
        scale={["0.01", "", "2.00"]}
        formatValue={(v) => formatMm(Math.round(v * 1000))}
        disabled={disabled || noSelection || !rtEnabled}
        onCommit={setRtReleaseMm}
      />
      <button
        type="button"
        className="om-btn is-primary"
        disabled={disabled || noSelection}
        onClick={() => void control.applyKeyboardCommand({
          kind: "aulaRapidTrigger",
          entries: selected.map((keyId) => ({
            keyId,
            enabled: rtEnabled,
            pressUm: rtEnabled ? Math.round(rtPressMm * 1000) : 0,
            releaseUm: rtEnabled ? Math.round(rtReleaseMm * 1000) : 0,
          })),
        })}
      >
        {t(locale, "kb.aulaApplyRt")}
      </button>

      <SwitchRow
        id="aula-dz-enabled"
        label={t(locale, "kb.aulaDzEnabled")}
        value={dzEnabled}
        disabled={disabled || noSelection}
        onChange={setDzEnabled}
      />
      <StepperSlider
        id="aula-dz-top"
        label={t(locale, "kb.aulaDzTop")}
        value={dzTopMm}
        min={0}
        max={1.0}
        step={0.01}
        scale={["0.00", "", "1.00"]}
        formatValue={(v) => formatMm(Math.round(v * 1000))}
        disabled={disabled || noSelection}
        onCommit={setDzTopMm}
      />
      <StepperSlider
        id="aula-dz-bottom"
        label={t(locale, "kb.aulaDzBottom")}
        value={dzBottomMm}
        min={0}
        max={1.0}
        step={0.01}
        scale={["0.00", "", "1.00"]}
        formatValue={(v) => formatMm(Math.round(v * 1000))}
        disabled={disabled || noSelection}
        onCommit={setDzBottomMm}
      />
      <button
        type="button"
        className="om-btn"
        disabled={disabled || noSelection}
        onClick={() => void control.applyKeyboardCommand({
          kind: "aulaDeadzone",
          entries: selected.map((keyId) => ({
            keyId,
            topUm: Math.round(dzTopMm * 1000),
            bottomUm: Math.round(dzBottomMm * 1000),
            enabled: dzEnabled,
          })),
        })}
      >
        {t(locale, "kb.aulaApplyDz")}
      </button>
    </article>
  );
}

function RemapCard({
  locale,
  aula,
  disabled,
}: {
  locale: InterfaceLocale;
  aula: AulaWorkspace;
  disabled: boolean;
}): ReactNode {
  const [selectedId, setSelectedId] = useState<number>(0x0001);
  const keymapMap = useMemo(() => new Map(aula.keymap.map((e) => [e.keyId, e.keycode])), [aula.keymap]);
  const selectedKey = KEY_INFO_BY_ID.get(selectedId) ?? AULA_HERO_68_XS_KEYS[0]!;
  const currentCode = keymapMap.get(selectedId) ?? selectedKey.defaultKeycode;
  const [draftCode, setDraftCode] = useState<number>(currentCode);

  useEffect(() => {
    setDraftCode(currentCode);
  }, [selectedId, currentCode, aula.keymapLayer]);

  const codeLabel = (code: number): string => {
    if (code === 0) return t(locale, "kb.aulaRemapDisabled");
    return KEYCODE_LABELS.get(code) ?? `0x${code.toString(16).toUpperCase()}`;
  };

  const options = useMemo(() => {
    const list: { value: number; label: string }[] = [
      { value: 0, label: t(locale, "kb.aulaRemapDisabled") },
      ...AULA_HERO_68_XS_KEYS.map((k) => ({ value: k.defaultKeycode, label: displayText(locale, k.label) })),
    ];
    if (!list.some((item) => item.value === draftCode)) {
      list.push({ value: draftCode, label: `0x${draftCode.toString(16).toUpperCase()}` });
    }
    return list;
  }, [locale, draftCode]);

  return (
    <article className="setting-card keyboard-workspace-card">
      <div className="setting-heading">
        <div>
          <h2>{t(locale, "kb.aulaRemapTitle")}</h2>
          <small className="setting-note">{t(locale, "kb.aulaRemapNote")}</small>
        </div>
      </div>

      <Segmented
        id="aula-keymap-layer"
        ariaLabel={t(locale, "kb.aulaLayerTitle")}
        disabled={disabled}
        value={aula.keymapLayer}
        options={[
          { value: 0, label: t(locale, "kb.aulaLayerNormal") },
          { value: 1, label: t(locale, "kb.aulaLayerFn1") },
          { value: 2, label: t(locale, "kb.aulaLayerFn2") },
        ]}
        onChange={(layer) => void control.applyKeyboardCommand({ kind: "aulaKeymapLayer", layer })}
      />

      <div className="keyboard-key-deck">
        <div className="arbiter-deck" role="group" aria-label={t(locale, "kb.aulaRemapTitle")}>
          {DECK_ROWS.map((row, rowIndex) => (
            <div className="arbiter-deck-row" key={rowIndex}>
              {row.map((key) => {
                const isSelected = key.keyId === selectedId;
                const mapped = keymapMap.get(key.keyId) ?? key.defaultKeycode;
                const mappedText = codeLabel(mapped);
                const remapped = mapped !== key.defaultKeycode;
                return (
                  <button
                    type="button"
                    key={key.keyId}
                    disabled={disabled}
                    className={`keyboard-key arbiter-key${isSelected ? " is-selected" : ""}`}
                    style={{ flexGrow: keyFlexGrow(key.label) }}
                    aria-pressed={isSelected}
                    aria-label={displayText(locale, `${key.label} · ${mappedText}`)}
                    onClick={() => setSelectedId(key.keyId)}
                  >
                    <span>{displayText(locale, key.label)}</span>
                    {remapped ? <small>{displayText(locale, mappedText)}</small> : null}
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
            id="aula-remap-action"
            ariaLabel={t(locale, "kb.aulaRemapAction")}
            value={draftCode}
            disabled={disabled}
            options={options}
            onChange={(value) => setDraftCode(Number(value))}
          />
        </label>
      </div>

      <div className="keyboard-selection-actions">
        <button
          type="button"
          className="om-btn is-primary"
          disabled={disabled}
          onClick={() => void control.applyKeyboardCommand({
            kind: "aulaKeymap",
            layer: aula.keymapLayer,
            entries: [{ keyId: selectedId, keycode: draftCode }],
          })}
        >
          {t(locale, "kb.aulaRemapApply")}
        </button>
        {aula.keymapLayer === 0 && aula.state.systemMode === "Windows" ? (
          <button
            type="button"
            className="om-btn"
            disabled={disabled || currentCode === selectedKey.defaultKeycode}
            onClick={() => void control.applyKeyboardCommand({
              kind: "aulaKeymap",
              layer: aula.keymapLayer,
              entries: [{ keyId: selectedId, keycode: selectedKey.defaultKeycode }],
            })}
          >
            {t(locale, "kb.aulaRemapReset")}
          </button>
        ) : null}
      </div>
    </article>
  );
}

function PerKeyRgbCard({
  locale,
  aula,
  disabled,
}: {
  locale: InterfaceLocale;
  aula: AulaWorkspace;
  disabled: boolean;
}): ReactNode {
  const [selected, setSelected] = useState<readonly number[]>([0x0001]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const rgbMap = useMemo(() => new Map(aula.perKeyRgb.map((e) => [e.keyId, e])), [aula.perKeyRgb]);
  const primary = rgbMap.get(selected[0] ?? 0x0001);
  const [color, setColor] = useState(primary ? rgbToHex(primary.r, primary.g, primary.b) : "#ff0000");

  useEffect(() => {
    if (primary) setColor(rgbToHex(primary.r, primary.g, primary.b));
  }, [primary]);

  const toggleKey = (keyId: number) => {
    setSelected((prev) => (prev.includes(keyId) ? prev.filter((id) => id !== keyId) : [...prev, keyId]));
  };

  const noSelection = selected.length === 0;

  return (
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
                const isSelected = selectedSet.has(key.keyId);
                const c = rgbMap.get(key.keyId);
                const hex = c ? rgbToHex(c.r, c.g, c.b) : "#000000";
                return (
                  <button
                    type="button"
                    key={key.keyId}
                    disabled={disabled}
                    className={`keyboard-key arbiter-key${isSelected ? " is-selected" : ""}`}
                    style={{
                      flexGrow: keyFlexGrow(key.label),
                      boxShadow: `inset 0 -3px 0 ${hex}`,
                    }}
                    aria-pressed={isSelected}
                    aria-label={displayText(locale, `${key.label} · ${hex}`)}
                    onClick={() => toggleKey(key.keyId)}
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
            onClick={() => setSelected(AULA_HERO_68_XS_KEYS.map((k) => k.keyId))}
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
            id="aula-per-key-color"
            ariaLabel={t(locale, "kb.aulaLightColor")}
            value={color}
            disabled={disabled || noSelection}
            onChange={setColor}
          />
        </div>
      </div>

      <button
        type="button"
        className="om-btn is-primary"
        disabled={disabled || noSelection}
        onClick={() => {
          const [r, g, b] = hexToRgb(color);
          void control.applyKeyboardCommand({
            kind: "aulaPerKeyRgb",
            entries: selected.map((keyId) => ({ keyId, r, g, b })),
          });
        }}
      >
        {t(locale, "kb.aulaPerKeyApply")}
      </button>
    </article>
  );
}

export function AulaKeyboardPanel({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const keyboard = snapshot.keyboard;
  if (!keyboard || keyboard.family !== "aula") return null;
  const locale = snapshot.preferences.locale;
  const aula = keyboard.workspace.aula;
  const busy = keyboard.trigger.busy;
  const faulted = Boolean(keyboard.faulted);
  const disabled = busy || faulted || !aula;
  const notReported = t(locale, "kb.notReported");

  const batteryText = aula?.state.battery
    ? aula.state.battery.full
      ? tp(locale, "kb.aulaBatteryFull", { percent: aula.state.battery.percent })
      : aula.state.battery.charging
        ? tp(locale, "kb.aulaBatteryCharging", { percent: aula.state.battery.percent })
        : tp(locale, "kb.aulaBatteryPercent", { percent: aula.state.battery.percent })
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
                <small className="setting-note">{t(locale, "kb.aulaNote")}</small>
              </div>
            </div>
            <dl className="keyboard-identity">
              <div><dt>{t(locale, "kb.identityFirmware")}</dt><dd>{displayText(locale, keyboard.identity.firmwareVersion ?? notReported)}</dd></div>
              <div><dt>{t(locale, "kb.boardId")}</dt><dd>{displayText(locale, aula?.state.modelId ?? keyboard.identity.boardId ?? notReported)}</dd></div>
              {aula?.connectionType ? (
                <div>
                  <dt>{t(locale, "test.connection")}</dt>
                  <dd title={aula.connectionDetail ? displayText(locale, aula.connectionDetail) : undefined}>
                    {connectionText(locale, aula.connectionType)}
                  </dd>
                </div>
              ) : null}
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

          {aula ? (
            <>
              <article className="setting-card keyboard-workspace-card">
                <div className="setting-heading">
                  <div>
                    <h2>{t(locale, "kb.aulaProfileTitle")}</h2>
                    <small className="setting-note">{t(locale, "kb.aulaProfileNote")}</small>
                  </div>
                </div>
                <Segmented
                  id="aula-profile"
                  ariaLabel={t(locale, "kb.aulaProfileTitle")}
                  disabled={disabled}
                  value={aula.activeProfile}
                  options={Array.from({ length: aula.profileCount }, (_, profile) => ({
                    value: profile,
                    label: tp(locale, "kb.aulaProfileN", { n: profile + 1 }),
                  }))}
                  onChange={(profile) => void control.applyKeyboardCommand({ kind: "aulaProfile", profile })}
                />
              </article>

              <article className="setting-card keyboard-workspace-card">
                <div className="setting-heading">
                  <div><h2>{t(locale, "kb.aulaSystemTitle")}</h2></div>
                </div>
                <Segmented
                  id="aula-system"
                  ariaLabel={t(locale, "kb.aulaSystemTitle")}
                  disabled={disabled}
                  value={aula.state.systemMode}
                  options={[
                    { value: "Windows" as AulaSystemMode, label: t(locale, "kb.aulaSystemWin") },
                    { value: "macOS" as AulaSystemMode, label: t(locale, "kb.aulaSystemMac") },
                  ]}
                  onChange={(mode) => void control.applyKeyboardCommand({ kind: "aulaSystem", mode })}
                />
              </article>
            </>
          ) : null}
        </>
      ) : null}

      {snapshot.workspaceTab === "performance" && aula ? (
        <>
          <article id="keyboard-polling-card" className="setting-card keyboard-workspace-card">
            <div className="setting-heading">
              <div>
                <h2>{t(locale, "kb.pollingRate")}</h2>
                <small className="setting-note">{t(locale, "kb.aulaPollingNote")}</small>
              </div>
            </div>
            <RateSlider
              id="aula-polling"
              locale={locale}
              options={[...AULA_POLLING_RATES]}
              valueHz={aula.state.pollingRateHz}
              label={t(locale, "kb.pollingRate")}
              disabled={disabled}
              onChange={(hz) => void control.applyKeyboardCommand({ kind: "aulaPolling", hz })}
            />
          </article>

          <MagneticDeckCard locale={locale} aula={aula} disabled={disabled} />
        </>
      ) : null}

      {snapshot.workspaceTab === "buttons" && aula ? (
        <RemapCard locale={locale} aula={aula} disabled={disabled} />
      ) : null}

      {snapshot.workspaceTab === "lighting" && aula ? (
        <>
          <LightingZoneCard
            locale={locale}
            zone="main"
            title={t(locale, "kb.aulaMainLightTitle")}
            modes={AULA_MAIN_LIGHTING_MODES}
            maxBrightness={AULA_MAIN_LIGHTING_MAX_BRIGHTNESS}
            lighting={aula.state.mainLighting}
            disabled={disabled}
          />
          <LightingZoneCard
            locale={locale}
            zone="side"
            title={t(locale, "kb.aulaSideLightTitle")}
            modes={AULA_SIDE_LIGHTING_MODES}
            maxBrightness={AULA_SIDE_LIGHTING_MAX_BRIGHTNESS}
            lighting={aula.state.sideLighting}
            disabled={disabled}
          />
          <PerKeyRgbCard locale={locale} aula={aula} disabled={disabled} />
        </>
      ) : null}
    </section>
  );
}
