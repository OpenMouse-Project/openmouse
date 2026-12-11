import { useState, type ReactNode } from "react";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { displayText } from "../../../i18n/index";
import { OptionMenu, Segmented, SwitchRow } from "../../../shared/ui";

export function ExtraProtocolButtonsCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const locale = snapshot.preferences.locale;
  const status = snapshot.status;
  if (!status) return null;
  const busy = snapshot.settingInProgress;
  const has = control.hasClientMethod;
  const cards: ReactNode[] = [];

  // ── Zaunkoenig primary button ──
  if (typeof status.primaryButton === "string" && has("setPrimaryButton")) {
    cards.push(
      <article key="zaun-primary" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{displayText(locale, "Primary button")}</h2></div>
          <Segmented
            id="zaun-primary-button"
            className="two"
            ariaLabel={displayText(locale, "Primary button")}
            options={[{ value: "Left", label: "Left" }, { value: "Right", label: "Right" }]}
            value={status.primaryButton}
            disabled={busy}
            onChange={(val) => control.applyClientSetting("zaun-primary", `Primary button → ${val}`, "setPrimaryButton", [val], (s) => {
              s.primaryButton = val as "Left" | "Right";
            })}
          />
        </div>
      </article>,
    );
  }

  // ── Logitech Lightforce switch mode ──
  const lfMode = (status as unknown as Record<string, unknown>).lightforceSwitchMode;
  if (typeof lfMode === "string" && has("setLightforceSwitchMode")) {
    cards.push(
      <article key="logi-lightforce-mode" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{displayText(locale, "LIGHTFORCE switch mode")}</h2></div>
          <Segmented
            id="logi-lightforce-switch"
            className="two"
            ariaLabel={displayText(locale, "LIGHTFORCE switch mode")}
            options={[{ value: "optical", label: "Optical" }, { value: "hybrid", label: "Hybrid" }]}
            value={lfMode}
            disabled={busy}
            onChange={(val) => control.applyClientSetting("logi-lf-mode", `LIGHTFORCE → ${val}`, "setLightforceSwitchMode", [val], (s) => {
              (s as unknown as Record<string, unknown>).lightforceSwitchMode = val;
            })}
          />
        </div>
      </article>,
    );
  }

  // ── Hitscan SPDT & Tournament Scroll ──
  if (status.hitscanSpdt != null || status.hitscanTournamentScroll != null) {
    cards.push(
      <article key="hitscan-click" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{displayText(locale, "Hitscan - Switches & Scroll")}</h2></div>
        </div>
        {status.hitscanSpdt && has("setHitscanSpdt") ? (
          <>
            <SwitchRow
              id="hitscan-spdt-left"
              label={displayText(locale, "Left SPDT speed mode")}
              value={Boolean(status.hitscanSpdt.left)}
              disabled={busy}
              onChange={(checked) => {
                const next = { left: checked, right: Boolean(status.hitscanSpdt?.right) };
                control.applyClientSetting("hitscan-spdt-left", "Hitscan left SPDT", "setHitscanSpdt", [next], (s) => {
                  s.hitscanSpdt = next;
                });
              }}
            />
            <SwitchRow
              id="hitscan-spdt-right"
              label={displayText(locale, "Right SPDT speed mode")}
              value={Boolean(status.hitscanSpdt.right)}
              disabled={busy}
              onChange={(checked) => {
                const next = { left: Boolean(status.hitscanSpdt?.left), right: checked };
                control.applyClientSetting("hitscan-spdt-right", "Hitscan right SPDT", "setHitscanSpdt", [next], (s) => {
                  s.hitscanSpdt = next;
                });
              }}
            />
          </>
        ) : null}
        {typeof status.hitscanTournamentScroll === "boolean" && has("setHitscanTournamentScroll") ? (
          <SwitchRow
            id="hitscan-tournament-scroll"
            label={displayText(locale, "Tournament scroll")}
            value={status.hitscanTournamentScroll}
            disabled={busy}
            onChange={(checked) => control.applyClientSetting("hitscan-scroll", "Tournament scroll", "setHitscanTournamentScroll", [checked], (s) => {
              s.hitscanTournamentScroll = checked;
            })}
          />
        ) : null}
      </article>,
    );
  }

  // ── Lamzu Luna Fury bottom button & button polling rate ──
  const lf = status.lunafury;
  if (lf && ((lf.bottomButtonMode != null && has("setLunaFuryBottomButtonMode")) || (lf.buttonPollingRateHz != null && has("setLunaFuryButtonPollingRate")))) {
    cards.push(
      <article key="lunafury-extra-btn" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{displayText(locale, "LunaFury - Button Options")}</h2></div>
        </div>
        {lf.bottomButtonMode != null && has("setLunaFuryBottomButtonMode") ? (
          <div className="button-remap-row">
            <span>{displayText(locale, "Bottom button mode")}</span>
            <OptionMenu
              id="lf-bottom-btn"
              ariaLabel={displayText(locale, "Bottom button mode")}
              options={[{ value: "1", label: "Mode 1" }, { value: "2", label: "Mode 2" }]}
              value={String(lf.bottomButtonMode)}
              disabled={busy}
              onChange={(val) => control.applyClientSetting("lf-bottom", "Bottom button mode", "setLunaFuryBottomButtonMode", [Number(val)], (s) => {
                if (s.lunafury) s.lunafury.bottomButtonMode = Number(val) as typeof s.lunafury.bottomButtonMode;
              })}
            />
          </div>
        ) : null}
        {lf.buttonPollingRateHz != null && has("setLunaFuryButtonPollingRate") ? (
          <div className="button-remap-row">
            <span>{displayText(locale, "Button polling rate")}</span>
            <OptionMenu
              id="lf-btn-rate"
              ariaLabel={displayText(locale, "Button polling rate")}
              options={(lf.supportedButtonPollingRates ?? [lf.buttonPollingRateHz]).map((hz) => ({ value: String(hz), label: `${hz} Hz` }))}
              value={String(lf.buttonPollingRateHz)}
              disabled={busy}
              onChange={(val) => control.applyClientSetting("lf-btn-rate", "Button polling rate", "setLunaFuryButtonPollingRate", [Number(val)], (s) => {
                if (s.lunafury) s.lunafury.buttonPollingRateHz = Number(val) as typeof s.lunafury.buttonPollingRateHz;
              })}
            />
          </div>
        ) : null}
      </article>,
    );
  }

  return cards.length > 0 ? <>{cards}</> : null;
}

export function ExtraProtocolPerformanceCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const locale = snapshot.preferences.locale;
  const status = snapshot.status;
  if (!status) return null;
  const busy = snapshot.settingInProgress;
  const has = control.hasClientMethod;
  const cards: ReactNode[] = [];

  // ── Zaunkoenig USB speed ──
  if (typeof status.usbSpeed === "string" && has("setUsbSpeed")) {
    cards.push(
      <article key="zaun-usb" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{displayText(locale, "USB speed")}</h2></div>
          <Segmented
            id="zaun-usb-speed"
            className="two"
            ariaLabel={displayText(locale, "USB speed")}
            options={[{ value: "Full", label: "Full (1000 Hz)" }, { value: "High", label: "High" }]}
            value={status.usbSpeed}
            disabled={busy}
            onChange={(val) => control.applyClientSetting("zaun-usb", `USB speed → ${val}`, "setUsbSpeed", [val], (s) => {
              s.usbSpeed = val as "Full" | "High";
            })}
          />
        </div>
      </article>,
    );
  }

  // ── Hitscan Competitive Mode ──
  if (typeof status.hitscanCompetitiveMode === "boolean" && has("setHitscanCompetitiveMode")) {
    cards.push(
      <article key="hitscan-comp" className="setting-card">
        <SwitchRow
          id="hitscan-comp-mode"
          label={displayText(locale, "Competitive mode")}
          value={status.hitscanCompetitiveMode}
          disabled={busy}
          onChange={(checked) => control.applyClientSetting("hitscan-comp", "Competitive mode", "setHitscanCompetitiveMode", [checked], (s) => {
            s.hitscanCompetitiveMode = checked;
          })}
        />
      </article>,
    );
  }

  // ── Logitech Gaming Surface Mode ──
  const gsMode = (status as unknown as Record<string, unknown>).gamingSurfaceMode;
  if (typeof gsMode === "string" && has("setGamingSurfaceMode")) {
    cards.push(
      <article key="logi-surface" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{displayText(locale, "Gaming surface mode")}</h2></div>
          <Segmented
            id="logi-gaming-surface"
            className="three"
            ariaLabel={displayText(locale, "Gaming surface mode")}
            options={[{ value: "auto", label: "Auto" }, { value: "on", label: "On" }, { value: "off", label: "Off" }]}
            value={gsMode}
            disabled={busy}
            onChange={(val) => control.applyClientSetting("logi-surface", `Gaming surface → ${val}`, "setGamingSurfaceMode", [val], (s) => {
              (s as unknown as Record<string, unknown>).gamingSurfaceMode = val;
            })}
          />
        </div>
      </article>,
    );
  }

  // ── Pulsar eS Angle Tune ──
  if (typeof status.angleTuning === "number" && has("setAngleTune")) {
    cards.push(
      <article key="pulsar-es-angle" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{displayText(locale, "Pulsar eS - Angle Tune")}</h2></div>
          <OptionMenu
            id="pulsar-es-angle-opt"
            ariaLabel={displayText(locale, "Angle tune")}
            options={Array.from({ length: 61 }, (_, i) => i - 30).map((d) => ({ value: String(d), label: `${d}°` }))}
            value={String(status.angleTuning)}
            disabled={busy}
            onChange={(val) => control.applyClientSetting("pulsar-es-angle", `Angle tune → ${val}°`, "setAngleTune", [Number(val)], (s) => {
              s.angleTuning = Number(val);
            })}
          />
        </div>
      </article>,
    );
  }

  // ── Wallhack Game Mode ──
  if (has("setGameMode")) {
    const cur = Boolean((status as unknown as Record<string, unknown>).gameMode ?? false);
    cards.push(
      <article key="wallhack-gamemode" className="setting-card">
        <SwitchRow
          id="wallhack-game-mode"
          label={displayText(locale, "Game mode")}
          value={cur}
          disabled={busy}
          onChange={(checked) => control.applyClientSetting("wall-gamemode", "Game mode", "setGameMode", [checked], (s) => {
            (s as unknown as Record<string, unknown>).gameMode = checked;
          })}
        />
      </article>,
    );
  }

  return cards.length > 0 ? <>{cards}</> : null;
}

export function ExtraProtocolAdvancedCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const locale = snapshot.preferences.locale;
  const status = snapshot.status;
  const [written, setWritten] = useState<Record<string, unknown>>({});
  if (!status) return null;
  const busy = snapshot.settingInProgress;
  const has = control.hasClientMethod;
  const cards: ReactNode[] = [];

  // ── Deep Sleep Timeout (Attack Shark / VortexSeries) ──
  if (typeof status.deepSleepMinutes === "number" && has("setDeepSleepTimeout")) {
    const mins = [0, 1, 2, 3, 5, 10, 15, 20, 30];
    const opts = mins.includes(status.deepSleepMinutes) ? mins : [status.deepSleepMinutes, ...mins];
    cards.push(
      <article key="deep-sleep" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{displayText(locale, "Deep sleep timeout")}</h2></div>
          <OptionMenu
            id="deep-sleep-opt"
            ariaLabel={displayText(locale, "Deep sleep timeout")}
            options={opts.map((m) => ({ value: String(m), label: m === 0 ? "Off" : `${m} min` }))}
            value={String(status.deepSleepMinutes)}
            disabled={busy}
            onChange={(val) => control.applyClientSetting("deep-sleep", `Deep sleep → ${val} min`, "setDeepSleepTimeout", [Number(val)], (s) => {
              s.deepSleepMinutes = Number(val);
            })}
          />
        </div>
      </article>,
    );
  }

  // ── Pulsar eS & Pulsar Pro Extras ──
  if (has("setMouseLed") || has("triggerDonglePairing") || has("resetFactoryDefault") || (has("setRemoteLedMode") && (status.remoteLedMode1 != null || status.remoteLedMode2 != null))) {
    cards.push(
      <article key="pulsar-extras" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{displayText(locale, "Pulsar - Hardware")}</h2></div>
        </div>
        {has("setMouseLed") ? (
          <SwitchRow
            id="pulsar-es-led"
            label={displayText(locale, "Mouse LED")}
            value={Boolean(written.pulsarMouseLed ?? true)}
            disabled={busy}
            onChange={(checked) => {
              setWritten((w) => ({ ...w, pulsarMouseLed: checked }));
              control.applyClientSetting("pulsar-es-led", "Mouse LED", "setMouseLed", [checked, 10]);
            }}
          />
        ) : null}
        {has("setRemoteLedMode") && typeof status.remoteLedMode1 === "number" ? (
          <div className="button-remap-row">
            <span>{displayText(locale, "Remote LED 1")}</span>
            <OptionMenu
              id="pulsar-remote-led-1"
              ariaLabel={displayText(locale, "Remote LED 1")}
              options={[0, 1, 2, 3, 4].map((v) => ({ value: String(v), label: v === 0 ? "Off" : `Mode ${v}` }))}
              value={String(status.remoteLedMode1)}
              disabled={busy}
              onChange={(val) => control.applyClientSetting("pulsar-rled-1", "Remote LED 1", "setRemoteLedMode", [0, Number(val)], (s) => {
                s.remoteLedMode1 = Number(val);
              })}
            />
          </div>
        ) : null}
        {has("setRemoteLedMode") && typeof status.remoteLedMode2 === "number" ? (
          <div className="button-remap-row">
            <span>{displayText(locale, "Remote LED 2")}</span>
            <OptionMenu
              id="pulsar-remote-led-2"
              ariaLabel={displayText(locale, "Remote LED 2")}
              options={[0, 1, 2, 3, 4].map((v) => ({ value: String(v), label: v === 0 ? "Off" : `Mode ${v}` }))}
              value={String(status.remoteLedMode2)}
              disabled={busy}
              onChange={(val) => control.applyClientSetting("pulsar-rled-2", "Remote LED 2", "setRemoteLedMode", [1, Number(val)], (s) => {
                s.remoteLedMode2 = Number(val);
              })}
            />
          </div>
        ) : null}
        {has("triggerDonglePairing") ? (
          <div className="button-remap-row">
            <span>{displayText(locale, "Dongle pairing")}</span>
            <button type="button" className="secondary-btn" disabled={busy} onClick={() => control.applyClientSetting("pulsar-pair", "Pair dongle", "triggerDonglePairing", [])}>
              {displayText(locale, "Start pairing")}
            </button>
          </div>
        ) : null}
        {has("resetFactoryDefault") ? (
          <div className="button-remap-row">
            <span>{displayText(locale, "Factory reset")}</span>
            <button type="button" className="secondary-btn" disabled={busy} onClick={() => control.applyClientSetting("pulsar-reset", "Factory reset", "resetFactoryDefault", [])}>
              {displayText(locale, "Reset mouse")}
            </button>
          </div>
        ) : null}
      </article>,
    );
  }

  // ── Bloody Backlight ──
  if (has("setBacklight")) {
    const cur = String(written.bloodyBacklight ?? "");
    cards.push(
      <article key="bloody-backlight" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{displayText(locale, "Bloody - Backlight")}</h2></div>
          <OptionMenu
            id="bloody-backlight-opt"
            ariaLabel={displayText(locale, "Backlight brightness")}
            options={[
              ...(cur === "" ? [{ value: "", label: displayText(locale, "Choose"), disabled: true }] : []),
              { value: "0", label: "Off" },
              { value: "1", label: "Low" },
              { value: "2", label: "Medium" },
              { value: "3", label: "High" },
            ]}
            value={cur}
            disabled={busy}
            onChange={(val) => {
              setWritten((w) => ({ ...w, bloodyBacklight: val }));
              control.applyClientSetting("bloody-bl", `Backlight → ${val}`, "setBacklight", [Number(val)]);
            }}
          />
        </div>
      </article>,
    );
  }

  // ── ASUS ROG Omni & Lighting Sync ──
  if (status.brand === "Asus" && (has("setOmniPairingMode") || has("setLightingSync"))) {
    cards.push(
      <article key="asus-advanced" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{displayText(locale, "ASUS ROG")}</h2></div>
        </div>
        {has("setLightingSync") ? (
          <SwitchRow
            id="asus-lighting-sync"
            label={displayText(locale, "Lighting sync")}
            value={Boolean(written.asusSync ?? false)}
            disabled={busy}
            onChange={(checked) => {
              setWritten((w) => ({ ...w, asusSync: checked }));
              control.applyClientSetting("asus-sync", "Lighting sync", "setLightingSync", [checked]);
            }}
          />
        ) : null}
        {has("setOmniPairingMode") ? (
          <div className="button-remap-row">
            <span>{displayText(locale, "Omni Receiver pairing")}</span>
            <button type="button" className="secondary-btn" disabled={busy} onClick={() => control.applyClientSetting("asus-omni-pair", "Omni pairing", "setOmniPairingMode", [true])}>
              {displayText(locale, "Start pairing")}
            </button>
          </div>
        ) : null}
      </article>,
    );
  }

  // ── WLmouse / Wallhack / Ajazz / EGG OT actions ──
  const actions: Array<{ key: string; label: string; button: string; method: string; args: readonly unknown[] }> = [];
  if (has("resetProfile")) actions.push({ key: "wl-reset-prof", label: "Reset current profile", button: "Reset profile", method: "resetProfile", args: [] });
  if (has("clearPairing")) actions.push({ key: "wall-clear-pair", label: "Clear receiver pairing", button: "Clear pairing", method: "clearPairing", args: [] });
  if (has("resetButtonMap")) actions.push({ key: "ajazz-reset-map", label: "Reset button map", button: "Reset buttons", method: "resetButtonMap", args: [] });
  if (has("resetFirmware")) actions.push({ key: "eggot-reset-fw", label: "Reset firmware", button: "Reset", method: "resetFirmware", args: [] });
  if (actions.length > 0) {
    cards.push(
      <article key="extra-actions" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{displayText(locale, "Maintenance & Reset")}</h2></div>
        </div>
        {actions.map((a) => (
          <div key={a.key} className="button-remap-row">
            <span>{displayText(locale, a.label)}</span>
            <button type="button" className="secondary-btn" disabled={busy} onClick={() => control.applyClientSetting(a.key, a.label, a.method, a.args)}>
              {displayText(locale, a.button)}
            </button>
          </div>
        ))}
      </article>,
    );
  }

  // ── Read-only Device Info ──
  const infos: Array<[string, string]> = [];
  if (typeof status.spareBattery === "number") infos.push(["Spare battery", `${status.spareBattery}%`]);
  if (typeof status.pollingRateWirelessHz === "number") infos.push(["Wireless polling rate", `${status.pollingRateWirelessHz} Hz`]);
  if (typeof status.pollingRateWiredHz === "number") infos.push(["Wired polling rate", `${status.pollingRateWiredHz} Hz`]);
  if (typeof status.wheelRatchetEngaged === "boolean") infos.push(["Wheel mode", status.wheelRatchetEngaged ? "Ratchet" : "Free-spin"]);
  if (status.fullChargeEffect != null) infos.push(["Full charge LED effect", String(status.fullChargeEffect)]);
  if (infos.length > 0) {
    cards.push(
      <article key="extra-info" className="setting-card">
        <div className="setting-heading compact">
          <div><h2>{displayText(locale, "Device info")}</h2></div>
        </div>
        <div className="button-remap-list">
          {infos.map(([label, val]) => (
            <div key={label} className="button-remap-row">
              <span>{displayText(locale, label)}</span>
              <output>{val}</output>
            </div>
          ))}
        </div>
      </article>,
    );
  }

  return cards.length > 0 ? <>{cards}</> : null;
}
