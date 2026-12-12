import { useState, type ReactNode } from "react";
import {
  HOLTEK_BRIGHTNESS_MAX,
  HOLTEK_BRIGHTNESS_MIN,
  HOLTEK_COLOR_MAX,
  HOLTEK_COLOR_MIN,
  HOLTEK_LED_EFFECTS,
  HOLTEK_SPEED_MAX,
  HOLTEK_SPEED_MIN,
  type HoltekLedSettings,
} from "@openmouse/keyboard-protocol/holtek";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { displayText, t, tp } from "../../../i18n/index";
import { OptionMenu, Segmented, StepperSlider } from "../../../shared/ui";

const PROFILE_SLOTS = [0, 1, 2, 3] as const;

const HOLTEK_COLOR_KEYS = [
  "kb.htColorRed",
  "kb.htColorGreen",
  "kb.htColorYellow",
  "kb.htColorBlue",
  "kb.htColorCyan",
  "kb.htColorMagenta",
  "kb.htColorWhite",
] as const;

export function HoltekKeyboardPanel({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const keyboard = snapshot.keyboard;
  const [confirmReset, setConfirmReset] = useState(false);

  if (!keyboard || keyboard.family !== "holtek") return null;
  const locale = snapshot.preferences.locale;
  const tab = snapshot.workspaceTab;
  const state = keyboard.workspace.holtek;
  const busy = keyboard.trigger.busy;
  const notReported = t(locale, "kb.notReported");

  const usbId = `${keyboard.vendorId.toString(16).padStart(4, "0")}:${keyboard.productId.toString(16).padStart(4, "0")}`.toUpperCase();
  const led: HoltekLedSettings | null = state?.led ?? null;
  const activeEffect = led ? HOLTEK_LED_EFFECTS.find((entry) => entry.id === led.effect) : undefined;
  const effectOptions = HOLTEK_LED_EFFECTS.map((entry) => ({
    value: String(entry.id),
    label: displayText(locale, entry.name),
  }));
  if (led && !activeEffect) {
    effectOptions.push({ value: String(led.effect), label: displayText(locale, `Effect ${led.effect}`) });
  }

  const updateLed = (patch: Partial<HoltekLedSettings>): Promise<void> => {
    if (!led) return Promise.resolve();
    return control.applyKeyboardCommand({ kind: "holtekLed", led: { ...led, ...patch } });
  };

  // Firmware speed: 1 is fastest, 5 is slowest. Present 1 (slowest) .. 5 (fastest) in the UI.
  const uiSpeed = led ? HOLTEK_SPEED_MAX + HOLTEK_SPEED_MIN - led.speed : HOLTEK_SPEED_MIN;

  return (
    <section className="keyboard-panel" data-workspace-host role="tabpanel" aria-labelledby={`workspace-tab-${tab}`}>
      {keyboard.trigger.statusText ? (
        <output className="keyboard-status" role="status">{displayText(locale, keyboard.trigger.statusText)}</output>
      ) : null}

      {tab === "overview" ? (
        <article id="keyboard-card" className="setting-card keyboard-workspace-card is-wide">
          <div className="setting-heading">
            <div>
              <h2>{keyboard.name}</h2>
              <small className="setting-note">{t(locale, "kb.htNote")}</small>
            </div>
            <button
              type="button"
              className="om-btn"
              disabled={busy}
              onClick={() => void control.applyKeyboardCommand({ kind: "refresh" })}
            >
              {t(locale, "kb.refresh")}
            </button>
          </div>
          <dl className="keyboard-identity">
            <div>
              <dt>{t(locale, "kb.identityFirmware")}</dt>
              <dd>{displayText(locale, keyboard.identity.firmwareVersion ?? notReported)}</dd>
            </div>
            <div>
              <dt>{t(locale, "kb.glLayout")}</dt>
              <dd>{displayText(locale, keyboard.identity.pcbVersion ?? notReported)}</dd>
            </div>
            <div>
              <dt>{t(locale, "kb.glUsbId")}</dt>
              <dd>{displayText(locale, usbId)}</dd>
            </div>
          </dl>
        </article>
      ) : null}

      {tab === "profiles" ? (
        <article className="setting-card keyboard-workspace-card is-wide">
          <div className="setting-heading">
            <div>
              <h2>{t(locale, "kb.htProfileTitle")}</h2>
              <small className="setting-note">{t(locale, "kb.htProfileNote")}</small>
            </div>
          </div>
          <Segmented
            ariaLabel={t(locale, "kb.htProfileTitle")}
            disabled={busy || !state}
            value={state?.profile ?? 0}
            options={PROFILE_SLOTS.map((slot) => ({
              value: slot,
              label: tp(locale, "kb.glProfileN", { n: slot + 1 }),
            }))}
            onChange={(profile) => void control.applyKeyboardCommand({ kind: "holtekProfile", profile })}
          />
        </article>
      ) : null}

      {tab === "lighting" ? (
        <article className="setting-card keyboard-workspace-card is-wide">
          <div className="setting-heading">
            <div>
              <h2>{t(locale, "kb.htLightingTitle")}</h2>
              <small className="setting-note">{t(locale, "kb.htLightingNote")}</small>
            </div>
          </div>
          {led ? (
            <div className="keyboard-fields">
              <div className="keyboard-field">
                <span>{t(locale, "kb.htEffect")}</span>
                <OptionMenu
                  id="holtek-led-effect"
                  ariaLabel={t(locale, "kb.htEffect")}
                  disabled={busy}
                  value={String(led.effect)}
                  options={effectOptions}
                  onChange={(next) => void updateLed({ effect: Number(next) })}
                />
              </div>
              <StepperSlider
                id="holtek-led-brightness"
                label={t(locale, "kb.htBrightness")}
                disabled={busy}
                min={HOLTEK_BRIGHTNESS_MIN}
                max={HOLTEK_BRIGHTNESS_MAX}
                step={1}
                scale={["0%", "", "100%"]}
                formatValue={(v) => `${Math.round((v / HOLTEK_BRIGHTNESS_MAX) * 100)}%`}
                value={led.brightness}
                onCommit={(brightness) => updateLed({ brightness })}
              />
              {activeEffect?.hasSpeed !== false ? (
                <StepperSlider
                  id="holtek-led-speed"
                  label={t(locale, "kb.htSpeed")}
                  disabled={busy}
                  min={HOLTEK_SPEED_MIN}
                  max={HOLTEK_SPEED_MAX}
                  step={1}
                  scale={[String(HOLTEK_SPEED_MIN), "", String(HOLTEK_SPEED_MAX)]}
                  formatValue={(v) => String(v)}
                  value={uiSpeed}
                  onCommit={(next) => updateLed({ speed: HOLTEK_SPEED_MAX + HOLTEK_SPEED_MIN - next })}
                />
              ) : null}
              {activeEffect?.hasDirection ? (
                <div className="keyboard-field">
                  <span>{t(locale, "kb.htDirection")}</span>
                  <Segmented
                    ariaLabel={t(locale, "kb.htDirection")}
                    disabled={busy}
                    value={led.direction}
                    options={[
                      { value: 0, label: t(locale, "kb.htForward") },
                      { value: 1, label: t(locale, "kb.htReverse") },
                    ]}
                    onChange={(direction) => void updateLed({ direction })}
                  />
                </div>
              ) : null}
              {activeEffect?.hasColor !== false ? (
                <div className="keyboard-field">
                  <span>{t(locale, "kb.htColor")}</span>
                  <OptionMenu
                    id="holtek-led-color"
                    ariaLabel={t(locale, "kb.htColor")}
                    disabled={busy}
                    value={String(led.color)}
                    options={Array.from({ length: HOLTEK_COLOR_MAX - HOLTEK_COLOR_MIN + 1 }, (_, idx) => {
                      const preset = HOLTEK_COLOR_MIN + idx;
                      const colorKey = HOLTEK_COLOR_KEYS[idx];
                      const label = preset === HOLTEK_COLOR_MAX
                        ? t(locale, "kb.htRainbow")
                        : colorKey
                          ? t(locale, colorKey)
                          : tp(locale, "kb.htPresetN", { n: idx + 1 });
                      return { value: String(preset), label };
                    })}
                    onChange={(next) => void updateLed({ color: Number(next) })}
                  />
                </div>
              ) : null}
            </div>
          ) : (
            <p className="keyboard-empty">{state === undefined ? t(locale, "kb.reading") : notReported}</p>
          )}
        </article>
      ) : null}

      {tab === "advanced" ? (
        <article className="setting-card keyboard-workspace-card is-wide">
          <div className="setting-heading">
            <div>
              <h2>{t(locale, "kb.htResetTitle")}</h2>
              <small className="setting-note">{t(locale, "kb.htResetNote")}</small>
            </div>
            {confirmReset ? (
              <div className="keyboard-inline-form">
                <button
                  type="button"
                  className="om-btn is-primary"
                  disabled={busy}
                  onClick={() => {
                    setConfirmReset(false);
                    void control.applyKeyboardCommand({ kind: "holtekFactoryReset" });
                  }}
                >
                  {t(locale, "kb.htResetConfirm")}
                </button>
                <button
                  type="button"
                  className="om-btn"
                  disabled={busy}
                  onClick={() => setConfirmReset(false)}
                >
                  {t(locale, "kb.htResetCancel")}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="om-btn"
                disabled={busy || !state}
                onClick={() => setConfirmReset(true)}
              >
                {t(locale, "kb.htResetButton")}
              </button>
            )}
          </div>
        </article>
      ) : null}
    </section>
  );
}
