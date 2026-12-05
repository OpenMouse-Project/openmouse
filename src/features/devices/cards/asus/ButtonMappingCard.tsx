import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Info, Keyboard as KeyboardGlyph } from "lucide-react";
import * as control from "../../../../device/controller";
import type { ControlSnapshot } from "../../../../device/types";
import { t, tp, type I18nKey } from "../../../../i18n/index";
import { keyName, usageForCode } from "../../../buttons/logitech-commands";
import {
  ASUS_KEYBOARD_HEIGHT,
  ASUS_KEYBOARD_KEYS,
  ASUS_KEYBOARD_LAYOUTS,
  ASUS_KEYBOARD_WIDTH,
  legendFor,
  type AsusKeyboardKey,
} from "./keyboard-layout";
import {
  bindingRecordKey,
  readBindingRecord,
  writeBindingRecord,
  type AsusButtonBindings as Bindings,
} from "../../../../device/write-only-records";
import {
  HARPE_ACE_MINI_GUIDE_TITLE,
  HARPE_ACE_MINI_SHORTCUTS,
  guideText,
} from "./shortcut-guide";
import type {
  AsusButtonAction,
  AsusButtonName,
  AsusMouseAction,
  AsusMultimediaAction,
} from "@openmouse/protocol/drivers/mouse-types";

/** The physical control a row belongs to; the wheel owns three rows. */
const CONTROL_LABEL: Record<AsusButtonName, I18nKey> = {
  left: "adv.leftButton",
  right: "adv.rightButton",
  wheel: "asus.controlWheel",
  back: "asus.controlBack",
  forward: "asus.controlForward",
  wheelUp: "asus.controlWheelUp",
  wheelDown: "asus.controlWheelDown",
  dpiSwitch: "asus.dpiSwitch",
};

/** What each control does out of the box, kept visible so a remap never hides it. */
const DEFAULT_LABEL: Record<AsusButtonName, I18nKey> = {
  left: "asus.defaultLeft",
  right: "asus.defaultRight",
  wheel: "map.middleClick",
  back: "asus.defaultBack",
  forward: "map.buttonForward",
  wheelUp: "adv.scrollUp",
  wheelDown: "adv.scrollDown",
  dpiSwitch: "asus.dpiSwitch",
};

const ACTION_LABEL: Record<AsusMouseAction, I18nKey> = {
  left: "tmr.leftClick",
  right: "tmr.rightClick",
  wheel: "map.middleClick",
  back: "common.back",
  forward: "map.buttonForward",
  dpiSwitch: "asus.dpiSwitch",
  sniper: "asus.sniper",
  wheelUp: "adv.scrollUp",
  wheelDown: "adv.scrollDown",
  doubleClick: "map.doubleClick",
};

const MULTIMEDIA_LABEL: Record<AsusMultimediaAction, I18nKey> = {
  volumeUp: "prof.volUp",
  volumeDown: "prof.volDown",
  mute: "prof.mute",
  playPause: "prof.playPause",
  previous: "prof.prevTrack",
  next: "prof.nextTrack",
  stop: "map.stop",
};

/**
 * Where each button sits on `public/devices/asus-rog-harpe-ace-mini.png`.
 * Positions are fractions of the artwork. The three wheel actions share the
 * wheel dot and route through a vertical bus beside the mouse, so their labels
 * can sit well below the wheel instead of stacking on top of each other.
 */
const SPOTS: Readonly<Record<AsusButtonName, {
  x: number;
  y: number;
  labelY: number;
  side: "left" | "right";
  bus?: boolean;
  elbow?: boolean;
  bend?: number;
}>> = {
  left: { x: 0.38, y: 0.285, labelY: 0.26, side: "left", elbow: true },
  forward: { x: 0.295, y: 0.39, labelY: 0.39, side: "left" },
  back: { x: 0.3, y: 0.51, labelY: 0.51, side: "left" },
  right: { x: 0.62, y: 0.285, labelY: 0.26, side: "right", elbow: true },
  // The wheel drops along the button seam and runs under the right button
  // before joining the label trunk, so no leader crosses another.
  wheelUp: { x: 0.5, y: 0.25, labelY: 0.64, side: "right", bus: true, bend: 0.47 },
  wheel: { x: 0.5, y: 0.25, labelY: 0.78, side: "right", bus: true, bend: 0.47 },
  wheelDown: { x: 0.5, y: 0.25, labelY: 0.92, side: "right", bus: true, bend: 0.47 },
  // The bottom DPI switch sits on the base, below the wheel bus labels.
  dpiSwitch: { x: 0.5, y: 0.72, labelY: 0.72, side: "left" },
};

type Category = "mouse" | "keyboard" | "multimedia" | "disabled";

const CATEGORY_LABEL: Record<Category, I18nKey> = {
  mouse: "asus.mouseFunction",
  keyboard: "asus.keyboardFunction",
  multimedia: "asus.multimediaFunction",
  disabled: "tmr.disabled",
};

/** The board's geometry is data; the only inline styles are positions in key units (`--u` is one unit in pixels). */
function boardStyle(): CSSProperties {
  return {
    "--u": `clamp(16px, calc(100cqw / ${ASUS_KEYBOARD_WIDTH}), 38px)`,
    position: "relative",
    width: `calc(${ASUS_KEYBOARD_WIDTH} * var(--u))`,
    height: `calc(${ASUS_KEYBOARD_HEIGHT} * var(--u))`,
    marginInline: "auto",
  } as CSSProperties;
}

function keyStyle(key: AsusKeyboardKey): CSSProperties {
  return {
    position: "absolute",
    left: `calc(${key.x} * var(--u))`,
    top: `calc(${key.y} * var(--u))`,
    width: `calc(${key.w} * var(--u) - 4px)`,
    height: `calc(${key.h ?? 1} * var(--u) - 4px)`,
    margin: "2px",
    minHeight: 0,
    padding: "2px",
    boxSizing: "border-box",
    overflowWrap: "normal",
    whiteSpace: "nowrap",
    lineHeight: 1.1,
    fontSize: "clamp(6px, calc(var(--u) * 0.32), 11px)",
  } as CSSProperties;
}

/*
 * The mouse never reports its button assignments, so the card keeps only a
 * note of what this browser last wrote. Persisted per device so a reload does
 * not turn a real write into a false "unknown" row; it never pretends to be a
 * read-back.
 */

function categoryFor(action: AsusButtonAction | undefined): Category {
  if (!action || action.type === "default") return "mouse";
  return action.type;
}

/** Current assignment, with "default" spelled out as the factory action. */
function valueText(
  locale: ControlSnapshot["preferences"]["locale"],
  button: AsusButtonName,
  action: AsusButtonAction | undefined,
  legend: (usage: number) => string,
): string {
  if (!action) return t(locale, "diag.unknown");
  switch (action.type) {
    case "default":
      return t(locale, DEFAULT_LABEL[button]);
    case "disabled":
      return t(locale, "tmr.disabled");
    case "mouse":
      return t(locale, ACTION_LABEL[action.action]);
    case "multimedia":
      return t(locale, MULTIMEDIA_LABEL[action.action]);
    case "keyboard":
      return legend(action.usage);
  }
}

/**
 * Gear Link's top-down button map for the ASUS firmware that accepts `51 21`.
 * Assignments are written and saved as soon as they are chosen (the app never
 * stages them), and the mouse is write-only, so labels come from this browser's
 * own record rather than a device read.
 */
export function AsusButtonMappingCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  const buttons = status?.asusButtons?.buttons;
  const locale = snapshot.preferences.locale;
  const deviceKey = snapshot.activeDeviceRecordKey ?? snapshot.activeDeviceKey ?? status?.name ?? "";
  const legacyDeviceKey = snapshot.activeDeviceKey ?? status?.name ?? "";
  const mouseName = status?.name ?? "";
  // Each onboard profile holds its own map, so the record follows the active
  // profile. A null profile (not read yet) keeps the device-level key.
  const profile = typeof status?.activeProfile === "number" ? status.activeProfile : null;
  const recordKey = deviceKey && mouseName && buttons ? bindingRecordKey(deviceKey, mouseName, profile) : "";
  // Records written before the stable device path existed sit under the
  // identity key, and records written before the profile split sit under the
  // device-only key. Both belong to profile 1 (`activeProfile` is 1-based), so
  // only read them there; otherwise every profile would inherit its map.
  const legacyRecordKeys = profile === null || profile === 1
    ? [
      deviceKey ? bindingRecordKey(deviceKey, mouseName) : "",
      legacyDeviceKey && legacyDeviceKey !== deviceKey ? bindingRecordKey(legacyDeviceKey, mouseName) : "",
    ].filter((key) => key && key !== recordKey)
    : [];
  const readKeys = recordKey ? [recordKey, ...legacyRecordKeys] : [];
  const readKeysId = readKeys.join("\n");
  const [bindings, setBindings] = useState<Bindings>(() =>
    buttons ? readBindingRecord(readKeys, buttons) : {});
  const [selected, setSelected] = useState<AsusButtonName | null>(null);
  const [category, setCategory] = useState<Category>("mouse");
  const [recording, setRecording] = useState<AsusButtonName | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [layoutId, setLayoutId] = useState("us");
  const [shortcutGuideOpen, setShortcutGuideOpen] = useState(false);
  const [guideGroup, setGuideGroup] = useState(HARPE_ACE_MINI_SHORTCUTS[0]?.id ?? "");
  const guideScroll = useRef<HTMLDivElement>(null);
  // Latest values for async work: the click that starts a write may be followed
  // by a device switch or another write before the promise settles.
  const recordKeyRef = useRef(recordKey);
  recordKeyRef.current = recordKey;
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;
  // While smooth scrolling a guide section into view, keep the scroll-spy from
  // flipping the nav through every group it passes.
  const guideMuteUntil = useRef(0);
  const guideTriggerRef = useRef<HTMLButtonElement>(null);
  const guideDialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!buttons) return;
    setBindings(readBindingRecord(readKeys, buttons));
    setSelected(null);
    setCategory("mouse");
    setRecording(null);
    setKeyboardOpen(false);
    setConfirmReset(false);
    // readKeysId stands in for the key list, which is rebuilt on every render.
    // Profile actions can rewrite the same records, so re-read on their revision.
  }, [readKeysId, snapshot.deviceRecordsRevision]);

  useEffect(() => {
    if (recording === null || keyboardOpen) return;
    let handled = false;
    const onKey = (event: KeyboardEvent): void => {
      if (handled) return;
      event.preventDefault();
      if (event.code === "Escape" && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) {
        handled = true;
        setRecording(null);
        return;
      }
      const usage = usageForCode(event.code);
      if (usage === null) return;
      handled = true;
      setRecording(null);
      void writeBinding(recording, { type: "keyboard", usage });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording, keyboardOpen]);

  // Esc closes the virtual keyboard, unless it is already cancelling a capture.
  useEffect(() => {
    if (!keyboardOpen || recording !== null) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setKeyboardOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyboardOpen, recording]);

  // Esc closes the guide, which takes focus when it opens and hands it back on
  // close.
  useEffect(() => {
    if (!shortcutGuideOpen) return;
    guideDialogRef.current?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setShortcutGuideOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      guideTriggerRef.current?.focus();
    };
  }, [shortcutGuideOpen]);

  // Keeps the guide's left nav in step with the section being scrolled, like
  // Gear Link: the last heading above the top edge wins, and the bottom of the
  // list selects the final group even if its heading never reaches the top.
  useEffect(() => {
    if (!shortcutGuideOpen) return;
    const container = guideScroll.current;
    if (!container) return;
    let frame = 0;
    const sync = (): void => {
      frame = 0;
      if (performance.now() < guideMuteUntil.current) return;
      if (container.scrollHeight <= container.clientHeight + 2) {
        setGuideGroup(HARPE_ACE_MINI_SHORTCUTS[0]?.id ?? "");
        return;
      }
      const bounds = container.getBoundingClientRect();
      let current = HARPE_ACE_MINI_SHORTCUTS[0]?.id ?? "";
      let best = 0;
      for (const group of HARPE_ACE_MINI_SHORTCUTS) {
        const section = container.querySelector<HTMLElement>(`[data-guide="${group.id}"]`);
        if (!section) continue;
        const rect = section.getBoundingClientRect();
        // The section filling most of the panel is what the reader is on; this
        // keeps short groups (like BLE) reachable when the list barely scrolls.
        const visible = Math.min(rect.bottom, bounds.bottom) - Math.max(rect.top, bounds.top);
        if (visible >= best) {
          best = visible;
          current = group.id;
        }
      }
      // The last group is shorter than its neighbour, so it would never win on
      // area alone; reaching the end of the list is its own signal.
      if (container.scrollTop + container.clientHeight >= container.scrollHeight - 8) {
        current = HARPE_ACE_MINI_SHORTCUTS[HARPE_ACE_MINI_SHORTCUTS.length - 1]?.id ?? current;
      }
      setGuideGroup((previous) => (previous === current ? previous : current));
    };
    const onScroll = (): void => {
      if (!frame) frame = requestAnimationFrame(sync);
    };
    container.addEventListener("scroll", onScroll, { passive: true });
    sync();
    return () => {
      container.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [shortcutGuideOpen]);

  if (!status || !buttons) return null;
  const buttonList = buttons;

  const fixed = new Set(status.asusButtons?.fixedButtons ?? []);
  const actions = status.asusButtons?.mouseActions ?? [];
  const multimediaActions = status.asusButtons?.multimediaActions ?? [];
  const busy = snapshot.settingInProgress || Boolean(snapshot.pending?.busy);
  const spots = (Object.keys(SPOTS) as AsusButtonName[]).filter((button) => buttonList.includes(button));
  // The wheel actions share the wheel's dot, so only the buttons that draw a
  // dot get a number; numbering the whole list would skip 5 and 7.
  const dotSpots: AsusButtonName[] = spots.filter((button) => button !== "wheelUp" && button !== "wheelDown");
  const layout = ASUS_KEYBOARD_LAYOUTS.find((entry) => entry.id === layoutId) ?? ASUS_KEYBOARD_LAYOUTS[0];
  // Labels follow the chosen layout: the stored byte is the US usage, the
  // printed legend is whatever that physical key shows on this board.
  const boardByUsage = new Map(ASUS_KEYBOARD_KEYS.map((key) => [key.usage, key]));
  const displayKey = (usage: number): string => {
    // Named keys keep the official label even when the cap prints a shorter
    // legend (L-Alt, Backspace, Caps Lock). Single-character legends follow
    // the layout, so an AZERTY cap still shows the letter printed on it.
    const official = keyName(usage);
    if (official.length > 1 && !official.startsWith("Key 0x")) return official;
    const key = boardByUsage.get(usage);
    return key ? legendFor(layout, key) : official;
  };
  const selectedBinding = selected ? bindings[selected] : undefined;
  const keyboardDialogOpen = keyboardOpen && selected !== null && category === "keyboard" && !fixed.has(selected);

  function selectButton(button: AsusButtonName): void {
    setSelected(button);
    setCategory(categoryFor(bindings[button]));
    if (recording !== null && recording !== button) setRecording(null);
  }

  async function writeBinding(button: AsusButtonName, action: AsusButtonAction): Promise<void> {
    const ok = await control.applyAsusButtonBinding(button, action);
    if (!ok) return;
    // A device switch during the write must not land the record on another mouse.
    if (recordKeyRef.current !== recordKey) return;
    const next = { ...bindingsRef.current, [button]: action };
    bindingsRef.current = next;
    setBindings(next);
    writeBindingRecord(recordKeyRef.current, next);
  }

  async function resetAll(): Promise<void> {
    const ok = await control.resetAsusButtonBindings();
    if (!ok) return;
    if (recordKeyRef.current !== recordKey) return;
    const next: Bindings = {};
    for (const button of buttonList) next[button] = { type: "default" };
    bindingsRef.current = next;
    setBindings(next);
    writeBindingRecord(recordKeyRef.current, next);
    setRecording(null);
    setKeyboardOpen(false);
    if (selected) setCategory("mouse");
  }

  function panel(): ReactNode {
    if (!selected) {
      return <p className="asus-panel-empty">{t(locale, "asus.pickButton")}</p>;
    }

    const label = t(locale, CONTROL_LABEL[selected]);
    const binding = bindings[selected];
    const head = (
      <div className="asus-panel-head">
        <strong>{label}</strong>
        <span>{tp(locale, "common.current", { v: valueText(locale, selected, binding, displayKey) })}</span>
        {binding && binding.type !== "default" ? (
          <span className="asus-panel-default">
            {t(locale, "asus.default")}
            {": "}
            {t(locale, DEFAULT_LABEL[selected])}
          </span>
        ) : null}
      </div>
    );

    if (fixed.has(selected)) {
      return (
        <>
          {head}
          <p className="field-note">{t(locale, "asus.leftLocked")}</p>
        </>
      );
    }

    return (
      <>
        {head}
        {category === "mouse" ? (
          <div className="asus-action-grid">
            {actions.map((action) => (
              <button
                key={action}
                type="button"
                className="asus-action"
                aria-pressed={binding?.type === "mouse" && binding.action === action}
                disabled={busy}
                onClick={() => void writeBinding(selected, { type: "mouse", action })}
              >
                {t(locale, ACTION_LABEL[action])}
              </button>
            ))}
          </div>
        ) : null}
        {category === "multimedia" ? (
          <div className="asus-action-grid">
            {multimediaActions.map((action) => (
              <button
                key={action}
                type="button"
                className="asus-action"
                aria-pressed={binding?.type === "multimedia" && binding.action === action}
                disabled={busy}
                onClick={() => void writeBinding(selected, { type: "multimedia", action })}
              >
                {t(locale, MULTIMEDIA_LABEL[action])}
              </button>
            ))}
          </div>
        ) : null}
        {category === "keyboard" ? (
          <div className="asus-keyboard-function">
            <p className="asus-keyboard-desc">{t(locale, "asus.keyboardFunctionNote")}</p>
            <div className="asus-keyboard-controls">
              <button
                type="button"
                className={`asus-keybox${recording === selected ? " is-recording" : ""}${binding?.type === "keyboard" ? "" : " is-empty"}`}
                aria-pressed={recording === selected}
                disabled={busy}
                onClick={() => setRecording(recording === selected ? null : selected)}
              >
                {recording === selected
                  ? t(locale, "asus.pressKey")
                  : binding?.type === "keyboard"
                    ? displayKey(binding.usage)
                    : t(locale, "asus.pressKey")}
              </button>
              <button
                type="button"
                className="asus-keyboard-open"
                aria-expanded={keyboardOpen}
                disabled={busy}
                onClick={() => {
                  setRecording(null);
                  setKeyboardOpen(true);
                }}
              >
                <KeyboardGlyph size={16} aria-hidden="true" />
                <span>{t(locale, "asus.virtualKeyboard")}</span>
              </button>
            </div>
          </div>
        ) : null}
        {category === "disabled" ? (
          <button
            type="button"
            className="button-map-record"
            aria-pressed={binding?.type === "disabled"}
            disabled={busy}
            onClick={() => void writeBinding(selected, { type: "disabled" })}
          >
            {t(locale, "tmr.disabled")}
          </button>
        ) : null}
        <div className="asus-panel-footer">
          <button
            type="button"
            className="asus-restore"
            disabled={busy || binding?.type === "default"}
            onClick={() => void writeBinding(selected, { type: "default" })}
          >
            {t(locale, "asus.restoreDefault")}
          </button>
        </div>
      </>
    );
  }

  return (
    <article id="asus-button-mapping-settings" className="setting-card">
      <div className="asus-card-body">
      <div className="setting-heading compact">
        <div><h2>{t(locale, "asus.buttons")}</h2></div>
        <div className="asus-heading-actions">
          <button
            type="button"
            className="om-btn asus-guide-btn"
            ref={guideTriggerRef}
            title={t(locale, "asus.guideHint")}
            aria-label={`${guideText(locale, HARPE_ACE_MINI_GUIDE_TITLE)}. ${t(locale, "asus.guideHint")}`}
            onClick={() => {
              setRecording(null);
              setShortcutGuideOpen(true);
            }}
          >
            {guideText(locale, HARPE_ACE_MINI_GUIDE_TITLE)}
            <Info size={14} aria-hidden="true" />
          </button>
          <button type="button" className="om-btn" disabled={busy} onClick={() => setConfirmReset(true)}>
            {t(locale, "asus.reset")}
          </button>
        </div>
      </div>

      {confirmReset ? (
        <div role="group" aria-label={t(locale, "asus.reset")} className="asus-reset-confirm">
          <p className="setting-note">{t(locale, "asus.resetAllConfirm")}</p>
          <div className="asus-reset-actions">
            <button
              type="button"
              className="om-btn is-danger"
              disabled={busy}
              onClick={() => {
                setConfirmReset(false);
                void resetAll();
              }}
            >
              {t(locale, "asus.reset")}
            </button>
            <button type="button" className="om-btn" onClick={() => setConfirmReset(false)}>
              {t(locale, "common.cancel")}
            </button>
          </div>
        </div>
      ) : null}

      <div className="asus-map-stage">
        <div className="asus-map-canvas">
          {snapshot.deviceArtwork
            ? <img className="asus-map-art" src={snapshot.deviceArtwork} alt={status.name} />
            : null}
          {spots.map((button) => {
            const spot = SPOTS[button];
            const locked = fixed.has(button);
            const binding = bindings[button];
            const modified = binding !== undefined && binding.type !== "default";
            const dotNumber = dotSpots.indexOf(button);
            const showDot = dotNumber >= 0;
            return (
              <div
                key={button}
                className={`asus-map-spot is-${spot.side}${selected === button ? " is-selected" : ""}${locked ? " is-locked" : ""}${spot.bus ? " is-bus" : ""}${modified ? " is-modified" : ""}`}
                style={{
                  "--sx": spot.x,
                  "--sy": spot.y,
                  "--ly": spot.labelY,
                  ...(spot.bend === undefined ? {} : { "--bend": spot.bend }),
                } as CSSProperties}
              >
                <span className="asus-map-line is-label" aria-hidden="true" />
                {spot.bus ? (
                  <>
                    {button === "wheel" ? (
                      <>
                        <span className="asus-map-line is-drop" aria-hidden="true" />
                        <span className="asus-map-line is-run" aria-hidden="true" />
                      </>
                    ) : null}
                    <span className="asus-map-line is-bus-up" aria-hidden="true" />
                  </>
                ) : spot.elbow ? (
                  <span className="asus-map-line is-elbow" aria-hidden="true" />
                ) : null}
                {showDot ? (
                  <button
                    type="button"
                    className="asus-map-dot"
                    aria-label={`${t(locale, CONTROL_LABEL[button])} ${t(locale, "asus.buttons")}`}
                    onClick={() => selectButton(button)}
                  >
                    {dotNumber + 1}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="asus-map-label"
                  title={`${t(locale, "asus.default")}: ${t(locale, DEFAULT_LABEL[button])}`}
                  onClick={() => selectButton(button)}
                >
                  <strong>{t(locale, CONTROL_LABEL[button])}</strong>
                  <span>{valueText(locale, button, binding, displayKey)}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="asus-button-editor">
        <section className="asus-editor-column asus-function-rail">
          <h3>{t(locale, "asus.function")}</h3>
          <div className="button-map-list">
            {(Object.keys(CATEGORY_LABEL) as Category[]).map((item) => (
              <button
                key={item}
                type="button"
                className="button-map-command"
                aria-pressed={category === item}
                disabled={!selected || fixed.has(selected)}
                onClick={() => setCategory(item)}
              >
                <span>{t(locale, CATEGORY_LABEL[item])}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="asus-editor-column">
          <h3>{t(locale, "asus.settingsTest")}</h3>
          <div className="asus-settings-panel">{panel()}</div>
        </section>
      </div>

      <p className="field-note">{t(locale, "asus.unknownNote")}</p>
      </div>

      {keyboardDialogOpen && selected ? (
        <div className="asus-keyboard-overlay" onClick={() => setKeyboardOpen(false)}>
          <div
            className="asus-keyboard-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={t(locale, "asus.virtualKeyboard")}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="asus-keyboard-head">
              <strong>{t(locale, "asus.virtualKeyboard")}</strong>
              <select
                className="asus-keyboard-layout"
                aria-label={t(locale, "asus.keyboardLayout")}
                value={layout.id}
                onChange={(event) => setLayoutId(event.currentTarget.value)}
              >
                {ASUS_KEYBOARD_LAYOUTS.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {`${entry.id.toUpperCase()} · ${t(locale, entry.labelKey)}`}
                  </option>
                ))}
              </select>
              <button type="button" className="om-btn is-sm" onClick={() => setKeyboardOpen(false)}>
                {t(locale, "common.close")}
              </button>
            </div>
            <div className="asus-keyboard-board" style={{ containerType: "inline-size" } as CSSProperties}>
              <div style={boardStyle()}>
                {ASUS_KEYBOARD_KEYS.map((key) => {
                  const on = selectedBinding?.type === "keyboard" && selectedBinding.usage === key.usage;
                  return (
                    <button
                      key={key.usage}
                      type="button"
                      className={`keyboard-key${on ? " is-selected" : ""}`}
                      style={keyStyle(key)}
                      aria-pressed={on}
                      disabled={busy}
                      title={displayKey(key.usage)}
                      onClick={() => void writeBinding(selected, { type: "keyboard", usage: key.usage })}
                    >
                      {legendFor(layout, key)}
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="asus-keyboard-note">{t(locale, "asus.keyboardLayoutNote")}</p>
          </div>
        </div>
      ) : null}

      {shortcutGuideOpen ? (
        <div className="asus-keyboard-overlay" onClick={() => setShortcutGuideOpen(false)}>
          <div
            className="asus-keyboard-dialog asus-shortcut-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={guideText(locale, HARPE_ACE_MINI_GUIDE_TITLE)}
            ref={guideDialogRef}
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="asus-keyboard-head">
              <strong>{guideText(locale, HARPE_ACE_MINI_GUIDE_TITLE)}</strong>
              <button type="button" className="om-btn is-sm" onClick={() => setShortcutGuideOpen(false)}>
                {t(locale, "common.close")}
              </button>
            </div>
            <div className="asus-shortcut-body">
              <nav className="asus-shortcut-nav" aria-label={guideText(locale, HARPE_ACE_MINI_GUIDE_TITLE)}>
                {HARPE_ACE_MINI_SHORTCUTS.map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    className={`asus-shortcut-tab${guideGroup === group.id ? " is-active" : ""}`}
                    aria-current={guideGroup === group.id ? "true" : undefined}
                    onClick={() => {
                      guideMuteUntil.current = performance.now() + 600;
                      setGuideGroup(group.id);
                      guideScroll.current
                        ?.querySelector(`[data-guide="${group.id}"]`)
                        ?.scrollIntoView({ block: "start", behavior: "smooth" });
                    }}
                  >
                    {guideText(locale, group.title)}
                  </button>
                ))}
              </nav>
              <div className="asus-shortcut-panel" ref={guideScroll}>
                {HARPE_ACE_MINI_SHORTCUTS.map((group) => (
                  <section key={group.id} className="asus-shortcut-section" data-guide={group.id}>
                    <h3>{guideText(locale, group.title)}</h3>
                    {group.note ? <p className="asus-shortcut-note">{guideText(locale, group.note)}</p> : null}
                    <table className="asus-shortcut-table">
                      <thead>
                        <tr>
                          <th>{guideText(locale, { zh: "功能键", en: "Function" })}</th>
                          <th>{guideText(locale, { zh: "快捷键", en: "Shortcut" })}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.rows.map((row) => (
                          <tr key={`${group.id}-${row.action.en}`}>
                            <td>{guideText(locale, row.action)}</td>
                            <td className="asus-shortcut-keys">{guideText(locale, row.keys)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
}
