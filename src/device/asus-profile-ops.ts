/**
 * Gear Link's cross-profile actions, kept free of UI state so the device
 * writes and their browser-local records can be exercised without the app.
 *
 * The mouse only reports the active profile's values, so "copy" reads them,
 * switches to the target, writes the same values there and returns to the
 * source; button assignments and the last lighting effects come from this
 * browser's write-only records. The controller owns the guard, status line and
 * toasts around these calls.
 */
import type {
  AsusButtonAction,
  AsusButtonName,
  MouseLighting,
  MouseStatus,
} from "@openmouse/protocol/drivers/mouse-types";
import {
  ASUS_BUTTON_STORAGE_KEY,
  CALIBRATION_STORAGE_KEY,
  LIGHTING_EFFECT_STORAGE_KEY,
  LIGHTING_SYNC_STORAGE_KEY,
  bindingRecordKey,
  calibrationRecordKey,
  deleteDeviceRecord,
  deleteDeviceRecordsByPrefix,
  lightingEffectRecordKey,
  readBindingRecord,
  readLightingEffectRecord,
  readLightingSyncRecord,
  writeBindingRecord,
  writeLightingEffectRecord,
  type AsusButtonBindings,
} from "./write-only-records.ts";
import {
  HARPE_ACE_MINI_ACTIVE_DPI_STAGE,
  HARPE_ACE_MINI_BATTERY_TYPE,
  HARPE_ACE_MINI_DPI_STAGES,
  HARPE_ACE_MINI_LIGHTING_DEFAULTS,
  HARPE_ACE_MINI_LOW_BATTERY,
  HARPE_ACE_MINI_POLLING_HZ,
  HARPE_ACE_MINI_SLEEP_MINUTES,
} from "./asus-model.ts";

/** The ASUS driver surface these actions need; a plain client is narrowed to it. */
export type AsusProfileOpsClient = {
  readStatus(): Promise<MouseStatus>;
  setProfile(profile: number): Promise<number>;
  setDpiStageValue(stage: number, dpi: number, color?: readonly [number, number, number]): Promise<number>;
  readDpiColors?(): Promise<Array<readonly [number, number, number]>>;
  setActiveDpiStage(stage: number): Promise<number>;
  setPollingRate(rate: number): Promise<number>;
  setAngleSnapping(enabled: boolean): Promise<boolean>;
  setAngleTuning(degrees: number): Promise<number>;
  setLiftOffDistance(value: NonNullable<MouseStatus["liftOffDistance"]>): Promise<NonNullable<MouseStatus["liftOffDistance"]>>;
  setPowerConfig(change: {
    sleepMinutes?: number | null;
    lowBatteryWarning?: number;
    fullChargeEffect?: boolean;
    batteryType?: 0 | 1;
  }): Promise<unknown>;
  setLighting(lighting: MouseLighting): Promise<MouseLighting>;
  setButtonBinding(button: AsusButtonName, action: AsusButtonAction): Promise<AsusButtonAction>;
  resetButtonBindings(): Promise<void>;
  factoryReset(): Promise<void>;
};

export type AsusProfileOpsContext = {
  client: AsusProfileOpsClient;
  /** Bridge's stable device key, or the identity key for everything else. */
  deviceKey: string;
  /** The identity key, needed to migrate records written before Bridge keys. */
  legacyDeviceKey: string;
};

export type CopyProfileResult =
  | { ok: true; from: number; to: number; syncEnabled: boolean }
  | { ok: false; reason: "invalid-target" };

export type ResetProfileResult =
  | { ok: true; profile: number; syncEnabled: boolean }
  | { ok: false; reason: "invalid-target" };

export type FactoryResetResult = { deviceKeys: string[] };

function profileBindingKeys(deviceKey: string, legacyDeviceKey: string, mouseName: string, profile: number): string[] {
  const keys = [bindingRecordKey(deviceKey, mouseName, profile)];
  if (profile === 1) {
    keys.push(bindingRecordKey(deviceKey, mouseName));
    if (legacyDeviceKey && legacyDeviceKey !== deviceKey) keys.push(bindingRecordKey(legacyDeviceKey, mouseName));
  }
  return [...new Set(keys.filter(Boolean))];
}

/** Copies the active profile's values and this browser's records onto `target`. */
export async function copyAsusProfile(
  { client, deviceKey, legacyDeviceKey }: AsusProfileOpsContext,
  target: number,
): Promise<CopyProfileResult> {
  const status = await client.readStatus();
  const source = status.activeProfile;
  const count = status.profileCount ?? 0;
  if (source == null || source === target || target < 1 || target > count) {
    return { ok: false, reason: "invalid-target" };
  }

  const mouseName = status.name;
  const buttons = status.asusButtons?.buttons ?? [];
  const sourceBindings = readBindingRecord(
    profileBindingKeys(deviceKey, legacyDeviceKey, mouseName, source),
    buttons,
  );
  const targetKeys = profileBindingKeys(deviceKey, legacyDeviceKey, mouseName, target);
  // Target buttons this browser knows about: they are reset on the device when
  // the source has no record for them, otherwise the mouse would keep a binding
  // that the target's (replaced) record no longer shows.
  const targetBindings = readBindingRecord(targetKeys, buttons);
  const syncEnabled = deviceKey ? readLightingSyncRecord(deviceKey) ?? false : false;
  const zones = status.lightingZones ?? (status.lighting ? [status.lighting] : []);
  // DPI colours are per profile on the mouse; read the source's before the
  // switch, otherwise the target's colours would be written back onto it.
  const sourceColors = client.readDpiColors ? await client.readDpiColors() : [];

  try {
    await client.setProfile(target);
    for (const [stage, dpi] of (status.dpiStages ?? []).entries()) {
      await client.setDpiStageValue(stage, dpi, sourceColors[stage]);
    }
    if (status.activeDpiStage != null) await client.setActiveDpiStage(status.activeDpiStage);
    if (status.pollingRateHz && (status.supportedPollingRates ?? []).includes(status.pollingRateHz)) {
      await client.setPollingRate(status.pollingRateHz);
    }
    if (status.angleSnapping != null) await client.setAngleSnapping(status.angleSnapping);
    if (status.angleTuning != null) await client.setAngleTuning(status.angleTuning);
    if (status.liftOffDistance) await client.setLiftOffDistance(status.liftOffDistance);
    if (status.ui?.powerSettings) {
      await client.setPowerConfig({
        sleepMinutes: status.sleepTimeout == null || status.sleepTimeout <= 0
          ? null
          : Math.round(status.sleepTimeout / 60),
        lowBatteryWarning: status.lowBatteryWarning ?? undefined,
        fullChargeEffect: status.fullChargeEffect ?? undefined,
        batteryType: HARPE_ACE_MINI_BATTERY_TYPE,
      });
    }
    // Aura Sync owns the LEDs while it is on; writing an effect would hand them
    // back to the onboard mode, so the copy leaves lighting alone. setLighting
    // itself clears the sync flag first, matching Gear Link's 51 42 + 51 28 pair.
    if (!syncEnabled) {
      for (const zone of zones) await client.setLighting(zone);
    }
    for (const [button, action] of Object.entries(sourceBindings)) {
      if (button === "left") continue;
      await client.setButtonBinding(button as AsusButtonName, action);
    }
    for (const button of Object.keys(targetBindings)) {
      if (button === "left" || button in sourceBindings) continue;
      await client.setButtonBinding(button as AsusButtonName, { type: "default" });
    }
  } finally {
    // A failed write must not leave the mouse switched to the target profile.
    await client.setProfile(source);
  }

  const targetKey = targetKeys[0];
  if (Object.keys(sourceBindings).length > 0) {
    writeBindingRecord(targetKey, sourceBindings);
  } else {
    for (const key of targetKeys) {
      deleteDeviceRecord(ASUS_BUTTON_STORAGE_KEY, key);
    }
  }
  if (!syncEnabled) {
    for (const zone of zones) {
      const sourceKey = lightingEffectRecordKey(deviceKey, zone.zone, source);
      const targetEffectKey = lightingEffectRecordKey(deviceKey, zone.zone, target);
      const memory = readLightingEffectRecord(sourceKey);
      if (memory) writeLightingEffectRecord(targetEffectKey, memory);
      else deleteDeviceRecord(LIGHTING_EFFECT_STORAGE_KEY, targetEffectKey);
    }
  }

  return { ok: true, from: source, to: target, syncEnabled };
}

/** Returns the active profile to the Harpe Ace Mini's factory values. */
export async function resetActiveAsusProfile(
  { client, deviceKey }: AsusProfileOpsContext,
): Promise<ResetProfileResult> {
  const status = await client.readStatus();
  const profile = status.activeProfile;
  if (profile == null) {
    return { ok: false, reason: "invalid-target" };
  }

  const mouseName = status.name;
  const syncEnabled = deviceKey ? readLightingSyncRecord(deviceKey) ?? false : false;
  const zones = status.lightingZones ?? (status.lighting ? [status.lighting] : []);
  const stages = status.dpiStages ?? [];

  for (const [stage, dpi] of HARPE_ACE_MINI_DPI_STAGES.entries()) {
    if (stage < stages.length && stages[stage] !== dpi) await client.setDpiStageValue(stage, dpi);
  }
  if (status.activeDpiStage !== HARPE_ACE_MINI_ACTIVE_DPI_STAGE
    && HARPE_ACE_MINI_ACTIVE_DPI_STAGE < stages.length) {
    await client.setActiveDpiStage(HARPE_ACE_MINI_ACTIVE_DPI_STAGE);
  }
  if (status.pollingRateHz !== HARPE_ACE_MINI_POLLING_HZ
    && (status.supportedPollingRates ?? []).includes(HARPE_ACE_MINI_POLLING_HZ)) {
    await client.setPollingRate(HARPE_ACE_MINI_POLLING_HZ);
  }
  if (status.angleSnapping === true) await client.setAngleSnapping(false);
  if (status.angleTuning != null && status.angleTuning !== 0) await client.setAngleTuning(0);
  if (status.liftOffDistance && status.liftOffDistance !== "Low") await client.setLiftOffDistance("Low");
  if (status.ui?.powerSettings) {
    await client.setPowerConfig({
      sleepMinutes: HARPE_ACE_MINI_SLEEP_MINUTES,
      lowBatteryWarning: HARPE_ACE_MINI_LOW_BATTERY,
      fullChargeEffect: true,
      batteryType: HARPE_ACE_MINI_BATTERY_TYPE,
    });
  }

  const factory = HARPE_ACE_MINI_LIGHTING_DEFAULTS[profile];
  if (!syncEnabled && factory) {
    for (const zone of zones) {
      const mode = zone.modes.find((candidate) => candidate === factory.mode);
      if (!mode) continue;
      await client.setLighting({
        ...zone,
        mode,
        color: factory.color ?? zone.color,
        brightness: factory.brightness,
      });
    }
  }

  await client.resetButtonBindings();
  const buttons = status.asusButtons?.buttons ?? [];
  if (buttons.length > 0) {
    const defaults: AsusButtonBindings = {};
    for (const button of buttons) defaults[button] = { type: "default" };
    writeBindingRecord(bindingRecordKey(deviceKey, mouseName, profile), defaults);
  }
  if (!syncEnabled && factory) {
    for (const zone of zones) {
      writeLightingEffectRecord(lightingEffectRecordKey(deviceKey, zone.zone, profile), {
        mode: factory.mode,
        color: factory.color ?? null,
        color2: null,
        speed: null,
        brightness: factory.brightness,
      });
    }
  }

  return { ok: true, profile, syncEnabled };
}

/** Gear Link's "reset all profiles", followed by dropping this browser's notes. */
export async function factoryResetAsusProfiles(
  { client, deviceKeys }: { client: AsusProfileOpsClient; deviceKeys: readonly string[] },
): Promise<FactoryResetResult> {
  const status = await client.readStatus();
  const mouseName = status.name;
  await client.factoryReset();

  const keys = [...new Set(deviceKeys.filter((key) => Boolean(key)))];
  for (const key of keys) {
    deleteDeviceRecordsByPrefix(ASUS_BUTTON_STORAGE_KEY, bindingRecordKey(key, mouseName));
    deleteDeviceRecord(CALIBRATION_STORAGE_KEY, calibrationRecordKey(key, mouseName));
    deleteDeviceRecord(LIGHTING_SYNC_STORAGE_KEY, key);
    deleteDeviceRecordsByPrefix(LIGHTING_EFFECT_STORAGE_KEY, `${key}\u0000`);
  }

  return { deviceKeys: keys };
}
