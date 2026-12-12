import { t, tp } from "../../../i18n/index";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Activity,
  ArrowUpFromLine,
  Battery,
  Crosshair,
  Info,
  Lightbulb,
  Monitor,
  Mouse,
  RotateCw,
  Ruler,
  ScanEye,
} from "lucide-react";
import {
  calibrationRecordKey,
  deleteCalibrationRecord,
  readCalibrationRecord,
  readLightingSyncRecord,
  writeCalibrationRecord,
  type CalibrationRecord,
} from "../../../device/write-only-records";
import { ResetButton, ResetConfirm } from "./PageReset";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { deviceImage } from "../../../shared/device-images";
import { OptionMenu, SwitchButton } from "../../../shared/ui";
import { sleepLabel } from "../../../device/options";
import { LiftOffDistance } from "./PerformanceCards";
import { CUSTOM_COLOR_SLOTS, STANDARD_COLORS } from "../../../shared/ColorPicker";
import type { ProfileLightingDefaults } from "./LightingCard";
import {
  HARPE_ACE_MINI_ACTIVE_DPI_STAGE,
  HARPE_ACE_MINI_DPI_STAGES,
  HARPE_ACE_MINI_FIRMWARE,
  HARPE_ACE_MINI_LIGHTING_DEFAULTS,
  HARPE_ACE_MINI_LOW_BATTERY,
  HARPE_ACE_MINI_POLLING_HZ,
  HARPE_ACE_MINI_SLEEP_MINUTES,
  isHarpeAceMini,
} from "../../../device/asus-model";
import type { FirmwareManifestEntry } from "../../../device/firmware-updates";

/**
 * What Gear Link's onboard profile actually carries: the settings that live in
 * each profile, and the ones that stay device-wide. ASUS only — the shared
 * onboard-profile card stays brand-agnostic and mounts this through `children`.
 */
function ProfileScopeLegend({ locale }: { locale: ControlSnapshot["preferences"]["locale"] }): ReactNode {
  return (
    <div className="onboard-profile-scope">
      <div className="onboard-profile-scope-group">
        <div className="onboard-profile-scope-head">
          <span className="setting-scope">{t(locale, "prof.scopeProfile")}</span>
          <span className="onboard-profile-scope-hint">{t(locale, "prof.scopeProfileHint")}</span>
        </div>
        <ul>
          <li><Crosshair aria-hidden="true" /><span>{t(locale, "ov.stages")}</span></li>
          <li><Activity aria-hidden="true" /><span>{t(locale, "ov.pollingRate")}</span></li>
          <li><Mouse aria-hidden="true" /><span>{t(locale, "asus.buttons")}</span></li>
          <li><Lightbulb aria-hidden="true" /><span>{t(locale, "light.power")}</span></li>
          <li><Battery aria-hidden="true" /><span>{t(locale, "pending.powerSettings")}</span></li>
          <li><RotateCw aria-hidden="true" /><span>{t(locale, "adv.angleTune")}</span></li>
          <li><Ruler aria-hidden="true" /><span>{t(locale, "adv.angleSnapping")}</span></li>
          <li><ArrowUpFromLine aria-hidden="true" /><span>{t(locale, "perf.liftOff")}</span></li>
        </ul>
      </div>
      <div className="onboard-profile-scope-group">
        <div className="onboard-profile-scope-head">
          <span className="setting-scope">{t(locale, "prof.scopeDevice")}</span>
          <span className="onboard-profile-scope-hint">{t(locale, "prof.scopeDeviceHint")}</span>
        </div>
        <ul>
          <li><ScanEye aria-hidden="true" /><span>{t(locale, "calib.title")}</span></li>
          <li><Monitor aria-hidden="true" /><span>{t(locale, "prof.auraSyncTakeover")}</span></li>
        </ul>
      </div>
    </div>
  );
}

/**
 * Gear Link's cross-profile actions, offered for every ASUS-family device that
 * reports button metadata, not just the Harpe Ace Mini. Copying
 * writes the active profile's readable settings into another profile and then
 * returns to the source; button assignments and the last lighting effects come
 * from this browser's write-only records.
 */
export function ProfileOperationsSection({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const [target, setTarget] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<"copy" | "current" | "all" | null>(null);
  const [busy, setBusy] = useState(false);
  const status = snapshot.status;
  if (!status) return null;
  const active = status.activeProfile;
  const count = status.profileCount ?? 0;
  if (active == null || count < 2) return null;

  const locale = snapshot.preferences.locale;
  const targets = Array.from({ length: count }, (_, index) => index + 1).filter((value) => value !== active);
  const selectedTarget = target != null && targets.includes(target) ? target : targets[0] ?? null;
  const blocked = busy || snapshot.settingInProgress || snapshot.pending.count > 0;
  // Same source as `asus-profile-ops`, which skips the lighting writes while
  // Aura Sync owns them: say so where the actions are offered.
  const recordDeviceKey = snapshot.activeDeviceRecordKey ?? snapshot.activeDeviceKey ?? "";
  const syncEnabled = recordDeviceKey ? readLightingSyncRecord(recordDeviceKey) ?? false : false;

  async function run(action: "copy" | "current" | "all"): Promise<void> {
    setBusy(true);
    try {
      if (action === "copy" && selectedTarget != null) await control.copyAsusProfileTo(selectedTarget);
      else if (action === "current") await control.resetAsusProfileDefaults();
      else if (action === "all") await control.factoryResetAsusProfiles();
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  return (
    <section className="profile-ops" aria-labelledby="profile-ops-title">
      <div className="profile-ops-head">
        <h3 id="profile-ops-title">{t(locale, "prof.ops.title")}</h3>
        <p className="profile-ops-note">{t(locale, "prof.ops.note")}</p>
      </div>
      {syncEnabled ? (
        <p className="field-note">{t(locale, "prof.ops.syncSkipped")}</p>
      ) : null}
      {busy ? (
        <p className="profile-ops-warning" role="status">
          {t(locale, "prof.ops.working")}
        </p>
      ) : snapshot.pending.count > 0 ? (
        <p className="profile-ops-warning" role="status">
          {t(locale, "prof.ops.pendingBlock")}
        </p>
      ) : null}

      <div className="profile-op">
        <span className="profile-op-label">{tp(locale, "prof.ops.copyFrom", { from: active })}</span>
        <div className="profile-op-actions">
          <OptionMenu
            id="profile-copy-target"
            ariaLabel={tp(locale, "prof.ops.copyFrom", { from: active })}
            options={targets.map((value) => ({
              value,
              label: tp(locale, "adv.profileOpt", { n: value }),
            }))}
            value={selectedTarget}
            disabled={blocked}
            onChange={(next) => setTarget(next)}
          />
          <button
            type="button"
            className="om-btn"
            disabled={blocked || selectedTarget == null}
            onClick={() => setConfirm("copy")}
          >
            {t(locale, "prof.ops.copy")}
          </button>
        </div>
      </div>
      {confirm === "copy" && selectedTarget != null ? (
        <ResetConfirm
          locale={locale}
          id="profile-copy-confirm"
          label={t(locale, "prof.ops.copy")}
          text={tp(locale, "prof.ops.copyConfirm", { from: active, to: selectedTarget })}
          disabled={blocked}
          onConfirm={() => void run("copy")}
          onCancel={() => setConfirm(null)}
        />
      ) : null}

      <div className="profile-op">
        <span className="profile-op-label">{tp(locale, "prof.ops.restoreCurrentHint", { n: active })}</span>
        <div className="profile-op-actions">
          <ResetButton
            locale={locale}
            label={t(locale, "prof.ops.restoreCurrent")}
            disabled={blocked}
            expanded={confirm === "current"}
            controls="profile-restore-current-confirm"
            onClick={() => setConfirm("current")}
          />
        </div>
      </div>
      {confirm === "current" ? (
        <ResetConfirm
          locale={locale}
          id="profile-restore-current-confirm"
          label={t(locale, "prof.ops.restoreCurrent")}
          text={tp(locale, "prof.ops.restoreCurrentConfirm", { n: active })}
          disabled={blocked}
          onConfirm={() => void run("current")}
          onCancel={() => setConfirm(null)}
        />
      ) : null}

      <div className="profile-op">
        <span className="profile-op-label">{t(locale, "prof.ops.restoreAllHint")}</span>
        <div className="profile-op-actions">
          <ResetButton
            locale={locale}
            label={t(locale, "prof.ops.restoreAll")}
            disabled={blocked}
            expanded={confirm === "all"}
            controls="profile-restore-all-confirm"
            onClick={() => setConfirm("all")}
          />
        </div>
      </div>
      {confirm === "all" ? (
        <ResetConfirm
          locale={locale}
          id="profile-restore-all-confirm"
          label={t(locale, "prof.ops.restoreAll")}
          text={t(locale, "prof.ops.restoreAllConfirm")}
          disabled={blocked}
          onConfirm={() => void run("all")}
          onCancel={() => setConfirm(null)}
        />
      ) : null}

      <ProfileScopeLegend locale={locale} />
    </section>
  );
}

/*
 * The mouse never reports which calibration source is active, so the card
 * keeps a browser-local note of the last manual run this browser sent. It is
 * persisted so a page reload or server restart does not turn a real
 * calibration into a false "not calibrated" claim; the record never pretends
 * to be a device read-back.
 */

function CalibrationFigure({ image, label, distance }: { image: string; label: string; distance: string }): ReactNode {
  // useId keeps two cards on one page from sharing a marker id.
  const arrowId = `calib-arrow-${useId().replace(/:/g, "")}`;
  return (
    <div className="calib-figure">
      <svg viewBox="0 0 320 190" role="img" aria-label={label}>
        <defs>
          <marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 L10 5 L0 10 Z" fill="currentColor" />
          </marker>
        </defs>
        <g fill="none" stroke="currentColor" strokeWidth="16" opacity="0.16">
          <ellipse cx="105" cy="94" rx="52" ry="60" />
          <ellipse cx="215" cy="94" rx="52" ry="60" />
        </g>
        <g fill="none" stroke="currentColor" strokeWidth="2.5" opacity="0.7" markerEnd={`url(#${arrowId})`}>
          <path d="M53 94 A 52 60 0 0 1 105 34" />
          <path d="M267 94 A 52 60 0 0 0 215 34" />
          <path d="M157 94 A 52 60 0 0 1 105 154" />
          <path d="M215 154 A 52 60 0 0 0 267 94" />
        </g>
        <g stroke="currentColor" strokeWidth="1.2" opacity="0.55">
          <line x1="72" y1="44" x2="248" y2="44" />
          <line x1="72" y1="37" x2="72" y2="51" />
          <line x1="248" y1="37" x2="248" y2="51" />
        </g>
        <text x="160" y="32" textAnchor="middle" fill="currentColor" fontSize="13" fontFamily="inherit">{distance}</text>
        <image href={image} x="176" y="92" width="88" height="88" preserveAspectRatio="xMidYMid meet" />
      </svg>
    </div>
  );
}

/**
 * Gear Link's manual surface calibration. Preset surfaces stay in the official
 * software, and the device does not report which calibration source is active,
 * so the card keeps a browser-local note of the last manual run plus the
 * read-back settings and the raw result bytes.
 */
export function SurfaceCalibrationCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [outcome, setOutcome] = useState<"idle" | "done" | "failed">("idle");
  const [failure, setFailure] = useState("");
  const deviceKey = snapshot.activeDeviceRecordKey ?? snapshot.activeDeviceKey ?? snapshot.status?.name ?? "";
  const legacyDeviceKey = snapshot.activeDeviceKey ?? snapshot.status?.name ?? "";
  const mouseName = snapshot.status?.name ?? "";
  const recordKey = deviceKey && mouseName ? calibrationRecordKey(deviceKey, mouseName) : "";
  // Before the stable device path existed, the record lived under the identity
  // key; read that once so an update never hides a real calibration.
  const legacyRecordKey = legacyDeviceKey && legacyDeviceKey !== deviceKey && mouseName
    ? calibrationRecordKey(legacyDeviceKey, mouseName)
    : "";
  const recordKeyRef = useRef(recordKey);
  const [record, setRecord] = useState<CalibrationRecord | null>(() =>
    readCalibrationRecord(legacyRecordKey ? [recordKey, legacyRecordKey] : recordKey));
  useEffect(() => {
    // A run that finishes after the device changed must not land on the new
    // card: reset the record and the run state for whichever device is current.
    recordKeyRef.current = recordKey;
    setRecord(readCalibrationRecord(legacyRecordKey ? [recordKey, legacyRecordKey] : recordKey));
    setBusy(false);
    setOutcome("idle");
    setFailure("");
  }, [recordKey, legacyRecordKey, snapshot.deviceRecordsRevision]);
  const pendingBlocked = snapshot.pending.count > 0;
  const startDisabled = busy || snapshot.settingInProgress || pendingBlocked;
  const result = record?.result ?? null;
  const calibratedAt = record?.at ?? null;
  const status = snapshot.status;
  if (!status) return null;
  const current = status;
  const locale = snapshot.preferences.locale;
  const calibrated = record !== null;
  const calibratedAtLabel = calibratedAt
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(calibratedAt))
    : null;

  function copyReport(): void {
    if (!navigator.clipboard?.writeText) return;
    const report = {
      device: current.name,
      brand: current.brand,
      activeProfile: current.activeProfile,
      batteryPercent: current.batteryPercent,
      liftOffDistance: current.liftOffDistance,
      angleSnapping: current.angleSnapping,
      angleTuning: current.angleTuning,
      calibrationResult: result,
      calibratedAt,
      capturedAt: new Date().toISOString(),
    };
    void navigator.clipboard.writeText(JSON.stringify(report, null, 2)).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }).catch(() => undefined);
  }

  // Page reset: the calibration page only owns the browser-local note. The
  // calibration stored inside the mouse is left alone.
  function clearCalibrationRecord(): void {
    deleteCalibrationRecord(recordKey);
    if (legacyRecordKey) deleteCalibrationRecord(legacyRecordKey);
    setRecord(null);
    setOutcome("idle");
    setConfirmReset(false);
  }

  useEffect(() => {
    if (!helpOpen) return;
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key === "Escape") setHelpOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [helpOpen]);

  async function startCalibration(): Promise<void> {
    if (startDisabled) return;
    const key = recordKey;
    setBusy(true);
    setOutcome("idle");
    setFailure("");
    try {
      const reply = await control.calibrateSurface();
      if (recordKeyRef.current !== key) return;
      const hex = Array.from(reply.subarray(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join(" ");
      const next = { result: hex, at: new Date().toISOString() };
      writeCalibrationRecord(key, next);
      setRecord(next);
      setOutcome("done");
    } catch (error) {
      if (recordKeyRef.current !== key) return;
      setFailure(error instanceof Error ? error.message : "");
      setOutcome("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article id="surface-calibration-settings" className="setting-card">
      <div className="setting-heading compact">
        <div><h2>{t(locale, "calib.title")}</h2></div>
        <div className="calib-heading-actions">
          {calibrated ? (
            <ResetButton
              locale={locale}
              label={t(locale, "reset.clearRecord")}
              disabled={busy}
              expanded={confirmReset}
              controls="calibration-reset-confirm"
              onClick={() => setConfirmReset(true)}
            />
          ) : null}
        </div>
      </div>
      {confirmReset ? (
        <ResetConfirm
          locale={locale}
          id="calibration-reset-confirm"
          label={t(locale, "reset.clearRecord")}
          text={t(locale, "reset.calibrationConfirm")}
          disabled={busy}
          onConfirm={clearCalibrationRecord}
          onCancel={() => setConfirmReset(false)}
        />
      ) : null}
      <CalibrationFigure
        image={deviceImage(null, current.name)}
        label={t(locale, "calib.figureAlt")}
        distance={t(locale, "calib.figureDistance")}
      />
      <div className="calib-status-row">
        <p className="field-note">
          {calibrated && calibratedAtLabel
            ? tp(locale, "calib.statusRecorded", { time: calibratedAtLabel })
            : t(locale, "calib.statusUnknown")}
        </p>
        <button id="surface-calibration-copy" className="om-btn" type="button" onClick={copyReport}>
          {t(locale, copied ? "calib.copied" : "calib.copy")}
        </button>
      </div>
      {result ? (
        <details className="calib-dev">
          <summary>{t(locale, "calib.devInfo")}</summary>
          <p className="field-note">{tp(locale, "calib.result", { value: result })}</p>
        </details>
      ) : null}
      <p className="field-note">
        {t(locale, "calib.manualNote")}{" "}
        <button type="button" className="calib-help-link" onClick={() => setHelpOpen(true)}>
          {t(locale, "calib.help")} <Info size={13} aria-hidden="true" />
        </button>
      </p>
      {pendingBlocked ? <p className="field-note">{t(locale, "calib.pendingBlock")}</p> : null}
      <div className="calib-start-row">
        {outcome === "done" ? <span className="setting-note">{t(locale, "calib.done")}</span> : null}
        {outcome === "failed" ? <span className="setting-note">{failure || t(locale, "calib.failed")}</span> : null}
        <button
          id="surface-calibration-start"
          className="om-btn"
          type="button"
          disabled={startDisabled}
          onClick={() => { void startCalibration(); }}
        >
          {t(locale, busy ? "calib.running" : "calib.start")}
        </button>
      </div>
      <p className="field-note">{t(locale, "calib.lodNote")}</p>
      <LiftOffDistance snapshot={snapshot} />
      {helpOpen ? (
        <div className="calib-overlay" onClick={() => setHelpOpen(false)}>
          <div
            className="calib-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={t(locale, "calib.help")}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="calib-dialog-head">
              <h3>{t(locale, "calib.help")}</h3>
              <button className="om-btn" type="button" onClick={() => setHelpOpen(false)}>
                {t(locale, "common.close")}
              </button>
            </div>
            <p className="field-note">{t(locale, "calib.recordNote")}</p>
            <p className="field-note">{t(locale, "calib.firmwareNote")}</p>
            <p className="field-note">{t(locale, "calib.tips")}</p>
          </div>
        </div>
      ) : null}
    </article>
  );
}

/**
 * The lighting extras this fork patches into the shared card for the Harpe Ace
 * Mini: Gear Link shows an Off/On switch, restores the last effect, offers a
 * per-profile factory reset and paints the Gear Link swatches. Every other
 * device gets `undefined`, which leaves `LightingCard` on the upstream path.
 */
export function asusLightingExtras(snapshot: ControlSnapshot): {
  powerSwitch: true;
  rememberEffect: true;
  profileLightingDefaults: ProfileLightingDefaults;
  presets: readonly string[];
  customSlots: number;
} | undefined {
  if (!isHarpeAceMini(snapshot)) return undefined;
  return {
    powerSwitch: true,
    rememberEffect: true,
    profileLightingDefaults: HARPE_ACE_MINI_LIGHTING_DEFAULTS,
    presets: STANDARD_COLORS,
    customSlots: CUSTOM_COLOR_SLOTS,
  };
}

/**
 * Gear Link's performance page reset for the Harpe Ace Mini: the factory stage
 * table, polling rate and sensor defaults. Its reset also moves the active
 * stage to the third slot (1600 DPI, from an official capture); lift-off lives
 * on the calibration card, so this leaves it alone.
 */
export function resetAsusPerformancePage(snapshot: ControlSnapshot): void {
  if (!isHarpeAceMini(snapshot)) return;
  const status = snapshot.status;
  if (!status) return;
  const stages = status.dpiStages ?? [];
  HARPE_ACE_MINI_DPI_STAGES.forEach((dpi, index) => {
    if (index < stages.length && stages[index] !== dpi) control.applyDpiStageValue(index, dpi);
  });
  if (status.activeDpiStage !== HARPE_ACE_MINI_ACTIVE_DPI_STAGE) {
    control.applyActiveDpiStage(HARPE_ACE_MINI_ACTIVE_DPI_STAGE);
  }
  if (status.pollingRateHz !== HARPE_ACE_MINI_POLLING_HZ
    && (status.supportedPollingRates ?? []).includes(HARPE_ACE_MINI_POLLING_HZ)) {
    control.applyPollingRate(HARPE_ACE_MINI_POLLING_HZ);
  }
  if (status.angleSnapping === true) control.applyPulsarToggle("angleSnapping", false);
  if (status.angleTuning != null && status.angleTuning !== 0) control.applyAngleTuning(0);
}

export function PowerSettingsCard({ snapshot, pageReset }: {
  snapshot: ControlSnapshot;
  /** The device's own factory values for this page; the card offers no reset without it. */
  pageReset?: () => void;
}): ReactNode {
  const status = snapshot.status;
  const settings = status?.ui?.powerSettings;
  const [confirmReset, setConfirmReset] = useState(false);
  if (!status || !settings) return null;
  const locale = snapshot.preferences.locale;
  const staged = snapshot.pending.keys.includes("power-config");
  const minutes = status.sleepTimeout == null ? 0 : Math.round(status.sleepTimeout / 60);
  const disabled = snapshot.settingsPending;
  // The factory values live with the device that captured them; the card only
  // owns the confirm step when a page reset is supplied.
  const canResetPage = pageReset !== undefined;
  const resetPowerPage = (): void => {
    pageReset?.();
    setConfirmReset(false);
  };

  return (
    <article id="power-settings" className={`setting-card${staged ? " is-staged" : ""}`} data-pending-key="power-config">
      <div className="setting-heading compact">
        <div><h2>{t(locale, "power.title")}</h2></div>
        {canResetPage ? (
          <ResetButton
            locale={locale}
            disabled={disabled}
            expanded={confirmReset}
            controls="power-reset-confirm"
            onClick={() => setConfirmReset(true)}
          />
        ) : null}
      </div>
      {confirmReset ? (
        <ResetConfirm
          locale={locale}
          id="power-reset-confirm"
          disabled={disabled}
          onConfirm={resetPowerPage}
          onCancel={() => setConfirmReset(false)}
        />
      ) : null}
      <div className="field-label">
        <span>{t(locale, "power.lowBattery")}</span>
        <OptionMenu
          id="power-low-battery-select"
          ariaLabel={t(locale, "power.lowBattery")}
          options={settings.lowBatteryWarnings.map((value) => ({
            value,
            label: value === 0 ? t(locale, "common.off") : `${value}%`,
          }))}
          value={status.lowBatteryWarning ?? 0}
          disabled={disabled}
          onChange={(next) => control.applyPowerConfig({ lowBatteryWarning: next })}
        />
        <small className="setting-note">{t(locale, "power.warningNote")}</small>
      </div>
      <div className="field-label">
        <span>{t(locale, "power.sleep")}</span>
        <OptionMenu
          id="power-sleep-select"
          ariaLabel={t(locale, "power.sleep")}
          options={[
            ...settings.sleepMinutes.map((value) => ({ value, label: sleepLabel(value * 60, locale) })),
            { value: 0, label: t(locale, "sleep.never") },
          ]}
          value={minutes}
          disabled={disabled}
          onChange={(next) => control.applyPowerConfig({ sleepMinutes: next === 0 ? null : next })}
        />
        <small className="setting-note">{t(locale, "power.idleNote")}</small>
      </div>
      <div className="field-label">
        <span>{t(locale, "power.fullCharge")}</span>
        <SwitchButton
          id="power-full-charge-toggle"
          label={t(locale, "power.fullCharge")}
          value={status.fullChargeEffect === true}
          disabled={disabled}
          onChange={(next) => control.applyPowerConfig({ fullChargeEffect: next })}
        />
        <small className="setting-note">{t(locale, "power.fullChargeNote")}</small>
      </div>
    </article>
  );
}

/**
 * Gear Link's power page reset for the Harpe Ace Mini: the factory sleep,
 * low-battery warning and charge-light values captured from its power page.
 * Only fields the device advertises are sent. The shared power card owns no
 * ASUS values; it takes this as an optional page-reset callback.
 */
export function resetAsusPowerPage(snapshot: ControlSnapshot): void {
  if (!isHarpeAceMini(snapshot)) return;
  const status = snapshot.status;
  const settings = status?.ui?.powerSettings;
  if (!status || !settings) return;
  const minutes = status.sleepTimeout == null ? 0 : Math.round(status.sleepTimeout / 60);
  const change: Parameters<typeof control.applyPowerConfig>[0] = {};
  if (settings.sleepMinutes.includes(HARPE_ACE_MINI_SLEEP_MINUTES) && minutes !== HARPE_ACE_MINI_SLEEP_MINUTES) {
    change.sleepMinutes = HARPE_ACE_MINI_SLEEP_MINUTES;
  }
  if (settings.lowBatteryWarnings.includes(HARPE_ACE_MINI_LOW_BATTERY)
    && status.lowBatteryWarning !== HARPE_ACE_MINI_LOW_BATTERY) {
    change.lowBatteryWarning = HARPE_ACE_MINI_LOW_BATTERY;
  }
  if (status.fullChargeEffect !== true) change.fullChargeEffect = true;
  if (Object.keys(change).length > 0) control.applyPowerConfig(change, true);
}

/**
 * The firmware entries this fork knows for the Harpe Ace Mini; ASUS publishes
 * no depot for the generated manifest, so the shared card would otherwise
 * report "unknown".
 */
export function firmwareManifestEntries(snapshot: ControlSnapshot): readonly FirmwareManifestEntry[] {
  return isHarpeAceMini(snapshot) ? [HARPE_ACE_MINI_FIRMWARE] : [];
}

/**
 * Whether this fork holds the factory values the performance and power resets
 * write back. They were captured from one model, so the buttons stay off for
 * any ASUS mouse whose defaults we have not read.
 */
export function hasAsusPageDefaults(snapshot: ControlSnapshot): boolean {
  return isHarpeAceMini(snapshot);
}
