import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  AULA_F99_PRO_LIGHTING_EFFECTS,
  AULA_F99_PRO_LIGHTING_BRIGHTNESS_MAX,
  AULA_F99_PRO_LIGHTING_SPEED_MAX,
} from "@openmouse/keyboard-protocol/aula-f99pro";
import * as control from "../../../device/controller";
import type { ControlSnapshot, KeyboardView } from "../../../device/types";
import { displayText, t, tp, type I18nKey } from "../../../i18n/index";
import { BatteryIcon, OptionMenu, StepperSlider } from "../../../shared/ui";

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
