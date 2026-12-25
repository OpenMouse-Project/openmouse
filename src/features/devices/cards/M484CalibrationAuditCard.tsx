import { useEffect, useState, type ReactNode } from "react";
import { useM484SessionCapture } from "./use-m484-session-capture";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import * as control from "../../../device/controller";
import { t } from "../../../i18n/index";
import { downloadJson } from "../../../shared/download-json";
import { Segmented } from "../../../shared/ui";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { M484KeyDeck, type M484KeyAnnotation } from "./M484KeyDeck";
import { M484TravelAudit, summarizeM484TravelExercise } from "./m484-travel-audit";
import { M484RawHallAudit } from "./m484-raw-hall-audit";
import { m484FileStem } from "./m484-key-display";

type State = NonNullable<KeyboardStatus["m484"]>;
type Exercise = "idle" | "selected" | "sweep";
type Result = {
  source: "device" | "synthetic-preview";
  exercise: Exercise;
  expected: number[];
  audit: M484TravelAudit;
  raw?: M484RawHallAudit;
  completed: boolean;
  durationMs: number;
  recordedAt: string;
  identity: State["identity"];
  configuration: State["configuration"];
};

export function M484CalibrationAuditCard({ state, locale, session, disabled }: {
  state: State; locale: InterfaceLocale; session: unknown; disabled: boolean;
}): ReactNode {
  const indices = state.configuration.keys.map(key => key.index);
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [exercise, setExercise] = useState<Exercise>("selected");
  const [rawMode, setRawMode] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [, repaint] = useState(0);
  const active = useM484SessionCapture<{ abort: AbortController; result: Result }>(session, capture => capture.abort.abort());
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => repaint(n => n + 1), 100);
    return () => window.clearInterval(timer);
  }, [running]);

  const { stepMm, maximumSteps } = state.configuration.travelLimits;
  const format = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 3 });
  const mm = (steps: number) => format.format(steps * stepMm);
  const distanceFormat = new Intl.NumberFormat(locale, { style: "unit", unit: "millimeter", minimumFractionDigits: 1, maximumFractionDigits: 3 });
  const timeFormat = new Intl.NumberFormat(locale, { style: "unit", unit: "second", minimumFractionDigits: 1, maximumFractionDigits: 3 });
  const distance = (steps: number) => distanceFormat.format(steps * stepMm);
  const seconds = (ms: number) => timeFormat.format(ms / 1000);
  const expected = exercise === "idle" ? [] : exercise === "sweep" ? indices : selected;
  const current = active.current?.result ?? result;
  const audit = current?.audit;
  const summary = current && !current.raw && summarizeM484TravelExercise(current.audit, current.expected);
  const rawObservations = current?.raw?.summary() ?? [];
  const rawByIndex = new Map(rawObservations.map(key => [key.index, key]));
  const elapsed = active.current ? performance.now() - active.current.result.audit.startMs : current?.durationMs ?? 0;
  const annotations = new Map<number, M484KeyAnnotation>();
  for (const index of indices) {
    const raw = rawByIndex.get(index);
    if (raw) {
      annotations.set(index, {
        lines: [{ text: String(raw.last) }, { text: String(raw.range), tone: "muted" }],
        description: `${t(locale, "kb.m484.auditLast")}: ${raw.last}; ${t(locale, "kb.m484.auditRawRange")}: ${raw.range}`,
      });
      continue;
    }
    const observation = audit?.observations.get(index);
    annotations.set(index, observation ? {
      lines: [{ text: mm(observation.last), tone: observation.last ? "accent" : undefined }, { text: mm(observation.max), tone: "muted" }],
      description: `${t(locale, "kb.m484.auditLast")}: ${distance(observation.last)}; ${t(locale, "kb.m484.auditPeak")}: ${distance(observation.max)}; ${t(locale, "kb.m484.auditAge")}: ${seconds(Math.max(0, elapsed - observation.lastMs))}`,
      custom: !!(summary && summary.otherActivity.some(key => key.index === index)),
    } : { lines: [{ text: "–", tone: "muted" }], description: t(locale, "kb.m484.auditNoReport") });
  }
  const start = () => {
    if (active.current || disabled || (exercise === "selected" && !selected.length)) return;
    const abort = new AbortController();
    const next: Result = {
      source: control.isM484PreviewSession(session) ? "synthetic-preview" : "device",
      exercise, expected: [...expected], audit: new M484TravelAudit(maximumSteps, performance.now()),
      raw: rawMode ? new M484RawHallAudit(indices) : undefined,
      completed: false, durationMs: 0, recordedAt: new Date().toISOString(),
      identity: state.identity, configuration: state.configuration,
    };
    active.current = { abort, result: next };
    setResult(null);
    setRunning(true);
    const capture = next.raw;
    const pending = capture
      ? control.runKeyboardCommand({ kind: "m484RawHall", signal: abort.signal, listener: row => { if (!abort.signal.aborted) capture.observe(row); } }, session)
      : control.runKeyboardCommand({ kind: "m484Travel", indices, signal: abort.signal, listener: sample => {
        if (!abort.signal.aborted) next.audit.observe(sample, performance.now());
      } }, session);
    void pending.then(ok => { next.completed = ok && abort.signal.aborted; }).finally(() => {
      if (active.current?.abort !== abort) return;
      next.durationMs = performance.now() - next.audit.startMs;
      active.current = null;
      setRunning(false);
      setResult(next);
    });
  };
  const exportResult = () => {
    if (!result) return;
    if (result.raw) {
      downloadJson({
        format: "openmouse-m484-raw-hall-audit-v1", source: result.source,
        identity: result.identity, configuration: result.configuration,
        recordedAt: result.recordedAt, durationMs: result.durationMs, completed: result.completed,
        exercise: result.exercise, expected: result.expected, rows: result.raw.rows,
        observations: result.raw.summary(), unit: "sensor-counts",
      }, `${m484FileStem(state.model.name)}-raw-hall-audit.json`);
      return;
    }
    downloadJson({
      format: "openmouse-m484-travel-audit-v1", source: result.source,
      identity: result.identity, configuration: result.configuration,
      recordedAt: result.recordedAt, durationMs: result.durationMs, completed: result.completed,
      exercise: result.exercise, expected: result.expected,
      ...summarizeM484TravelExercise(result.audit, result.expected),
      events: result.audit.events, dropped: result.audit.dropped,
      timestampSource: "browser-receipt-relative-ms",
    }, `${m484FileStem(state.model.name)}-travel-audit.json`);
  };
  const locked = running || disabled;
  const observations = summary ? summary.observed : [];
  const label = (index: number) => state.model.layout.keys.find(key => key.index === index)?.label ?? String(index);
  return <article className="setting-card keyboard-workspace-card">
    <div className="setting-heading"><h2>{t(locale, "kb.diagnostics")}</h2></div>
    <p className="setting-note">{t(locale, "kb.m484.auditSummary")}</p>
    <div className="keyboard-selection-actions">
      <button type="button" className="om-btn" aria-expanded={expanded} aria-controls="m484-sensor-diagnostics"
        disabled={running} onClick={() => setExpanded(old => !old)}>
        {t(locale, expanded ? "kb.m484.auditClose" : "kb.m484.auditOpen")}
      </button>
    </div>
    {expanded ? <div id="m484-sensor-diagnostics" className="keyboard-fields">
    <Segmented options={[
      { value: "travel", label: t(locale, "kb.m484.auditTravel") },
      { value: "raw", label: t(locale, "kb.m484.auditRaw") },
    ]} value={rawMode ? "raw" : "travel"} ariaLabel={t(locale, "kb.m484.auditSource")} disabled={locked}
      onChange={mode => { if ((mode === "raw") !== rawMode) { setRawMode(mode === "raw"); setResult(null); } }} />
    <p className="setting-note">{t(locale, rawMode ? "kb.m484.auditRawHint" : "kb.m484.auditHint")}</p>
    <Segmented<Exercise> options={[
      { value: "idle", label: t(locale, "kb.m484.auditIdle") },
      { value: "selected", label: t(locale, "kb.m484.auditSelected") },
      { value: "sweep", label: t(locale, "kb.m484.auditSweep") },
    ]} value={exercise} ariaLabel={t(locale, "kb.m484.auditExercise")} disabled={locked}
      onChange={mode => { if (mode !== exercise) { setExercise(mode); setResult(null); } }} />
    <p className="setting-note">{t(locale, exercise === "idle" ? "kb.m484.auditIdleHint" : exercise === "selected" ? "kb.m484.auditSelectedHint" : "kb.m484.auditSweepHint")}</p>
    <M484KeyDeck layout={state.model.layout} label={t(locale, "kb.diagnostics")}
      selected={new Set(expected)} disabled={locked || exercise !== "selected"} annotations={annotations}
      select={index => {
        if (!indices.includes(index)) return;
        setSelected(old => old.includes(index) ? old.filter(key => key !== index) : [...old, index]);
        setResult(null);
      }} />
    <p className="setting-note">{t(locale, rawMode ? "kb.m484.auditRawLegend" : "kb.m484.auditLegend")}</p>
    <div className="keyboard-selection-actions">
      <button type="button" className="om-btn" disabled={running ? false : disabled || (exercise === "selected" && !selected.length)}
        onClick={() => running ? active.current?.abort.abort() : start()}>{t(locale, running ? "map.stop" : "hw.start")}</button>
      {running ? <output>{seconds(elapsed)}</output> : null}
      {result ? <button type="button" className="om-btn is-sm" onClick={exportResult}>{t(locale, "kb.m484.auditExport")}</button> : null}
    </div>
    {current?.raw ? <>
      <p className="setting-note" role="status">{t(locale, "kb.m484.auditObserved")}: {rawObservations.length} / {indices.length}</p>
      {!running && !current.completed ? <p className="setting-note" role="alert">{t(locale, "kb.m484.auditIncomplete")}</p> : null}
      {!rawObservations.length ? <p className="setting-note">{t(locale, "kb.m484.auditNoReport")}</p> : null}
      {rawObservations.map(key => <div key={key.index} className="keyboard-fields">
        <div className="m484-travel-sample">
          <span>{label(key.index)}</span>
          <span>{key.min}–{key.max}</span>
          <output>{key.last}</output>
        </div>
        <small className="setting-note">
          {t(locale, "kb.m484.auditRawRange")}: {key.range} · σ: {format.format(key.standardDeviation)} · {t(locale, "kb.m484.auditReports")}: {key.reports}
        </small>
      </div>)}
    </> : current ? <>
      <p className="setting-note" role="status">{t(locale, "kb.m484.auditObserved")}: {observations.length} / {indices.length} · {t(locale, "kb.m484.auditOther")}: {summary ? summary.otherActivity.length : 0}</p>
      {!running && !current.completed ? <p className="setting-note" role="alert">{t(locale, "kb.m484.auditIncomplete")}</p> : null}
      {!observations.length ? <p className="setting-note">{t(locale, "kb.m484.auditNoReport")}</p> : null}
      {observations.map(key => <div key={key.index} className="keyboard-fields">
        <div className="m484-travel-sample">
          <span>{label(key.index)}</span>
          <meter min={0} max={maximumSteps} value={Math.min(maximumSteps, key.last)} aria-label={label(key.index)} />
          <output>{distance(key.last)}</output>
        </div>
        <small className="setting-note">
          {t(locale, "kb.m484.auditPeak")}: {distance(key.max)} · {t(locale, "kb.m484.auditMinimum")}: {distance(key.min)} · {t(locale, "kb.m484.auditAge")}: {seconds(Math.max(0, elapsed - key.lastMs))} · {t(locale, "kb.m484.auditZero")}: {key.zeroReports} · {t(locale, "kb.m484.auditFull")}: {key.fullReports} · {t(locale, "kb.m484.auditReports")}: {key.reports}
        </small>
      </div>)}
    </> : null}
    </div> : null}
  </article>;
}
