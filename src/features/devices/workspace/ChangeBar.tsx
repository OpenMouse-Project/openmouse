import { AlertTriangle, Check, CheckCircle2, CircleHelp, LoaderCircle, PenLine } from "lucide-react";
import { useState } from "react";
import * as control from "../../../device/controller";
import { destination, readUnavailable, type WriteResult } from "../../../device/workspace-feedback";
import { displayText, t, tp, type I18nKey } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { valueSummary } from "./value-summary";
import { runningSlot, slotName } from "./profile-state";
import { verifiedDeviceSettings } from "../../../device/traits";
import { type MouseSnapshot } from "./controls";

const keys: Record<string, I18nKey> = {
  "analog-button-0": "tmr.leftClick", "analog-button-1": "tmr.rightClick", hits: "ws.hits",
  "finalmouse-tmr": "ws.tmr", "finalmouse-click-mode": "ws.clicks", "finalmouse-profile": "prof.activeProfile",
  "finalmouse-dongle-led": "adv.dongleLed", "finalmouse-indicator-color": "dpi.color",
  "finalmouse-tournament-scroll": "adv.tournamentScroll", "finalmouse-tournament-timeout": "adv.passthrough",
  dpi: "dpi.sensitivity", "logitech-dpi-slots": "dpi.viewStages", "polling-rate": "ov.pollingRate",
  "logitech-profile-rate": "ov.pollingRate", motionSync: "luna.motionSync",
  "lift-off-distance": "perf.liftOff", "lift-off-scale": "perf.liftOff",
  "logitech-profile-name": "prof.renameProfile", "logitech-bunny-hop": "perf.bunnyHop",
  "logitech-host-bunny-hop": "perf.bunnyHop", "logitech-host-buttons": "tab.buttons",
  "gaming-surface": "perf.gamingSurface", "logitech-pointer-speed": "mx.pointerSpeed",
  "logitech-angle-snapping": "adv.angleSnapping",
  angleSnapping: "adv.angleSnapping", rippleControl: "luna.rippleControl",
  "dpi-active-stage": "dpi.activeStage", "dpi-stage-count": "dpi.stagesCount",
  sleep: "adv.autoSleep", "deep-sleep": "x11.deepSleep", debounce: "adv.debounce", "button-defaults": "extra.resetButtonMap",
  switch: "prof.activeProfile", enabled: "prof.onboardTitle", write: "pend.apply",
};
function label(l: InterfaceLocale, key: string, fallback?: string) {
  const stage = /^dpi-stage-(color-)?(\d+)$/.exec(key);
  if (stage) return tp(l, stage[1] ? "dpi.stageColor" : "dpi.stageDpi", { n: Number(stage[2]) + 1 });
  if (key.startsWith("button-") && key !== "button-defaults") return displayText(l, key.slice(7));
  const name = keys[key] ?? (key.startsWith("finalmouse-name-") ? "prof.renameProfile"
    : key.startsWith("finalmouse-enabled-") ? "prof.onboardTitle"
    : key.startsWith("logitech-profile-button") ? "tab.buttons" : null);
  return name ? t(l, name) : displayText(l, fallback ?? t(l, "pend.apply"));
}
function target(l: InterfaceLocale, result: Omit<WriteResult, "outcome">) {
  const { destination: dest, sector } = result;
  if (dest === "onboard" && sector != null) return `${t(l, "kb.logitechOnboardTitle")} · ${tp(l, "prof.profileName", { n: sector })}`;
  if (result.key === "switch") return sector == null ? t(l, "prof.hostName") : tp(l, "prof.profileName", { n: sector });
  return t(l, dest === "onboard" ? "kb.logitechOnboardTitle" : dest === "host" ? "prof.hostName"
    : dest === "browser" ? "ws.browser" : dest === "bridge" ? "bridge.title" : "ws.live");
}
const statusKey = (r: WriteResult): I18nKey => {
  if (r.outcome === "saved") return r.destination === "browser" ? "ws.browserSaved" : r.destination === "bridge" ? "ws.bridgeSaved" : "ws.saved";
  if (r.outcome === "failed") return r.destination === "browser" ? "ws.browserFailed"
    : r.destination === "onboard" ? "ws.saveFailed" : r.destination === "bridge" ? "ws.bridgeFailed" : "ws.failed";
  if (r.outcome === "confirmed") return r.destination === "live" ? "ws.confirmed" : "ws.verified";
  return r.outcome === "sent" ? "ws.sent" : r.outcome === "preview" ? "ws.preview" : "ws.different";
};

export function ChangeBar({ snapshot: s }: { snapshot: MouseSnapshot }) {
  const [review, setReview] = useState(false);
  const l = s.preferences.locale;
  const { busy, count, keys: pending, labels, suppressed } = s.pending;
  const feedback = s.workspaceFeedback;
  const results = feedback?.results ?? [];
  const failed = results.find(r => r.outcome === "different" || r.outcome === "failed");
  const sent = results.find(r => r.outcome === "sent");
  const live = results.some(r => r.destination === "live" && r.outcome === "confirmed");
  const saved = results.find(r => r.destination === "onboard" && r.outcome === "saved");
  const applying = busy || feedback?.switching != null || s.settingInProgress;
  const editable = !!count && !s.gameProfileDraft;
  const warning = !!sent || !!feedback?.stale || !!feedback?.conflict;
  const Icon = applying ? LoaderCircle : failed ? AlertTriangle : warning ? CircleHelp
    : count ? PenLine : results.length ? CheckCircle2 : Check;
  // Confirmed receipts describe the completed steps, not the remaining edits.
  const outcome = failed ?? sent ?? (count ? undefined : saved ?? results[0]);
  const manual = editable && (!suppressed || !!failed || warning);
  const unsaved = count === 1 ? t(l, "pend.one") : `${count} ${t(l, "pend.many")}`;
  const status = applying ? t(l, "pend.applying")
    : feedback?.conflict ? t(l, "ws.profileChanged") : feedback?.stale && !failed && !sent ? t(l, "ws.stale")
    : failed && live && failed.destination === "onboard" ? t(l, "ws.partial")
      : outcome ? t(l, statusKey(outcome))
        : count ? unsaved : t(l, feedback?.stale ? "ws.stale" : "pend.none");
  const rows = pending.map((key, index) => {
    const stored = key.startsWith("logitech-profile-") || key === "logitech-dpi-slots" || key === "logitech-bunny-hop";
    const dest = destination({ key, group: stored ? "logitech-profile-sector" : undefined }, s.profile.entry?.sector);
    const persist = key.startsWith("analog-button-") && s.deviceStatus.deviceMode === "Onboard" && s.profileFormat?.writable;
    const profile = key.startsWith("analog-button-") ? runningSlot(s) : null;
    const where = [target(l, dest), persist && t(l, "kb.logitechOnboardTitle"), profile != null && slotName(s, profile)]
      .filter(Boolean).join(" · ");
    const current = (dest.destination === "live" || key.startsWith("finalmouse-"))
      && !readUnavailable(s.deviceStatus, feedback, key) && valueSummary(l, key, { status: s.deviceStatus });
    return { key, description: label(l, key, labels[index]), value: valueSummary(l, key, s), current, where };
  });
  const destinations = [...new Set(rows.map(row => row.where))].join(" · ");
  const detail = applying ? null : count && outcome ? unsaved
    : outcome ? [label(l, outcome.key), target(l, outcome)].join(" · ")
      : count ? destinations : s.preferences.instantFlash ? t(l, "ws.instant") : t(l, "pend.idleHint");
  return <footer className={`mw-bar${!count && !results.length && !warning && !applying ? " is-idle" : ""}`} aria-label={t(l, "pend.region")}>
    {review && (!!count || !!results.length) && <div className="mw-review" id="mw-review">
      {results.map((r, i) => {
        const value = feedback?.proposed && valueSummary(l, r.key, feedback.proposed);
        const before = r.outcome === "sent" && feedback?.previous && !feedback.previousUnavailable?.includes(r.key)
          && valueSummary(l, r.key, { status: feedback.previous });
        return <div key={`${r.key}${i}`} className="mw-row">
          <span>{label(l, r.key)}{" · "}{target(l, r)}</span><strong>{t(l, statusKey(r))}</strong>
          {value && <small><bdi>{r.outcome === "sent" ? tp(l, "ws.written", { value }) : value}</bdi></small>}
          {before && r.destination !== "host" && <small>{tp(l, "ws.previous", { value: before })}</small>}
        </div>;
      })}
      {rows.map(row => <div key={row.key} className="mw-row">
        <span>{row.description}{" · "}{row.where}</span><strong>{t(l, "tmr.pending")}</strong>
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
