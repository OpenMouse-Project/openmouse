import { useEffect, useState, type ReactNode } from "react";
import * as control from "../../../device/controller";
import { slxButtonWritesBlocked, slxResetKnown, slxTravelKnown, slxUltraclickBlock,
  SLX_TMR, type SlxClickChoice } from "../../../device/finalmouse-slx";
import { readUnavailable } from "../../../device/workspace-feedback";
import { t } from "../../../i18n/index";
import { OptionMenu } from "../../../shared/ui";
import { Choices, locked, Panel, Reading, Slider, Toggle, unreported, type MouseSnapshot, type PanelProps } from "./controls";
import { changed, indexOfSide, mm, modeName, nameOfSide, releaseLabels, shared, sides, slxModes, slxSide, um, validDepth, yes,
  type ClickSetting, type Depth, type Scope } from "./click-values";
import { HitsTools } from "./HitsTools";

type Props = PanelProps & {
  scope: Scope;
  setting: ClickSetting;
  select: (scope: Scope, setting: ClickSetting) => void;
};

const silence: Depth = [null, null];

function useDepth(s: MouseSnapshot, hits: boolean): Depth {
  const [depth, set] = useState<Depth>(silence);
  const profile = hits ? s.deviceStatus.activeProfile : s.deviceStatus.finalmouseProfileActive;
  const enabled = !s.previewMode && !s.workspaceFeedback?.stale && !s.settingInProgress
    && (!hits || !!s.deviceStatus.analogButtonTuning);
  useEffect(() => {
    set(silence);
    if (!enabled) return;
    let next = silence;
    let frame = 0;
    let expiry = 0;
    const stop = control.watchButtonDepth((left, right) => {
      next = validDepth(left, right, hits);
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        set(next);
        window.clearTimeout(expiry);
        expiry = window.setTimeout(() => set(silence), 500);
      });
    });
    return () => {
      stop();
      window.cancelAnimationFrame(frame);
      window.clearTimeout(expiry);
    };
  }, [enabled, hits, profile, s.deviceStatus.deviceMode, s.activeDeviceRecordKey, s.activeDeviceKey]);
  return enabled ? depth : silence;
}

function DepthLines({ depth, hits, scope, max }: { depth: Depth; hits: boolean; scope: Scope; max: number }) {
  return <div className="mw-depth-lines" aria-hidden="true">
    {sides.map((side, i) => {
      const n = depth[i];
      if (scope !== "both" && scope !== side) return null;
      // Only actuation and travel share a physical axis. Reset distance and
      // haptic strength are unrelated to absolute depth.
      const p = n === null ? 0 : hits ? (n - 1) / Math.max(1, max - 1) : (n - 10) / 390;
      return <span key={side} className={`mw-depth-${side}`}>
        {n != null && n > 0 && <i style={{ height: `${Math.max(0, Math.min(1, p)) * 100}%` }} />}
      </span>;
    })}
  </div>;
}

export function ClickEditor({ snapshot: s, kind, scope, setting, select }: Props) {
  const l = s.preferences.locale;
  const hits = kind === "superstrike";
  const depth = useDepth(s, hits);
  const max = s.deviceStatus.analogButtonTuning?.maxActuation ?? 0;
  const meter = <DepthLines {...{ depth, hits, scope, max }} />;
  const travel = <div className="mw-live">
    <strong>{t(l, "ws.depth")}</strong>
    {sides.map((side, i) => {
      if (scope !== "both" && side !== scope) return null;
      const n = depth[i];
      const value = n == null ? t(l, "ws.unavailable") : hits ? `${n} / 10` : um(n);
      return <div className={`mw-depth-${side}`} key={side}>
        {(scope === "both" || setting !== "press") && <span>{nameOfSide(l, side)}</span>}
        {n != null && <meter min={0} max={hits ? 10 : Math.max(400, n)} value={n}
          aria-label={`${nameOfSide(l, side)} · ${t(l, "ws.depth")}`} aria-valuetext={value} />}
        <bdi>{value}</bdi>
      </div>;
    })}
  </div>;
  const title = t(l, hits ? "ws.hits" : "ws.tmr");
  return <Panel title={title}>
    <Choices<ClickSetting> tabs label={title} value={setting} onChange={v => select(scope, v)} options={[
      ["press", t(l, "kb.arbActuation")], ["reset", t(l, hits ? "ws.rapid" : "ws.reset")],
      ["release", t(l, hits ? "mx.haptics" : "ws.release")],
    ]} />
    <OptionMenu id="mw-scope" ariaLabel={t(l, "tab.buttons")} value={scope}
      options={[{ value: "left", label: t(l, "tmr.leftClick") }, { value: "right", label: t(l, "tmr.rightClick") },
        { value: "both", label: t(l, "super.both") }]} onChange={next => select(next as Scope, setting)} />
    <div key={`${scope}-${setting}`} className="mw-click-fields">
      {hits
        ? <HitsFields {...{ s, scope, setting, meter, travel }} />
        : <SlxFields {...{ s, scope, setting, meter, travel }} />}
    </div>
    {setting !== "press" && travel}
    {hits && s.status.analogButtonTuning?.buttons.length === 2 && <HitsTools snapshot={s} />}
  </Panel>;
}

type Fields = { s: MouseSnapshot; scope: Scope; setting: ClickSetting; meter: ReactNode; travel: ReactNode };

function HitsFields({ s, scope, setting, meter, travel }: Fields) {
  const l = s.preferences.locale;
  const proposed = s.status.analogButtonTuning;
  const live = s.deviceStatus.analogButtonTuning;
  if (proposed?.buttons.length !== 2 || live?.buttons.length !== 2) return <small>{t(l, "diag.notReported")}</small>;
  const field = setting === "press" ? "actuation" : setting === "reset" ? "rapidTrigger" : "haptics";
  const [left, right] = proposed.buttons;
  const v = shared(scope, left[field], right[field]);
  const enabled = shared(scope, left.rapidTriggerEnabled, right.rapidTriggerEnabled);
  const max = field === "actuation" ? live.maxActuation : field === "rapidTrigger" ? live.maxRapidTrigger : live.maxHaptics;
  const format = (n: number) => n === 0 && field === "haptics" ? t(l, "common.off") : String(n);
  const reading = shared(scope, live.buttons[0][field], live.buttons[1][field]);
  const disabled = locked(s);
  const actualToggle = shared(scope, live.buttons[0].rapidTriggerEnabled, live.buttons[1].rapidTriggerEnabled);
  const value = reading === "mixed" ? t(l, "tmr.mixed") : format(reading);
  const reported = field !== "rapidTrigger" ? value : actualToggle === "mixed" ? t(l, "tmr.mixed")
    : actualToggle ? `${yes(l, true)} · ${value}` : yes(l, actualToggle);
  const [liveLeft, liveRight] = live.buttons;
  const pending = changed(scope, left[field], right[field], liveLeft[field], liveRight[field])
    || (field === "rapidTrigger" && changed(scope, left.rapidTriggerEnabled, right.rapidTriggerEnabled,
      liveLeft.rapidTriggerEnabled, liveRight.rapidTriggerEnabled));
  const label = t(l, field === "actuation" ? "tmr.actuation" : field === "haptics" ? "super.clickHaptics" : "tmr.rtSensitivity");
  return <>
    {field === "rapidTrigger" && <Toggle label={t(l, "ws.rapid")} value={enabled} disabled={disabled}
      onChange={rapidTriggerEnabled => control.editHits(scope, { rapidTriggerEnabled })} />}
    {field === "actuation" && <small>{t(l, "ws.pressHint")}</small>}
    <Slider label={label} value={v === "mixed" ? null : v} mixed={v === "mixed"}
      vertical={field === "actuation"} min={field === "haptics" ? 0 : 1} max={max}
      meter={field === "actuation" ? meter : null} format={format} onChange={n => control.editHits(scope, { [field]: n })}
      disabled={disabled || !max || (field === "rapidTrigger" && enabled !== true)}
      detail={<><Reading value={reported} pending={pending} stale={s.workspaceFeedback?.stale} />
        {field === "actuation" && travel}</>} />
    {field === "rapidTrigger" && enabled === "mixed" && <small>{t(l, "tmr.chooseMode")}</small>}
    {s.editedProfile != null && (s.deviceMode === "Host" ? s.editedProfile !== "host" : s.editedProfile !== s.deviceStatus.activeProfile)
      && <small className="mw-warn">{t(l, "ws.liveTarget")}</small>}
  </>;
}

function SlxFields({ s, scope, setting, meter, travel }: Fields) {
  const l = s.preferences.locale;
  const live = s.deviceStatus;
  const flags = s.workspaceFeedback;
  const clickPending = s.pending.keys.includes("finalmouse-click-mode");
  const [a, b] = sides.map(side => slxSide(s.status, side, clickPending ? live : undefined));
  const [x, y] = sides.map(side => slxSide(live, side));
  const modeMissing = unreported(s, "finalmouse-click-mode");
  const mode = modeMissing ? null : slxModes(scope, a.mode, b.mode);
  const reported = slxModes(scope, x.mode, y.mode);
  const modePending = clickPending && changed(scope, a.mode, b.mode, x.mode, y.mode);
  const analog = shared(scope, a.analog, b.analog);
  const uncalibrated = sides.some(side => (scope === "both" || side === scope) && [a, b][indexOfSide(side)].uncalibrated);
  const block = slxUltraclickBlock(live);
  const blocked = locked(s) || slxButtonWritesBlocked(live) || s.status.finalmouseProfileActive !== live.finalmouseProfileActive
    || !!flags?.stale;
  const unknown = readUnavailable(live, flags, "finalmouse-click-mode");
  const previous = unknown || reported == null ? null : reported === "mixed"
    ? `${nameOfSide(l, "left")} · ${modeName(l, x.mode)} / ${nameOfSide(l, "right")} · ${modeName(l, y.mode)}`
    : modeName(l, reported);
  const staleTravel = readUnavailable(live, flags, "finalmouse-tmr");
  const preset = (scope !== "left" && b.ultra) || (scope !== "right" && a.ultra);
  const reset = setting === "reset";
  const v = reset ? shared(scope, a.reset, b.reset) : shared(scope, a.steps, b.steps);
  const reading = reset ? shared(scope, x.reset, y.reset) : shared(scope, x.steps, y.steps);
  const travelPending = reset ? changed(scope, a.reset, b.reset, x.reset, y.reset)
    : changed(scope, a.steps, b.steps, x.steps, y.steps);
  const format = reset ? um : mm;
  const release = modeMissing ? null : shared(scope, a.release, b.release);
  const intent = shared(scope, a.intent, b.intent);
  const changeMode = (v: SlxClickChoice) => scope === "both"
    ? control.applyFinalmouseClickModeBoth(v) : control.applyFinalmouseClickMode(scope, v);
  return <>
    {setting === "press" && <div className="mw-field">
      <strong>{t(l, "ws.mode")}</strong>
      <Choices<SlxClickChoice> label={t(l, "ws.mode")} disabled={blocked} value={mode === "mixed" ? null : mode} onChange={changeMode}
        options={[[0, t(l, "tmr.mechanical")], [1, t(l, "tmr.analog"), uncalibrated],
          ["ultraclick", t(l, "tmr.ultraclick"), !!block]]} />
      {(modePending || unknown) && <Reading value={previous} pending={modePending} />}
      <small>{t(l, mode == null ? "diag.notReported" : mode === "mixed" ? "tmr.chooseMode" : mode === "ultraclick" ? "tmr.ultraNote"
        : uncalibrated ? "ws.calibration" : mode === 0 ? "ws.mechanical" : "ws.pressHint")}</small>
      {block && <small>{t(l, block === "firmware" ? "tmr.firmware" : block === "driver" ? "tmr.driver" : "tmr.missing")}</small>}
    </div>}
    {reset && <div className="mw-field">
      <div className="mw-row"><strong>{t(l, "tmr.smartRt")}</strong>
        <span>{mode == null ? t(l, "diag.unknown") : analog === "mixed" ? t(l, "tmr.mixed") : yes(l, analog)}</span>
      </div>
      {modePending && <Reading pending value={previous} />}
      <small>{t(l, mode != null && analog === true ? "tmr.srtNote" : "ws.analogOnly")}</small>
    </div>}
    {setting !== "release" && <Slider vertical={!reset}
      label={t(l, reset ? "ws.distance" : "tmr.actuation")}
      min={reset ? SLX_TMR.rtMinUm : SLX_TMR.actuationMinSteps} max={reset ? SLX_TMR.rtMaxUm : SLX_TMR.actuationMaxSteps}
      step={reset ? SLX_TMR.rtStepUm : 1} value={v === "mixed" ? null : v} mixed={v === "mixed"}
      unknown={unreported(s, "finalmouse-tmr") || (mode == null && !reset)}
      disabled={blocked || modeMissing || !slxTravelKnown(live) || (reset ? !slxResetKnown(live) : mode == null || preset || mode === "mixed")}
      meter={!reset ? meter : null} format={format}
      detail={<><Reading pending={travelPending}
        value={staleTravel || reading == null || (!reset && (unknown || reported == null))
          ? null : reading === "mixed" ? t(l, "tmr.mixed") : format(reading)} />
        {!reset && travel}</>}
      onChange={n => {
        if (reset) scope === "both" ? control.applyFinalmouseRtSensitivityBoth(n) : control.applyFinalmouseRtSensitivity(scope, n);
        else scope === "both" ? control.applyFinalmouseTmrActuationBoth(n / 100) : control.applyFinalmouseTmrActuation(scope, n / 100);
      }} />}
    {setting === "release" && <>
      <div className="mw-field">
        <strong>{t(l, "tmr.release")}</strong>
        <Choices label={t(l, "tmr.release")} value={release === "mixed" ? null : release}
          disabled={blocked || x.release == null || y.release == null}
          options={releaseLabels.map((key, index) => [index, t(l, key)])}
          onChange={n => scope === "both" ? control.applyFinalmouseReleaseBoth(n) : control.applyFinalmouseRelease(scope, n)} />
        {(release == null || release === "mixed") && <small>{t(l, release === "mixed" ? "tmr.mixed" : "diag.notReported")}</small>}
      </div>
      <Toggle label={t(l, "tmr.intentTrigger")} value={mode != null && analog === true ? intent : null}
        disabled={blocked || modeMissing || preset || analog !== true || x.intent == null || y.intent == null}
        note={modeMissing ? undefined : preset ? t(l, "tmr.ultraNote") : analog !== true ? t(l, "ws.analogOnly") : undefined}
        onChange={v => scope === "both" ? control.applyFinalmouseIntentBoth(v) : control.applyFinalmouseIntent(scope, v)} />
    </>}
  </>;
}
