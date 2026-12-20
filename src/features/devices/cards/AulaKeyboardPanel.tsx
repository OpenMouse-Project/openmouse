import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
  AULA_F99_PRO_LIGHTING_BRIGHTNESS_MAX,
  AULA_F99_PRO_LIGHTING_EFFECTS,
  AULA_F99_PRO_LIGHTING_SPEED_MAX,
  AULA_HERO_68_XS_KEYS,
  AULA_HFD_LIGHTING_MAX_BRIGHTNESS,
  AULA_HFD_LIGHTING_MAX_SPEED,
  AULA_HFD_LIGHTING_MODES,
  AULA_HFD_MINI60_HE_MAX_KEYS,
  AULA_HFD_POLLING_RATES,
  AULA_HFD_SOCD_MODES,
  AULA_LIGHTING_MAX_SPEED,
  AULA_MAIN_LIGHTING_MAX_BRIGHTNESS,
  AULA_MAIN_LIGHTING_MODES,
  AULA_POLLING_RATES,
  AULA_SIDE_LIGHTING_MAX_BRIGHTNESS,
  AULA_SIDE_LIGHTING_MODES,
  type AulaHfdKeyBinding,
  type AulaHfdKeyLayoutEntry,
  type AulaHfdSocdModeCode,
  type AulaLightingState,
  type AulaLightingZone,
  type AulaSystemMode,
} from "@openmouse/keyboard-protocol/aula";
import * as control from "../../../device/controller";
import type { AulaHfdWorkspace, AulaWorkspace } from "../../../device/aula-workspace";
import type { ControlSnapshot, KeyboardView } from "../../../device/types";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { type I18nKey, connectionText, displayText, t, tp } from "../../../i18n/index";
import { KeyDeckDragBox, parseNumericKeyId, useKeyDeckDragSelect } from "../../../shared/useKeyDeckDragSelect";
import { ColorPicker } from "../../../shared/ColorPicker";
import { BatteryIcon, OptionMenu, RateSlider, Segmented, StepperSlider, SwitchRow } from "../../../shared/ui";
import { hexToRgb, rgbToHex } from "../../../shared/color-math";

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

function formatMm(mm: number): string {
  return `${mm.toFixed(2)} mm`;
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
    const [r, g, b] = hexToRgb(color) ?? [255, 0, 0];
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
  const drag = useKeyDeckDragSelect<number>({
    disabled,
    selected,
    parseKeyId: parseNumericKeyId,
    onChange: setSelected,
  });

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
        <div
          ref={drag.containerRef}
          className={`arbiter-deck has-drag-select${drag.dragging ? " is-dragging" : ""}`}
          role="group"
          aria-label={t(locale, "kb.aulaTravelTitle")}
          {...drag.handlers}
        >
          <KeyDeckDragBox box={drag.box} />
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
                    data-key-id={key.keyId}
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
        formatValue={(v) => formatMm(Math.round(v * 1000) / 1000)}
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
        formatValue={(v) => formatMm(Math.round(v * 1000) / 1000)}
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
        formatValue={(v) => formatMm(Math.round(v * 1000) / 1000)}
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
        formatValue={(v) => formatMm(Math.round(v * 1000) / 1000)}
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
        formatValue={(v) => formatMm(Math.round(v * 1000) / 1000)}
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
  const drag = useKeyDeckDragSelect<number>({
    disabled,
    selected,
    parseKeyId: parseNumericKeyId,
    onChange: setSelected,
  });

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
        <div
          ref={drag.containerRef}
          className={`arbiter-deck has-drag-select${drag.dragging ? " is-dragging" : ""}`}
          role="group"
          aria-label={t(locale, "kb.aulaPerKeyTitle")}
          {...drag.handlers}
        >
          <KeyDeckDragBox box={drag.box} />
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
                    data-key-id={key.keyId}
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
          const [r, g, b] = hexToRgb(color) ?? [255, 0, 0];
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
                  <dd>
                    {connectionText(locale, aula.connectionType)}
                    {aula.connectionDetail ? ` · ${displayText(locale, aula.connectionDetail)}` : null}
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

const EFFECT_KEYS: readonly I18nKey[] = [
  "kb.aulaEffectOff",
  "kb.aulaEffectStatic",
  "kb.aulaEffectBreathing",
  "kb.aulaEffectRainbow",
  "kb.aulaEffectTrigger",
  "kb.aulaEffectRaindrop",
  "kb.aulaEffectRainbowWheel",
  "kb.aulaEffectRipple",
  "kb.aulaEffectStars",
  "kb.aulaEffectSnow",
  "kb.aulaEffectFlow",
  "kb.aulaEffectWave",
  "kb.aulaEffectShadow",
  "kb.aulaEffectSineWave",
  "kb.aulaEffectLeftRightScan",
  "kb.aulaEffectWindmill",
  "kb.aulaEffectWaterfall",
  "kb.aulaEffectBlossom",
  "kb.aulaEffectVortex",
  "kb.aulaEffectCustom",
];

function batteryText(snapshot: ControlSnapshot, percent: number | null, charging: boolean | null): string {
  const { locale } = snapshot.preferences;
  if (percent === null) return t(locale, "kb.notReported");
  if (charging) return tp(locale, "kb.aulaBatteryCharging", { percent });
  if (percent === 100) return tp(locale, "kb.aulaBatteryFull", { percent });
  return tp(locale, "kb.aulaBatteryPercent", { percent });
}

export function AulaF99ProPanel({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const keyboard = snapshot.keyboard;
  if (!keyboard || keyboard.family !== "aula-f99pro") return null;
  return <AulaF99ProWorkspace snapshot={snapshot} keyboard={keyboard} />;
}

function AulaF99ProWorkspace({ snapshot, keyboard }: { snapshot: ControlSnapshot; keyboard: KeyboardView }): ReactNode {
  const locale = snapshot.preferences.locale;
  const state = keyboard.workspace.aulaF99Pro;
  const busy = keyboard.trigger.busy;
  const faulted = Boolean(keyboard.faulted);
  const disabled = busy || faulted || !state;
  const [effect, setEffect] = useState(state?.effect ?? 0);
  const [brightness, setBrightness] = useState(state?.brightness ?? 0);
  const [speed, setSpeed] = useState(state?.speed ?? 0);

  useEffect(() => {
    if (!state) return;
    setEffect(state.effect);
    setBrightness(state.brightness);
    setSpeed(state.speed);
  }, [state]);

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
        <article className="setting-card keyboard-identity-card keyboard-workspace-card">
          <div className="setting-heading">
            <div>
              <h2>{keyboard.name}</h2>
              <small className="setting-note">{t(locale, "kb.aulaF99ProNote")}</small>
            </div>
          </div>
          <dl className="keyboard-identity">
            {state?.batteryPercent !== null && state?.batteryPercent !== undefined ? (
              <div>
                <dt>{t(locale, "kb.aulaBattery")}</dt>
                <dd><BatteryIcon percent={state.batteryPercent} state={state.charging ? "Charging" : state.batteryPercent === 100 ? "Full" : "Discharging"} /> {batteryText(snapshot, state.batteryPercent, state.charging)}</dd>
              </div>
            ) : null}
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
      ) : null}

      {snapshot.workspaceTab === "lighting" ? (
        <article className="setting-card keyboard-workspace-card">
          <div className="setting-heading"><div><h2>{t(locale, "kb.aulaMainLightTitle")}</h2></div></div>
          <div className="keyboard-fields">
            <label className="keyboard-field">
              <span>{t(locale, "kb.aulaLightMode")}</span>
              <OptionMenu
                id="aula-f99pro-light-effect"
                ariaLabel={t(locale, "kb.aulaLightMode")}
                value={effect}
                disabled={disabled}
                options={AULA_F99_PRO_LIGHTING_EFFECTS.map((_, index) => ({
                  value: index,
                  label: t(locale, EFFECT_KEYS[index]!),
                }))}
                onChange={(value) => {
                  const next = Number(value);
                  setEffect(next);
                  void control.applyKeyboardCommand({ kind: "aulaF99ProLighting", effect: next });
                }}
              />
            </label>
          </div>
          <StepperSlider
            id="aula-f99pro-light-brightness"
            label={t(locale, "kb.aulaLightBrightness")}
            value={brightness}
            min={0}
            max={AULA_F99_PRO_LIGHTING_BRIGHTNESS_MAX}
            step={1}
            scale={["0", "", String(AULA_F99_PRO_LIGHTING_BRIGHTNESS_MAX)]}
            formatValue={(value) => String(value)}
            disabled={disabled || effect === 0}
            onCommit={setBrightness}
          />
          <StepperSlider
            id="aula-f99pro-light-speed"
            label={t(locale, "kb.aulaLightSpeed")}
            value={speed}
            min={0}
            max={AULA_F99_PRO_LIGHTING_SPEED_MAX}
            step={1}
            scale={["0", "", String(AULA_F99_PRO_LIGHTING_SPEED_MAX)]}
            formatValue={(value) => String(value)}
            disabled={disabled || effect === 0 || effect === 19}
            onCommit={setSpeed}
          />
          <button
            type="button"
            className="om-btn is-primary"
            disabled={disabled || effect === 0}
            onClick={() => void control.applyKeyboardCommand({
              kind: "aulaF99ProLighting",
              brightness,
              ...(effect === 19 ? {} : { speed }),
            })}
          >
            {t(locale, "kb.aulaApplyLight")}
          </button>
        </article>
      ) : null}
    </section>
  );
}

const HFD_DECK_ROWS = [0, 1, 2, 3, 4].map((row) => AULA_HFD_MINI60_HE_MAX_KEYS.filter((key) => key.row === row));
const KEY_INFO_BY_SLOT = new Map<number, AulaHfdKeyLayoutEntry>(
  AULA_HFD_MINI60_HE_MAX_KEYS.map((key) => [key.slot, key] as const),
);
const KEY_LABEL_BY_USAGE = new Map<number, string>(
  AULA_HFD_MINI60_HE_MAX_KEYS.filter((key) => key.defaultHidUsage > 0).map((key) => [key.defaultHidUsage, key.label] as const),
);
const HID_KEYS = AULA_HFD_MINI60_HE_MAX_KEYS.filter((key) => key.defaultHidUsage > 0);
const DEFAULT_KEY_SLOT = 49; // A
const DEFAULT_PARTNER_SLOT = 51; // D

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

function HfdMagneticDeckCard({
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
  const drag = useKeyDeckDragSelect<number>({
    disabled,
    selected,
    parseKeyId: parseNumericKeyId,
    onChange: setSelected,
  });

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
        <div
          ref={drag.containerRef}
          className={`arbiter-deck has-drag-select${drag.dragging ? " is-dragging" : ""}`}
          role="group"
          aria-label={t(locale, "kb.aulaTravelTitle")}
          {...drag.handlers}
        >
          <KeyDeckDragBox box={drag.box} />
          {HFD_DECK_ROWS.map((row, rowIndex) => (
            <div className="arbiter-deck-row" key={rowIndex}>
              {row.map((key) => {
                const isSelected = selectedSet.has(key.slot);
                const rt = rtMap.get(key.slot);
                const detail = rt && rt.axisType > 0 ? `${rt.actuationMm.toFixed(2)}${rt.rapidTriggerEnabled ? " RT" : ""}` : null;
                return (
                  <button
                    type="button"
                    key={key.slot}
                    data-key-id={key.slot}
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

  const activeSocdLabels = useMemo(() => summarizeSocdPairs(aulaHfd.mainKeymap), [aulaHfd.mainKeymap]);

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
            {HFD_DECK_ROWS.map((row, rowIndex) => (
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
  const drag = useKeyDeckDragSelect<number>({
    disabled,
    selected,
    parseKeyId: parseNumericKeyId,
    onChange: setSelected,
  });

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
            const [red, green, blue] = hexToRgb(color) ?? [255, 0, 0];
            void control.applyKeyboardCommand({
              kind: "aulaHfdLighting",
              patch: {
                mode,
                brightness,
                speed,
                direction: direction ? 1 : 0,
                randomColor,
                red,
                green,
                blue,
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
          <div
            ref={drag.containerRef}
            className={`arbiter-deck has-drag-select${drag.dragging ? " is-dragging" : ""}`}
            role="group"
            aria-label={t(locale, "kb.aulaPerKeyTitle")}
            {...drag.handlers}
          >
            <KeyDeckDragBox box={drag.box} />
            {HFD_DECK_ROWS.map((row, rowIndex) => (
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
                      data-key-id={key.slot}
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
            const [red, green, blue] = hexToRgb(keyColor) ?? [255, 0, 0];
            void control.applyKeyboardCommand({
              kind: "aulaHfdCustomLed",
              entries: selected.map((slot) => ({ slot, red, green, blue })),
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
                  onCommit={(sleepMinutes) => control.applyKeyboardCommand({ kind: "aulaHfdGameMode", patch: { sleepMinutes } })}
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
                  onCommit={(topDeadzoneMm) => control.applyKeyboardCommand({ kind: "aulaHfdGameMode", patch: { topDeadzoneMm } })}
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
                  onCommit={(bottomDeadzoneMm) => control.applyKeyboardCommand({ kind: "aulaHfdGameMode", patch: { bottomDeadzoneMm } })}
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

          <HfdMagneticDeckCard locale={locale} aulaHfd={aulaHfd} disabled={disabled} />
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
