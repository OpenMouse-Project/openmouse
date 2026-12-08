import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";

export interface SharedFamilyModel {
  readonly name: string;
  readonly brand: MouseStatus["brand"];
}

/**
 * Shared-PID/generic-string OEM families whose hardware descriptors do not
 * distinguish individual retail models. Keyed by `status.ui.family`.
 */
export const SHARED_FAMILY_MODELS: Readonly<Record<string, readonly SharedFamilyModel[]>> = {
  "sades-a825": [
    { name: "Sades Kaze", brand: "Sades" },
    { name: "EvoFox Phantom Air", brand: "Amkette" },
    { name: "AJAZZ NJ08", brand: "AJAZZ" },
  ],
};

const STORAGE_KEY = "openmouse-device-models-v1";

function readMap(): Record<string, string> {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function sharedModelStorageKey(family: string, deviceRecordKey?: string | null): string {
  return deviceRecordKey ? `${family}:${deviceRecordKey}` : family;
}

export function loadSelectedDeviceModel(
  family: string | undefined,
  deviceRecordKey?: string | null,
): string | null {
  if (!family) return null;
  const map = readMap();
  return map[sharedModelStorageKey(family, deviceRecordKey)] ?? null;
}

export function saveSelectedDeviceModel(
  family: string,
  modelName: string | null,
  deviceRecordKey?: string | null,
): void {
  try {
    if (typeof localStorage === "undefined") return;
    const map = readMap();
    const key = sharedModelStorageKey(family, deviceRecordKey);
    if (!modelName) {
      delete map[key];
    } else {
      map[key] = modelName;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or sandbox errors.
  }
}

export function resolveSharedFamilyModel(
  family: string | undefined,
  modelName: string | null | undefined,
): SharedFamilyModel | null {
  if (!family || !modelName) return null;
  const models = SHARED_FAMILY_MODELS[family];
  if (!models) return null;
  return models.find((entry) => entry.name === modelName) ?? null;
}

export function applySharedModelOverride(
  status: MouseStatus | null,
  selectedName: string | null | undefined,
): MouseStatus | null {
  if (!status) return null;
  const match = resolveSharedFamilyModel(status.ui?.family, selectedName);
  if (!match) return status;
  return {
    ...status,
    brand: match.brand,
    name: match.name,
  };
}
