import { useState } from "react";
import * as control from "../../../device/controller";
import { readUnavailable, unreported } from "../../../device/workspace-feedback";
import { t, tp } from "../../../i18n/index";
import { liftOffLabel } from "./value-summary";
import { StageColorPicker } from "../cards/DpiCard";
import { Choices, locked, Panel, Reading, Slider, Toggle, type MouseSnapshot } from "./controls";

export function X3Panel({ snapshot: s }: { snapshot: MouseSnapshot }) {
  const l = s.preferences.locale;
  const { status, deviceStatus: live, dpiOptions } = s;
  const [view, setView] = useState<"dpi" | "sensor">("dpi");
  const [selected, setSelected] = useState<number | null>(null);
  const stages = status.dpiStages ?? [];
  const index = Math.min(selected ?? status.activeDpiStage ?? 0, stages.length - 1);
  // Enabling a slot can restore a color the mouse never reported.
  const colorKey = `dpi-stage-color-${index}`;
  const hasColor = live.dpiStageColors?.[index] || s.pending.keys.includes(colorKey);
  const colorUnknown = unreported(s, colorKey);
  const color = colorUnknown ? s.workspaceFeedback?.proposedColors?.[colorKey] ?? live.dpiStageColors?.[index]
    : hasColor ? status.dpiStageColors?.[index] : undefined;
  const editor = status.ui?.dpiStageEditor;
  const disabled = locked(s);
  const previous = readUnavailable(live, s.workspaceFeedback, `dpi-stage-${index}`) ? null : live.dpiStages?.[index];
  const active = unreported(s, "dpi-active-stage") ? null : status.activeDpiStage;
  const label = t(l, "ov.pollingRate");
  return <Panel title={t(l, "tab.performance")}>
    <Choices tabs label={t(l, "tab.performance")} value={view} onChange={setView}
      options={[["dpi", t(l, "dpi.sensitivity")], ["sensor", t(l, "adv.eggSensor")]]} />
    {view === "dpi" ? <>
      {editor?.countEditable && <div className="mw-field">
        <strong>{t(l, "dpi.stagesInUse")}</strong>
        <Choices label={t(l, "dpi.stagesCount")} value={unreported(s, "dpi-stage-count") ? null : stages.length} disabled={disabled}
          options={Array.from({ length: editor.maxStages }, (_, i) => [i + 1, String(i + 1)] as const)}
          onChange={count => { control.applyDpiStageCount(count); setSelected(Math.min(index, count - 1)); }} />
      </div>}
      {stages.length > 0 && <div className="mw-field">
        <div className="mw-row">
          <strong>{t(l, "ws.editStage")}</strong>
          {active != null && <small>{t(l, "dpi.activeStage")} · {active + 1}</small>}
        </div>
        <Choices className="mw-stages" label={t(l, "ws.editStage")} value={index}
          options={stages.map((dpi, i) => [i, `${i + 1} · ${unreported(s, `dpi-stage-${i}`) ? "–" : dpi}`])} onChange={setSelected} />
        {dpiOptions.length > 0 && <Slider key={index} label={tp(l, "dpi.stageDpi", { n: index + 1 })}
          unknown={unreported(s, `dpi-stage-${index}`)} numbers={dpiOptions} value={stages[index]} min={0} max={dpiOptions.length - 1} disabled={disabled}
          format={v => `${v} DPI`} onChange={v => control.applyDpiStageValue(index, v)}
          detail={<Reading value={previous == null ? null : `${previous} DPI`} pending={s.pending.keys.includes(`dpi-stage-${index}`)} />} />}
        {color && <div className="mw-row">
          <strong>{t(l, "dpi.color")}</strong>
          {colorUnknown && <>
            <small>{t(l, "diag.notReported")}</small>
            <button type="button" className="om-btn is-sm" disabled={disabled}
              onClick={() => control.applyDpiStageColor(index, color)}>{t(l, "set.retry")}</button>
          </>}
          <StageColorPicker key={index} label={tp(l, "dpi.stageColor", { n: index + 1 })} color={color}
            disabled={disabled} onCommit={value => control.applyDpiStageColor(index, value)} />
        </div>}
        {active !== index && <button type="button" className="om-btn" disabled={disabled}
          onClick={() => control.applyActiveDpiStage(index)}>{t(l, "dpi.makeActive")}</button>}
      </div>}
      <div className="mw-field">
        <strong>{label}</strong>
        <Choices label={label} value={unreported(s, "polling-rate") ? null : status.pollingRateHz} disabled={disabled || status.ui?.pollingReadOnly}
          options={(status.supportedPollingRates ?? []).map(rate => [rate, `${rate} Hz`])} onChange={rate => control.applyPollingRate(rate)} />
      </div>
    </> : <>
      <div className="mw-field">
        <strong>{t(l, "perf.liftOff")}</strong>
        <Choices label={t(l, "perf.liftOff")} value={unreported(s, "lift-off-distance") ? null : status.liftOffDistance} disabled={disabled}
          options={(status.supportedLiftOffDistances ?? []).map(lod => [lod, liftOffLabel(l, lod)])}
          onChange={lod => control.applyLiftOffDistance(lod)} />
      </div>
      {([["motionSync", "luna.motionSync"], ["angleSnapping", "adv.angleSnapping"], ["rippleControl", "luna.rippleControl"]] as const)
        .map(([key, title]) => <Toggle key={key} label={t(l, title)} value={unreported(s, key) ? "unknown" : status[key]} disabled={disabled}
          onChange={enabled => control.applyPulsarToggle(key, enabled)} />)}
    </>}
  </Panel>;
}
