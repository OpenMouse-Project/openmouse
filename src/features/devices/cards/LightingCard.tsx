import { displayText } from "../../../i18n/index";
import { lightingSyncCopy, mouseLightingModeLabel } from "../../../i18n/lighting";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { MouseLighting } from "@openmouse/protocol/drivers/mouse-types";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { t, tp } from "../../../i18n/index";
import { ColorPicker } from "../../../shared/ColorPicker";
import { Segmented, SwitchRow } from "../../../shared/ui";
import {
  lightingEffectRecordKey,
  readLightingEffectRecord,
  readLightingSyncRecord,
  writeLightingEffectRecord,
  writeLightingSyncRecord,
} from "../../../device/write-only-records";
import { ResetButton, ResetConfirm } from "./PageReset";

/** Per-profile lighting the device ships with, keyed by profile number. */
export type ProfileLightingDefaults = Readonly<
  Record<number, { mode: string; brightness: number; color?: string | null }>
>;

export function LightingCard({
  snapshot,
  variant,
  lighting: suppliedLighting,
  zones,
  zoneIndex = 0,
  powerSwitch = false,
  rememberEffect = false,
  profileLightingDefaults = null,
  presets,
  customSlots,
}: {
  snapshot: ControlSnapshot;
  variant: "advanced" | "tab";
  lighting?: MouseLighting;
  zones?: MouseLighting[];
  zoneIndex?: number;
  /** Render the Off/On switch and drop Off from the effect list. */
  powerSwitch?: boolean;
  /** Keep the last applied effect in this browser and restore it on On. */
  rememberEffect?: boolean;
  /** Ship-with lighting per profile; enables the card-level reset button. */
  profileLightingDefaults?: ProfileLightingDefaults | null;
  /** Standard swatches for the colour picker; none by default. */
  presets?: readonly string[];
  /** Locally stored custom colour slots; none by default. */
  customSlots?: number;
}): ReactNode {
  const hasLightstrip = Boolean(zones?.some((zone) => zone.hardwareZoneId != null));
  const nonStripZoneCount = zones?.filter((zone) => zone.hardwareZoneId == null).length ?? 0;
  const locale = snapshot.preferences.locale;
  const [selectedZone, setSelectedZone] = useState(
    hasLightstrip && nonStripZoneCount <= 1 && zones && zones.length > 1 ? 1 : zoneIndex,
  );
  const activeZoneIndex = zones ? Math.min(selectedZone, zones.length - 1) : zoneIndex;
  const lighting = zones?.[activeZoneIndex] ?? suppliedLighting ?? snapshot.status?.lighting;
  if (!lighting) return null;
  const prefix = `${variant === "advanced" ? "lighting" : "lighting-tab"}-${activeZoneIndex}`;
  // Disabled in Read-Only mode; the Receiver light stays usable when Receiver cannot detect mouse.
  const disabled = snapshot.settingsPending && snapshot.status?.ui?.receiverOnly !== true;
  // The sync row below is capability-gated by the driver: `lighting.sync` is
  // only reported when the model declares `lightingSync`, so the block renders
  // for the ASUS mice that have it and stays `undefined` everywhere else.
  const sync = lightingSyncCopy(locale);
  const recordDeviceKey = snapshot.activeDeviceRecordKey ?? snapshot.activeDeviceKey ?? "";
  const activeProfile = snapshot.status?.activeProfile ?? null;
  const [confirmReset, setConfirmReset] = useState(false);
  const factoryLighting = profileLightingDefaults && activeProfile
    ? profileLightingDefaults[activeProfile] ?? null
    : null;
  const effectRecordKey = recordDeviceKey
    ? lightingEffectRecordKey(recordDeviceKey, lighting.zone, activeProfile)
    : "";
  // The device has no read command for the sync switch, so the driver reports
  // "device" after a reload. The last choice this browser sent wins until that
  // choice is invalidated by writing an onboard effect.
  const storedSync = recordDeviceKey ? readLightingSyncRecord(recordDeviceKey) : null;
  // A staged sync change previews status.lighting.sync, so trust it until the
  // change is applied or reverted; the record only fills the post-reload gap.
  const syncStaged = snapshot.pending.keys.includes("lighting-sync");
  const syncEnabled = syncStaged ? (lighting.sync ?? false) : (storedSync ?? lighting.sync ?? false);
  const effectDisabled = disabled || syncEnabled;
  const mode = lighting.mode;
  const usesColor = mode !== null && lighting.colorModes.includes(mode);
  const usesColor2 = mode !== null && lighting.dualColorModes.includes(mode);
  const usesSpeed = mode !== null && lighting.reactiveModes.includes(mode);
  const brightnessLevels = !lighting.brightnessModes || (mode !== null && lighting.brightnessModes.includes(mode))
    ? lighting.brightnessLevels ?? [] : [];
  const pendingKey = `lighting-${lighting.zone}`;
  const staged = snapshot.pending.keys.includes(pendingKey);
  const sliderSpeeds = (lighting?.speeds.length ?? 0) > 8;
  const supportsOff = lighting?.modes.includes("Off") ?? false;
  const showPower = powerSwitch && supportsOff;
  const off = mode === "Off";

  // Keep the effect the user actually sees; Off itself is not worth restoring.
  useEffect(() => {
    if (!rememberEffect) return;
    if (!lighting || off || staged || disabled || !mode) return;
    writeLightingEffectRecord(effectRecordKey, {
      mode,
      color: lighting.color ?? null,
      color2: lighting.color2 ?? null,
      speed: lighting.speed ?? null,
      brightness: lighting.brightness ?? null,
    });
  }, [
    rememberEffect,
    off,
    staged,
    disabled,
    mode,
    lighting?.color,
    lighting?.color2,
    lighting?.speed,
    lighting?.brightness,
    effectRecordKey,
  ]);

  if (!lighting) return null;

  // Every onboard effect write sends `51 42 00` first, so the device-wide sync
  // switch is off afterwards. Mirror that in the local record.
  const stageLighting = (patch: Parameters<typeof control.applyLighting>[0]) => {
    if (syncEnabled) writeLightingSyncRecord(recordDeviceKey, false);
    control.applyLighting(patch, activeZoneIndex);
  };

  const resetToFactory = () => {
    if (!factoryLighting) { setConfirmReset(false); return; }
    const nextMode = lighting.modes.find((candidate) => candidate === factoryLighting.mode);
    if (!nextMode) { setConfirmReset(false); return; }
    stageLighting({
      mode: nextMode,
      brightness: factoryLighting.brightness,
      ...(factoryLighting.color ? { color: factoryLighting.color } : {}),
    });
    setConfirmReset(false);
  };

  const restoreLastEffect = () => {
    const remembered = rememberEffect && effectRecordKey ? readLightingEffectRecord(effectRecordKey) : null;
    const rememberedMode = remembered
      ? lighting.modes.find((candidate) => candidate === remembered.mode) ?? null
      : null;
    if (remembered && rememberedMode) {
      stageLighting({
        mode: rememberedMode,
        color: remembered.color,
        color2: remembered.color2,
        speed: remembered.speed,
        brightness: remembered.brightness ?? 100,
      });
      return;
    }
    const fallback = lighting.modes.find((candidate) => candidate !== "Off");
    if (!fallback) return;
    stageLighting({
      mode: fallback,
      brightness: 100,
      color: lighting.color && lighting.color !== "#000000" ? lighting.color : "#ffffff",
    });
  };

  return (
    <article
      id={`${prefix}-card`}
      className={`setting-card library-lighting${staged ? " is-staged" : ""}`}
      data-pending-key={pendingKey}
    >
      <div className="setting-heading">
        <div>
          <h2 id={`${prefix}-title`}>
            {displayText(locale, lighting.zone === "Receiver" ? t(locale, "light.receiverTitle") : tp(locale, "light.zoneTitle", { zone: lighting.zone }))}
            {lighting.writeOnly ? (
              <span className="setting-scope" id={`${prefix}-write-only-badge`}>{t(locale, "light.writeOnly")}</span>
            ) : null}
          </h2>
        </div>
        {factoryLighting ? (
          <ResetButton
            locale={locale}
            disabled={disabled || syncEnabled}
            expanded={confirmReset}
            controls={`${prefix}-reset-confirm`}
            onClick={() => setConfirmReset(true)}
          />
        ) : null}
      </div>

      {confirmReset ? (
        <ResetConfirm
          locale={locale}
          id={`${prefix}-reset-confirm`}
          disabled={disabled || syncEnabled}
          onConfirm={resetToFactory}
          onCancel={() => setConfirmReset(false)}
        />
      ) : null}

      {showPower ? (
        <SwitchRow
          id={`${prefix}-power`}
          label={t(locale, "light.power")}
          value={!off}
          // A staged effect would be thrown away by Off/On, so lock the switch
          // until the user applies or reverts it. A staged Off stays unlocked so
          // it can be taken back.
          disabled={disabled || syncEnabled || (staged && !off)}
          onChange={(enabled) => {
            if (enabled) restoreLastEffect();
            else stageLighting({ mode: "Off" });
          }}
        />
      ) : null}

      {lighting.sync !== undefined && variant === "tab" ? (
        <div id={`${prefix}-sync-row`} className="lighting-speed-row lighting-sync-row">
          <div className="setting-heading tight">
            <div>
              <h2>
                {sync.title}
                <span className="setting-scope" id={`${prefix}-sync-global`}>
                  {t(locale, syncEnabled ? "prof.scopeDevice" : "prof.scopeProfile")}
                </span>
              </h2>
              <p className="setting-note">{syncEnabled ? sync.systemNote : sync.deviceNote}</p>
            </div>
          </div>
          <Segmented
            id={`${prefix}-sync`}
            ariaLabel={sync.title}
            options={[
              { value: "device", label: sync.device },
              { value: "system", label: sync.system },
            ]}
            value={syncEnabled ? "system" : "device"}
            disabled={disabled}
            onChange={(next) => {
              const enabled = next === "system";
              // After a reload the driver's cached sync state is always "device"
              // while the card shows the remembered choice. Force the write so
              // the first toggle is not dropped as "already matches".
              const force = storedSync !== null && storedSync !== (lighting.sync ?? false);
              // Record the choice only once the write lands, so reverting the
              // staged change leaves the previous device state in place.
              control.setLightingSync(enabled, force, () => writeLightingSyncRecord(recordDeviceKey, enabled));
            }}
          />
        </div>
      ) : null}

      {zones && zones.length > 1 ? (
        <div className="lighting-zone-picker" aria-label={t(locale, "light.rgbPart")}>
          <div className="lighting-zone-copy">
            <span>{t(locale, "light.rgbParts")}</span>
            <strong>{displayText(locale, lighting.group ? `${lighting.group} · ${lighting.zone}` : lighting.zone)}</strong>
          </div>
          <div
            className={`lighting-strip${hasLightstrip ? " is-lightstrip" : ""}`}
            role="list"
            aria-label={displayText(locale, hasLightstrip ? t(locale, "light.stripLeds") : t(locale, "light.rgbZones"))}
          >
            {zones.map((zone, index) => (
              <button
                key={`${zone.zone}-${index}`}
                type="button"
                role="listitem"
                className={index === activeZoneIndex ? "is-selected" : ""}
                style={{ "--zone-color": zone.mode === "Off" ? "var(--well)" : zone.color ?? "var(--well)" } as CSSProperties}
                title={displayText(locale, zone.group ? `${zone.group} ${zone.zone}` : `${zone.zone} effects`)}
                aria-label={displayText(locale, zone.group ? `${zone.group} ${zone.zone}` : zone.zone)}
                aria-pressed={index === activeZoneIndex}
                onClick={() => setSelectedZone(index)}
              >{displayText(locale, zone.hardwareZoneId ?? (nonStripZoneCount > 1 ? zone.zone : "FX"))}</button>
            ))}
          </div>
        </div>
      ) : null}

      <div id={`${prefix}-effect-row`} className="lighting-speed-row">
        <div className="setting-heading tight"><div><h2>{t(locale, "light.effectsTitle")}</h2></div></div>
        <Segmented
          id={`${prefix}-modes`}
          className="lighting-modes"
          ariaLabel={t(locale, "light.effect")}
          options={lighting.modes
            .filter((candidate) => !showPower || candidate !== "Off")
            .map((candidate) => ({ value: candidate, label: mouseLightingModeLabel(locale, candidate) }))}
          value={showPower && off ? null : mode}
          disabled={effectDisabled || (showPower && off)}
          onChange={(next) => stageLighting({ mode: next as typeof mode })}
        />
      </div>

      {brightnessLevels.length > 0 && (!showPower || mode !== "Off") ? (
        <div id={`${prefix}-brightness-row`} className="lighting-speed-row">
          <div className="setting-heading tight"><div><h2>{t(locale, "light.brightness")}</h2></div></div>
          <Segmented
            id={`${prefix}-brightness-levels`}
            ariaLabel={t(locale, "light.brightnessAria")}
            options={brightnessLevels.map((level) => ({ value: level, label: `${level}%` }))}
            value={lighting.brightness}
            disabled={effectDisabled}
            onChange={(brightness) => stageLighting({ brightness })}
          />
        </div>
      ) : null}

      {usesColor ? (
        <div id={`${prefix}-color-row`} className="lighting-color-row">
          {variant === "advanced" ? (
            <>
              <label className="lighting-color-field">
                <span>{t(locale, "light.colour")}</span>
                <input
                  id="lighting-color"
                  type="color"
                  value={lighting.color ?? "#00ff00"}
                  disabled={effectDisabled}
                  aria-label={t(locale, "light.colourAria")}
                  onChange={(event) => stageLighting({ color: event.currentTarget.value })}
                />
              </label>
              {usesColor2 ? (
                <label id="lighting-color2-field" className="lighting-color-field">
                  <span>{t(locale, "light.colour2")}</span>
                  <input
                    id="lighting-color2"
                    type="color"
                    value={lighting.color2 ?? "#ff0000"}
                    disabled={effectDisabled}
                    aria-label={t(locale, "light.colour2Aria")}
                    onChange={(event) => stageLighting({ color2: event.currentTarget.value })}
                  />
                </label>
              ) : null}
            </>
          ) : (
            <>
              <div className="lighting-color-field">
                <span>{t(locale, "light.colour")}</span>
                <ColorPicker
                  id="lighting-tab-color"
                  value={lighting.color ?? "#00ff00"}
                  disabled={effectDisabled}
                  ariaLabel={t(locale, "light.colourAria")}
                  presets={presets}
                  customSlots={customSlots}
                  onChange={(color) => stageLighting({ color })}
                />
              </div>
              {usesColor2 ? (
                <div id="lighting-tab-color2-field" className="lighting-color-field">
                  <span>{t(locale, "light.colour2")}</span>
                  <ColorPicker
                    id="lighting-tab-color2"
                    value={lighting.color2 ?? "#ff0000"}
                    disabled={effectDisabled}
                    ariaLabel={t(locale, "light.colour2Aria")}
                    presets={presets}
                    customSlots={customSlots}
                    onChange={(color2) => stageLighting({ color2 })}
                  />
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {usesSpeed ? (
        <div id={`${prefix}-speed-row`} className="lighting-speed-row">
          <div className="setting-heading tight"><div><h2>{t(locale, "light.speed")}</h2></div></div>
          {sliderSpeeds ? (
            <span className="glass-slider-rail">
              <input
                id={`${prefix}-speed-slider`}
                type="range"
                min={Math.min(...lighting.speeds)}
                max={Math.max(...lighting.speeds)}
                step={1}
                defaultValue={lighting.speed ?? lighting.speeds[0] ?? 0}
                key={`speed-${lighting.speed}`}
                disabled={effectDisabled}
                aria-label={t(locale, "light.speed")}
                style={{
                  "--fill": `${(((lighting.speed ?? lighting.speeds[0] ?? 0) - Math.min(...lighting.speeds))
                    / Math.max(1, Math.max(...lighting.speeds) - Math.min(...lighting.speeds))) * 100}%`,
                }}
                onChange={(event) => stageLighting({ speed: Number(event.currentTarget.value) })}
              />
            </span>
          ) : (
            <Segmented
              id={`${prefix}-speeds`}
              ariaLabel={t(locale, "light.speed")}
              options={lighting.speeds.map((speed) => ({ value: speed, label: String(speed) }))}
              value={lighting.speed}
              disabled={effectDisabled}
              onChange={(speed) => stageLighting({ speed })}
            />
          )}
        </div>
      ) : null}

      {lighting.lightsOffWhileMoving !== undefined ? (
        <div id={`${prefix}-off-moving-row`} className="lighting-speed-row">
          <div className="setting-heading tight"><div><h2>{t(locale, "light.offWhenMoving")}</h2></div></div>
          <Segmented
            id={`${prefix}-off-moving`}
            ariaLabel={t(locale, "light.offWhenMoving")}
            options={[
              { value: "off", label: t(locale, "common.off") },
              { value: "on", label: t(locale, "common.on") },
            ]}
            value={lighting.lightsOffWhileMoving ? "on" : "off"}
            disabled={effectDisabled}
            onChange={(next) => control.setLightsOffWhileMoving(next === "on")}
          />
        </div>
      ) : null}

      <div className="setting-action">
        <span id={`${prefix}-pending`}>
          {displayText(locale, staged ? tp(locale, "common.staged", { v: control.describeLighting(lighting, locale) }) : t(locale, "light.choose"))}
        </span>
      </div>
      <small id={`${prefix}-note`} className="setting-note">
        {displayText(locale, lighting.writeOnly
          ? t(locale, "light.writeOnlyNote")
          : tp(locale, "light.zoneNote", { zone: lighting.zone }))}
      </small>
    </article>
  );
}
