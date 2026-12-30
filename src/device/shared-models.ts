import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import { isNoirKsnakeStatus } from "./noir.ts";

// Two WebHID receivers can have identical descriptors. Only a stable Bridge
// key can persist a K-snake selection safely across sessions.
const receiverModels = new WeakMap<object, string>();
export type ModelKey = string | object | null;

export const BLADE_MODEL = "Zeromouse Blade II";

export interface SharedFamilyModel {
  readonly name: string;
  readonly brand: MouseStatus["brand"];
  readonly dpi?: { minDpi: number; maxDpi: number; maxStages: number };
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
  // The Shadow X Pro receiver reports "USB Receiver" on the shared X11 PID.
  // The vendor panel (shadowxpro.yjx2012.com, mouse_info_p6) exposes five
  // stages even when GET_CONFIG returns a sixth 12000-DPI slot.
  ksnake: [
    { name: "K-snake X11", brand: "K-snake" },
    { name: "EvoFox Shadow X Pro", brand: "Amkette", dpi: { minDpi: 200, maxDpi: 6400, maxStages: 5 } },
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
  deviceRecordKey?: ModelKey,
): string | null {
  if (!family) return null;
  if (deviceRecordKey && typeof deviceRecordKey === "object") return receiverModels.get(deviceRecordKey) ?? null;
  const key = sharedModelStorageKey(family, deviceRecordKey);
  if (sessionModels.has(key)) return sessionModels.get(key) ?? null;
  const map = readMap();
  return map[key] ?? null;
}

export function saveSelectedDeviceModel(
  family: string,
  modelName: string | null,
  deviceRecordKey?: ModelKey,
): boolean {
  if (deviceRecordKey && typeof deviceRecordKey === "object") {
    if (modelName) receiverModels.set(deviceRecordKey, modelName);
    else receiverModels.delete(deviceRecordKey);
    return false;
  }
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

export function sharedModelDpiOptions(options: number[], status: MouseStatus | null): number[] {
  const limits = resolveSharedFamilyModel(status?.ui?.family, status?.name)?.dpi;
  if (!limits) return options;
  return options.filter((value) => value >= limits.minDpi && value <= limits.maxDpi);
}

export function applySharedModelOverride(
  status: MouseStatus | null,
  selectedName: string | null | undefined,
): MouseStatus | null {
  if (!status) return null;
  const match = resolveSharedFamilyModel(sharedModelFamilyOf(status), selectedName);
  if (!match || (status.ui?.family === "ksnake" && (status.brand !== "K-snake" || isNoirKsnakeStatus(status)))) return status;
  const editor = status.ui?.dpiStageEditor;
  if (match.dpi && editor && status.ui) {
    // Limit editor rows only. Single DPI and profile rollback need all slots.
    return {
      ...status,
      brand: match.brand,
      name: match.name,
      ui: {
        ...status.ui,
        defaultDisplayName: match.name,
        dpiStageEditor: { ...editor, ...match.dpi },
      },
    };
  }
  return {
    ...status,
    brand: match.brand,
    name: match.name,
  };
}
