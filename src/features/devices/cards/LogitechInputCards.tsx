import type { ReactNode } from "react";
import { LOGITECH_POINTER_SCALE_NORMAL, type LogitechDisableKey, type LogitechKeyboardState } from "@openmouse/keyboard-protocol/logitech";
import { Keyboard, MousePointer2 } from "lucide-react";
import * as control from "../../../device/controller";
import { t, type I18nKey } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { StepperSlider, SwitchRow } from "../../../shared/ui";

/**
 * Gestures offered as settings, in display order. Tested on a K400 Plus:
 * the individual tap gestures (1, 2, 10, 30) toggle without effect (the
 * firmware does not flag them for a UI), and the edge swipes (64–67) and
 * pinch zoom (84) are Windows 8 charms that current Windows ignores. Tapping
 * follows gesture 34, the Fn + left click switch, so it is the only tap row.
 */
const GESTURE_LABELS: ReadonlyMap<number, I18nKey> = new Map([
  [45, "kb.logitechGestureNaturalScroll"],
  [43, "kb.logitechGestureVerticalScroll"],
  [42, "kb.logitechGestureHorizontalScroll"],
  [34, "kb.logitechGestureFnClick"],
]);
const GESTURE_ORDER = [...GESTURE_LABELS.keys()];
/** Gesture 34 is Fn + click suppression: enabled turns tapping off, so its switch shows the opposite. */
const INVERTED_GESTURES: ReadonlySet<number> = new Set([34]);

const KEY_LABELS: Readonly<Record<LogitechDisableKey, I18nKey>> = {
  capsLock: "kb.logitechDisableCapsLock",
  numLock: "kb.logitechDisableNumLock",
  scrollLock: "kb.logitechDisableScrollLock",
  insert: "kb.logitechDisableInsert",
  windows: "kb.logitechDisableWindows",
};

/** Pointer speed in whole percent of the normal scale factor, and back. */
const toPercent = (scale: number): number => Math.round(scale * 100 / LOGITECH_POINTER_SCALE_NORMAL);
const toScale = (percent: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, Math.round(percent * LOGITECH_POINTER_SCALE_NORMAL / 100)));
const percentText = (percent: number): string => `${percent}%`;
/**
 * The slider puts normal speed (100%) in the middle: the left half covers
 * the minimum to 100%, the right half 100% to the maximum. Dragging within
 * 4% of 100% snaps to it; the buttons and typed values do not snap.
 */
const POINTER_SNAP_PERCENT = 4;
function pointerTrack(min: number, max: number): { toPosition: (value: number) => number; fromPosition: (position: number) => number } {
  return {
    toPosition: value => value <= 100 ? (value - min) / (100 - min) / 2 : 0.5 + (value - 100) / (max - 100) / 2,
    fromPosition: (position) => {
      const value = Math.round(position <= 0.5 ? min + position * 2 * (100 - min) : 100 + (position - 0.5) * 2 * (max - 100));
      return Math.abs(value - 100) <= POINTER_SNAP_PERCENT ? 100 : value;
    },
  };
}
/** A typed percentage such as "150" or "150%"; the slider clamps it to the range. */
const parsePercent = (text: string): number | null => {
  const value = Number(text.replace(/%/g, "").replace(/,/g, ".").trim());
  return text.trim() && Number.isFinite(value) ? Math.round(value) : null;
};

export function LogitechInputCards({ locale, busy, status }: { locale: InterfaceLocale; busy: boolean; status: LogitechKeyboardState }): ReactNode {
  const disabledKeys = status.disabledKeys;
  const touchpad = status.touchpad;
  const gestures = (touchpad?.gestures.filter(gesture => GESTURE_LABELS.has(gesture.id)) ?? [])
    .sort((a, b) => GESTURE_ORDER.indexOf(a.id) - GESTURE_ORDER.indexOf(b.id));
  const speed = touchpad?.pointerSpeed;
  const anyVolatile = gestures.some(gesture => !gesture.persistent) || !!speed;
  return <>
    {disabledKeys?.supported.length ? <article className="setting-card keyboard-workspace-card">
      <div className="setting-heading"><Keyboard aria-hidden /><h2>{t(locale, "kb.logitechDisableKeys")}</h2></div>
      {disabledKeys.supported.map(key => {
        // On means the key works; off means the keyboard ignores it.
        const enabled = !disabledKeys.disabled.includes(key);
        return <SwitchRow key={key} label={t(locale, KEY_LABELS[key])} disabled={busy} value={enabled}
          onChange={on => void control.applyKeyboardCommand({
            kind: "logitechDisabledKeys",
            keys: on ? disabledKeys.disabled.filter(entry => entry !== key) : [...disabledKeys.disabled, key],
          })} />;
      })}
      <p className="setting-note">{t(locale, "kb.logitechDisableKeysVolatile")}</p>
    </article> : null}
    {gestures.length || speed ? <article className="setting-card keyboard-workspace-card">
      <div className="setting-heading"><MousePointer2 aria-hidden /><h2>{t(locale, "kb.logitechTouchpad")}</h2></div>
      {speed ? <StepperSlider id="logitech-pointer-speed" label={t(locale, "kb.logitechPointerSpeed")}
        value={toPercent(speed.value)} min={toPercent(speed.min)} max={toPercent(speed.max)} step={1}
        scale={[percentText(toPercent(speed.min)), "100%", percentText(toPercent(speed.max))]}
        formatValue={percentText} disabled={busy} parseReadout={parsePercent}
        track={toPercent(speed.min) < 100 && toPercent(speed.max) > 100 ? pointerTrack(toPercent(speed.min), toPercent(speed.max)) : undefined}
        scaleAt={[toPercent(speed.min), 100, toPercent(speed.max)]}
        onCommit={percent => control.applyKeyboardCommand({ kind: "logitechPointerSpeed", value: toScale(percent, speed.min, speed.max) })} /> : null}
      {gestures.map(gesture => <SwitchRow key={gesture.id} label={t(locale, GESTURE_LABELS.get(gesture.id)!)} disabled={busy}
        value={INVERTED_GESTURES.has(gesture.id) ? !gesture.enabled : gesture.enabled}
        onChange={on => void control.applyKeyboardCommand({
          kind: "logitechGesture", gesture: gesture.id, enabled: INVERTED_GESTURES.has(gesture.id) ? !on : on,
        })} />)}
      {anyVolatile ? <p className="setting-note">{t(locale, "kb.logitechTouchpadVolatile")}</p> : null}
    </article> : null}
  </>;
}
