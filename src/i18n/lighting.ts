import type { InterfaceLocale } from "../features/settings/interface-preferences";
import { t, type I18nKey } from "./index";

/**
 * Wire names for lighting modes. They stay in the driver, so this maps each
 * known name to its message id and falls back to the wire name if a new mode
 * appears before the catalog catches up.
 */
const MODE_KEYS: Record<string, I18nKey> = {
  Off: "lighting.mode.off",
  Static: "lighting.mode.static",
  "Breathing single": "lighting.mode.breathing",
  "Breathing dual": "lighting.mode.breathingDual",
  "Breathing random": "lighting.mode.breathingRandom",
  Cycling: "lighting.mode.cycling",
  Spectrum: "lighting.mode.spectrum",
  Reactive: "lighting.mode.reactive",
  Wave: "lighting.mode.wave",
  Battery: "lighting.mode.battery",
};

export function lightingModeLabel(locale: InterfaceLocale, mode: string): string {
  const key = MODE_KEYS[mode];
  return key ? t(locale, key) : mode;
}

export function lightingColorPresetsLabel(locale: InterfaceLocale): string {
  return t(locale, "lighting.colors.standard");
}

export function lightingCustomColorsCopy(locale: InterfaceLocale): {
  title: string;
  add: string;
  remove: string;
} {
  return {
    title: t(locale, "lighting.colors.custom"),
    add: t(locale, "lighting.colors.add"),
    remove: t(locale, "lighting.colors.remove"),
  };
}

export function lightingSyncCopy(locale: InterfaceLocale): {
  title: string;
  device: string;
  system: string;
  deviceNote: string;
  systemNote: string;
} {
  return {
    title: t(locale, "lighting.sync.title"),
    device: t(locale, "lighting.sync.device"),
    system: t(locale, "lighting.sync.system"),
    deviceNote: t(locale, "lighting.sync.deviceNote"),
    systemNote: t(locale, "lighting.sync.systemNote"),
  };
}
