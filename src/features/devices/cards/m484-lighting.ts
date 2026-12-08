import { t, tp, type I18nKey } from "../../../i18n/index.ts";
import type { InterfaceLocale } from "../../settings/interface-preferences.ts";

const EFFECT_NAMES: Readonly<Record<number, I18nKey>> = {
  0: "kb.arbEffect1", 1: "rgb.effect.breath", 2: "rgb.effect.wave",
  3: "kb.m484.effectNeon", 4: "kb.m484.effectRadar", 6: "kb.m484.effectReactive",
  7: "kb.m484.effectAurora", 8: "kb.m484.effectRipple", 9: "kb.m484.effectTwinkle",
  10: "kb.custom", 11: "kb.m484.effectCross", 12: "kb.m484.effectSpeedResponse",
  14: "kb.m484.effectAutoRipple", 15: "kb.m484.effectStriation", 16: "kb.m484.effectFireworks",
};

export function m484LightingEffectLabel(locale: InterfaceLocale, effect: number): string {
  const name = EFFECT_NAMES[effect];
  return name ? t(locale, name) : `${t(locale, "kb.vendorMode")} ${effect}`;
}

const DIRECTIONS: readonly I18nKey[] = [
  "kb.m484.directionRight", "kb.m484.directionLeft", "kb.m484.directionUp", "kb.m484.directionDown",
  "kb.m484.directionOutward", "kb.m484.directionInward",
];

export function m484LightingDirectionLabel(locale: InterfaceLocale, effect: number, direction: number): string {
  const name = effect === 4 && direction === 6 ? "kb.m484.directionClockwise"
    : effect === 4 && direction === 7 ? "kb.m484.directionCounterclockwise"
    : DIRECTIONS[effect === 15 && (direction === 6 || direction === 7) ? direction - 6 : direction];
  return name ? t(locale, name)
    : tp(locale, "kb.m484.directionNumber", { n: new Intl.NumberFormat(locale).format(direction + 1) });
}
