import { useState, type ReactNode } from "react";
import { useM484SessionCapture } from "./use-m484-session-capture";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import type { M484CalibrationReport } from "@openmouse/keyboard-protocol/redragon";
import * as control from "../../../device/controller";
import type { M484CalibrationOutcome } from "../../../device/redragon-keyboard";
import { t } from "../../../i18n/index";
import { downloadJson } from "../../../shared/download-json";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { M484KeyDeck, type M484KeyAnnotation } from "./M484KeyDeck";
import { m484FileStem } from "./m484-key-display";

type State = NonNullable<KeyboardStatus["m484"]>;
type Evidence = {
  source: "device" | "synthetic-preview";
  identity: State["identity"];
  recordedAt: string;
  reports: { ms: number; report: M484CalibrationReport }[];
  outcome: M484CalibrationOutcome | null;
  accepted: boolean;
  dropped: number;
};

export function M484NativeCalibrationCard({ state, locale, session, disabled }: {
  state: State; locale: InterfaceLocale; session: unknown; disabled: boolean;
}): ReactNode {
  const operation = useM484SessionCapture<AbortController>(session, capture => capture.abort());
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [progress, setProgress] = useState<readonly number[] | null>(null);
  const [terminal, setTerminal] = useState<M484CalibrationReport | null>(null);
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const start = () => {
    if (disabled || operation.current || !window.confirm(t(locale, "kb.m484.nativeCalConfirm"))) return;
    const abort = new AbortController();
    const started = performance.now();
    const next: Evidence = { source: control.isM484PreviewSession(session) ? "synthetic-preview" : "device",
      identity: state.identity, recordedAt: new Date().toISOString(), reports: [], outcome: null, accepted: false, dropped: 0 };
    operation.current = abort;
    setRunning(true);
    setStopping(false);
    setProgress(null);
    setTerminal(null);
    setEvidence(null);
    void control.runKeyboardCommand({
      kind: "m484CalibrateAll", authorization: "experimental-all-key-calibration", signal: abort.signal,
      listener: report => {
        if (operation.current !== abort) return;
        if (next.reports.length < 4096) next.reports.push({ ms: performance.now() - started, report });
        else next.dropped++;
        if (report.kind === "progress") setProgress(report.indices);
        else setTerminal(report);
      },
      onResult: outcome => { next.outcome = outcome; },
    }, session).then(ok => { next.accepted = ok; }).finally(() => {
      if (operation.current !== abort) return;
      operation.current = null;
      setRunning(false);
      setStopping(false);
      setEvidence(next);
    });
  };
  const mask = new Set(progress ?? []);
  const physical = state.configuration.keys.map(key => key.index);
  const visibleCount = physical.filter(index => mask.has(index)).length;
  const annotations = new Map<number, M484KeyAnnotation>(physical.map(index => [index, {
    lines: [{ text: progress === null ? "–" : mask.has(index) ? "●" : "○", tone: mask.has(index) ? "accent" : "muted" }],
    description: t(locale, progress === null ? "kb.m484.nativeCalAwait" : mask.has(index) ? "kb.m484.nativeCalSet" : "kb.m484.nativeCalClear"),
    custom: mask.has(index),
  }]));
  const outcome = evidence?.outcome;
  const unchanged = outcome && JSON.stringify(outcome.configurationBefore) === JSON.stringify(outcome.configurationAfter)
    && outcome.antiShakeBefore === outcome.antiShakeAfter;
  const exportEvidence = () => {
    if (evidence) downloadJson({ format: "openmouse-m484-native-calibration-v1", ...evidence }, `${m484FileStem(state.model.name)}-calibration.json`);
  };
  return <article className="setting-card keyboard-workspace-card">
    <div className="setting-heading"><h2>{t(locale, "kb.m484.nativeCalTitle")}</h2></div>
    <p className="setting-note">{t(locale, "kb.m484.nativeCalHint")}</p>
    {running ? <>
      <M484KeyDeck layout={state.model.layout} label={t(locale, "kb.m484.nativeCalTitle")}
        selected={new Set()} disabled={true} select={() => undefined} annotations={annotations} />
      <p className="setting-note">{t(locale, "kb.m484.nativeCalLegend")}</p>
    </> : null}
    {running ? <p className="setting-note" role="status">{t(locale, stopping ? "kb.m484.nativeCalStopping" : terminal ? "kb.m484.nativeCalChecking" : progress === null ? "kb.m484.nativeCalAwait" : "kb.m484.nativeCalPress")}</p> : null}
    {running || progress !== null ? <>
      <progress value={visibleCount} max={physical.length} aria-label={t(locale, "kb.m484.nativeCalMask")} />
      <output>{t(locale, "kb.m484.nativeCalMask")}: {visibleCount} / {physical.length}</output>
    </> : null}
    <div className="keyboard-selection-actions">
      <button type="button" className="om-btn is-primary" disabled={running ? stopping || terminal !== null : disabled}
        onClick={() => {
          if (running) { setStopping(true); operation.current?.abort(); }
          else start();
        }}>{t(locale, running ? "map.stop" : "calib.start")}</button>
      {evidence ? <button type="button" className="om-btn is-sm" onClick={exportEvidence}>{t(locale, "kb.m484.auditExport")}</button> : null}
    </div>
    {evidence ? <>
      <p className="setting-note" role="status">{t(locale, !evidence.accepted || !outcome ? "kb.m484.nativeCalUncertain"
        : outcome.outcome === "finished" ? "kb.m484.nativeCalFinished" : outcome.outcome === "stopped" ? "kb.m484.nativeCalStopped" : "kb.m484.nativeCalFailed")}</p>
      {outcome ? <p className="setting-note" role="status">{t(locale, unchanged ? "kb.m484.nativeCalUnchanged" : "kb.m484.nativeCalDrift")}</p> : null}
    </> : null}
  </article>;
}
