import { useState } from "react";
import { capabilitiesForFormat, validateProfileName } from "@openmouse/protocol/drivers/logitech/onboard-profiles";
import * as control from "../../../device/controller";
import { displayText, t, tp } from "../../../i18n/index";
import { Jump, locked, Panel, Toggle, unreported, type Page, type PanelProps } from "./controls";
import { runningSlot, slotName } from "./profile-state";

type Props = PanelProps & {
  selected: number | "host" | null;
  select: (id: number) => void;
  go: (page: Page) => void;
  onShareProfile: () => void;
};

function Rename({ snapshot: s, kind, id }: PanelProps & { id: number }) {
  const l = s.preferences.locale;
  const slx = kind === "slx";
  const max = slx ? 30 : s.profileFormat && capabilitiesForFormat(s.profileFormat.id).maxNameLength;
  const name = slx ? unreported(s, `finalmouse-name-${id}`) ? null : s.status.finalmouseProfileNames?.[id]
    : s.stagedProfileName ?? s.profile.entry?.name;
  const [draft, setDraft] = useState<string | null>(null);
  if (!max || (!slx && !s.profileFormat?.writable) || (slx && !control.clientHasMethod("setProfileName"))) return null;
  const value = draft ?? name ?? "";
  const trimmed = value.trim();
  const length = slx ? new TextEncoder().encode(trimmed).length : trimmed.length;
  const invalid = length > max || trimmed.includes("\0") || !slx && !!trimmed && !!validateProfileName(trimmed, max);
  return <form className="mw-field" onSubmit={e => {
    e.preventDefault();
    if (invalid || !trimmed || locked(s)) return;
    if (slx) control.applyFinalmouseProfileName(id, trimmed);
    else control.renameOnboardProfile(id, trimmed);
    setDraft(null);
  }}>
    <label htmlFor="mw-profile-name">{t(l, "kb.logitechOnboardName")}</label>
    <div className="mw-inline">
      <input id="mw-profile-name" type="text" value={value} disabled={locked(s)}
        aria-invalid={invalid} placeholder={t(l, "fprof.renamePlaceholder")}
        onInput={e => setDraft(e.currentTarget.value)}
        onKeyDown={e => { if (e.key === "Escape") setDraft(null); }} />
      <button type="submit" className="om-btn" disabled={invalid || locked(s) || !trimmed || trimmed === name}>{t(l, "fprof.renameApply")}</button>
    </div>
    <small className={invalid ? "mw-error" : ""}>{tp(l, slx ? "ws.nameBytes" : "ws.nameLimit", { n: length, max })}</small>
  </form>;
}

export function ProfilesPanel({ snapshot: s, kind, selected, select, go, onShareProfile }: Props) {
  const l = s.preferences.locale;
  const slx = kind === "slx";
  const live = s.deviceStatus;
  const mask = s.status.finalmouseProfileEnabledMask;
  const running = runningSlot(s);
  const available = slx ? !!live.finalmouseProfileCount : !!s.profileFormat;
  const options: Array<number | "host"> = slx ? Array.from({ length: Math.min(live.finalmouseProfileCount ?? 0, 5) }, (_, i) => i)
    : available || live.deviceMode === "Host" ? ["host", ...(s.onboardProfiles ?? []).map(p => p.sector)] : [];
  const enabled = (id: number) => slx
    ? mask == null || unreported(s, `finalmouse-enabled-${id}`) ? null : !!(mask & (1 << id))
    : s.onboardProfiles?.find(p => p.sector === id)?.enabled;
  const verified = slx || s.profileFormat?.verified === true;
  const canSelect = !locked(s) && !s.pending.count;
  const canSwitch = canSelect && !s.workspaceFeedback?.stale && (selected === "host" || verified)
    && control.clientHasMethod(slx ? "setActiveProfile" : selected === "host" ? "setOnboardMode" : "setCurrentProfile");
  const id = typeof selected === "number" && options.includes(selected) ? selected : null;
  const unavailable = id != null && enabled(id) === false;
  const pendingName = (n: number) => slx ? s.pending.keys.includes(`finalmouse-name-${n}`) ? s.status.finalmouseProfileNames?.[n] : null
    : selected === n && s.stagedProfileName;
  return <Panel title={t(l, "tab.profiles")}>
    <div className="mw-profiles">
      {options.map(n => {
        const profile = s.onboardProfiles?.find(p => p.sector === n);
        const name = pendingName(n as number);
        const pending = name || s.pending.keys.includes(`finalmouse-enabled-${n}`);
        const states = [running === n ? t(l, "ws.running") : null, selected === n ? t(l, slx ? "ws.selected" : "ws.editing") : null,
          n !== "host" && enabled(n) === false ? t(l, "tmr.disabled") : null, pending ? t(l, "tmr.pending") : null].filter(Boolean);
        return <button type="button" key={n} aria-pressed={selected === n} disabled={!canSelect && n !== selected}
          onClick={() => slx ? select(n as number) : control.openOnboardProfile(n)}>
          <span className="mw-slot">{n === "host" ? t(l, "prof.hostName") : slx ? n + 1 : n}</span>
          <span>
            <strong>{n === "host" ? t(l, "ws.software") : name || slotName(s, n)}</strong>
            {profile?.crcValid === false && <small className="mw-error">{t(l, "ws.checksum")}</small>}
            {states.length > 0 && <small>{states.join(" · ")}</small>}
          </span>
        </button>;
      })}
    </div>
    {!available && <small>{t(l, "diag.notReported")}</small>}
    {slx && available && <small>{t(l, "ws.selectionHint")}</small>}
    {!slx && s.onboardProfiles?.length === 0 && <div className="mw-field">
      <small>{t(l, s.setupProfilesAvailable ? "prof.noProfilesSetup" : "prof.noProfilesGhub")}</small>
      {s.setupProfilesAvailable && <button className="om-btn" type="button" disabled={!canSelect || !!s.previewMode}
        onClick={() => void control.setUpLogitechProfiles()}>{t(l, "prof.setUp")}</button>}
    </div>}
    {!slx && s.profileFormat && !verified && <small className="mw-warn">{t(l, "prof.layoutUnverified")}</small>}
    {!slx && s.profileFormat && !s.profileFormat.writable && <small>{t(l, "prof.contentUnverified")}</small>}
    {s.pending.count > 0 && <small>{t(l, "prof.ops.pendingBlock")}</small>}
    {selected != null && selected !== running && options.includes(selected) && <>
      <button type="button" className="om-btn is-primary" disabled={!canSwitch || unavailable}
        onClick={() => void control.switchWorkspaceProfile(selected)}>
        {tp(l, "ws.switch", { name: slotName(s, selected) })}
      </button>
      {unavailable && <small>{t(l, "prof.enableFirst")}</small>}
    </>}
    {id != null && <>
      <Toggle label={t(l, "prof.enableProfile")} value={enabled(id)}
        disabled={locked(s) || !verified || id === running || running == null || !control.clientHasMethod("setProfileEnabled")
          || (!slx && !!s.pending.count) || !!s.workspaceFeedback?.stale}
        onChange={next => slx ? control.applyFinalmouseProfileEnabled(id, next) : void control.toggleOnboardProfileEnabled(id, next)} />
      <Rename key={id} id={id} kind={kind} snapshot={s} />
      {!slx && <Jump onClick={() => go("performance")}>{t(l, "tab.performance")}</Jump>}
    </>}
    <div className="mw-actions">
      <button className="om-btn is-sm" type="button" disabled={s.settingInProgress || !!s.pending.count} onClick={() => {
        if (slx || s.workspaceFeedback?.stale) void control.refreshDeviceStatus();
        else control.rereadOnboardProfiles();
      }}>{t(l, "prof.reload")}</button>
      <button className="om-btn is-sm" type="button" onClick={onShareProfile}>{t(l, "panel.shareProfile")}</button>
    </div>
    {!slx && s.resetProfilesAvailable && <details className="mw-disclosure">
      <summary>{t(l, "prof.ops.title")}</summary>
      <button type="button" className="om-btn is-danger" disabled={!canSelect || !!s.previewMode}
        onClick={() => void control.resetLogitechProfiles()}>{t(l, "prof.deleteReset")}</button>
    </details>}
    {!slx && !s.onboardProfiles && s.onboardStatus && <small role="status">{displayText(l, s.onboardStatus)}</small>}
  </Panel>;
}
