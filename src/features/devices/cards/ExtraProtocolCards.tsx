import type { ReactNode } from "react";
import * as control from "../../../device/controller";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import type { ControlSnapshot } from "../../../device/types";
import { displayText, t, tp } from "../../../i18n/index";
import { OptionMenu, Segmented, SwitchRow } from "../../../shared/ui";

export function ExtraProtocolButtonsCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const locale = snapshot.preferences.locale;
  const status = snapshot.status;
  if (!status) return null;
  const busy = snapshot.settingInProgress;
  const spdt = status.hitscanSpdt;
  const scroll = status.hitscanTournamentScroll;
  return <>
    {status.primaryButton != null ? (
      <article key="primary-button" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{t(locale, "extra.primaryButton")}</h2></div>
          <Segmented
            id="primary-button"
            className="two"
            ariaLabel={t(locale, "extra.primaryButton")}
            options={[{ value: "Left", label: t(locale, "map.buttonLeft") }, { value: "Right", label: t(locale, "map.buttonRight") }]}
            value={status.primaryButton}
            disabled={busy}
            onChange={control.applyPrimaryButton}
          />
        </div>
      </article>
    ) : null}
    {spdt != null || scroll != null ? (
      <article key="hitscan-switches" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{t(locale, "extra.switches")}</h2></div>
        </div>
        {spdt != null ? <>
          <SwitchRow id="spdt-left" label={t(locale, "extra.spdtLeft")} value={spdt.left} disabled={busy}
            onChange={(left) => control.applyHitscanSpdt(left, spdt.right)} />
          <SwitchRow id="spdt-right" label={t(locale, "extra.spdtRight")} value={spdt.right} disabled={busy}
            onChange={(right) => control.applyHitscanSpdt(spdt.left, right)} />
        </> : null}
        {scroll != null ? (
          <SwitchRow id="tournament-scroll" label={t(locale, "extra.tournamentScroll")} value={scroll} disabled={busy}
            onChange={control.applyHitscanTournamentScroll} />
        ) : null}
      </article>
    ) : null}
  </>;
}

export function ExtraProtocolPerformanceCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const locale = snapshot.preferences.locale;
  const usbSpeed = snapshot.status?.usbSpeed;
  if (usbSpeed == null) return null;
  return <article className="setting-card">
    <div className="setting-heading compact">
      <div><h2>{t(locale, "extra.usbSpeed")}</h2></div>
      <Segmented
        id="usb-speed"
        className="two"
        ariaLabel={t(locale, "extra.usbSpeed")}
        options={[{ value: "Full", label: t(locale, "extra.usbFull") }, { value: "High", label: t(locale, "extra.usbHigh") }]}
        value={usbSpeed}
        disabled={snapshot.settingInProgress}
        onChange={control.applyUsbSpeed}
      />
    </div>
  </article>;
}

export function extraButtonsAvailable(status: MouseStatus): boolean {
  return status.primaryButton != null || status.hitscanSpdt != null || status.hitscanTournamentScroll != null;
}

export function extraAdvancedAvailable(status: MouseStatus): boolean {
  return status.remoteLedMode1 != null || status.remoteLedMode2 != null || control.supportsBacklightLevel()
    || control.supportsOmniPairing() || control.maintenanceActions().length > 0;
}

export function ExtraProtocolAdvancedCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const locale = snapshot.preferences.locale;
  const status = snapshot.status;
  if (!status) return null;
  const busy = snapshot.settingInProgress;
  const remoteLeds = ([0, 1] as const).flatMap((channel) => {
    const mode = channel === 0 ? status.remoteLedMode1 : status.remoteLedMode2;
    return mode == null ? [] : [{ channel, mode }];
  });
  const ledModes = [0, 1, 2, 3, 4].map((mode) => ({ value: mode, label: mode === 0 ? t(locale, "common.off") : tp(locale, "extra.mode", { n: mode }) }));
  const actions = control.maintenanceActions();
  return <>
    {remoteLeds.length > 0 ? (
      <article key="remote-leds" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{t(locale, "extra.remoteLeds")}</h2></div>
        </div>
        {remoteLeds.map(({ channel, mode }) => (
          <div key={channel} className="button-remap-row">
            <span>{tp(locale, "extra.remoteLed", { n: channel + 1 })}</span>
            <OptionMenu
              id={`remote-led-${channel}`}
              ariaLabel={tp(locale, "extra.remoteLed", { n: channel + 1 })}
              options={ledModes}
              value={mode}
              disabled={busy}
              onChange={(next) => control.applyRemoteLedMode(channel, next)}
            />
          </div>
        ))}
      </article>
    ) : null}
    {control.supportsBacklightLevel() ? (
      <article key="backlight-level" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{t(locale, "extra.backlight")}</h2></div>
          <Segmented
            id="backlight-level"
            ariaLabel={t(locale, "extra.backlight")}
            options={[
              { value: 0, label: t(locale, "common.off") },
              { value: 1, label: t(locale, "perf.lodLow") },
              { value: 2, label: t(locale, "perf.lodMedium") },
              { value: 3, label: t(locale, "perf.lodHigh") },
            ]}
            value={null}
            disabled={busy}
            onChange={control.applyBacklightLevel}
          />
        </div>
        <small className="setting-note">{t(locale, "extra.backlightHint")}</small>
      </article>
    ) : null}
    {control.supportsOmniPairing() ? (
      <article key="omni-pairing" className="setting-card">
        <div className="setting-heading"><div><h2>{t(locale, "extra.omniPairing")}</h2></div></div>
        <p className="setting-note">{t(locale, "extra.omniPairingHint")}</p>
        <button type="button" className="om-btn" disabled={busy} onClick={control.startOmniPairing}>{t(locale, "extra.startPairing")}</button>
      </article>
    ) : null}
    {actions.length > 0 ? (
      <article key="maintenance" className="setting-card">
        <div className="setting-heading compact"><div><h2>{t(locale, "extra.maintenance")}</h2></div></div>
        {actions.includes("resetProfile") ? (
          <p className="setting-note">{displayText(locale, status.ui?.family === "attackshark"
            ? "Restores default DPI stages, polling rate (500 Hz), sensor options, sleep timers, debounce, and button mappings."
            : "Restores the active profile to its default settings.")}</p>
        ) : null}
        <div className="field-label spaced">
          {actions.map((action) => (
            <button key={action} type="button" className={`om-btn${action === "resetProfile" ? "" : " is-danger"}`} disabled={busy} onClick={() => control.stageMaintenanceAction(action)}>
              {t(locale, `extra.${action}`)}
            </button>
          ))}
        </div>
      </article>
    ) : null}
  </>;
}
