import type { InterfaceLocale } from "../features/settings/interface-preferences";
import { t, type I18nKey } from "./index.ts";

const MOUSE_MODE_KEYS: Readonly<Record<string, I18nKey>> = {
  Off: "lighting.mode.off",
  Battery: "lighting.mode.battery",
  Static: "lighting.mode.static",
  Cycling: "lighting.mode.cycling",
  Wave: "lighting.mode.wave",
  Spectrum: "lighting.mode.spectrum",
  Reactive: "lighting.mode.reactive",
  "Breathing random": "lighting.mode.breathingRandom",
  "Breathing single": "lighting.mode.breathingSingle",
  "Breathing dual": "lighting.mode.breathingDual",
  Neon: "lighting.mode.neon",
  "Cycling Flash": "lighting.mode.cyclingFlash",
  "YOYO Ball": "lighting.mode.yoyoBall",
  "Single Flash": "lighting.mode.singleFlash",
  "Breathing Loop": "lighting.mode.breathingLoop",
  "Static DPI": "lighting.mode.staticDpi",
  "Breathing DPI": "lighting.mode.breathingDpi",
  "Single color flow": "lighting.mode.singleColorFlow",
  Marquee: "lighting.mode.marquee",
  Ring: "lighting.mode.ring",
  Buffer: "lighting.mode.buffer",
  Chase: "lighting.mode.chase",
};

/** Mouse lighting modes are protocol identifiers, so translate them only through this lookup. */
export function mouseLightingModeLabel(locale: InterfaceLocale, mode: string): string {
  const key = MOUSE_MODE_KEYS[mode];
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
