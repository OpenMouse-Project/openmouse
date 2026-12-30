import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";

export const BLADE_MODEL = "Zeromouse Blade II";

export interface SharedFamilyModel {
  readonly name: string;
  readonly brand: MouseStatus["brand"];
}

/**
 * Shared-PID/generic-string OEM families whose hardware descriptors do not
 * distinguish individual retail models. Keyed by `status.ui.family`.
 */
export const SHARED_FAMILY_MODELS: Readonly<Record<string, readonly SharedFamilyModel[]>> = {
  "finalmouse-ulx": [
    { name: "Finalmouse UltralightX", brand: "Finalmouse" },
    { name: BLADE_MODEL, brand: "Finalmouse" },
  ],
  "sades-a825": [
    { name: "Sades Kaze", brand: "Sades" },
    { name: "EvoFox Phantom Air", brand: "Amkette" },
    { name: "AJAZZ NJ08", brand: "AJAZZ" },
  ],
  "attackshark-1d57": [
    { name: "Attack Shark X3", brand: "Attack Shark" },
    { name: "Attack Shark R1", brand: "Attack Shark" },
    { name: "Attack Shark X6", brand: "Attack Shark" },
  ],
};

// Cable and receiver use different USB IDs for the same physical shell.
export const BLADE_SHELLS = [
  { color: "Carbon", mode: "Extreme", image: "zeromouse-blade-ii-carbon-extreme.png" },
  { color: "Carbon", mode: "Joined", image: "zeromouse-blade-ii-carbon-joined.png" },
  { color: "Mercury", mode: "Extreme", image: "zeromouse-blade-ii-mercury-extreme.png" },
  { color: "Mercury", mode: "Joined", image: "zeromouse-blade-ii-mercury-joined.png" },
] as const;

export function bladeShell() {
  const saved = loadSelectedDeviceModel(BLADE_MODEL);
  return BLADE_SHELLS.find((shell) => shell.image === saved) ?? BLADE_SHELLS[0];
}

export function sharedModelFamilyOf(status: MouseStatus | null | undefined): string | undefined {
  return status?.ui?.sharedModelFamily ?? status?.ui?.family;
}

const STORAGE_KEY = "openmouse-device-models-v1";
const sessionModels = new Map<string, string | null>();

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
  const key = sharedModelStorageKey(family, deviceRecordKey);
  if (sessionModels.has(key)) return sessionModels.get(key) ?? null;
  const map = readMap();
  return map[key] ?? null;
}

export function saveSelectedDeviceModel(
  family: string,
  modelName: string | null,
  deviceRecordKey?: string | null,
): boolean {
  const key = sharedModelStorageKey(family, deviceRecordKey);
  try {
    if (typeof localStorage === "undefined") {
      sessionModels.set(key, modelName);
      return false;
    }
    const map = readMap();
    if (!modelName) {
      delete map[key];
    } else {
      map[key] = modelName;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    sessionModels.delete(key);
    return true;
  } catch {
    sessionModels.set(key, modelName);
    return false;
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
  const match = resolveSharedFamilyModel(sharedModelFamilyOf(status), selectedName);
  if (!match) return status;
  return {
    ...status,
    brand: match.brand,
    name: match.name,
  };
}
