import type { InterfaceLocale } from "../features/settings/interface-preferences";
import { t } from "./index";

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
