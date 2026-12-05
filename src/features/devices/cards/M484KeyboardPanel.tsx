import { useEffect, useRef, useState, type ReactNode } from "react";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import { isM484WritableTriggerMode, m484TriggerRanges, M484_TRIGGER_MODE, type M484KeyPatch } from "@openmouse/keyboard-protocol/m484";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { displayText, t } from "../../../i18n/index";
import { StepperSlider, SwitchRow } from "../../../shared/ui";
import type { InterfaceLocale } from "../../settings/interface-preferences";

function colorValue({ r, g, b }: { r: number; g: number; b: number }): string {
  return `#${[r, g, b].map(channel => channel.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

type M484State = NonNullable<KeyboardStatus["m484"]>;
type KeySettings = M484State["configuration"]["keys"][number];

function KeySettingsCard({ locale, state, selected, label, disabled }: {
  locale: InterfaceLocale;
  state: M484State;
  selected: KeySettings;
  label?: string;
  disabled: boolean;
}): ReactNode {
  const { travelLimits } = state.configuration;
  const writable = state.writable && isM484WritableTriggerMode(selected.mode);
  const ranges = m484TriggerRanges(travelLimits);
  const rapid = selected.mode !== M484_TRIGGER_MODE.off;
  const formatter = new Intl.NumberFormat(locale, { style: "unit", unit: "millimeter", maximumFractionDigits: 3 });
  const format = (steps: number) => formatter.format(steps * travelLimits.stepMm);
  const session = control.keyboardSession();
  const write = async (patch: M484KeyPatch) => {
    await control.runKeyboardCommand({ kind: "m484KeySettings", index: selected.index, patch }, session);
  };
  const sliders = [
    { field: "actuationSteps", label: t(locale, "kb.travel"), min: ranges.actuationMin, max: ranges.actuationMax,
      editable: writable && selected.actuationSteps === selected.secondaryActuationSteps },
    { field: "rapidPressSteps", label: t(locale, "kb.rapidTriggerPress"), min: ranges.rapidMin, max: ranges.rapidMax, editable: writable },
    { field: "rapidReleaseSteps", label: t(locale, "kb.rapidTriggerRelease"), min: ranges.rapidMin, max: ranges.rapidMax, editable: writable },
  ] as const;

  return (
    <fieldset className="keyboard-fields" disabled={disabled} aria-label={label}>
      {writable ? <SwitchRow id="m484-rapid-trigger" label={t(locale, "kb.rapidGroup")} value={rapid}
        disabled={disabled} onChange={rapidTrigger => void write({ rapidTrigger })} /> :
        <dl className="keyboard-identity"><div><dt>{t(locale, "kb.rapidGroup")}</dt><dd>{t(locale, rapid ? "common.on" : "common.off")}</dd></div></dl>}
      {sliders.filter(setting => setting.field === "actuationSteps" || rapid).map(setting => {
        const value = selected[setting.field];
        return setting.editable && value >= setting.min && value <= setting.max && setting.min < setting.max
          ? <StepperSlider key={setting.field} id={`m484-${setting.field}`} label={setting.label} value={value}
              min={setting.min} max={setting.max} step={1} scale={[format(setting.min), "", format(setting.max)]}
              formatValue={format} disabled={disabled}
              onCommit={next => write({ [setting.field]: next })} />
          : <dl key={setting.field} className="keyboard-identity"><div><dt>{setting.label}</dt><dd>{format(value)}</dd></div></dl>;
      })}
    </fieldset>
  );
}

function TravelMonitor({ locale, index, state, disabled }: {
  locale: InterfaceLocale;
  index: number;
  state: M484State;
  disabled: boolean;
}): ReactNode {
  const operation = useRef<AbortController | null>(null);
  const [watching, setWatching] = useState(false);
  const [steps, setSteps] = useState<number | null>(null);
  const session = control.keyboardSession();
  useEffect(() => {
    const stop = () => operation.current?.abort();
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
      operation.current = null;
    };
  }, [session]);
  const { stepMm, maximumSteps } = state.configuration.travelLimits;
  const format = new Intl.NumberFormat(locale, { style: "unit", unit: "millimeter", maximumFractionDigits: 3 });

  const startOrStop = () => {
    if (operation.current) {
      operation.current.abort();
      return;
    }
    const abort = new AbortController();
    operation.current = abort;
    setSteps(null);
    setWatching(true);
    void control.runKeyboardCommand({
      kind: "m484Travel", index, signal: abort.signal,
      listener: sample => { if (!abort.signal.aborted) setSteps(sample.steps); },
    }, session).finally(() => {
      if (operation.current !== abort) return;
      operation.current = null;
      setWatching(false);
      setSteps(null);
    });
  };

  return (
    <div className="keyboard-fields">
      <div className="setting-heading"><h3>{t(locale, "kb.keychronLive")}</h3></div>
      <meter aria-label={t(locale, "kb.keychronLive")} min={0} max={maximumSteps} value={steps ?? 0} />
      <output>{steps === null ? "–" : format.format(steps * stepMm)}</output>
      <button type="button" className="om-btn" disabled={disabled && !watching} onClick={startOrStop}>
        {t(locale, watching ? "map.stop" : "hw.start")}
      </button>
    </div>
  );
}

export function M484KeyboardPanel({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const keyboard = snapshot.keyboard;
  if (!keyboard) return null;

  const { locale } = snapshot.preferences;
  const { workspaceTab } = snapshot;
  const state = keyboard.workspace.vendorStatus?.m484;
  const layout = state?.model.layout;
  const config = state?.configuration;
  const selected = config?.keys.find(key => key.index === selectedIndex) ?? config?.keys[0];
  const selectedLabel = layout?.keys.find(key => key.index === selected?.index)?.label;
  const lighting = config?.lighting;
  const disabled = keyboard.trigger.busy || keyboard.faulted === true;
  const session = control.keyboardSession();
  const maxBrightness = config?.lightingModes.maxBrightness ?? 0;
  const brightnessFormat = new Intl.NumberFormat(locale);

  return (
    <section className="keyboard-panel" data-workspace-host role="tabpanel" aria-labelledby={`workspace-tab-${workspaceTab}`}>
      {keyboard.trigger.statusText ? <output className="keyboard-status" role="status">{displayText(locale, keyboard.trigger.statusText)}</output> : null}
      {workspaceTab === "overview" ? (
        <article className="setting-card keyboard-identity-card">
          <div className="setting-heading"><h2>{keyboard.name}</h2></div>
          <dl className="keyboard-identity">
            <div><dt>{t(locale, "kb.identityFirmware")}</dt><dd><bdi>{[keyboard.identity.firmwareVersion, state?.identity.build].filter(Boolean).join(" · ")}</bdi></dd></div>
            {state ? <div><dt>{t(locale, "kb.boardId")}</dt><dd><bdi>{state.identity.board} · {state.model.databaseName}</bdi></dd></div> : null}
          </dl>
          <button type="button" className="om-btn" disabled={disabled} onClick={() => void control.applyKeyboardCommand({ kind: "refresh" })}>
            {t(locale, "kb.refresh")}
          </button>
        </article>
      ) : null}
      {workspaceTab === "performance" && config && layout ? <>
        {config.pollingRateHz !== null ? <article className="setting-card keyboard-workspace-card">
          <div className="setting-heading"><h2>{t(locale, "kb.pollingRate")}</h2></div>
          <output>{`${config.pollingRateHz} Hz`}</output>
        </article> : null}
        <article className="setting-card keyboard-workspace-card">
          <div className="setting-heading"><h2>{t(locale, "kb.keychronTravel")}</h2></div>
          <div className="keyboard-key-deck">
            <div className="m484-key-layout" role="group" aria-label={t(locale, "kb.keychronKeys")} style={{ aspectRatio: `${layout.width} / ${layout.height}` }}>
              {layout.keys.map(key => {
                const position = {
                  insetInlineStart: `${100 * key.x / layout.width}%`, top: `${100 * key.y / layout.height}%`,
                  width: `${100 * key.width / layout.width}%`, height: `${100 * key.height / layout.height}%`,
                };
                if (key.shape === "knob") return <span key={key.index} className="keyboard-key m484-key-knob" style={position} role="img" aria-label={key.label} title={key.label}>{"◉"}</span>;
                return (
                  <button type="button" key={key.index} className={`keyboard-key${key.index === selected?.index ? " is-selected" : ""}`}
                    aria-pressed={key.index === selected?.index} disabled={disabled} style={position} onClick={() => setSelectedIndex(key.index)} title={key.label}>
                    {key.label}
                  </button>
                );
              })}
            </div>
          </div>
          {selected && state ? <KeySettingsCard key={selected.index} locale={locale} state={state} selected={selected}
            label={selectedLabel} disabled={disabled} /> : null}
          {selected && state?.writable ? <TravelMonitor key={selected.index} locale={locale}
            index={selected.index} state={state} disabled={disabled} /> : null}
        </article>
      </> : null}
      {workspaceTab === "lighting" && lighting ? (
        <article className="setting-card keyboard-workspace-card">
          <div className="setting-heading"><h2>{t(locale, "tab.lighting")}</h2></div>
          {state?.writable && lighting.raw.length === 12 && maxBrightness > 0 && lighting.brightness <= maxBrightness
            ? <StepperSlider id="m484-brightness" label={t(locale, "kb.brightness")} value={lighting.brightness}
                min={0} max={maxBrightness} step={1} scale={[brightnessFormat.format(0), "", brightnessFormat.format(maxBrightness)]}
                formatValue={value => brightnessFormat.format(value)} disabled={disabled}
                onCommit={async brightness => { await control.runKeyboardCommand({ kind: "m484Brightness", brightness }, session); }} />
            : <dl className="keyboard-identity"><div><dt>{t(locale, "kb.brightness")}</dt><dd>{lighting.brightness}</dd></div></dl>}
          <dl className="keyboard-identity">
            <div><dt>{t(locale, "kb.lightingOn")}</dt><dd>{t(locale, lighting.enabled && lighting.brightness > 0 ? "common.on" : "common.off")}</dd></div>
            <div><dt>{t(locale, "light.effect")}</dt><dd>{lighting.effect}</dd></div>
            <div><dt>{t(locale, "kb.speed")}</dt><dd>{lighting.speed}</dd></div>
            <div><dt>{t(locale, "light.colour")}</dt><dd><bdi>{colorValue(lighting.foreground)}</bdi></dd></div>
            <div><dt>{t(locale, "light.colour2")}</dt><dd><bdi>{colorValue(lighting.background)}</bdi></dd></div>
          </dl>
        </article>
      ) : null}
    </section>
  );
}
