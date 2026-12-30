import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import { slxClickChoice, SLX_ULTRACLICK_STEPS, type SlxClickChoice, type SlxStatus } from "../../../device/finalmouse-slx.ts";
import type { AnalogTuning } from "../../../device/types";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { t } from "../../../i18n/index.ts";

export type Side = "left" | "right";
export type Scope = Side | "both";
export type ClickSetting = "press" | "reset" | "release";
export type Depth = [number | null, number | null];
export const sides = ["left", "right"] as const;
export const mm = (steps: number) => `${(steps / 100).toFixed(2)} mm`;
export const um = (v: number) => `${v} µm`;
export const releaseLabels = ["tmr.releaseNormal", "tmr.releaseEarly", "tmr.releaseLate"] as const;
export const indexOfSide = (side: Side) => side === "left" ? 0 : 1;
export const nameOfSide = (locale: InterfaceLocale, side: Side) => t(locale, side === "left" ? "map.buttonLeft" : "map.buttonRight");
export const yes = (locale: InterfaceLocale, value?: boolean | null) =>
  t(locale, value == null ? "diag.unknown" : value ? "common.on" : "common.off");
export function shared<T>(scope: Scope, left: T, right: T) {
  return scope === "left" ? left : scope === "right" ? right : left === right ? left : "mixed" as const;
}
// Two different pairs can both display as "mixed".
export function changed<T>(scope: Scope, left: T, right: T, liveLeft: T, liveRight: T) {
  return (scope !== "right" && left !== liveLeft) || (scope !== "left" && right !== liveRight);
}
export function slxSide(s: SlxStatus, side: Side, draftFrom?: SlxStatus) {
  const left = side === "left";
  const raw = left ? s.finalmouseClickModeL : s.finalmouseClickModeR;
  const flag = left ? s.finalmouseClickIntentL : s.finalmouseClickIntentR;
  // Both analog modes use the same mode byte. An absent flag is only
  // unambiguous on firmware known to predate Ultraclick.
  const knownFlag = flag != null && [0, 1, 2, 3].includes(flag);
  const legacy = flag == null && s.finalmouseUltraclickSupported === false;
  // A user can explicitly select analog from mechanical on a legacy device
  // without the mouse being able to report which analog mode is running.
  const selectedAnalog = flag == null && (left ? draftFrom?.finalmouseClickModeL : draftFrom?.finalmouseClickModeR) === 0;
  const mode = raw === 0 || (raw === 1 && (knownFlag || legacy || selectedAnalog)) ? slxClickChoice(raw, flag) : null;
  const analog = raw === 1;
  const ultra = mode === "ultraclick";
  const travel = left ? s.finalmouseTmrThrL : s.finalmouseTmrThrR;
  const reset = left ? s.finalmouseTmrHystL : s.finalmouseTmrHystR;
  const release = left ? s.finalmouseClickReleaseL : s.finalmouseClickReleaseR;
  return {
    mode, analog, ultra, uncalibrated: travel === 0,
    steps: ultra ? SLX_ULTRACLICK_STEPS : travel != null && travel >= 1 && travel <= 40 ? travel : null,
    reset: reset != null && reset >= 150 && reset <= 250 && reset % 10 === 0 ? reset : null,
    release: release != null && releaseLabels[release] ? release : null,
    intent: ultra ? true : flag === 0 ? true : flag === 1 ? false : null,
  };
}

export function slxModes(scope: Scope, left: SlxClickChoice | null, right: SlxClickChoice | null) {
  return scope === "both" && (left == null || right == null) ? null : shared(scope, left, right);
}

export const modeName = (l: InterfaceLocale, mode: SlxClickChoice | null | "mixed") =>
  t(l, mode === 0 ? "tmr.mechanical" : mode === 1 ? "tmr.analog"
    : mode === "ultraclick" ? "tmr.ultraclick" : mode === "mixed" ? "tmr.mixed" : "diag.unknown");

export function describeSlx(l: InterfaceLocale, s: MouseStatus, side: Side) {
  const b = slxSide(s, side);
  return {
    press: b.ultra || b.mode === 0 ? modeName(l, b.mode) : b.mode === 1 && b.steps != null ? mm(b.steps) : null,
    reset: b.mode === 0 ? t(l, "common.off") : b.analog && b.reset != null ? um(b.reset) : null,
    release: b.release == null ? null : t(l, releaseLabels[b.release]),
  };
}

export function describeHits(l: InterfaceLocale, b?: AnalogTuning) {
  return {
    press: b?.actuation == null ? null : String(b.actuation),
    reset: b?.rapidTriggerEnabled == null ? null : b.rapidTriggerEnabled
      ? `${yes(l, true)} · ${b.rapidTrigger}` : yes(l, false),
    release: b?.haptics == null ? null : b.haptics === 0 ? yes(l, false) : String(b.haptics),
  };
}

export function validDepth(left: number | null, right: number | null, hits: boolean): Depth {
  const check = (v: number | null) => v != null && Number.isFinite(v) && v >= 0 && v <= (hits ? 10 : 65534) ? v : null;
  return [check(left), check(right)];
}
