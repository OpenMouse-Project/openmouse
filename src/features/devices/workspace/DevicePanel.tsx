import * as control from "../../../device/controller";
import { batteryStateText, connectionLink, connectionText, displayText, t } from "../../../i18n/index";
import { BatteryHistoryPanel } from "../DeviceHero";
import { Diagnostics } from "../Diagnostics";
import { SignalCard } from "../cards/AdvancedCards";
import { ExtraProtocolAdvancedCard, extraAdvancedAvailable } from "../cards/ExtraProtocolCards";
import { FirmwareCard } from "../cards/FirmwareCard";
import { Panel, type PanelProps } from "./controls";

type Props = PanelProps & { tools?: boolean; onOpenCapture?: () => void; onShareProfile: () => void };

export function DevicePanel({ snapshot: s, tools, onOpenCapture, onShareProfile }: Props) {
  const l = s.preferences.locale;
  const live = s.deviceStatus;
  const status = { ...s, status: live };
  if (tools) return <div className="mw-details">
    <div className="om-overview-grid">
      <BatteryHistoryPanel snapshot={status} />
      <FirmwareCard snapshot={status} />
      {live.signalStrength != null && <SignalCard snapshot={status} />}
    </div>
    {extraAdvancedAvailable(live) && !s.previewMode && <ExtraProtocolAdvancedCard snapshot={s} />}
    <aside className="testing-note" aria-label={t(l, "misc.devTesting")}>
      <strong>{t(l, "misc.devTesting")}</strong><span>{t(l, "misc.devTestingBody")}</span>
    </aside>
    <Diagnostics snapshot={status} onOpenCapture={onOpenCapture} />
  </div>;
  const percent = live.batteryPercent;
  return <Panel title={t(l, "diag.details")}>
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
        {live.firmware?.length ? <><strong>{t(l, "test.firmware")}</strong>
          {live.firmware.map(item => <small key={item}>{item}</small>)}</> : null}
      </div>
    <div className="mw-actions">
      <button type="button" className="om-btn" onClick={onShareProfile}>{t(l, "panel.shareProfile")}</button>
      {!s.previewMode && <button type="button" className="om-btn" disabled={s.settingInProgress}
        onClick={() => void control.refreshDeviceStatus()}>{t(l, "localApps.refresh")}</button>}
    </div>
  </Panel>;
}
