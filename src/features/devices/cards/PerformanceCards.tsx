import { displayText } from "../../../i18n/index";
import { useUiLocale } from "../../../shared/ui-locale";
import { useEffect, useState, type ReactNode } from "react";
import {
  BUNNY_HOP_LIMITS,
  clampBunnyHopMs,
  reportRateCapabilitiesFor,
  reportRatesFor,
} from "@openmouse/protocol/drivers/logitech/onboard-profiles";
import * as control from "../../../device/controller";
import { isNoirKsnakeStatus } from "../../../device/noir.ts";
import { pollingRateText } from "../../../shared/polling-rate";
import { isNativeAttackSharkX11, RATE_STEPS_HZ } from "../../../device/controller";
import type { ControlSnapshot, LiftOffLevel } from "../../../device/types";
import { t, tp } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { RateSlider, Segmented, SwitchButton } from "../../../shared/ui";
import { AngleDial } from "../../../shared/AngleDial";
import { deviceImage } from "../../../shared/device-images";
import { fullChargeHoursAt } from "../battery-history";

const LOD_LEVELS: readonly LiftOffLevel[] = ["Low", "Medium", "High"];

function lodLabel(locale: InterfaceLocale, level: LiftOffLevel): string {
  return level === "Low" ? t(locale, "perf.lodLow") : level === "Medium" ? t(locale, "perf.lodMedium") : t(locale, "perf.lodHigh");
}

function nearestRateAtOrBelow(options: number[], hz: number): number {
  return options.filter((rate) => rate <= hz).at(-1) ?? options[0] ?? hz;
}

export function PollingCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const staged = snapshot.pending.keys.includes("polling-rate");
  const entry = snapshot.profile.entry;
  const rates = snapshot.profileFormat
    ? reportRateCapabilitiesFor(snapshot.profileFormat.id, status.transportIds?.USB)
    : null;
  const perProfile = entry !== null && rates !== null;
  const locked = snapshot.profileFormat?.writable !== true;
  const shared = (snapshot.profileFormat?.id ?? 6) < 6;
  const nativeX11 = isNativeAttackSharkX11(status);
  // A game profile keeps a rate per connection, like the onboard profiles do.
  const splitInGame = snapshot.gameProfileDraft && !shared && status.connectionType !== undefined
    && snapshot.profile.rateOptions.wireless.length > 0 && snapshot.profile.rateOptions.wired.length > 0;
  const gameRates = (["wireless", "wired"] as const).map((link) => {
    const options = snapshot.profile.rateOptions[link];
    const set = link === "wireless" ? status.pollingRateWirelessHz : status.pollingRateWiredHz;
    return { link, options, hz: snapshot.gameProfileRates[link] ?? set ?? nearestRateAtOrBelow(options, status.pollingRateHz) };
  });

  const advertisedRates = (status.supportedPollingRates ?? RATE_STEPS_HZ)
    .filter((rate) => !(snapshot.traits.eggControls && rate < 1000))
    .sort((a, b) => a - b);

  const note = perProfile && rates
    ? shared
      ? tp(locale, "perf.sharedNote", { max: snapshot.profile.rateOptions.wired.at(-1)?.toLocaleString() ?? "—" })
      : tp(locale, "perf.splitNote", {
        wireless: reportRatesFor(rates, "wireless").at(-1)?.toLocaleString() ?? "—",
        wired: reportRatesFor(rates, "wired").at(-1)?.toLocaleString() ?? "—",
      })
    : status.ui?.pollingNote
      ?? (snapshot.traits.eggControls ? t(locale, "perf.eggNote") : t(locale, "perf.note"));

  return (
    <article id="polling-card" className={`setting-card${staged ? " is-staged" : ""}`} data-pending-key="polling-rate">
      <div className="setting-heading">
        <div>
          <div className="title-row">
            <h2>
              {t(locale, "perf.reportFrequency")}
              {snapshot.editedProfile !== null ? (
                <span className="setting-scope" id="rate-scope-badge">{displayText(locale, perProfile ? t(locale, "dpi.perProfile") : "Host")}</span>
              ) : null}
            </h2>
          </div>
        </div>
        {!perProfile && !splitInGame ? (
          <output id="polling-value" className="performance-figure">{displayText(locale, pollingRateText(status.pollingRateHz))}<span className="performance-unit">{"Hz"}</span></output>
        ) : null}
      </div>
      <small id="polling-note" className="setting-note">{displayText(locale, note)}</small>

      {perProfile && entry ? (
        <div id="profile-rate-rows">
          {(shared ? (["wired"] as const) : (["wireless", "wired"] as const)).map((link) => (
            <RateSlider
              key={link}
              locale={locale}
              id={`profile-rate-${link}`}
              options={snapshot.profile.rateOptions[link]}
              valueHz={snapshot.stagedProfileRates[link]
                ?? (link === "wired" ? entry.reportRateWired : entry.reportRateWireless)}
              label={displayText(locale, shared ? t(locale, "perf.allConnections") : link === "wired" ? t(locale, "perf.wired") : t(locale, "perf.wireless"))}
              disabled={locked || snapshot.settingInProgress}
              hoursAt={link === "wired" ? undefined : (hz) => fullChargeHoursAt(status.name, hz)}
              onChange={(hz) => control.setProfileReportRate(link, hz)}
            />
          ))}
        </div>
      ) : splitInGame ? (
        <div id="game-rate-rows">
          {gameRates.map(({ link, hz, options }) => (
            <RateSlider
              key={link}
              locale={locale}
              id={`game-rate-${link}`}
              options={options}
              valueHz={hz}
              label={t(locale, link === "wired" ? "perf.wired" : "perf.wireless")}
              disabled={snapshot.settingInProgress}
              hoursAt={link === "wired" ? undefined : (rate) => fullChargeHoursAt(status.name, rate)}
              onChange={(rate) => {
                control.applyGameProfilePollingRate(link, rate);
                // The other slider follows the mouse's live rate until it is set, so it is set here to stay put.
                for (const other of gameRates) if (other.link !== link) control.applyGameProfilePollingRate(other.link, other.hz);
              }}
            />
          ))}
        </div>
      ) : (
        <RateSlider
          id="host-rate-slider"
          locale={locale}
          options={advertisedRates}
          valueHz={status.pollingRateHz}
          disabled={(snapshot.settingsPending && !nativeX11) || status.ui?.pollingReadOnly === true}
          bubble={false}
          hoursAt={(hz) => fullChargeHoursAt(status.name, hz)}
          onChange={control.applyPollingRate}
        />
      )}
    </article>
  );
}

function AsymmetricLiftOff({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const pair = snapshot.status?.asymmetricLiftOff;
  const locale = snapshot.preferences.locale;
  const [liftOff, setLiftOff] = useState(pair?.liftOff ?? 0);
  const [landing, setLanding] = useState(pair?.landing ?? 0);
  useEffect(() => {
    if (!pair) return;
    setLiftOff(pair.liftOff);
    setLanding(pair.landing);
  }, [pair?.liftOff, pair?.landing]);
  if (!pair) return null;

  /**
   * Landing is bounded by lift-off on the device, and the vendor software caps
   * its own slider the same way. The firmware stores an inverted pair without
   * complaint, so nothing downstream would catch it — make it unexpressible.
   *
   * Clamp the value, never the range: a range input positions its thumb
   * relative to its own bounds, so narrowing `max` slid the thumb across the
   * track whenever lift-off moved even though the number had not changed.
   */
  const ceiling = Math.max(pair.landingRange.min, liftOff - 1);
  const cappedLanding = Math.min(landing, ceiling);
  const liftSpan = Math.max(1, pair.liftOffRange.max - pair.liftOffRange.min);
  const landSpan = Math.max(1, pair.landingRange.max - pair.landingRange.min);

  return (
    <div id="lod-asymmetric" className="lod-sliders">
      <label>
        {t(locale, "perf.liftOffLabel")}
        <output id="lod-lift-off-value">{liftOff}</output>
        <span className="glass-slider-rail">
          <input
            id="lod-lift-off"
            type="range"
            min={pair.liftOffRange.min}
            max={pair.liftOffRange.max}
            step={1}
            value={liftOff}
            disabled={snapshot.settingsPending}
            style={{ "--fill": `${((liftOff - pair.liftOffRange.min) / liftSpan) * 100}%` }}
            onChange={(event) => setLiftOff(Number(event.currentTarget.value))}
            onPointerUp={() => control.applyAsymmetricLiftOff(liftOff, cappedLanding)}
            onKeyUp={() => control.applyAsymmetricLiftOff(liftOff, cappedLanding)}
          />
        </span>
      </label>
      <label>
        {t(locale, "perf.landing")}
        <output id="lod-landing-value">{cappedLanding}</output>
        <span className="glass-slider-rail">
          <input
            id="lod-landing"
            type="range"
            min={pair.landingRange.min}
            max={pair.landingRange.max}
            step={1}
            value={cappedLanding}
            disabled={snapshot.settingsPending}
            style={{ "--fill": `${((cappedLanding - pair.landingRange.min) / landSpan) * 100}%` }}
            onChange={(event) => setLanding(Number(event.currentTarget.value))}
            onPointerUp={() => control.applyAsymmetricLiftOff(liftOff, cappedLanding)}
            onKeyUp={() => control.applyAsymmetricLiftOff(liftOff, cappedLanding)}
          />
        </span>
      </label>
    </div>
  );
}

export function LiftOffCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  if (!hasLiftOff(snapshot)) return null;
  const staged = snapshot.pending.keys.some((key) => key === "lift-off-distance");
  return (
    <article
      id="lift-off-card"
      className={`setting-card${staged ? " is-staged" : ""}`}
      data-pending-key="lift-off-distance"
    >
      <LiftOffDistance snapshot={snapshot} />
    </article>
  );
}

export function SensorCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status || !status.gamingSurfaceMode) return null;
  const locale = snapshot.preferences.locale;

  const staged = snapshot.pending.keys.some((key) => key === "gaming-surface");

  return (
    <article
      className={`setting-card${staged ? " is-staged" : ""}`}
      data-pending-key="gaming-surface"
    >
      <div id="gaming-surface-row">
        <div className="setting-heading"><div><h2>{t(locale, "perf.gamingSurface")}</h2></div></div>
        <Segmented
          className="three"
          ariaLabel={t(locale, "perf.gamingSurface")}
          options={(["On", "Off", "Auto"] as const).map((mode) => ({
            value: mode,
            label: mode === "Auto" ? t(locale, "perf.auto") : mode === "On" ? t(locale, "common.on") : t(locale, "common.off"),
          }))}
          value={status.gamingSurfaceMode}
          disabled={snapshot.settingsPending}
          onChange={control.applyGamingSurfaceMode}
        />
        <small className="setting-note">
          {t(locale, "perf.surfaceNote")}
        </small>
      </div>
    </article>
  );
}

export function hasLiftOff(snapshot: ControlSnapshot): boolean {
  const status = snapshot.status;
  if (!status || snapshot.profile.slotsAvailable) return false;
  if (isNoirKsnakeStatus(status)) return false;
  return Boolean(status.asymmetricLiftOff)
    || Boolean(status.liftOffScale)
    || status.liftOffDistance != null
    // The EGG mice report their own millimetre list and leave the shared
    // Low/Medium/High stops null for most of it (8 of the v2 list's 11 values
    // map to no shared stop at all), so the list itself is the capability.
    || (Array.isArray(status.eggLodOptions) && status.eggLodOptions.length > 0)
    || (Array.isArray(status.supportedLiftOffDistances) && status.supportedLiftOffDistances.length > 0);
}

export function LiftOffDistance({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status || !hasLiftOff(snapshot)) return null;
  const locale = snapshot.preferences.locale;
  const ui = status.ui;
  const pair = status.asymmetricLiftOff;
  const showPair = pair?.enabled === true;
  const lodNeedsSurface = ui?.lodRequiresSurface === true && status.gamingSurfaceMode === "Off";
  const supportedLods = status.supportedLiftOffDistances;
  const eggLods = snapshot.traits.eggControls ? status.eggLodOptions : undefined;

  return (
    <div id="host-lod-row">
      <div className="setting-heading">
        <div>
          <div className="title-row">
            <h2>{t(locale, "perf.liftOff")}</h2>
          </div>
          <small id="lod-note" className="setting-note">
            {displayText(locale, lodNeedsSurface ? t(locale, "perf.lodNeedSurface") : t(locale, "perf.lodNote"))}
          </small>
        </div>
      </div>
      {pair ? (
        <div id="lod-mode-row" className="lod-mode">
          <Segmented
            className="two"
            ariaLabel={t(locale, "perf.liftOffMode")}
            options={[
              { value: "single", label: t(locale, "perf.single") },
              { value: "asymmetric", label: t(locale, "perf.asymmetric") },
            ]}
            value={pair.enabled === null ? null : showPair ? "asymmetric" : "single"}
            disabled={snapshot.settingsPending}
            onChange={control.applyLiftOffMode}
          />
        </div>
      ) : null}

      {pair && showPair ? (
        <AsymmetricLiftOff snapshot={snapshot} />
      ) : status.liftOffScale ? (
        <LiftOffScale snapshot={snapshot} />
      ) : (
        <div id="lod-single">
          {eggLods && eggLods.length > 0 ? (
            <Segmented
              id="egg-lod-steps"
              className={eggLods.length <= 3 ? "three" : "lod-steps"}
              ariaLabel={t(locale, "perf.liftOff")}
              options={eggLods.map((label, index) => ({ value: index, label }))}
              value={status.eggLodIndex ?? null}
              disabled={snapshot.settingsPending || lodNeedsSurface}
              onChange={control.applyEggLodIndex}
            />
          ) : (
            <Segmented
              className="three"
              ariaLabel={t(locale, "perf.liftOff")}
              options={LOD_LEVELS.map((level) => {
                const hideLow = level === "Low" && (snapshot.traits.eggFamily || ui?.hideLodLow === true);
                const unsupported = Array.isArray(supportedLods) && !supportedLods.includes(level);
                const legacyLogitechLow = snapshot.traits.logitech
                  && !Array.isArray(supportedLods)
                  && level === "Low";
                return {
                  value: level,
                  label: lodLabel(locale, level),
                  hidden: hideLow || unsupported,
                  disabled: snapshot.settingsPending || legacyLogitechLow || lodNeedsSurface,
                };
              })}
              value={status.liftOffDistance}
              onChange={control.applyLiftOffDistance}
            />
          )}
        </div>
      )}
    </div>
  );
}


/**
 * Lift-off for a mouse that reports a continuous range instead of the three
 * shared stops. The slider works in raw device codes and labels them with the
 * millimetres the driver supplies, so no scale is hard-coded here.
 */
function LiftOffScale({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const __uiLocale = useUiLocale();
  const scale = snapshot.status?.liftOffScale;
  const [code, setCode] = useState(scale?.value ?? 0);

  useEffect(() => {
    if (scale) setCode(scale.value);
  }, [scale?.value]);

  if (!scale) return null;

  const span = Math.max(1, scale.max - scale.min);
  const millimetres = control.liftOffScaleMillimetres(scale, code);

  return (
    <div id="lod-scale" className="lod-sliders">
      <label> {displayText(__uiLocale, "Lift-off")} <output id="lod-scale-value">{displayText(__uiLocale, millimetres.toFixed(1))} mm</output>
        <span className="glass-slider-rail">
          <input
            id="lod-scale-input"
            type="range"
            min={scale.min}
            max={scale.max}
            step={1}
            value={code}
            disabled={snapshot.settingsPending}
            style={{ "--fill": `${((code - scale.min) / span) * 100}%` }}
            onChange={(event) => setCode(Number(event.currentTarget.value))}
            onPointerUp={() => control.applyLiftOffScale(code)}
            onKeyUp={() => control.applyLiftOffScale(code)}
          />
        </span>
      </label>
    </div>
  );
}

// While a flash runs the profile is briefly unreadable; keep showing the last good one.
let lastBunnyHop: ControlSnapshot | null = null;

export function BunnyHop({ snapshot: live, standalone = false }: { snapshot: ControlSnapshot; standalone?: boolean }): ReactNode {
  const host = !live.profile.entry
    && (live.status?.deviceMode === "Host" || live.gameProfileDraft)
    && control.hostBunnyHopSupported(live.status);
  if (live.profile.bunnyHopSupported && live.profile.entry) lastBunnyHop = live;
  const snapshot = !host && live.settingInProgress && !live.profile.entry && lastBunnyHop !== null && lastBunnyHop.status?.name === live.status?.name
    ? lastBunnyHop
    : live;
  const entry = snapshot.profile.entry;
  if (!host && (!snapshot.profile.bunnyHopSupported || !entry)) return null;
  const locale = snapshot.preferences.locale;

  const locked = !host && snapshot.profileFormat?.writable !== true;
  // Support is a property of the format, not of the stored value: a profile
  // that never had bunny hop written reads 0xff and decodes to null, which
  // means off, not unsupported.
  const value = host ? snapshot.status?.hostBunnyHopMs ?? 0 : snapshot.stagedBunnyHopMs ?? entry?.bunnyHoppingMs ?? 0;
  const apply = host ? control.applyHostBunnyHopMs : control.applyBunnyHopMs;
  const enabled = value !== 0;

  const row = (
    <div id="bunny-hop-row">
      <div className={standalone ? "setting-heading superstrike-tuning-heading" : "setting-heading"}>
        <div><h2>{t(locale, "perf.bunnyHop")}<span className="setting-scope">{host ? displayText(locale, "Host") : t(locale, "dpi.perProfile")}</span></h2></div>
      </div>
      <div className="bunny-hop-controls">
        <SwitchButton
          id="bunny-hop-enabled"
          value={enabled}
          label={t(locale, "perf.bunnyHop")}
          disabled={locked || snapshot.settingInProgress}
          onChange={(next) => apply(next ? BUNNY_HOP_LIMITS.minMs : 0)}
        />
        <input
          id="bunny-hop-input"
          type="number"
          min={BUNNY_HOP_LIMITS.minMs}
          max={BUNNY_HOP_LIMITS.maxMs}
          step={BUNNY_HOP_LIMITS.stepMs}
          defaultValue={enabled ? value : BUNNY_HOP_LIMITS.minMs}
          key={`bunny-${enabled ? value : BUNNY_HOP_LIMITS.minMs}`}
          disabled={locked || snapshot.settingInProgress || !enabled}
          aria-label={t(locale, "perf.bunnyTime")}
          // "change" not "input": a number field fires it on blur or Enter, so a
          // value is not staged on every keystroke. min/max/step only gate the
          // spinner, not typing, so the typed value is snapped into range here.
          onChange={(event) => apply(clampBunnyHopMs(Number(event.currentTarget.value)))}
        />
        <span>ms</span>
      </div>
      <small className="setting-note" id="bunny-hop-note">
        {displayText(locale, host
          ? t(locale, "perf.bunnyHostNote")
          : locked
          ? t(locale, "perf.bunnyReadonly")
          : tp(locale, "perf.bunnyNote", { min: BUNNY_HOP_LIMITS.minMs, max: BUNNY_HOP_LIMITS.maxMs, step: BUNNY_HOP_LIMITS.stepMs }))}
      </small>
    </div>
  );
  return standalone ? (
    <div id="bunny-hop-card">
      <article className="setting-card superstrike-tuning-card">{row}</article>
    </div>
  ) : row;
}

export function LightforceCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const staged = snapshot.pending.keys.includes("lightforce-switch-mode");
  return (
    <article
      id="lightforce-card"
      className={`setting-card${staged ? " is-staged" : ""}`}
      data-pending-key="lightforce-switch-mode"
    >
      <div className="setting-heading"><div><h2>{"LightForce"}</h2></div></div>
      <Segmented
        ariaLabel={t(locale, "perf.lightforceMode")}
        options={[
          { value: "Hybrid", label: t(locale, "perf.hybrid") },
          { value: "Optical", label: t(locale, "perf.opticalOnly") },
        ]}
        value={status.lightforceSwitchMode}
        disabled={snapshot.settingsPending}
        onChange={control.applyLightforceSwitchMode}
      />
      <small className="setting-note">
        {t(locale, "perf.lightforceNote")}
      </small>
      <BunnyHop snapshot={snapshot} />
    </article>
  );
}

const WALLHACK_CURVE_MODES = ["classic", "natural", "jump", "custom"] as const;

export function SensorScanningCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status || status.sensorScanningMode == null) return null;
  const locale = snapshot.preferences.locale;
  const staged = snapshot.pending.keys.includes("wallhack-scanning");
  return (
    <article
      id="wallhack-scanning-card"
      className={`setting-card${staged ? " is-staged" : ""}`}
      data-pending-key="wallhack-scanning"
    >
      <div className="setting-heading"><div><h2>{t(locale, "perf.scanningMode")}</h2></div></div>
      <Segmented
        ariaLabel={t(locale, "perf.scanningMode")}
        options={[
          { value: "HIGH", label: "HIGH" },
          { value: "ACCEL", label: "ACCEL" },
        ]}
        value={status.sensorScanningMode}
        disabled={snapshot.settingsPending}
        onChange={control.applySensorScanningMode}
      />
      <small className="setting-note">
        {t(locale, "perf.scanningNote")}
      </small>
    </article>
  );
}

export function DynamicSensitivityCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status || status.dynamicSensitivityEnabled == null) return null;
  const locale = snapshot.preferences.locale;
  const enabled = status.dynamicSensitivityEnabled === true;
  const mode = status.dynamicSensitivityMode ?? "classic";
  const curves = snapshot.wallhackCurves;
  const stagedCurve = snapshot.stagedCustomCurve;
  const staged = snapshot.pending.keys.some((key) => key === "wallhack-dynsens" || key === "wallhack-dynsens-mode" || key === "wallhack-curve");
  const busy = snapshot.settingsPending || snapshot.wallhackCurvesLoading;
  const isRazer = status.ui?.family === "razer";
  const maxSpeed = isRazer ? 105 : 280;
  const maxGain = isRazer ? 1.5 : 6;
  const [draft, setDraft] = useState<Array<{ speed: number; gain: number }> | null>(null);

  useEffect(() => {
    if (status.dynamicSensitivityEnabled != null
      && curves === null
      && !snapshot.wallhackCurvesLoading
      && snapshot.wallhackCurvesError === null) {
      control.loadWallhackCurves();
    }
  }, [curves, snapshot.wallhackCurvesLoading, snapshot.wallhackCurvesError, status.dynamicSensitivityEnabled]);

  useEffect(() => {
    setDraft(null);
  }, [curves === null]);

  useEffect(() => {
    if (stagedCurve) setDraft(null);
  }, [stagedCurve]);

  const customPoints = draft ?? stagedCurve ?? curves?.custom ?? null;
  const updateDraftPoint = (index: number, field: "speed" | "gain", value: number): void => {
    const base = (customPoints ?? []).map((point) => ({ ...point }));
    while (base.length < 5) base.push({ speed: 0, gain: 1 });
    base[index] = { ...base[index]!, [field]: value };
    setDraft(base);
  };

  return (
    <article
      id="wallhack-dynsens-card"
      className={`setting-card${staged ? " is-staged" : ""}`}
      data-pending-key="wallhack-dynsens wallhack-dynsens-mode"
    >
      <div className="setting-heading">
        <div><h2>{t(locale, "perf.dynSens")}</h2></div>
        <SwitchButton
          id="wallhack-dynsens-enabled"
          value={enabled}
          label={t(locale, "perf.dynSens")}
          disabled={snapshot.settingsPending}
          onChange={control.applyDynamicSensitivityEnabled}
        />
      </div>
      <Segmented
        ariaLabel={t(locale, "perf.dynSensCurve")}
        options={WALLHACK_CURVE_MODES.map((value) => ({
          value,
          label: t(locale, value === "classic" ? "perf.classic" : value === "natural" ? "perf.natural" : value === "jump" ? "perf.jump" : "perf.custom"),
        }))}
        value={mode}
        disabled={snapshot.settingsPending || !enabled}
        onChange={control.applyDynamicSensitivityMode}
      />
      <small className="setting-note">
        {t(locale, "perf.dynSensNote")}
      </small>
      {snapshot.wallhackCurvesLoading ? <p className="field-note">{t(locale, "perf.dynSensLoading")}</p> : null}
      {snapshot.wallhackCurvesError !== null ? (
        <p className="field-note">{displayText(locale, snapshot.wallhackCurvesError)}</p>
      ) : null}
      {mode === "custom" && customPoints ? (
        <div className="macro-steps">
          {customPoints.map((point, index) => (
            <div className="macro-step" key={index}>
              <span className="macro-step-index">{index + 1}</span>
              <label>
                {t(locale, "perf.dynSensSpeed")}
                <input
                  type="number"
                  min={0}
                  max={maxSpeed}
                  step={1}
                  value={point.speed}
                  disabled={busy || !enabled || (isRazer && index === 0)}
                  aria-label={displayText(locale, `${t(locale, "perf.dynSensSpeed")} ${index + 1}`)}
                  onChange={(event) => updateDraftPoint(index, "speed", Number(event.currentTarget.value))}
                />
              </label>
              <label>
                {t(locale, "perf.dynSensGain")}
                <input
                  type="number"
                  min={0.1}
                  max={maxGain}
                  step={0.01}
                  value={point.gain}
                  disabled={busy || !enabled}
                  aria-label={displayText(locale, `${t(locale, "perf.dynSensGain")} ${index + 1}`)}
                  onChange={(event) => updateDraftPoint(index, "gain", Number(event.currentTarget.value))}
                />
              </label>
            </div>
          ))}
          <div className="setting-action">
            <button
              type="button"
              disabled={busy || !enabled || draft === null}
              onClick={() => { if (draft) control.applyCustomCurve(draft); }}
            >
              {t(locale, "perf.dynSensSave")}
            </button>
          </div>
        </div>
      ) : null}
      {status.dynamicSensitivitySpeedReporting !== undefined ? (
        <div className="macro-steps">
          <div className="switch-row">
            <span>{t(locale, "perf.dynSensReporting")}</span>
            <SwitchButton
              id="wallhack-dynsens-reporting"
              value={status.dynamicSensitivitySpeedReporting === true}
              label={t(locale, "perf.dynSensReporting")}
              disabled={snapshot.settingsPending}
              onChange={control.applyDynamicSensitivitySpeedReporting}
            />
          </div>
          <small className="setting-note">{t(locale, "perf.dynSensReportingNote")}</small>
        </div>
      ) : null}
    </article>
  );
}

export function AngleTuningCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status || status.angleTuning == null || status.ui?.angleTuningOnPerformance !== true) return null;
  const locale = snapshot.preferences.locale;
  const min = status.ui?.angleTuningRange?.min ?? -20;
  const max = status.ui?.angleTuningRange?.max ?? 20;
  const label = t(locale, "adv.angleTune");
  const formatValue = (shown: number): string => `${shown > 0 ? "+" : ""}${shown}°`;
  const onCommit = (next: number): void => control.applyAngleTuning(Math.max(min, Math.min(max, next)));

  return (
    <article id="angle-tuning-card" className="setting-card">
      <div className="setting-heading compact">
        <div><h2>{label}</h2></div>
      </div>
      <AngleDial
        id="angle-tune-performance"
        label={label}
        value={status.angleTuning}
        min={min}
        max={max}
        step={1}
        formatValue={formatValue}
        imageSrc={deviceImage(null, status.name)}
        disabled={snapshot.settingInProgress}
        pendingKey="angle-tuning"
        onCommit={onCommit}
      />
    </article>
  );
}
