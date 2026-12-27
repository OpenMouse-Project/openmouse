import { useRef, useState, type ReactNode } from "react";
import { useM484SessionCapture } from "./use-m484-session-capture";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import { isM484WritableTriggerMode, m484TriggerRanges, m484WritablePollingRates, M484_TRIGGER_MODE, type M484KeyPatch, type M484TravelSample } from "@openmouse/keyboard-protocol/redragon";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { displayText, t, tp } from "../../../i18n/index";
import { RateSlider, StepperSlider, SwitchRow } from "../../../shared/ui";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { M484CalibrationAuditCard } from "./M484CalibrationAuditCard";
import { M484NativeCalibrationCard } from "./M484NativeCalibrationCard";
import { M484BackupCard } from "./M484BackupCard";
import { m484Can } from "./m484-access";
import { M484LightingCard } from "./M484LightingCard";
import { m484BoardId, m484KeyThresholds } from "./m484-key-display";
import { M484KeymapCard } from "./M484KeymapCard";
import { M484KeyDeck, type M484KeyAnnotation } from "./M484KeyDeck";

type M484State = NonNullable<KeyboardStatus["m484"]>;
type KeySettings = M484State["configuration"]["keys"][number];

function KeySettingsCard({ locale, state, selected, label, disabled }: {
  locale: InterfaceLocale;
  state: M484State;
  selected: readonly KeySettings[];
  label?: string;
  disabled: boolean;
}): ReactNode {
  const { travelLimits } = state.configuration;
  const anchor = selected[0]!;
  const writable = m484Can(state, "keySettings") && selected.every(key => isM484WritableTriggerMode(key.mode));
  const ranges = m484TriggerRanges(travelLimits);
  const isRapid = (key: KeySettings) => key.mode === M484_TRIGGER_MODE.linked || key.mode === M484_TRIGGER_MODE.independent;
  const unknownRapid = selected.some(key => !isM484WritableTriggerMode(key.mode));
  const rapid = selected.every(isRapid);
  const mixedRapid = selected.some(isRapid) && !rapid;
  const linked = selected.every(key => key.mode === M484_TRIGGER_MODE.linked);
  const mixedLinked = !linked && selected.some(key => key.mode === M484_TRIGGER_MODE.linked);
  const formatter = new Intl.NumberFormat(locale, { style: "unit", unit: "millimeter", maximumFractionDigits: 3 });
  const format = (steps: number) => formatter.format(steps * travelLimits.stepMm);
  const session = control.keyboardSession();
  const write = async (patch: M484KeyPatch) => {
    await control.runKeyboardCommand({ kind: "m484KeySettings", indices: selected.map(key => key.index), patch }, session);
  };
  const sliders = [
    { field: "actuationSteps", label: t(locale, "kb.travel"), min: ranges.actuationMin, max: ranges.actuationMax,
      editable: writable && selected.every(key => key.actuationSteps === key.secondaryActuationSteps) },
    { field: "rapidPressSteps", label: t(locale, linked ? "kb.mchRapidBoth" : "kb.rapidTriggerPress"), min: ranges.rapidMin, max: ranges.rapidMax,
      editable: writable && !mixedLinked },
    { field: "rapidReleaseSteps", label: t(locale, "kb.rapidTriggerRelease"), min: ranges.rapidMin, max: ranges.rapidMax,
      editable: writable && !mixedLinked },
  ] as const;

  return (
    <fieldset className="keyboard-fields" disabled={disabled} aria-label={label}>
      {writable ? <SwitchRow id="m484-rapid-trigger" label={mixedRapid ? `${t(locale, "kb.rapidGroup")} · ${t(locale, "kb.wootingMixed")}` : t(locale, "kb.rapidGroup")} value={rapid}
        disabled={disabled} onChange={rapidTrigger => void write({ rapidTrigger })} /> :
        <dl className="keyboard-identity"><div><dt>{t(locale, "kb.rapidGroup")}</dt><dd>{t(locale, unknownRapid ? "kb.m484.rtUnknown" : mixedRapid ? "kb.wootingMixed" : rapid ? "common.on" : "common.off")}</dd></div></dl>}
      {writable && rapid ? <SwitchRow id="m484-rapid-linked"
        label={mixedLinked ? `${t(locale, "kb.mchRapidLinked")} · ${t(locale, "kb.wootingMixed")}` : t(locale, "kb.mchRapidLinked")}
        value={linked} disabled={disabled} onChange={rapidLinked => void write({ rapidLinked })} /> : null}
      {sliders.filter(setting => setting.field === "actuationSteps" || (rapid && (!linked || setting.field === "rapidPressSteps"))).map(setting => {
        const value = anchor[setting.field];
        const mixed = selected.some(key => key[setting.field] !== value
          || (linked && setting.field === "rapidPressSteps" && key.rapidReleaseSteps !== value));
        return setting.editable && value >= setting.min && value <= setting.max && setting.min < setting.max
          ? <StepperSlider key={setting.field} id={`m484-${setting.field}`} label={setting.label} badge={mixed ? t(locale, "kb.wootingMixed") : undefined} value={value}
              min={setting.min} max={setting.max} step={1} scale={[format(setting.min), "", format(setting.max)]}
              formatValue={format} disabled={disabled}
              onCommit={next => write({ [setting.field]: next })} />
          : <dl key={setting.field} className="keyboard-identity"><div><dt>{setting.label}</dt><dd>{format(value)}</dd></div></dl>;
      })}
    </fieldset>
  );
}

function TravelMonitor({ locale, indices, state, disabled }: {
  locale: InterfaceLocale;
  indices: readonly number[];
  state: M484State;
  disabled: boolean;
}): ReactNode {
  const [watching, setWatching] = useState(false);
  const [samples, setSamples] = useState<readonly M484TravelSample[]>([]);
  const pending = useRef(new Map<number, M484TravelSample>());
  const frame = useRef<number | null>(null);
  const clear = () => {
    pending.current.clear();
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  };
  const session = control.keyboardSession();
  const operation = useM484SessionCapture<AbortController>(session, capture => capture.abort(), clear);
  const { stepMm, maximumSteps } = state.configuration.travelLimits;
  const format = new Intl.NumberFormat(locale, { style: "unit", unit: "millimeter", maximumFractionDigits: 3 });

  const startOrStop = () => {
    if (operation.current) {
      operation.current.abort();
      return;
    }
    const abort = new AbortController();
    operation.current = abort;
    clear();
    setSamples([]);
    setWatching(true);
    void control.runKeyboardCommand({
      kind: "m484Travel", indices, signal: abort.signal,
      listener: sample => {
        if (abort.signal.aborted) return;
        pending.current.delete(sample.index);
        pending.current.set(sample.index, sample);
        if (frame.current !== null) return;
        frame.current = requestAnimationFrame(() => {
          frame.current = null;
          setSamples([...pending.current.values()].slice(-6).reverse());
        });
      },
    }, session).finally(() => {
      if (operation.current !== abort) return;
      operation.current = null;
      // Preserve the last received samples, including those awaiting the next paint.
      setSamples([...pending.current.values()].slice(-6).reverse());
      clear();
      setWatching(false);
    });
  };

  return (
    <div className="keyboard-fields">
      <div className="setting-heading"><h3>{t(locale, "kb.keychronLive")}</h3></div>
      {watching && !samples.length ? <output>{t(locale, "kb.m484.waitingTravel")}</output> : null}
      {samples.map(sample => {
        const name = state.model.layout.keys.find(key => key.index === sample.index)?.label;
        return (
          <div className="m484-travel-sample" key={sample.index}>
            <span>{name}</span>
            <meter aria-label={name ?? t(locale, "kb.keychronLive")} min={0} max={maximumSteps} value={sample.steps} />
            <output>{format.format(sample.steps * stepMm)}</output>
          </div>
        );
      })}
      <button type="button" className="om-btn" disabled={disabled && !watching} onClick={startOrStop}>
        {t(locale, watching ? "map.stop" : "hw.start")}
      </button>
    </div>
  );
}

// Device names are not session identities. Remount all local editors and
// diagnostics when reconnecting or switching between identical keyboards.
const sessionKeys = new WeakMap<object, number>();
let nextSessionKey = 0;

export function RedragonKeyboardPanel({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const session = control.keyboardSession();
  if (typeof session !== "object" || session === null) return null;
  let key = sessionKeys.get(session);
  if (key === undefined) {
    key = ++nextSessionKey;
    sessionKeys.set(session, key);
  }
  return <M484SessionPanel key={key} snapshot={snapshot} session={session} />;
}

function M484SessionPanel({ snapshot, session }: { snapshot: ControlSnapshot; session: object }): ReactNode {
  const [selectedIndices, setSelectedIndices] = useState<readonly number[] | null>(null);
  const keyboard = snapshot.keyboard;
  if (!keyboard) return null;

  const { locale } = snapshot.preferences;
  const { workspaceTab } = snapshot;
  const liveState = keyboard.workspace.vendorStatus?.m484;
  const state = liveState ?? (keyboard.faulted ? keyboard.workspace.m484FaultedStatus : undefined);
  const layout = state?.model.layout;
  const config = state?.configuration;
  const keys = config?.keys ?? [];
  const selectedIds = new Set(selectedIndices ?? keys.slice(0, 1).map(key => key.index));
  const selected = keys.filter(key => selectedIds.has(key.index));
  const anchor = selected[0];
  const selectedLabel = selected.length === 1 ? layout?.keys.find(key => key.index === anchor?.index)?.label
    : tp(locale, "kb.selectedCount", { n: selected.length });
  const pick = (index: number, additive: boolean) => {
    const next = new Set(additive ? selectedIds : []);
    if (additive && next.has(index)) next.delete(index);
    else next.add(index);
    setSelectedIndices([...next]);
  };
  const disabled = keyboard.trigger.busy || keyboard.faulted === true;
  const pollingOptions = state ? [...m484WritablePollingRates(state.identity)] : [];
  const annotations = new Map<number, M484KeyAnnotation>();
  if (config) {
    const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 3, minimumFractionDigits: 1 }).format;
    for (const key of config.keys) {
      const values = m484KeyThresholds(key, config.travelLimits.stepMm, format);
      const rapid = values.rapid === "on" ? `${values.press}/${values.release}`
        : values.rapid === "off" ? t(locale, "kb.wootingRtOff") : "–";
      const description = [
        `${t(locale, "kb.travel")}: ${values.actuation} mm`,
        values.rapid === "on"
          ? `${t(locale, "kb.rapidTriggerPress")}: ${values.press} mm; ${t(locale, "kb.rapidTriggerRelease")}: ${values.release} mm`
          : `${t(locale, "kb.rapidGroup")}: ${values.rapid === "off" ? t(locale, "common.off") : t(locale, "kb.m484.rtUnknown")}`,
      ].join("; ");
      annotations.set(key.index, { lines: [{ text: values.actuation }, { text: rapid, tone: values.rapid === "on" ? "accent" : "muted" }], description });
    }
  }

  return (
    <section className="keyboard-panel" data-workspace-host role="tabpanel" aria-labelledby={`workspace-tab-${workspaceTab}`}>
      {!liveState && state ? <p className="setting-note" role="status">{t(locale, "kb.m484.faultedSnapshot")}</p> : null}
      {keyboard.trigger.statusText ? <output className="keyboard-status" role="status">{displayText(locale, keyboard.trigger.statusText)}</output> : null}
      {workspaceTab === "overview" ? <>
        <article className="setting-card keyboard-identity-card">
          <div className="setting-heading"><h2>{keyboard.name}</h2></div>
          <dl className="keyboard-identity">
            <div><dt>{t(locale, "kb.identityFirmware")}</dt><dd><bdi>{[keyboard.identity.firmwareVersion, state?.identity.build].filter(Boolean).join(" · ")}</bdi></dd></div>
            {state ? <div><dt>{t(locale, "kb.boardId")}</dt><dd><bdi>{m484BoardId(state.identity.board, state.model.databaseName)}</bdi></dd></div> : null}
          </dl>
          <button type="button" className="om-btn" disabled={disabled} onClick={() => void control.applyKeyboardCommand({ kind: "refresh" })}>
            {t(locale, "kb.refresh")}
          </button>
        </article>
        {liveState ? <M484BackupCard state={liveState} locale={locale} session={session} disabled={disabled} /> : null}
      </> : null}
      {workspaceTab === "performance" && config && layout ? <>
        {config.pollingRateHz !== null ? <article className="setting-card keyboard-workspace-card">
          {pollingOptions.includes(config.pollingRateHz)
            ? <RateSlider id="m484-polling" locale={locale} options={pollingOptions} valueHz={config.pollingRateHz}
                label={t(locale, "kb.pollingRate")} disabled={disabled || !m484Can(state, "pollingRate")}
                onChange={hz => void control.runKeyboardCommand({ kind: "m484Polling", hz }, session)} />
            : <><div className="setting-heading"><h2>{t(locale, "kb.pollingRate")}</h2></div>
                <output>{`${config.pollingRateHz} Hz`}</output></>}
        </article> : null}
        {state?.catalogued && keyboard.workspace.m484AntiShake != null
          && keyboard.workspace.m484AntiShake >= 0 && keyboard.workspace.m484AntiShake <= 7
          ? <article className="setting-card keyboard-workspace-card">
            <StepperSlider id="m484-anti-shake" label={t(locale, "kb.m484.antiShake")}
              value={keyboard.workspace.m484AntiShake} min={0} max={7} step={1}
              scale={["0", "", "7"]} formatValue={String} disabled={disabled || !m484Can(state, "antiShake")}
              onCommit={async value => { await control.runKeyboardCommand({ kind: "m484AntiShake", value }, session); }} />
            <p className="setting-note">{t(locale, "kb.m484.antiShakeHint")}</p>
          </article> : null}
        <article className="setting-card keyboard-workspace-card">
          <div className="setting-heading"><h2>{t(locale, "kb.keychronTravel")}</h2></div>
          <M484KeyDeck layout={layout} label={t(locale, "kb.keychronKeys")} selected={selectedIds} disabled={disabled} select={pick} selectMany={setSelectedIndices} annotations={annotations} />
          <p className="setting-note">{t(locale, "kb.m484.thresholdLegend")}</p>
          <div className="keyboard-selection-actions">
            <span>{tp(locale, "kb.selectedCount", { n: selected.length })}</span>
            <button type="button" className="om-btn is-sm" disabled={disabled || selected.length === keys.length}
              onClick={() => setSelectedIndices(keys.map(key => key.index))}>{t(locale, "kb.selectAll")}</button>
            <button type="button" className="om-btn is-sm" disabled={disabled || selected.length === 0}
              onClick={() => setSelectedIndices([])}>{t(locale, "kb.clearSelection")}</button>
          </div>
          {anchor && state ? <KeySettingsCard key={[...selectedIds].join(",")} locale={locale} state={state} selected={selected}
            label={selectedLabel} disabled={disabled} /> : <p className="setting-note">{t(locale, "kb.selectPrompt")}</p>}
          {anchor && m484Can(state, "travel") ? <TravelMonitor key={[...selectedIds].join(",")} locale={locale}
            indices={selected.map(key => key.index)} state={state} disabled={disabled} /> : null}
        </article>
      </> : null}
      {workspaceTab === "advanced" && state ? <>
        {m484Can(state, "calibration") ? <M484NativeCalibrationCard state={state} locale={locale} session={session} disabled={disabled} /> : null}
        {m484Can(state, "rawHall") && m484Can(state, "travel")
          ? <M484CalibrationAuditCard state={state} locale={locale} session={session} disabled={disabled} /> : null}
      </> : null}
      {workspaceTab === "buttons" && state && m484Can(state, "keymap") ? <M484KeymapCard identity={state.identity} model={state.model} fnMask={state.configuration.fnMask} locale={locale} disabled={disabled || !m484Can(liveState, "keymap")} session={session} /> : null}
      {workspaceTab === "lighting" && state
        ? <M484LightingCard state={state} locale={locale} session={session} disabled={disabled || !m484Can(state, "lighting")} /> : null}
    </section>
  );
}
