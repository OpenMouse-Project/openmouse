import type { FormEvent, ReactNode } from "react";
import { isLogitechG915XTkl, logitechRgbMode, type LogitechRgbMode } from "@openmouse/keyboard-protocol/logitech";
import type { ControlSnapshot } from "../../../device/types";
import * as control from "../../../device/controller";
import { displayText, t } from "../../../i18n/index";
import { Palette, Timer } from "lucide-react";
import { Segmented, StepperSlider, SwitchRow } from "../../../shared/ui";
import { logitechPerformanceControls } from "../workspace-tabs";
import { LogitechClusterEffects, LogitechInactivity, LogitechStartupEditor, LogitechZoneEditor } from "./LogitechLightingEditor";

const MODES: readonly LogitechRgbMode[] = ["Off", "Static", "Cycling", "Wave", "Breathing single"];

export function LogitechKeyboardPanel({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const keyboard = snapshot.keyboard;
  if (!keyboard) return null;
  const { locale } = snapshot.preferences;
  const status = keyboard.workspace.vendorStatus?.logitech;
  const busy = keyboard.trigger.busy;
  const tab = snapshot.workspaceTab;
  const identity = keyboard.identity;
  const brightness = status?.brightness;
  const { polling, rapidTrigger, keyPriority } = logitechPerformanceControls(status);
  // Protocol versions before performance reporting still expose the individual values.
  const performanceStatus = status && "performanceStatus" in status ? status.performanceStatus : null;
  const performanceReadFailed = performanceStatus === "unavailable" || performanceStatus === "partial";
  const lighting = status?.lighting;
  const g915XTkl = status && [status.productId, ...status.modelIds].some(isLogitechG915XTkl);
  // 0x8071 applies a mode only where supported. Offer only modes shared by all clusters.
  const modes = lighting?.rgbZones.length
    ? MODES.filter(mode => lighting.rgbZones.every(zone => zone.effects.some(effect => logitechRgbMode(effect.id) === mode)))
    : [];
  const sendColor = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const red = Number(values.get("red"));
    const green = Number(values.get("green"));
    const blue = Number(values.get("blue"));
    if ([red, green, blue].every(value => Number.isInteger(value) && value >= 0 && value <= 255)) {
      void control.applyKeyboardCommand({ kind: "logitechSolidColor", red, green, blue });
    }
  };

  const refresh = <button type="button" className="om-btn" disabled={busy}
    onClick={() => void control.applyKeyboardCommand({ kind: "logitechRefresh" })}>{t(locale, "kb.refresh")}</button>;
  const performanceNotice = performanceReadFailed
    ? <p className="setting-note">{t(locale, "kb.logitechPerformanceReadFailed")}</p>
    : null;
  return <section className={tab === "lighting" ? "keyboard-panel logitech-lighting-panel" : "keyboard-panel"} data-workspace-host role="tabpanel" aria-labelledby={`workspace-tab-${tab}`}>
    {tab === "lighting" || keyboard.trigger.statusText ? <output className="keyboard-status" role="status">{keyboard.trigger.statusText && displayText(locale, keyboard.trigger.statusText)}</output> : null}
    {tab === "overview" ? <article className="setting-card keyboard-identity-card keyboard-workspace-card">
      <div className="setting-heading"><div><h2>{keyboard.name}</h2></div></div>
      <dl className="keyboard-identity">
        {identity.firmwareVersion ? <div><dt>{t(locale, "kb.identityFirmware")}</dt><dd>{identity.firmwareVersion}</dd></div> : null}
        {identity.serial ? <div><dt>{t(locale, "kb.identitySerial")}</dt><dd>{identity.serial}</dd></div> : null}
        {status?.battery?.percent != null ? <div><dt>{t(locale, "kb.logitechBattery")}</dt><dd>{status.battery.percent}%</dd></div>
          : status?.battery?.level ? <div><dt>{t(locale, "kb.logitechBattery")}</dt><dd>{t(locale, `kb.logitechBattery${status.battery.level}`)}</dd></div> : null}
      </dl>
      {performanceNotice}
      {refresh}
    </article> : null}
    {tab === "performance" ? <article className="setting-card keyboard-workspace-card">
      <div className="setting-heading"><div><h2>{t(locale, "kb.performance")}</h2></div></div>
      {polling ? <div className="keyboard-fields">
        <span>{t(locale, "kb.pollingRate")}</span>
        <Segmented id="logitech-polling" ariaLabel={t(locale, "kb.pollingRate")} disabled={busy} value={polling.hz}
          options={polling.rates.map(hz => ({ value: hz, label: `${hz} Hz` }))}
          onChange={hz => void control.applyKeyboardCommand({ kind: "logitechPolling", hz })} />
      </div> : null}
      {rapidTrigger !== null ? <SwitchRow label={t(locale, "kb.rapidGroup")} disabled={busy} value={rapidTrigger}
        onChange={enabled => void control.applyKeyboardCommand({ kind: "logitechRapidTrigger", enabled })} /> : null}
      {keyPriority !== null ? <SwitchRow label={t(locale, "kb.logitechKeyPriority")} disabled={busy} value={keyPriority}
        onChange={enabled => void control.applyKeyboardCommand({ kind: "logitechKeyPriority", enabled })} /> : null}
      {performanceNotice}
      {performanceReadFailed ? refresh : null}
    </article> : null}
    {tab === "lighting" && (brightness || lighting?.rgbZones.length || lighting?.zones.length) ? <article className="setting-card keyboard-workspace-card">
      <div className="setting-heading"><Palette aria-hidden /><h2>{t(locale, "kb.logitechEffectActive")}</h2></div>
      {brightness && brightness.max > brightness.min ? <StepperSlider id="logitech-brightness" label={t(locale, "kb.brightness")}
        value={brightness.value} min={brightness.min} max={brightness.max} step={1} scale={[String(brightness.min), "", String(brightness.max)]}
        formatValue={value => String(value)} disabled={busy}
        onCommit={value => control.applyKeyboardCommand({ kind: "logitechBrightness", value })} /> : null}
      {lighting?.rgbZones.length ? <LogitechClusterEffects locale={locale} busy={busy} lighting={lighting} target="active" /> : null}
      {modes.length || lighting?.zones.length ? <details>
        <summary>{t(locale, "kb.logitechMoreControls")}</summary>
        {modes.length ? <div className="keyboard-fields"><span>{t(locale, "kb.logitechClusterEffects")}</span>
        <div className="keyboard-inline-form" role="group" aria-label={t(locale, "kb.logitechRgbEffect")}>
          {modes.map(mode => <button type="button" className="om-btn" key={mode} disabled={busy}
            onClick={() => void control.applyKeyboardCommand({ kind: "logitechRgbEffect", mode })}>
            {t(locale, mode === "Off" ? "common.off" : mode === "Static" ? "kb.logitechStaticBlack" : mode === "Cycling" ? "rgb.effect.cycle" : mode === "Wave" ? "rgb.effect.wave" : "rgb.effect.breath")}
          </button>)}
        </div><p className="setting-note">{t(locale, "kb.logitechRgbNoReadback")}</p>
      </div> : null}
      {lighting?.zones.length ? <form className="keyboard-inline-form" onSubmit={sendColor}>
        <fieldset className="keyboard-fields" disabled={busy}><legend>{t(locale, "kb.logitechSolidColor")}</legend>
          {(["red", "green", "blue"] as const).map(channel => <label className="keyboard-field" key={channel}>
            <span>{t(locale, `kb.logitech${channel}`)}</span><input type="number" name={channel} min={0} max={255} step={1} required autoComplete="off" />
          </label>)}
          <button type="submit" className="om-btn">{t(locale, "kb.apply")}</button>
        </fieldset>
        <p className="setting-note">{t(locale, "kb.logitechColorNoReadback")}</p>
      </form> : null}
      </details> : null}
    </article> : null}
    {tab === "lighting" && lighting?.timers ? <article className="setting-card keyboard-workspace-card">
      <div className="setting-heading"><Timer aria-hidden /><h2>{t(locale, "kb.logitechInactivity")}</h2></div>
      {lighting.rgbZones.length ? <LogitechClusterEffects locale={locale} busy={busy} lighting={lighting} target="idle" idleBrightness={!!g915XTkl} /> : null}
      <LogitechInactivity locale={locale} busy={busy} timers={lighting.timers} />
    </article> : null}
    {tab === "lighting" && lighting?.zones.length ? <LogitechZoneEditor locale={locale} busy={busy} lighting={lighting} mapped={!!g915XTkl} /> : null}
    {tab === "lighting" && lighting?.startup ? <LogitechStartupEditor locale={locale} busy={busy} startup={lighting.startup} /> : null}
  </section>;
}
