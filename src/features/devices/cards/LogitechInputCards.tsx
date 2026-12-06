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

const KEY_LABELS: Readonly<Record<LogitechDisableKey, I18nKey>> = {
  capsLock: "kb.logitechDisableCapsLock",
  numLock: "kb.logitechDisableNumLock",
  scrollLock: "kb.logitechDisableScrollLock",
  insert: "kb.logitechDisableInsert",
  windows: "kb.logitechDisableWindows",
};

/** Pointer speed as a percentage of the normal scale factor. */
const percent = (scale: number): string => `${Math.round(scale * 100 / LOGITECH_POINTER_SCALE_NORMAL)}%`;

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
        const disabled = disabledKeys.disabled.includes(key);
        return <SwitchRow key={key} label={t(locale, KEY_LABELS[key])} disabled={busy} value={disabled}
          onChange={off => void control.applyKeyboardCommand({
            kind: "logitechDisabledKeys",
            keys: off ? [...disabledKeys.disabled, key] : disabledKeys.disabled.filter(entry => entry !== key),
          })} />;
      })}
      <p className="setting-note">{t(locale, "kb.logitechDisableKeysVolatile")}</p>
    </article> : null}
    {gestures.length || speed ? <article className="setting-card keyboard-workspace-card">
      <div className="setting-heading"><MousePointer2 aria-hidden /><h2>{t(locale, "kb.logitechTouchpad")}</h2></div>
      {speed ? <StepperSlider id="logitech-pointer-speed" label={t(locale, "kb.logitechPointerSpeed")}
        value={speed.value} min={speed.min} max={speed.max} step={8}
        scale={[percent(speed.min), percent(LOGITECH_POINTER_SCALE_NORMAL), percent(speed.max)]}
        formatValue={percent} disabled={busy}
        onCommit={value => control.applyKeyboardCommand({ kind: "logitechPointerSpeed", value })} /> : null}
      {gestures.map(gesture => <SwitchRow key={gesture.id} label={t(locale, GESTURE_LABELS.get(gesture.id)!)} disabled={busy}
        value={gesture.enabled}
        onChange={enabled => void control.applyKeyboardCommand({ kind: "logitechGesture", gesture: gesture.id, enabled })} />)}
      {anyVolatile ? <p className="setting-note">{t(locale, "kb.logitechTouchpadVolatile")}</p> : null}
    </article> : null}
  </>;
}
