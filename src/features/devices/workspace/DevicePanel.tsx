import { useState } from "react";
import * as control from "../../../device/controller";
import { SLX_INDICATOR_TMR_DS } from "../../../device/finalmouse-slx";
import { readUnavailable } from "../../../device/workspace-feedback";
import { batteryStateText, connectionLink, connectionText, displayText, t } from "../../../i18n/index";
import { BatteryHistoryPanel } from "../DeviceHero";
import { Diagnostics, LogitechDetails } from "../Diagnostics";
import { SignalCard } from "../cards/AdvancedCards";
import { StageColorPicker } from "../cards/DpiCard";
import { ExtraProtocolAdvancedCard, extraAdvancedAvailable } from "../cards/ExtraProtocolCards";
import { FirmwareCard } from "../cards/FirmwareCard";
import { SharedModelCard } from "../cards/SharedModelCard";
import { Choices, Jump, locked, Panel, Reading, unreported, type PanelProps } from "./controls";
import { runningSlot, slotName } from "./profile-state";

type Props = PanelProps & { openWheel?: () => void; tools?: boolean; onOpenCapture?: () => void; onShareProfile: () => void };

function Receiver({ snapshot: s, kind }: PanelProps) {
  const l = s.preferences.locale;
  const live = s.deviceStatus;
  const slx = kind === "slx";
  const choices = [
    [0, t(l, "common.off")], [1, t(l, "ov.batteryLabel")],
    [2, t(l, slx ? "adv.customColor" : "adv.solidWhite")],
    ...(slx ? [[SLX_INDICATOR_TMR_DS, "TMR-DS"] as const] : []),
  ] as const;
  const mode = unreported(s, "finalmouse-dongle-led") ? null : s.status.finalmouseDongleLedMode;
  const reported = choices.find(([n]) => n === live.finalmouseDongleLedMode);
  const available = !live.finalmouseIsSlxMouse && !!reported;
  const color = unreported(s, "finalmouse-indicator-color") ? null : s.status.finalmouseIndicatorColor;
  const hex = color ? "#" + [color.r, color.g, color.b].map(n => n.toString(16).padStart(2, "0")).join("") : null;
  return <div className="mw-field">
    <strong>{t(l, "adv.dongleLed")}</strong>
    <Choices className={slx ? "is-pairs" : ""} label={t(l, "adv.dongleLed")} value={available ? mode : null} options={choices}
      disabled={!available || locked(s) || !control.clientHasMethod("setDongleLedMode")}
      onChange={v => control.applyFinalmouseSetting("dongleLed", v)} />
    {!available ? <small>{t(l, "ws.unavailable")}</small> : <Reading
      value={readUnavailable(live, s.workspaceFeedback, "finalmouse-dongle-led") ? null : reported[1]}
      pending={s.pending.keys.includes("finalmouse-dongle-led")} />}
    {available && slx && mode === 2 && <div className="mw-row">
      <strong>{t(l, "adv.customColor")}</strong>
      {hex ? <StageColorPicker color={hex} label={t(l, "adv.customColor")}
        disabled={locked(s) || !control.clientHasMethod("setIndicatorColor")} onCommit={value => {
          const num = parseInt(value.slice(1), 16);
          if (/^#[a-f0-9]{6}$/i.test(value)) control.applyFinalmouseIndicatorColor(num >> 16, (num >> 8) & 255, num & 255);
        }} /> : <small>{t(l, "diag.notReported")}</small>}
    </div>}
  </div>;
}

export function DevicePanel({ snapshot: s, kind, tools, openWheel, onOpenCapture, onShareProfile }: Props) {
  const l = s.preferences.locale;
  const live = s.deviceStatus;
  const hits = kind === "superstrike";
  const [view, setView] = useState<"details" | "receiver">("details");
  const status = { ...s, status: live };
  if (tools) return <div className="mw-details">
    <SharedModelCard snapshot={s} />
    <div className="om-overview-grid">
      <BatteryHistoryPanel snapshot={status} />
      <FirmwareCard snapshot={status} />
      {live.signalStrength != null && <SignalCard snapshot={status} />}
    </div>
    {hits && <LogitechDetails snapshot={status} />}
    {extraAdvancedAvailable(live) && !s.previewMode && <ExtraProtocolAdvancedCard snapshot={s} />}
    <aside className="testing-note" aria-label={t(l, "misc.devTesting")}>
      <strong>{t(l, "misc.devTesting")}</strong><span>{t(l, "misc.devTestingBody")}</span>
    </aside>
    <Diagnostics snapshot={status} onOpenCapture={onOpenCapture} />
  </div>;
  const percent = live.batteryPercent;
  return <Panel title={t(l, "diag.details")}>
    {!hits && <Choices tabs label={t(l, "ws.device")} value={view} onChange={setView}
      options={[["details", t(l, "test.connection")], ["receiver", t(l, "light.receiverTitle")]]} />}
    {view === "receiver" ? <Receiver snapshot={s} kind={kind} /> :
      <div className="mw-field">
        <div className="mw-row">
          <strong>{t(l, "test.connection")}</strong>
          <span>{live.connectionType ? connectionText(l, connectionLink(live)) : t(l, "diag.unknown")}</span>
        </div>
        {live.connectionDetail && <small>{displayText(l, live.connectionDetail)}</small>}
        <div className="mw-row">
          <strong>{t(l, "ov.batteryLabel")}</strong>
          <span>{percent == null ? "–" : `${percent}% · ${batteryStateText(l, live.batteryState)}`}</span>
        </div>
        {live.batteryVoltageMv != null && <small>{`${(live.batteryVoltageMv / 1000).toFixed(3)} V`}</small>}
        {kind !== "ulx" && <div className="mw-row">
          <strong>{t(l, "ws.running")}</strong><span>{slotName(s, runningSlot(s))}</span>
        </div>}
        {live.firmware?.length ? <><strong>{t(l, "test.firmware")}</strong>
          {live.firmware.map(item => <small key={item}>{item}</small>)}</> : null}
      </div>}
    {!hits && openWheel && <Jump onClick={openWheel}>{t(l, "ws.bhop")}</Jump>}
    <div className="mw-actions">
      <button type="button" className="om-btn" onClick={onShareProfile}>{t(l, "panel.shareProfile")}</button>
      {!s.previewMode && <button type="button" className="om-btn" disabled={s.settingInProgress}
        onClick={() => void control.refreshDeviceStatus()}>{t(l, "localApps.refresh")}</button>}
    </div>
  </Panel>;
}
