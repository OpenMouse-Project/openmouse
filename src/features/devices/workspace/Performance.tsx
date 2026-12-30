import { useMemo, useState } from "react";
import { stageLodLevel } from "@openmouse/protocol/drivers/logitech/onboard-profiles";
import * as control from "../../../device/controller";
import { dpiPresetValues } from "../../../device/dpi-presets";
import type { LiftOffLevel } from "../../../device/types";
import { readUnavailable } from "../../../device/workspace-feedback";
import { useUiLocale } from "../../../shared/ui-locale";
import { t, tp } from "../../../i18n/index";
import { Choices, Jump, locked, Panel, Reading, Slider, Toggle, unreported, type MouseSnapshot, type Page, type PanelProps } from "./controls";
import { slotName } from "./profile-state";

const hz = (n: number) => `${n} Hz`;
const dpi = (n: number) => `${n} DPI`;
const choices = (max: number) => Array.from({ length: max }, (_, i) => [i + 1, String(i + 1)] as const);
const lodLabels = { Low: "perf.lodLow", Medium: "perf.lodMedium", High: "perf.lodHigh" } as const;
type Props = PanelProps & { go: (page: Page) => void };

export function SwitchHost({ snapshot: s }: { snapshot: MouseSnapshot }) {
  const l = s.preferences.locale;
  return <div className="mw-field">
    <small>{t(l, s.pending.count ? "prof.ops.pendingBlock" : "ws.switchHost")}</small>
    <button type="button" className="om-btn" disabled={locked(s) || !!s.pending.count || !control.clientHasMethod("setOnboardMode")}
      onClick={() => void control.switchWorkspaceProfile("host")}>{t(l, "prof.switchHostAria")}</button>
  </div>;
}

export function Editing({ snapshot: s, go }: Pick<Props, "snapshot" | "go">) {
  const l = s.preferences.locale;
  return <button type="button" className="mw-row mw-editing" onClick={() => go("profiles")}>
    <small>{t(l, "ws.editing")}</small><strong>{slotName(s, s.editedProfile)}</strong>
  </button>;
}

function DpiField({ options, value, change, disabled, label, reported, unknown, pending }: {
  options: number[]; value: number; change: (v: number) => void; disabled: boolean; label: string; reported?: number | null; unknown?: boolean; pending?: boolean;
}) {
  const l = useUiLocale();
  if (!options.length) return <small>{t(l, "ws.unavailable")}</small>;
  return <Slider label={label} numbers={options} min={0} max={options.length - 1} value={value} onChange={change}
    disabled={disabled} unknown={unknown} format={dpi} detail={reported === undefined ? undefined :
      <Reading value={reported == null ? null : dpi(reported)} pending={pending} />} />;
}

function Axes({ s, x, y, options, disabled, linked, setLinked, edit, yMissing }: {
  s: MouseSnapshot; x: number; y: number; options: number[]; disabled: boolean; linked: boolean;
  setLinked: (link: boolean) => void; edit: (axis: "x" | "y", n: number) => void; yMissing?: boolean;
}) {
  const l = s.preferences.locale;
  const axes = s.deviceStatus.supportsSeparateDpiAxes === true;
  return <>
    {axes && <Toggle label={t(l, "ws.link")} value={yMissing ? "unknown" : linked} disabled={disabled} onChange={setLinked}
      note={t(l, linked && !yMissing ? "ws.linked" : "ws.unlinked")} />}
    <DpiField label={t(l, !axes || linked ? "dpi.sensitivity" : "ws.horizontal")} options={options}
      value={x} disabled={disabled || !!yMissing} change={n => edit("x", n)} />
    {axes && !linked && <DpiField label={t(l, "ws.vertical")} options={options}
      value={y} unknown={yMissing} disabled={disabled} change={n => edit("y", n)} />}
  </>;
}

function Stages({ snapshot: s }: PanelProps) {
  const l = s.preferences.locale;
  const [selected, setSelected] = useState(0);
  const [unlinked, setUnlinked] = useState(control.unlinkedDpiSlots);
  const [blocked, setBlocked] = useState(false);
  const plan = s.dpiSlotPlan;
  const limits = s.profile.slotLimits;
  const options = useMemo(() => limits ? s.dpiOptions.filter(v => v >= limits.minDpi && v <= limits.maxDpi) : [],
    [s.dpiOptions, limits?.minDpi, limits?.maxDpi]);
  if (!s.profile.slotsAvailable || !limits || !plan?.stages.length) return <small>{t(l, "ws.unavailable")}</small>;
  const index = Math.min(plan.stages.length - 1, selected);
  const stage = plan.stages[index];
  const linked = stage.x === stage.y && !unlinked.includes(index);
  const disabled = locked(s) || s.profile.slotsLocked || !control.clientHasMethod("writeActiveProfile");
  const levels = s.profile.lodLevels as LiftOffLevel[];
  const isDefault = plan.defaultIndex === index &&
    (s.profile.entry?.defaultDpiIndex != null || s.pending.keys.includes("logitech-dpi-slots"));
  const setLinked = (next: boolean) => {
    setBlocked(!control.setDpiSlotUnlinked(index, !next));
    setUnlinked(prev => next ? prev.filter(v => v !== index) : [...prev, index]);
    control.setDpiAxisLock(index, next);
  };
  return <>
    {s.profile.slotsLocked && <small className="mw-warn">{t(l, "dpi.slotReadonly")}</small>}
    <div className="mw-field">
      <strong>{t(l, "dpi.stagesInUse")}</strong>
      <Choices label={t(l, "dpi.stagesCount")} options={choices(limits.maxStages)} value={plan.stages.length}
        disabled={disabled} onChange={n => { control.setDpiSlotCount(n); setSelected(Math.min(n - 1, index)); }} />
      <div className="mw-row"><strong>{t(l, "ws.editStage")}</strong>
        {isDefault && <small>{t(l, "ws.defaultStage")}</small>}</div>
      <Choices label={t(l, "ws.editStage")} className="mw-stages" value={index}
        options={plan.stages.map((p, i) => [i, `${i + 1} · ${p.x === p.y ? p.x : `${p.x}/${p.y}`}`])}
        onChange={setSelected} />
    </div>
    <Axes {...{ s, disabled, linked, setLinked, options }} x={stage.x} y={stage.y}
      edit={(axis, value) => control.setDpiSlotAxis(index, axis, value, linked)} />
    {blocked && <small className="mw-warn">{t(l, "ws.browserFailed")}</small>}
    {levels.length > 0 && <div className="mw-field">
      <strong>{tp(l, "dpi.slotLiftOff", { n: index + 1 })}</strong>
      <Choices<LiftOffLevel> label={t(l, "perf.liftOff")} value={stageLodLevel(stage.lod)} disabled={disabled}
        options={levels.map(level => [level, t(l, lodLabels[level])])}
        onChange={value => control.setDpiSlotLod(index, value)} />
    </div>}
    {!isDefault && <button className="om-btn" type="button" disabled={disabled}
      onClick={() => control.setDpiSlotDefault(index)}>{t(l, "dpi.makeStarting")}</button>}
  </>;
}

function Single({ snapshot: s, kind }: PanelProps) {
  const l = s.preferences.locale;
  const [saved, setSaved] = useState(() => control.loadHostDpiSlots()?.slice(0, 5) ?? []);
  const [storage, setStorage] = useState<boolean | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const [unlink, setUnlink] = useState(false);
  const hits = kind === "superstrike";
  const disabled = locked(s) || !control.clientHasMethod("setDpi");
  const unavailable = readUnavailable(s.deviceStatus, s.workspaceFeedback, "dpi");
  const x = s.status.dpi;
  const y = s.status.dpiY ?? x;
  const options = s.dpiOptions;
  const shortcuts = useMemo(() => dpiPresetValues(options), [options]);
  if (!hits) return <>
    <DpiField label={t(l, "dpi.value")} options={options} value={x} disabled={disabled}
      unknown={unreported(s, "dpi")} pending={s.pending.keys.includes("dpi")}
      reported={unavailable ? null : s.deviceStatus.dpi} change={n => control.applyDpiValue(n)} />
    {shortcuts.length > 0 && <div className="mw-field">
      <strong>{t(l, "dpi.presets")}</strong>
      <Choices label={t(l, "dpi.presets")} disabled={disabled} className="mw-shortcuts"
        options={shortcuts.map(n => [n, String(n)])} value={unreported(s, "dpi") ? null : x} onChange={n => control.applyDpiValue(n)} />
    </div>}
  </>;
  if (s.deviceStatus.deviceMode !== "Host") return <SwitchHost snapshot={s} />;
  const yMissing = s.deviceStatus.supportsSeparateDpiAxes && !s.status.dpiY;
  const linked = !yMissing && !unlink && x === y;
  const store = (next: control.HostDpiSlot[]) => {
    const ok = control.saveHostDpiSlots(next);
    setStorage(ok);
    if (ok) setSaved(next);
  };
  const apply = (a: number, b: number) => {
    if (s.deviceStatus.supportsSeparateDpiAxes) control.applyLogitechAxisDpi(a, b);
    else control.applyDpiValue(a);
  };
  return <>
    <small>{t(l, "prof.liveDetail")}</small>
    <Axes {...{ s, x, y, options, disabled, linked, yMissing }} setLinked={next => {
      setUnlink(!next);
      if (next && (yMissing || x !== y)) apply(x, x);
    }} edit={(axis, n) => apply(axis === "x" || linked ? n : x, axis === "y" || linked ? n : y)} />
    {s.deviceStatus.supportsSeparateDpiAxes && <div className="mw-field">
      <strong>{t(l, "ws.shortcuts")}</strong>
      <Choices label={t(l, "ws.shortcuts")} className="mw-shortcuts" disabled={disabled}
        value={slot} options={Array.from({ length: 5 }, (_, i) => {
          const entry = saved[i];
          return [i, entry ? entry.x === entry.y ? String(entry.x) : `${entry.x}/${entry.y}` : shortcuts[i] ? String(shortcuts[i]) : `+ ${i + 1}`];
        })} onChange={i => {
          setSlot(i);
          const chosen = saved[i] ?? (shortcuts[i] ? { x: shortcuts[i], y: shortcuts[i] } : null);
          if (chosen) { setUnlink(!!chosen.unlinked); apply(chosen.x, chosen.y); }
        }} />
      <button type="button" className="om-btn" disabled={slot == null || disabled || yMissing} onClick={() => {
        if (slot == null) return;
        const next = [...saved];
        for (let i = next.length; i < slot; i++) next.push({ x: shortcuts[i] ?? x, y: shortcuts[i] ?? y });
        next[slot] = { x, y, unlinked: !linked };
        store(next);
      }}>{t(l, "ws.saveShortcut")}</button>
      {storage != null && <small role="status">{t(l, storage ? "ws.browserSaved" : "ws.browserFailed")}</small>}
    </div>}
  </>;
}

function Polling({ snapshot: s, kind }: PanelProps) {
  const l = s.preferences.locale;
  const { entry } = s.profile;
  const rate = s.deviceStatus.pollingRateHz;
  if (kind === "slx" || s.status.ui?.pollingReadOnly) return <div className="mw-field">
    <strong>{t(l, "pp.title")}</strong>
    <div className="mw-number">{rate && !readUnavailable(s.deviceStatus, s.workspaceFeedback, "polling-rate") ? hz(rate) : "–"}</div>
    <small>{t(l, "ws.fixed")}</small>
  </div>;
  if (entry && s.profile.ratesPerProfile) return <>
    {(s.profile.ratesShared ? ["wired" as const] : ["wireless" as const, "wired" as const]).map(link => {
      const options = s.profile.rateOptions[link];
      const label = t(l, s.profile.ratesShared ? "perf.allConnections" : link === "wired" ? "perf.wired" : "perf.wireless");
      const stored = link === "wired" ? entry.reportRateWired : entry.reportRateWireless;
      return <div className="mw-field" key={link}>
        <strong>{label}</strong>
        {options.length > 0 ? <Choices label={label} className="mw-rates" value={s.stagedProfileRates[link] ?? stored}
          disabled={locked(s) || s.profile.ratesLocked} options={options.map(n => [n, hz(n)])}
          onChange={n => control.setProfileReportRate(link, n)} /> : <small>{t(l, "ws.unavailable")}</small>}
        {stored == null && <small>{t(l, "diag.notReported")}</small>}
        {s.stagedProfileRates[link] != null && stored != null && <small>{tp(l, "ws.stored", { value: hz(stored) })}</small>}
      </div>;
    })}
  </>;
  if (kind === "superstrike" && s.deviceStatus.deviceMode !== "Host") return <SwitchHost snapshot={s} />;
  const options = s.deviceStatus.supportedPollingRates?.filter(n => n > 0) ?? [];
  return <div className="mw-field">
    <strong>{t(l, "ov.pollingRate")}</strong>
    {options.length ? <Choices label={t(l, "ov.pollingRate")} className="mw-rates"
      options={options.map(n => [n, hz(n)])} value={unreported(s, "polling-rate") ? null : s.status.pollingRateHz}
      disabled={locked(s) || !control.clientHasMethod("setPollingRate")} onChange={n => control.applyPollingRate(n)} />
      : <small>{t(l, "ws.unavailable")}</small>}
    <Reading pending={s.pending.keys.includes("polling-rate")}
      value={rate && !readUnavailable(s.deviceStatus, s.workspaceFeedback, "polling-rate") ? hz(rate) : null} />
  </div>;
}

function Tracking({ snapshot: s, kind }: PanelProps) {
  const l = s.preferences.locale;
  const data = s.status;
  const live = s.deviceStatus;
  const disabled = locked(s);
  const scale = data.liftOffScale;
  const needsSurface = data.ui?.lodRequiresSurface && data.gamingSurfaceMode === "Off";
  const levels = live.supportedLiftOffDistances ?? [];
  const perStage = s.profile.slotsAvailable && !!s.profile.entry;
  const canChange = kind !== "superstrike" || live.deviceMode === "Host";
  const custom = !!scale && kind === "slx";
  const label = t(l, "perf.liftOff");
  const gameSurface = live.gamingSurfaceMode && control.clientHasMethod("setModeStatus");
  return <>
    {gameSurface && <div className="mw-field">
      <strong>{t(l, "perf.gamingSurface")}</strong>
      <Choices<"Auto" | "On" | "Off"> label={t(l, "perf.gamingSurface")} value={data.gamingSurfaceMode}
        disabled={disabled} options={[["Auto", t(l, "perf.auto")], ["On", t(l, "common.on")], ["Off", t(l, "common.off")]]}
        onChange={control.applyGamingSurfaceMode} />
    </div>}
    {perStage ? <small>{t(l, "ws.stageLod")}</small> : !canChange ? <SwitchHost snapshot={s} />
      : custom ? <Slider label={label} unknown={unreported(s, "lift-off-scale")} value={scale.value} min={scale.min} max={scale.max}
        disabled={disabled || !control.clientHasMethod("setLiftOffScale")}
        format={n => `${control.liftOffScaleMillimetres(scale, n).toFixed(1)} mm`}
        onChange={control.applyLiftOffScale} />
        : <div className="mw-field">
          <strong>{label}</strong>
          {levels.length && live.liftOffDistance != null ? <Choices<LiftOffLevel> label={label}
            value={unreported(s, "lift-off-distance") ? null : data.liftOffDistance}
            options={levels.map(level => [level, kind === "superstrike" ? t(l, lodLabels[level]) : level === "Medium" ? "1 mm" : "2 mm"])}
            disabled={disabled || !!needsSurface || !control.clientHasMethod("setLiftOffDistance")}
            onChange={n => control.applyLiftOffDistance(n)} /> : <small>{t(l, "diag.notReported")}</small>}
          {needsSurface && <small>{t(l, "perf.lodNeedSurface")}</small>}
        </div>}
    {kind === "ulx" && !live.ui?.hideMotionSync &&
      <Toggle label={t(l, "luna.motionSync")} value={unreported(s, "motionSync") ? "unknown" : data.motionSync}
        disabled={disabled || !control.clientHasMethod("setMotionSync")}
        onChange={v => control.applyPulsarToggle("motionSync", v)} />}
    {kind === "superstrike" && typeof live.logitechPointerSpeed === "number" && control.clientHasMethod("setPointerSpeed") &&
      <Slider label={t(l, "mx.pointerSpeed")} min={46} max={511} value={data.logitechPointerSpeed}
        format={n => `${Math.round(n / 256 * 100)}%`} disabled={disabled} onChange={control.applyLogitechPointerSpeed} />}
    {kind === "superstrike" && typeof live.angleSnapping === "boolean" && control.clientHasMethod("setAngleSnapping") &&
      <Toggle label={t(l, "adv.angleSnapping")} value={data.angleSnapping} disabled={disabled}
        onChange={control.applyLogitechAngleSnapping} />}
  </>;
}

export function Performance(props: Props) {
  const { snapshot: s, kind, go } = props;
  const l = s.preferences.locale;
  const [view, setView] = useState<"dpi" | "rate" | "tracking">("dpi");
  const [single, setSingle] = useState(false);
  const stored = kind === "superstrike" && !!s.profile.entry;
  const title = t(l, "tab.performance");
  return <Panel title={title}>
    <Choices tabs label={title} value={view} onChange={setView}
      options={[["dpi", t(l, "dpi.sensitivity")], ["rate", t(l, "ov.pollingRate")], ["tracking", t(l, "ws.tracking")]]} />
    {kind === "superstrike" && s.editedProfile != null && <Editing snapshot={s} go={go} />}
    {view === "dpi" && <>
      {stored && <Choices label={t(l, "dpi.viewToggle")} value={single ? 1 : 0}
        options={[[0, t(l, "dpi.viewStages")], [1, t(l, "dpi.viewSingle")]]} onChange={n => setSingle(!!n)} />}
      {stored && !single ? <Stages key={s.editedProfile} {...props} /> : <Single {...props} />}
      {!stored && kind === "superstrike" && !!s.onboardProfiles?.length &&
        <Jump onClick={() => go("profiles")}>{t(l, "prof.openProfile")}</Jump>}
    </>}
    {view === "rate" && <Polling {...props} />}
    {view === "tracking" && <Tracking {...props} />}
  </Panel>;
}
