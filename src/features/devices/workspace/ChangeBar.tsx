import { AlertTriangle, Check, CheckCircle2, CircleHelp, LoaderCircle, PenLine } from "lucide-react";
import { useState } from "react";
import * as control from "../../../device/controller";
import { readUnavailable, type WriteResult } from "../../../device/workspace-feedback";
import { displayText, t, tp, type I18nKey } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { valueSummary } from "./value-summary";
import { verifiedDeviceSettings } from "../../../device/traits";
import { type MouseSnapshot } from "./controls";

const keys: Record<string, I18nKey> = {
  "polling-rate": "ov.pollingRate", motionSync: "luna.motionSync", "lift-off-distance": "perf.liftOff",
  angleSnapping: "adv.angleSnapping", rippleControl: "luna.rippleControl",
  dpi: "test.dpi", "dpi-active-stage": "dpi.activeStage", "dpi-stage-count": "dpi.stagesCount",
  sleep: "adv.autoSleep", "deep-sleep": "x11.deepSleep", debounce: "adv.debounce", "button-defaults": "extra.resetButtonMap",
};
function label(l: InterfaceLocale, key: string, fallback?: string) {
  const stage = /^dpi-stage-(color-)?(\d+)$/.exec(key);
  if (stage) return tp(l, stage[1] ? "dpi.stageColor" : "dpi.stageDpi", { n: Number(stage[2]) + 1 });
  if (key.startsWith("button-") && key !== "button-defaults") return displayText(l, key.slice(7));
  return keys[key] ? t(l, keys[key]) : displayText(l, fallback ?? t(l, "pend.apply"));
}

const statusKey = (r: WriteResult): I18nKey => ({
  failed: "ws.failed", confirmed: "ws.confirmed", sent: "ws.sent", preview: "ws.preview", different: "ws.different",
} as const)[r.outcome];

export function ChangeBar({ snapshot: s }: { snapshot: MouseSnapshot }) {
  const [review, setReview] = useState(false);
  const l = s.preferences.locale;
  const { busy, count, keys: pending, labels, suppressed } = s.pending;
  const feedback = s.workspaceFeedback;
  const results = feedback?.results ?? [];
  const failed = results.find(r => r.outcome === "different" || r.outcome === "failed");
  const sent = results.find(r => r.outcome === "sent");
  const applying = busy || s.settingInProgress;
  const editable = !!count && !s.gameProfileDraft;
  const warning = !!sent || !!feedback?.stale || !!feedback?.conflict;
  const Icon = applying ? LoaderCircle : failed ? AlertTriangle : warning ? CircleHelp
    : count ? PenLine : results.length ? CheckCircle2 : Check;
  // Confirmed receipts describe the completed steps, not the remaining edits.
  const outcome = failed ?? sent ?? (count ? undefined : results[0]);
  const manual = editable && (!suppressed || !!failed || warning);
  const unsaved = count === 1 ? t(l, "pend.one") : `${count} ${t(l, "pend.many")}`;
  const status = applying ? t(l, "pend.applying")
    : feedback?.conflict ? t(l, "ws.profileChanged") : feedback?.stale && !failed && !sent ? t(l, "ws.stale")
      : outcome ? t(l, statusKey(outcome))
        : count ? unsaved : t(l, feedback?.stale ? "ws.stale" : "pend.none");
  const rows = pending.map((key, index) => {
    const current = !readUnavailable(s.deviceStatus, feedback, key) && valueSummary(l, key, { status: s.deviceStatus });
    const macro = key.startsWith("button-") && s.status.buttonMappings?.[key.slice(7)] === "Macro";
    const description = macro && labels[index] ? labels[index] : label(l, key, labels[index]);
    return { key, description, value: valueSummary(l, key, s), current };
  });
  const detail = applying ? null : count && outcome ? unsaved
    : outcome ? label(l, outcome.reading ?? outcome.key)
      : count ? t(l, "ws.live") : s.preferences.instantFlash ? t(l, "ws.instant") : t(l, "pend.idleHint");
  return <footer className={`mw-bar${!count && !results.length && !warning && !applying ? " is-idle" : ""}`} aria-label={t(l, "pend.region")}>
    {review && (!!count || !!results.length) && <div className="mw-review" id="mw-review">
      {results.map((r, i) => {
        const reading = r.reading ?? r.key;
        const value = feedback?.proposed && valueSummary(l, reading, { status: feedback.proposed });
        const before = r.outcome === "sent" && feedback?.previous && !feedback.previousUnavailable?.includes(reading)
          && valueSummary(l, reading, { status: feedback.previous });
        return <div key={`${r.key}${i}`} className="mw-row">
          <span>{label(l, reading)}</span><strong>{t(l, statusKey(r))}</strong>
          {value && <small><bdi>{r.outcome === "sent" ? tp(l, "ws.written", { value }) : value}</bdi></small>}
          {before && <small>{tp(l, "ws.previous", { value: before })}</small>}
        </div>;
      })}
      {rows.map(row => <div key={row.key} className="mw-row">
        <span>{row.description}</span><strong>{t(l, "tmr.pending")}</strong>
        {row.value && <small><bdi>{row.value}</bdi></small>}
        {row.current && row.current !== row.value && <small>{tp(l, "ws.previous", { value: row.current })}</small>}
      </div>)}
      {failed && s.pending.statusText && <small>{displayText(l, s.pending.statusText)}</small>}
    </div>}
    <div role="status" className={`mw-outcome${failed ? " mw-error" : warning ? " mw-warn" : results.length && !count ? " mw-ok" : ""}`}>
      <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
      <div><strong>{status}</strong>{detail && <small>{detail}</small>}</div>
    </div>
    <div className="mw-actions">
      {(count > 0 || results.length > 0) && !applying && <button type="button" className="om-btn is-ghost"
        aria-expanded={review} aria-controls={review ? "mw-review" : undefined}
        onClick={() => setReview(!review)}>{t(l, review ? "common.close" : "ws.review")}</button>}
      {warning && !feedback?.conflict && !s.previewMode && <button type="button" className="om-btn" disabled={s.settingInProgress}
        onClick={() => void control.refreshDeviceStatus()}>{t(l, "localApps.refresh")}</button>}
      {manual && <>
        <button type="button" className="om-btn" disabled={s.settingInProgress}
          onClick={() => { setReview(false); control.revertPendingChanges(); }}>{t(l, "ws.discard")}</button>
        <button type="button" className="om-btn is-primary" disabled={s.settingInProgress || s.settingsPending || !verifiedDeviceSettings(s.deviceStatus) || !!feedback?.conflict || !!feedback?.stale}
          onClick={() => { setReview(false); void control.flashPendingChanges(); }}>{t(l, busy ? "pend.applying" : "pend.apply")}</button>
      </>}
    </div>
  </footer>;
}
