import { ArrowDownUp, ArrowLeftRight, BatteryLow, Cog, Compass, ScrollText, Vibrate } from "lucide-react";
import { displayText } from "../../../i18n/index";
import { useEffect, useState, type ReactNode } from "react";
import {
  LOGITECH_HAPTIC_PRESETS,
  LOGITECH_SMART_SHIFT_OFF,
  type LogitechHapticPreset,
} from "@openmouse/protocol/logitech";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { t, tp } from "../../../i18n/index";
import { OptionMenu, Segmented, SwitchRow } from "../../../shared/ui";
import {
  LOGITECH_PERSISTENT_OPTIONS,
  encodeLogitechPersistentAction,
  optionsWithCustom,
} from "../../buttons/logitech-razer-presets";

function HapticsCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status!;
  const locale = snapshot.preferences.locale;
  if (status.hapticIntensity == null) return null;
  const preset = (Object.keys(LOGITECH_HAPTIC_PRESETS) as LogitechHapticPreset[])
    .find((name) => LOGITECH_HAPTIC_PRESETS[name] === status.hapticIntensity);
  const staged = snapshot.pending.keys.some((key) => key.startsWith("haptic-"));
  return (
    <article className={`setting-card mx-control-card${staged ? " is-staged" : ""}`}>
      <div className="setting-heading compact"><div><h2>{t(locale, "mx.haptics")}</h2></div><output>{displayText(locale, status.hapticEnabled ? preset ?? status.hapticIntensity : t(locale, "common.off"))}</output></div>
      <SwitchRow icon={Vibrate} label={t(locale, "mx.hapticFeedback")} value={status.hapticEnabled} onChange={control.applyHapticEnabled} />
      <Segmented
        ariaLabel={t(locale, "mx.hapticStrength")}
        value={preset}
        disabled={status.hapticEnabled !== true}
        options={(Object.keys(LOGITECH_HAPTIC_PRESETS) as LogitechHapticPreset[]).map((value) => ({ value, label: value }))}
        onChange={control.applyHapticIntensity}
      />
      <SwitchRow icon={BatteryLow} label={t(locale, "mx.batterySaving")} value={status.hapticBatterySaving} onChange={control.applyHapticBatterySaving} />
    </article>
  );
}

function WheelCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status!;
  const locale = snapshot.preferences.locale;
  if (status.wheelMode == null && status.hiResScroll == null) return null;
  const smartShiftOn = status.smartShiftThreshold != null
    && status.smartShiftThreshold !== LOGITECH_SMART_SHIFT_OFF;
  const staged = snapshot.pending.keys.some((key) => [
    "wheel-mode", "smart-shift", "hi-res-scroll", "invert-scroll", "thumb-wheel-invert",
  ].includes(key));
  return (
    <article className={`setting-card mx-control-card${staged ? " is-staged" : ""}`}>
      <div className="setting-heading compact"><div><h2>{displayText(locale, "MagSpeed wheel")}</h2></div><output>{displayText(locale, status.wheelRatchetEngaged == null ? "–" : status.wheelRatchetEngaged ? t(locale, "mx.ratcheted") : t(locale, "mx.freeSpinning"))}</output></div>
      {status.wheelMode != null ? (
        <Segmented
          ariaLabel={t(locale, "mx.wheelMode")}
          value={status.wheelMode}
          options={[{ value: "Ratchet", label: t(locale, "mx.ratchet") }, { value: "Freespin", label: t(locale, "mx.freespin") }]}
          onChange={control.applyWheelMode}
        />
      ) : null}
      {status.smartShiftThreshold != null ? (
        <>
          <SwitchRow icon={Cog} label={displayText(locale, "SmartShift")} value={smartShiftOn} onChange={(enabled) => control.applySmartShiftThreshold(enabled ? 50 : null)} />
          {smartShiftOn ? (
            <label className="field-label spaced">
              <span>{t(locale, "mx.switchThreshold")}</span>
              <span className="glass-slider-rail">
                <input
                  type="range"
                  min={1}
                  max={100}
                  value={status.smartShiftThreshold ?? 50}
                  style={{ "--fill": `${((status.smartShiftThreshold ?? 50) - 1) / 99 * 100}%` }}
                  onChange={(event) => control.applySmartShiftThreshold(Number(event.currentTarget.value))}
                />
              </span>
              <output>{status.smartShiftThreshold}</output>
            </label>
          ) : null}
        </>
      ) : null}
      <SwitchRow icon={ScrollText} label={t(locale, "mx.hiRes")} value={status.hiResScroll} onChange={control.applyHiResScroll} />
      <SwitchRow icon={ArrowDownUp} label={t(locale, "mx.invertVertical")} value={status.invertScroll} hidden={status.supportsInvertScroll !== true} onChange={control.applyInvertScroll} />
      <SwitchRow icon={ArrowLeftRight} label={t(locale, "mx.invertThumb")} value={status.thumbWheelInverted} hidden={status.supportsThumbWheelInvert !== true} onChange={control.applyThumbWheelInverted} />
    </article>
  );
}

function DeviceNameCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status!;
  const locale = snapshot.preferences.locale;
  const [name, setName] = useState(status.friendlyName ?? "");
  useEffect(() => setName(status.friendlyName ?? ""), [status.friendlyName]);
  if (status.friendlyName == null || status.friendlyNameMaxLength == null) return null;
  const valid = name.trim().length > 0 && name.trim() !== status.friendlyName;
  return (
    <article className={`setting-card mx-name-card${snapshot.pending.keys.includes("friendly-name") ? " is-staged" : ""}`}>
      <div className="setting-heading compact"><div><h2>{t(locale, "mx.friendlyName")}</h2></div></div>
      <div className="axis-grid">
        <input aria-label={t(locale, "mx.friendlyNameAria")} maxLength={status.friendlyNameMaxLength} value={name} onChange={(event) => setName(event.currentTarget.value)} />
        <button className="om-btn" type="button" disabled={!valid} onClick={() => control.applyFriendlyName(name)}>{t(locale, "mx.stageName")}</button>
      </div>
      <small className="setting-note">{tp(locale, "mx.chars", { n: name.length, max: status.friendlyNameMaxLength })}</small>
    </article>
  );
}

function EasySwitchCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status!;
  const locale = snapshot.preferences.locale;
  const [pending, setPending] = useState<number | null>(null);
  if (status.hostCount == null || status.currentHost == null) return null;
  return (
    <article className="setting-card">
      <div className="setting-heading compact"><div><h2>{"Easy-Switch"}</h2></div><output>{tp(locale, "mx.hostOf", { a: status.currentHost + 1, b: status.hostCount })}</output></div>
      <div className="easy-switch-slots" role="group" aria-label={t(locale, "mx.pairedComputers")}>
        {Array.from({ length: status.hostCount }, (_, slot) => {
          const current = slot === status.currentHost;
          const paired = status.hostSlotsPaired?.[slot] === true;
          return paired && !current ? (
            <button key={slot} type="button" onClick={() => setPending(slot)}>{slot + 1}</button>
          ) : <span key={slot} className={current ? "is-current" : ""}>{slot + 1}</span>;
        })}
      </div>
      {pending !== null ? (
        <div className="easy-switch-confirm">
          <p>{tp(locale, "mx.switchConfirm", { n: pending + 1 })}</p>
          <div className="easy-switch-confirm-actions">
            <button type="button" onClick={() => { const slot = pending; setPending(null); void control.requestHostSwitch(slot); }}>{t(locale, "mx.switch")}</button>
            <button type="button" onClick={() => setPending(null)}>{t(locale, "common.cancel")}</button>
          </div>
        </div>
      ) : null}
    </article>
  );
}

/**
 * Reprogrammable controls.
 *
 * Only the controls the device says are reprogrammable get a dropdown, and the
 * targets in it come from the device's own group mask. Left and right click
 * report an empty mask, so the firmware — not this card — is what keeps the
 * primary buttons where they are; they are still listed with a note, so the
 * absence of a dropdown reads as a restriction rather than a missing button.
 *
 * Virtual controls are left out entirely. A device reports them (the MX Master
 * 4's "virtual gesture button" is the event its gesture button emits when held
 * and dragged), but they are not something anyone can press, so a row for one
 * is noise rather than a restriction worth showing.
 */
export function MxMasterButtonsCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const locale = snapshot.preferences.locale;
  const all = snapshot.buttons;
  if (!all || all.length === 0) return null;
  const persistentCids = new Set(
    (snapshot.logitechPersistentButtons ?? []).map((entry) => entry.controlId),
  );
  const physical = all.filter((button) => !button.virtual);
  const controls = physical.filter((button) => !persistentCids.has(button.controlId));
  const diverted = physical.filter((button) => button.diverted);
  if (controls.length === 0 && diverted.length === 0) return null;
  const firmwareLocked = controls.filter((button) => !button.reprogrammable);
  const busy = snapshot.settingInProgress;
  const nameOf = (controlId: number): string =>
    all.find((candidate) => candidate.controlId === controlId)?.name
    ?? `Control 0x${controlId.toString(16).padStart(4, "0").toUpperCase()}`;
  const anyStaged = snapshot.pending.keys.some((key) => key.startsWith("button-"));
  return (
    <article className={`setting-card${anyStaged ? " is-staged" : ""}`}>
      <div className="setting-heading compact">
        <div><h2>{t(locale, "mx.remapping")}</h2></div>
        <output>{controls.length}</output>
      </div>
      <div className="button-remap-list">
        {controls.map((button) => {
          const staged = snapshot.pending.keys.includes(`button-${button.controlId}`);
          const canRemap = button.reprogrammable && button.remappableTo.length > 0;
          return (
            <div
              key={button.controlId}
              className={`button-remap-row${staged ? " is-staged" : ""}`}
              data-pending-key={`button-${button.controlId}`}
            >
              <span>{displayText(locale, button.name)}</span>
              {canRemap ? (
                <OptionMenu
                  id={`mx-button-${button.controlId}-select`}
                  ariaLabel={displayText(locale, `${button.name} ${t(locale, "mx.remapping")}`)}
                  options={button.remappableTo.map((target) => ({
                    value: target,
                    label: nameOf(target),
                  }))}
                  value={snapshot.stagedButtonMappings[button.controlId] ?? button.mappedTo}
                  disabled={busy}
                  onChange={(next) => control.applyButtonMapping(button.controlId, next)}
                />
              ) : (
                <output>{displayText(locale, button.taskName)}</output>
              )}
            </div>
          );
        })}
      </div>
      {firmwareLocked.length > 0 ? (
        <small className="setting-note">
{displayText(locale, firmwareLocked.length === 1
            ? tp(locale, "mx.lockedOne", { names: firmwareLocked.map((button) => button.name).join(" e ") })
            : tp(locale, "mx.lockedMany", { names: firmwareLocked.map((button) => button.name).join(", ") }))}
        </small>
      ) : null}
      {diverted.length > 0 ? (
        <div className="button-remap-diverted">
          <p>
{displayText(locale, diverted.length === 1
              ? tp(locale, "mx.divertedOne", { name: diverted[0]!.name })
              : tp(locale, "mx.divertedMany", { names: diverted.map((button) => button.name).join(", ") }))}
          </p>
          <button type="button" disabled={busy} onClick={() => void control.restoreDivertedButtons()}>
            {t(locale, "mx.restoreHardware")}
          </button>
        </div>
      ) : null}
    </article>
  );
}

export function LogitechPointerSpeedCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const hasPointerSpeed = typeof status.logitechPointerSpeed === "number";
  const hasAngleSnapping = snapshot.traits.logitech && typeof status.angleSnapping === "boolean";
  if (!hasPointerSpeed && !hasAngleSnapping) return null;
  const speed = status.logitechPointerSpeed ?? 256;
  const percent = Math.round((speed / 256) * 100);
  const staged = snapshot.pending.keys.includes("logitech-pointer-speed")
    || snapshot.pending.keys.includes("logitech-angle-snapping");
  return (
    <article className={`setting-card mx-control-card${staged ? " is-staged" : ""}`}>
      <div className="setting-heading compact">
        <div><h2>{t(locale, hasPointerSpeed ? "mx.pointerSpeed" : "adv.angleSnapping")}</h2></div>
        {hasPointerSpeed ? <output>{`${percent}%`}</output> : null}
      </div>
      {hasPointerSpeed ? (
        <label className="field-label spaced">
          <span>{t(locale, "mx.pointerSpeed")}</span>
          <span className="glass-slider-rail">
            <input
              type="range"
              min={46}
              max={511}
              value={speed}
              disabled={snapshot.settingInProgress}
              style={{ "--fill": `${((speed - 46) / (511 - 46)) * 100}%` }}
              onChange={(event) => control.applyLogitechPointerSpeed(Number(event.currentTarget.value))}
            />
          </span>
          <output>{`${percent}%`}</output>
        </label>
      ) : null}
      {hasAngleSnapping ? (
        <SwitchRow
          icon={Compass}
          label={t(locale, "adv.angleSnapping")}
          value={status.angleSnapping}
          disabled={snapshot.settingInProgress}
          onChange={control.applyLogitechAngleSnapping}
        />
      ) : null}
    </article>
  );
}

export function MxForceSensingCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  const locale = snapshot.preferences.locale;
  const buttons = (status?.logitechForceButtons ?? []).filter((entry) => entry.changeable !== false);
  if (buttons.length === 0) return null;
  const staged = snapshot.pending.keys.some((key) => key.startsWith("logitech-force-"));
  return (
    <article className={`setting-card mx-control-card${staged ? " is-staged" : ""}`}>
      <div className="setting-heading compact">
        <div><h2>{t(locale, "mx.forceSensing")}</h2></div>
        <output>{buttons[0]!.currentForce}</output>
      </div>
      {buttons.map((button) => {
        const span = Math.max(1, button.maxForce - button.minForce);
        const fill = ((button.currentForce - button.minForce) / span) * 100;
        const label = buttons.length > 1
          ? `${t(locale, "mx.forceThreshold")} ${button.index + 1}`
          : t(locale, "mx.forceThreshold");
        return (
          <label key={button.index} className="field-label spaced">
            <span>{label}</span>
            <span className="glass-slider-rail">
              <input
                type="range"
                min={button.minForce}
                max={button.maxForce}
                value={button.currentForce}
                disabled={snapshot.settingInProgress}
                style={{ "--fill": `${Math.max(0, Math.min(100, fill))}%` }}
                onChange={(event) => control.applyLogitechForceButton(button.index, Number(event.currentTarget.value))}
              />
            </span>
            <output>{button.currentForce}</output>
          </label>
        );
      })}
    </article>
  );
}

export function MxPersistentButtonsCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const locale = snapshot.preferences.locale;
  const entries = snapshot.logitechPersistentButtons;
  if (!entries || entries.length === 0) return null;
  const busy = snapshot.settingInProgress;
  const anyStaged = snapshot.pending.keys.some((key) => key.startsWith("logi-persist-"));
  return (
    <article className={`setting-card${anyStaged ? " is-staged" : ""}`}>
      <div className="setting-heading compact">
        <div><h2>{t(locale, "mx.persistentRemapping")}</h2></div>
        <output>{entries.length}</output>
      </div>
      <div className="button-remap-list">
        {entries.map((entry) => {
          const stored = encodeLogitechPersistentAction(entry);
          const current = snapshot.stagedLogitechPersistentButtons[entry.controlId] ?? stored;
          const options = optionsWithCustom(LOGITECH_PERSISTENT_OPTIONS, stored, entry.label);
          const staged = snapshot.pending.keys.includes(`logi-persist-${entry.controlId}`);
          return (
            <div
              key={entry.controlId}
              className={`button-remap-row${staged ? " is-staged" : ""}`}
              data-pending-key={`logi-persist-${entry.controlId}`}
            >
              <span>{displayText(locale, entry.name)}</span>
              <OptionMenu
                id={`mx-persist-${entry.controlId}-select`}
                ariaLabel={displayText(locale, `${entry.name} ${t(locale, "mx.persistentRemapping")}`)}
                options={options.map((option) => ({ value: option.value, label: displayText(locale, option.label) }))}
                value={current}
                disabled={busy}
                onChange={(next) => {
                  const chosen = options.find((option) => option.value === next)?.label ?? next;
                  control.applyLogitechPersistentButton(entry.controlId, next, chosen);
                }}
              />
            </div>
          );
        })}
      </div>
      <small className="setting-note">{t(locale, "mx.onboardNote")}</small>
    </article>
  );
}

export function MxMasterCards({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  return <><HapticsCard snapshot={snapshot} /><WheelCard snapshot={snapshot} /><DeviceNameCard snapshot={snapshot} /><EasySwitchCard snapshot={snapshot} /></>;
}
