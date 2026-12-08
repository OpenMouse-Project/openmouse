import type { LogitechDisableKey } from "@openmouse/keyboard-protocol/logitech";

/**
 * Settings some Logitech keyboards forget when switched off (the K400 Plus
 * keeps only its tap-to-click switch). OpenMouse remembers what was last set
 * here, per keyboard model, and writes it again when the keyboard connects or
 * reconnects, as Logi Options+ does in the background.
 */
export interface LogitechRememberedSettings {
  fnInversion?: boolean;
  disabledKeys?: LogitechDisableKey[];
  /** Gesture id → enabled. */
  gestures?: Record<string, boolean>;
  pointerSpeed?: number;
}

export const LOGITECH_SETTINGS_STORAGE_KEY = "openmouse.logitechKeyboardSettings";

type Store = Pick<Storage, "getItem" | "setItem">;

function defaultStore(): Store | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readAll(store: Store | null): Record<string, LogitechRememberedSettings> {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(LOGITECH_SETTINGS_STORAGE_KEY) ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, LogitechRememberedSettings> : {};
  } catch {
    return {};
  }
}

const modelKey = (productId: number): string => productId.toString(16).padStart(4, "0");

export function rememberedLogitechSettings(productId: number, store: Store | null = defaultStore()): LogitechRememberedSettings {
  const raw: unknown = readAll(store)[modelKey(productId)];
  if (!raw || typeof raw !== "object") return {};
  const entry = raw as Record<string, unknown>;
  const out: LogitechRememberedSettings = {};
  if (typeof entry.fnInversion === "boolean") out.fnInversion = entry.fnInversion;
  if (Array.isArray(entry.disabledKeys) && entry.disabledKeys.every(key => typeof key === "string")) {
    out.disabledKeys = entry.disabledKeys as LogitechDisableKey[];
  }
  if (entry.gestures && typeof entry.gestures === "object" && !Array.isArray(entry.gestures)) {
    const gestures = Object.entries(entry.gestures).filter(([id, on]) => /^\d+$/.test(id) && typeof on === "boolean");
    if (gestures.length) out.gestures = Object.fromEntries(gestures) as Record<string, boolean>;
  }
  if (Number.isInteger(entry.pointerSpeed)) out.pointerSpeed = entry.pointerSpeed as number;
  return out;
}

export function rememberLogitechSetting(
  productId: number,
  change: LogitechRememberedSettings,
  store: Store | null = defaultStore(),
): void {
  const all = readAll(store);
  const current = all[modelKey(productId)] ?? {};
  const gestures = change.gestures ? { ...current.gestures, ...change.gestures } : current.gestures;
  all[modelKey(productId)] = { ...current, ...change, ...(gestures ? { gestures } : {}) };
  try {
    store?.setItem(LOGITECH_SETTINGS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the setting still applies, it just is not remembered.
  }
}
