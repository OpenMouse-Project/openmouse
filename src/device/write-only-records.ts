/**
 * Browser-local notes for device state the hardware never reports back.
 *
 * Surface calibration and the Harpe Ace Mini button map are write-only: the
 * mouse acknowledges a write but cannot be asked what it stored. Keeping the
 * last write in localStorage stops a reload from turning a real write into a
 * false "unknown", and every reader here returns nothing rather than inventing
 * a value when the record is missing, corrupt or for another device.
 */
import type {
  AsusButtonAction,
  AsusButtonName,
  AsusMouseAction,
  AsusMultimediaAction,
} from "@openmouse/protocol/drivers/mouse-types";
import { isAsusKeyboardUsage } from "./asus-keyboard-usage.ts";

export type CalibrationRecord = { result: string; at: string };
export const CALIBRATION_STORAGE_KEY = "openmouse-calibration-v1";

export type AsusButtonBindings = Partial<Record<AsusButtonName, AsusButtonAction>>;
export const ASUS_BUTTON_STORAGE_KEY = "openmouse-asus-buttons-v1";

const MOUSE_ACTIONS: readonly AsusMouseAction[] = [
  "left",
  "right",
  "wheel",
  "back",
  "forward",
  "dpiSwitch",
  "sniper",
  "wheelUp",
  "wheelDown",
  "doubleClick",
];

const MULTIMEDIA_ACTIONS: readonly AsusMultimediaAction[] = [
  "volumeUp",
  "volumeDown",
  "mute",
  "playPause",
  "previous",
  "next",
  "stop",
];

/** Parsed records kept for this session, so a re-render does not re-read storage. */
const cache = new Map<string, unknown>();

function cacheKey(storageKey: string, key: string): string {
  return `${storageKey}\u0000${key}`;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** All records under one storage key; a corrupt or non-object payload reads as empty. */
function storedRecords(storageKey: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(storage()?.getItem(storageKey) ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {};
  } catch {
    return {};
  }
}

export function readDeviceRecord<T>(
  storageKey: string,
  key: string,
  parse: (value: unknown) => T | null,
): T | null {
  if (!key) return null;
  const cached = cacheKey(storageKey, key);
  if (cache.has(cached)) return cache.get(cached) as T;
  const value = storedRecords(storageKey)[key];
  if (value === undefined) return null;
  const record = parse(value);
  if (record === null) return null;
  cache.set(cached, record);
  return record;
}

export function writeDeviceRecord<T>(storageKey: string, key: string, value: T): void {
  if (!key) return;
  cache.set(cacheKey(storageKey, key), value);
  try {
    storage()?.setItem(storageKey, JSON.stringify({ ...storedRecords(storageKey), [key]: value }));
  } catch {
    // Blocked storage keeps the in-memory record for this session only.
  }
}

export function deleteDeviceRecord(storageKey: string, key: string): void {
  if (!key) return;
  cache.delete(cacheKey(storageKey, key));
  try {
    const records = storedRecords(storageKey);
    if (!(key in records)) return;
    delete records[key];
    storage()?.setItem(storageKey, JSON.stringify(records));
  } catch {
    // Blocked storage keeps the stored copy; the card still drops it for this session.
  }
}

/** Removes every record whose key starts with `prefix`, e.g. all profiles of one device. */
export function deleteDeviceRecordsByPrefix(storageKey: string, prefix: string): void {
  if (!prefix) return;
  const cachedPrefix = `${storageKey}\u0000${prefix}`;
  for (const key of [...cache.keys()]) {
    if (key.startsWith(cachedPrefix)) cache.delete(key);
  }
  try {
    const records = storedRecords(storageKey);
    let changed = false;
    for (const key of Object.keys(records)) {
      if (key.startsWith(prefix)) {
        delete records[key];
        changed = true;
      }
    }
    if (changed) storage()?.setItem(storageKey, JSON.stringify(records));
  } catch {
    // Blocked storage keeps the stored copy; the card still drops it for this session.
  }
}

/**
 * The first record found under `keys`, in order. Cards pass the stable device
 * key first and the identity key the app stored under before that change, so
 * an update never turns a real write into a false "unknown".
 */
export function readDeviceRecordAny<T>(
  storageKey: string,
  keys: string | readonly string[],
  parse: (value: unknown) => T | null,
): T | null {
  for (const key of typeof keys === "string" ? [keys] : keys) {
    const record = readDeviceRecord(storageKey, key, parse);
    if (record !== null) return record;
  }
  return null;
}

/** Tests only: forget the in-memory copies so the next read goes to storage. */
export function resetDeviceRecordsForTests(): void {
  cache.clear();
}

export function calibrationRecordKey(deviceKey: string, mouseName: string): string {
  return `${deviceKey}\u0000${mouseName}`;
}

export function parseCalibrationRecord(value: unknown): CalibrationRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { result, at } = value as Partial<CalibrationRecord>;
  if (typeof result !== "string" || typeof at !== "string" || !Number.isFinite(Date.parse(at))) return null;
  return { result, at };
}

export function readCalibrationRecord(key: string | readonly string[]): CalibrationRecord | null {
  return readDeviceRecordAny(CALIBRATION_STORAGE_KEY, key, parseCalibrationRecord);
}

export function writeCalibrationRecord(key: string, record: CalibrationRecord): void {
  writeDeviceRecord(CALIBRATION_STORAGE_KEY, key, record);
}

export function deleteCalibrationRecord(key: string): void {
  deleteDeviceRecord(CALIBRATION_STORAGE_KEY, key);
}

/**
 * Assignments are stored per onboard profile: the same mouse keeps a different
 * map in each profile, so the profile index is part of the key. Records written
 * before this split have no suffix and belong to profile 1.
 */
export function bindingRecordKey(deviceKey: string, mouseName: string, profile: number | null = null): string {
  const key = `${deviceKey}\u0000${mouseName}`;
  return profile === null ? key : `${key}\u0000p${profile}`;
}

export function isBindingAction(value: unknown): value is AsusButtonAction {
  if (!value || typeof value !== "object") return false;
  const action = value as { type?: unknown; action?: unknown; usage?: unknown };
  if (action.type === "default" || action.type === "disabled") return true;
  if (action.type === "mouse") {
    return typeof action.action === "string" && (MOUSE_ACTIONS as readonly string[]).includes(action.action);
  }
  if (action.type === "keyboard") {
    return typeof action.usage === "number" && isAsusKeyboardUsage(action.usage);
  }
  if (action.type === "multimedia") {
    return typeof action.action === "string" && (MULTIMEDIA_ACTIONS as readonly string[]).includes(action.action);
  }
  return false;
}

export function parseButtonBindings(value: unknown, buttons: readonly AsusButtonName[]): AsusButtonBindings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const bindings: AsusButtonBindings = {};
  for (const button of buttons) {
    const action = (value as Record<string, unknown>)[button];
    if (isBindingAction(action)) bindings[button] = action;
  }
  return bindings;
}

export function readBindingRecord(key: string | readonly string[], buttons: readonly AsusButtonName[]): AsusButtonBindings {
  return readDeviceRecordAny(
    ASUS_BUTTON_STORAGE_KEY,
    key,
    (value) => {
      const bindings = parseButtonBindings(value, buttons);
      // An empty object is not a usable record; fall through to the legacy key.
      return Object.keys(bindings).length > 0 ? bindings : null;
    },
  ) ?? {};
}

export function writeBindingRecord(key: string, bindings: AsusButtonBindings): void {
  writeDeviceRecord(ASUS_BUTTON_STORAGE_KEY, key, bindings);
}

export type LightingEffectMemory = {
  mode: string;
  color: string | null;
  color2: string | null;
  speed: number | null;
  brightness: number | null;
};
export const LIGHTING_EFFECT_STORAGE_KEY = "openmouse-lighting-effect-v1";
export const LIGHTING_SYNC_STORAGE_KEY = "openmouse-lighting-sync-v1";

/**
 * The master switch stores Off as brightness 0 with a black colour, so the
 * effect the user actually picked is lost once the lights go out. Remember the
 * last visible effect per device, zone and onboard profile so switching back on
 * restores a real effect instead of inventing one.
 */
export function lightingEffectRecordKey(deviceKey: string, zone: string, profile: number | null): string {
  const key = `${deviceKey}\u0000${zone}`;
  return profile === null ? key : `${key}\u0000p${profile}`;
}

function parseLightingEffect(value: unknown): LightingEffectMemory | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.mode !== "string" || record.mode === "" || record.mode === "Off") return null;
  return {
    mode: record.mode,
    color: typeof record.color === "string" ? record.color : null,
    color2: typeof record.color2 === "string" ? record.color2 : null,
    speed: typeof record.speed === "number" && Number.isFinite(record.speed) ? record.speed : null,
    brightness: typeof record.brightness === "number" && Number.isFinite(record.brightness) ? record.brightness : null,
  };
}

export function readLightingEffectRecord(key: string): LightingEffectMemory | null {
  return readDeviceRecord(LIGHTING_EFFECT_STORAGE_KEY, key, parseLightingEffect);
}

export function writeLightingEffectRecord(key: string, record: LightingEffectMemory): void {
  writeDeviceRecord(LIGHTING_EFFECT_STORAGE_KEY, key, record);
}

/**
 * Aura Sync / Windows Dynamic Lighting is a device-wide switch with no read
 * command, so the driver falls back to "off" after every reload. Keeping the
 * last choice per device lets the card keep showing it until the user changes
 * something that forces the onboard effect back.
 */
export function readLightingSyncRecord(key: string): boolean | null {
  return readDeviceRecord(
    LIGHTING_SYNC_STORAGE_KEY,
    key,
    (value) => typeof value === "boolean" ? value : null,
  );
}

export function writeLightingSyncRecord(key: string, enabled: boolean): void {
  writeDeviceRecord(LIGHTING_SYNC_STORAGE_KEY, key, enabled);
}
