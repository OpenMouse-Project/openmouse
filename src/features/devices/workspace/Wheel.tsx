import { BUNNY_HOP_LIMITS, clampBunnyHopMs } from "@openmouse/protocol/drivers/logitech/onboard-profiles";
import * as control from "../../../device/controller";
import { readUnavailable } from "../../../device/workspace-feedback";
import { t, tp } from "../../../i18n/index";
import { canCommit, Choices, editTarget, locked, Panel, Reading, Slider, unreported, type Page, type PanelProps } from "./controls";
import { Editing, SwitchHost } from "./Performance";

const ms = (value: number) => `${value} ms`;
function TournamentScroll({ snapshot: s }: PanelProps) {
  const l = s.preferences.locale;
  const { finalmouseTournamentScrollMode: mode, finalmouseTournamentScrollTimeoutMs: time } = s.status;
  const live = s.deviceStatus;
  const directions = [t(l, "common.off"), t(l, "adv.scrollUp"), t(l, "adv.scrollDown"), t(l, "adv.bothDirections")];
  const timeout = [100, 500, 1000, 1500];
  const modeKnown = live.finalmouseTournamentScrollMode != null && !!directions[live.finalmouseTournamentScrollMode];
  const showMode = modeKnown && !unreported(s, "finalmouse-tournament-scroll");
  const enabled = showMode && mode != null && mode > 0;
  const timeKnown = live.finalmouseTournamentScrollTimeoutMs != null && timeout.includes(live.finalmouseTournamentScrollTimeoutMs);
  const showTime = timeKnown && !unreported(s, "finalmouse-tournament-timeout");
  return <Panel title={t(l, "ws.bhop")}>
    <div className="mw-field">
      <strong>{t(l, "adv.tournamentScroll")}</strong>
      <Choices className="is-pairs" label={t(l, "adv.tournamentScroll")} value={showMode ? mode : null}
        disabled={locked(s) || !modeKnown || !control.clientHasMethod("setTournamentScrollMode")}
        options={directions.map((text, n) => [n, text])}
        onChange={n => control.applyFinalmouseSetting("tournamentScroll", n)} />
      {!showMode && <small>{t(l, "diag.notReported")}</small>}
    </div>
    <div className="mw-field">
      <strong>{t(l, "adv.passthrough")}</strong>
      <Choices className="is-pairs" label={t(l, "adv.passthrough")} disabled={locked(s) || !enabled || !timeKnown || !control.clientHasMethod("setTournamentScrollTimeout")}
        options={timeout.map(n => [n, ms(n)])} value={showTime ? time : null}
        onChange={n => control.applyFinalmouseSetting("tournamentTimeout", n)} />
      {(!enabled || !showTime) && <small>{t(l, showTime && showMode ? "ws.inactiveWindow" : "diag.notReported")}</small>}
      {s.pending.keys.includes("finalmouse-tournament-timeout") && <Reading pending
        value={live.finalmouseTournamentScrollTimeoutMs == null || readUnavailable(live, s.workspaceFeedback, "finalmouse-tournament-timeout")
          ? null : ms(live.finalmouseTournamentScrollTimeoutMs)} />}
    </div>
  </Panel>;
}

export function Wheel(props: PanelProps & { go: (page: Page) => void }) {
  const { snapshot: s, kind, go } = props;
  const l = s.preferences.locale;
  if (kind !== "superstrike") return <TournamentScroll {...props} />;
  const { minMs: min, maxMs: max, stepMs: step } = BUNNY_HOP_LIMITS;
  const entry = s.profile.entry;
  const host = !entry;
  const available = host ? control.hostBunnyHopSupported(s.deviceStatus) : s.profile.bunnyHopSupported;
  // Unwritten flash (0xff) and a missing browser record both differ from the
  // explicit zero that switches bunny hop off.
  const stored = host ? s.deviceStatus.hostBunnyHopMs : entry.bunnyHoppingMs;
  const value = host ? s.status.hostBunnyHopMs : s.stagedBunnyHopMs ?? stored;
  const on = value != null && value > 0;
  const disabled = locked(s) || !available || !host && !s.profileFormat?.writable;
  const apply = host ? control.applyHostBunnyHopMs : control.applyBunnyHopMs;
  const target = editTarget(s);
  const format = (n?: number | null) => n == null ? t(l, "diag.unknown") : n === 0 ? t(l, "common.off") : ms(n);
  return <Panel title={t(l, "perf.bunnyHop")}>
    <Editing snapshot={s} go={go} />
    {!available ? <small>{t(l, "ws.unavailable")}</small> : host && s.deviceStatus.deviceMode !== "Host" ? <SwitchHost snapshot={s} />
      : <>
        <Choices label={t(l, "perf.bunnyHop")} value={value == null ? null : on ? 1 : 0} disabled={disabled}
          options={[[0, t(l, "common.off")], [1, t(l, "common.on")]]} onChange={v => apply(v ? on ? value! : min : 0)} />
        <small>{stored == null ? t(l, "diag.notReported") : tp(l, host ? "ws.lastSent" : "ws.stored", { value: format(stored) })}</small>
        {on && <div className="mw-field">
          <Slider label={t(l, "adv.passthrough")} {...{ min, max, step, value, disabled }} format={ms} onChange={apply} />
          <input key={`${target}:${value}`} type="number" className="mw-time" min={min} max={max} step={step} defaultValue={value}
            aria-label={t(l, "perf.bunnyTime")} disabled={disabled} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
            onBlur={e => {
              const n = e.currentTarget.valueAsNumber;
              const next = Number.isFinite(n) ? clampBunnyHopMs(n) : value;
              e.currentTarget.value = String(next);
              if (next !== value && canCommit(target)) apply(next);
            }} />
        </div>}
        {host && <small>{t(l, "ws.noReadback")}</small>}
        {!host && !s.profileFormat?.writable && <small>{t(l, "perf.bunnyReadonly")}</small>}
        <small>{tp(l, "perf.bunnyNote", { min, max, step })}</small>
      </>}
  </Panel>;
}
