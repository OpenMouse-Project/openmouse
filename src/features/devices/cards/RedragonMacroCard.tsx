import { useEffect, useRef, useState, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import * as control from "../../../device/controller";
import { dropPendingChange } from "../../../device/pending-changes";
import {
  REDRAGON_KEY_NAMES,
  REDRAGON_MACRO_MAX_EVENTS,
  REDRAGON_MACRO_MIN_DELAY_MS,
  REDRAGON_MACRO_NAME_MAX,
  REDRAGON_MODIFIER_NAMES,
  emptyRedragonMacro,
  keyNameForUsage,
  loadRedragonMacroStore,
  onRedragonMacroStoreChange,
  pendingRedragonAssignments,
  redragonEventsToText,
  redragonTextToEvents,
  saveRedragonMacroStore,
  syncRedragonStoreWithHardware,
  toHardwareEvents,
  toHardwareMacro,
  usageForKeyName,
  type RedragonMacroEvent,
  type RedragonMacroRepeat,
  type RedragonMacroStore,
} from "../../../device/redragon-macros";
import type { ControlSnapshot } from "../../../device/types";
import { t, tp } from "../../../i18n/index";
import { usageForCode } from "../../buttons/logitech-commands";

type RepeatChoice = "once" | "count" | "hold" | "toggle";

const MODIFIER_BITS: Readonly<Record<string, number>> = {
  ControlLeft: 0x01, ControlRight: 0x01, ShiftLeft: 0x02, ShiftRight: 0x02,
  AltLeft: 0x04, AltRight: 0x04, MetaLeft: 0x08, MetaRight: 0x08,
};

/** DOM mouse button -> M913 event code (1 left, 2 right, 4 middle, 8 back, 16 forward). */
const MOUSE_BUTTON_BITS: Readonly<Record<number, number>> = { 0: 0x01, 1: 0x04, 2: 0x02, 3: 0x08, 4: 0x10 };
const MOUSE_NAME: Readonly<Record<number, string>> = { 0x01: "left", 0x02: "right", 0x04: "middle", 0x08: "back", 0x10: "forward" };

function repeatChoice(repeat: RedragonMacroRepeat): RepeatChoice {
  if (repeat === "hold") return "hold";
  if (repeat === "toggle") return "toggle";
  return repeat === 1 ? "once" : "count";
}

function repeatValue(choice: RepeatChoice, count: number): RedragonMacroRepeat {
  if (choice === "hold") return "hold";
  if (choice === "toggle") return "toggle";
  if (choice === "count") return Math.min(253, Math.max(2, count));
  return 1;
}

const MOUSE_EVENT_NAMES: readonly string[] = ["left", "right", "middle", "back", "forward"];

/** Modifier names -> modifier kind; mouse buttons -> mouse kind; else keyboard key. */
function kindForName(name: string): "key" | "modifier" | "mouse" {
  const lower = name.trim().toLowerCase();
  if (REDRAGON_MODIFIER_NAMES.some((m) => m.toLowerCase() === lower)) return "modifier";
  if (MOUSE_EVENT_NAMES.includes(lower)) return "mouse";
  return "key";
}

/** One leading-strip + always exactly one trailing empty line. */
function normalizeText(value: string): string {
  return value.replace(/^\n+/, "").replace(/\n+$/, "") + "\n";
}

/** Redragon Impact Elite & Areson JM03 macro library; assigning to a button happens in Buttons. */
export function RedragonMacroCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  const locale = snapshot.preferences.locale;
  const isAreson = status?.ui?.aresonMacros === true;
  const capable = (status?.ui?.family === "redragon"
    && (status.ui?.defaultDisplayName ?? status.name) === "Redragon Impact Elite")
    || isAreson;
  const minDelayMs = isAreson ? 0 : REDRAGON_MACRO_MIN_DELAY_MS;

  const [store, setStore] = useState<RedragonMacroStore>(() => loadRedragonMacroStore());
  const [selectedId, setSelectedId] = useState<string | null>(() => loadRedragonMacroStore().macros[0]?.id ?? null);
  const [text, setText] = useState<string>(() => {
    const first = loadRedragonMacroStore().macros[0];
    return normalizeText(first ? redragonEventsToText(first.events) : "");
  });
  const [recording, setRecording] = useState(false);
  const [recordDelay, setRecordDelay] = useState(true);
  const [count, setCount] = useState(2);
  const [storageFailed, setStorageFailed] = useState(false);
  const [macroTooLong, setMacroTooLong] = useState(false);
  const [addName, setAddName] = useState("");
  const [addDelay, setAddDelay] = useState(100);

  const recorded = useRef<RedragonMacroEvent[]>([]);
  const lastRecordedAt = useRef<number | null>(null);
  const disabled = snapshot.settingInProgress || snapshot.pending.busy;

  const selected = store.macros.find((macro) => macro.id === selectedId) ?? null;
  const storeRef = useRef(store); storeRef.current = store;
  const selectedIdRef = useRef(selectedId); selectedIdRef.current = selectedId;
  const recordDelayRef = useRef(recordDelay); recordDelayRef.current = recordDelay;
  const recordingRef = useRef(recording); recordingRef.current = recording;
  // Commands field.
  const cmdRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => onRedragonMacroStoreChange(() => {
    const next = loadRedragonMacroStore();
    storeRef.current = next;
    setStore(next);
  }), []);

  useEffect(() => {
    if (isAreson && snapshot.redragonMacros === null && !snapshot.redragonMacrosLoading && snapshot.redragonMacrosError === null) {
      control.loadRedragonMacros();
    }
  }, [isAreson, snapshot.redragonMacros, snapshot.redragonMacrosLoading, snapshot.redragonMacrosError]);

  const hwMacrosSig = isAreson ? JSON.stringify(snapshot.redragonMacros) : "";
  const pendingMacroSig = isAreson
    ? snapshot.pending.keys.filter((key) => key.startsWith("redragon-macro-") || key.startsWith("button-")).join(" ")
    : "";
  useEffect(() => {
    if (!isAreson || !snapshot.redragonMacros || !status?.buttonMappings) return;
    const synced = syncRedragonStoreWithHardware(
      storeRef.current,
      control.redragonMacroDeviceKey(),
      snapshot.redragonMacros,
      Object.keys(status.buttonMappings),
      0,
      snapshot.pending.keys,
    );
    if (synced.changed) persist(synced.store);
    if (!selectedIdRef.current && synced.store.macros[0]) {
      const first = synced.store.macros[0];
      setSelectedId(first.id);
      setText(normalizeText(redragonEventsToText(first.events)));
    }
  }, [isAreson, hwMacrosSig, pendingMacroSig]);

  const persist = (next: RedragonMacroStore): void => {
    storeRef.current = next;
    setStore(next);
    setStorageFailed(!saveRedragonMacroStore(next));
  };

  const updateSelected = (patch: Partial<{ name: string; repeat: RedragonMacroRepeat; events: RedragonMacroEvent[] }>): void => {
    const current = storeRef.current;
    const target = current.macros.find((macro) => macro.id === selectedIdRef.current);
    if (!target) return;
    const updated = { ...target, ...patch };
    persist({ ...current, macros: current.macros.map((macro) => (macro.id === target.id ? updated : macro)) });
    if (!recordingRef.current) restageAssigned(updated);
  };

  /**
   * A macro assigned to button(s): re-stage its updated body for every button
   * so the standard pending-change dialog can write the new macro to the mouse.
   */
  const restageAssigned = (macro: { id: string; name: string; repeat: RedragonMacroRepeat; events: RedragonMacroEvent[] }): void => {
    const assignments = storeRef.current.assignments;
    const device = control.redragonMacroDeviceKey();
    const prefix = `${device ?? "unknown"}::`;
    const buttons = Object.keys(assignments)
      .filter((key) => key.startsWith(prefix) && assignments[key] === macro.id)
      .map((key) => key.slice(prefix.length));
    const hwEvents = toHardwareEvents(macro.events, minDelayMs);
    if (hwEvents.length > REDRAGON_MACRO_MAX_EVENTS) {
      setMacroTooLong(true);
      for (const button of buttons) dropPendingChange(`redragon-macro-${button}`);
      return;
    }
    setMacroTooLong(false);
    if (isAreson && hwEvents.length === 0) {
      for (const button of buttons) dropPendingChange(`redragon-macro-${button}`);
      return;
    }
    for (const button of buttons) control.assignRedragonMacro(button, toHardwareMacro(macro, { minDelayMs }));
  };

  // Stop recording: re-stage the completed macro once (not per event).
  const stopRecording = (): void => {
    recordingRef.current = false;
    setRecording(false);
    const m = storeRef.current.macros.find((macro) => macro.id === selectedIdRef.current);
    if (m) restageAssigned(m);
  };

  const setTextAndEvents = (value: string): void => {
    const next = normalizeText(value);
    setText(next);
    updateSelected({ events: redragonTextToEvents(next) });
  };

  const openMacro = (id: string): void => {
    const macro = store.macros.find((entry) => entry.id === id);
    setSelectedId(id);
    setText(normalizeText(macro ? redragonEventsToText(macro.events) : ""));
    setRecording(false);
  };

  const newMacro = (): void => {
    const macro = emptyRedragonMacro(tp(locale, "macro.incottDefaultName", { n: store.macros.length + 1 }));
    persist({ ...store, macros: [...store.macros, macro] });
    setSelectedId(macro.id);
    setText(normalizeText(""));
    setRecording(false);
  };

  const setEvents = (events: RedragonMacroEvent[]): void => {
    setTextAndEvents(redragonEventsToText(events));
  };

  /**
   * Append lines at the end, before the always-present trailing empty line;
   * previous lines are never shifted. No caret-position insertion.
   */
  const insertLines = (lines: string[]): void => {
    const base = normalizeText(text); // ends with exactly one "\n"
    const arr = base.split("\n"); // base ends with "\n" -> last element is "" (trailing empty line)
    const insertAt = arr.length - 1; // append before the trailing empty line
    arr.splice(insertAt, 0, ...lines);
    setTextAndEvents(arr.join("\n")); // normalizeText re-adds one trailing empty line
  };

  // Live recording of keyboard + mouse.
  useEffect(() => {
    if (!recording) return undefined;
    const held = new Set<string>();
    const appendEvent = (event: RedragonMacroEvent): void => {
      const id = `${event.kind}:${event.code}`;
      if (event.press) {
        if (held.has(id) || recorded.current.length + held.size + 2 > REDRAGON_MACRO_MAX_EVENTS) return;
        held.add(id);
      } else if (!held.delete(id)) {
        return;
      }
      const now = performance.now();
      const previous = lastRecordedAt.current;
      const next = [...recorded.current];
      if (recordDelayRef.current && next.length > 0 && previous !== null) {
        const delay = Math.max(3, Math.min(65535, Math.round(now - previous)));
        next[next.length - 1] = { ...next[next.length - 1]!, delayMs: delay };
      }
      next.push({ ...event, delayMs: 0 });
      recorded.current = next;
      lastRecordedAt.current = now;
      setEvents(next);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.code === "Escape") { event.preventDefault(); event.stopPropagation(); stopRecording(); return; }
      if (event.repeat) return;
      const modifier = MODIFIER_BITS[event.code];
      event.preventDefault(); event.stopPropagation();
      if (modifier !== undefined) { appendEvent({ kind: "modifier", code: modifier, press: true, delayMs: 0 }); return; }
      const usage = usageForCode(event.code);
      if (usage !== null) appendEvent({ kind: "key", code: usage, press: true, delayMs: 0 });
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      const modifier = MODIFIER_BITS[event.code];
      if (modifier !== undefined) { event.preventDefault(); event.stopPropagation(); appendEvent({ kind: "modifier", code: modifier, press: false, delayMs: 0 }); return; }
      const usage = usageForCode(event.code);
      if (usage === null) return;
      event.preventDefault(); event.stopPropagation();
      appendEvent({ kind: "key", code: usage, press: false, delayMs: 0 });
    };
    const onMouseDown = (event: MouseEvent): void => {
      if (event.target instanceof Element && event.target.closest("[data-macro-recorder-control]")) return;
      const code = MOUSE_BUTTON_BITS[event.button]; if (code === undefined) return;
      event.preventDefault(); event.stopPropagation(); appendEvent({ kind: "mouse", code, press: true, delayMs: 0 });
    };
    const onMouseUp = (event: MouseEvent): void => {
      const code = MOUSE_BUTTON_BITS[event.button]; if (code === undefined) return;
      event.preventDefault(); event.stopPropagation(); appendEvent({ kind: "mouse", code, press: false, delayMs: 0 });
    };
    const onContextMenu = (event: MouseEvent): void => { event.preventDefault(); event.stopPropagation(); };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("mouseup", onMouseUp, true);
    window.addEventListener("contextmenu", onContextMenu, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("mouseup", onMouseUp, true);
      window.removeEventListener("contextmenu", onContextMenu, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);

  if (!status || !capable) return null;

  const parsedEvents = redragonTextToEvents(text);
  const hardwareEventCount = toHardwareEvents(parsedEvents, minDelayMs).length;
  const choice = selected ? repeatChoice(selected.repeat) : "once";
  const staged = snapshot.pending.keys.some((key) => key.startsWith("redragon-macro-"));

  const addPress = (name: string): void => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const kind = kindForName(trimmed);
    const canonical = kind === "modifier"
      ? REDRAGON_MODIFIER_NAMES.find((m) => m.toLowerCase() === trimmed.toLowerCase()) ?? trimmed
      : kind === "mouse"
        ? trimmed.toLowerCase()
        : (usageForKeyName(trimmed) !== null ? keyNameForUsage(usageForKeyName(trimmed)!) : trimmed);
    insertLines([`${kind} ${canonical} down`, `${kind} ${canonical} up`]);
  };

  const deleteMacro = (id: string): void => {
    const device = control.redragonMacroDeviceKey();
    const prefix = `${device ?? "unknown"}::`;
    const assignedKeys = Object.keys(store.assignments).filter((key) => key.startsWith(prefix) && store.assignments[key] === id);
    const assignedButtons = new Set(assignedKeys.map((key) => key.slice(prefix.length)));
    for (const [button, macroId] of pendingRedragonAssignments) {
      if (macroId !== id || assignedButtons.has(button)) continue;
      pendingRedragonAssignments.delete(button);
      dropPendingChange(`redragon-macro-${button}`);
    }

    const commit = (): void => {
      const latest = storeRef.current;
      const macros = latest.macros.filter((macro) => macro.id !== id);
      const assignments = { ...latest.assignments };
      for (const key of assignedKeys) delete assignments[key];
      persist({ ...latest, macros, assignments });
      if (selectedIdRef.current !== id) return;
      const first = macros[0];
      setSelectedId(first?.id ?? null);
      setText(normalizeText(first ? redragonEventsToText(first.events) : ""));
      setRecording(false);
    };

    // Unassigned macro: pure local delete.
    if (assignedKeys.length === 0) { commit(); return; }

    // Clear assignments from the app library only after hardware clears commit;
    // on Discard nothing has been persisted and the mouse keeps the macro.
    let remaining = assignedButtons.size;
    for (const button of assignedButtons) {
      pendingRedragonAssignments.delete(button);
      control.clearRedragonMacro(button, () => { remaining -= 1; if (remaining === 0) commit(); });
    }
  };

  return (
    <article
      id="redragon-macro-settings"
      className={`setting-card redragon-macro-card${staged ? " is-staged" : ""}`}
      data-pending-key={snapshot.pending.keys.filter((key) => key.startsWith("redragon-macro-")).join(" ")}
    >
      <div className="setting-heading ksnake-macro-heading">
        <div>
          <h2>{t(locale, "macro.build")}</h2>
          <p className="ksnake-macro-lead">{t(locale, "macro.m913Lead")}</p>
        </div>
      </div>
      {storageFailed ? <p className="ksnake-macro-notice" role="alert">{t(locale, "macro.incottStoreFailed")}</p> : null}
      {macroTooLong ? <p className="ksnake-macro-notice" role="alert">{t(locale, "macro.tooLong")}</p> : null}

      <div className="redragon-macro-layout">
        <aside className="redragon-macro-list" aria-label={t(locale, "macro.option")}>
          <button type="button" className="redragon-macro-create" disabled={disabled} onClick={newMacro}>
            <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
            {t(locale, "macro.create")}
          </button>
          {store.macros.length === 0 ? (
            <p className="field-note">{t(locale, "macro.incottNone")}</p>
          ) : (
            <ul className="redragon-macro-items">
              {store.macros.map((macro) => (
                <li key={macro.id} className={`redragon-macro-item${macro.id === selectedId ? " is-selected" : ""}`}>
                  <button type="button" className="redragon-macro-open" disabled={disabled} onClick={() => openMacro(macro.id)}>
                    <span className="redragon-macro-name">{macro.name}</span>
                    <small>{tp(locale, "macro.steps", { n: toHardwareEvents(macro.events, minDelayMs).length })}</small>
                  </button>
                  <button
                    type="button" className="redragon-macro-delete" disabled={disabled}
                    aria-label={t(locale, "macro.incottDelete")} title={t(locale, "macro.incottDelete")}
                    onClick={() => deleteMacro(macro.id)}
                  >
                    <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="redragon-macro-editor">
          {!selected ? (
            <p className="field-note">{t(locale, "macro.incottNone")}</p>
          ) : (
            <>
              <div className="redragon-macro-grid">
                {/* Имя макроса | (поле) */}
                <span className="redragon-macro-gridlabel">{t(locale, "macro.nameLabel")}</span>
                <input
                  type="text" maxLength={REDRAGON_MACRO_NAME_MAX} value={selected.name} disabled={disabled || recording}
                  onChange={(event) => updateSelected({ name: event.currentTarget.value })}
                />

                {/* Повтор | (Список) */}
                <span className="redragon-macro-gridlabel">{t(locale, "macro.incottRepeat")}</span>
                <div className="redragon-macro-cell">
                  <select
                    value={choice} disabled={disabled || recording}
                    onChange={(event) => updateSelected({ repeat: repeatValue(event.currentTarget.value as RepeatChoice, count) })}
                  >
                    <option value="once">1×</option>
                    <option value="count">{t(locale, "macro.incottLoopCount")}</option>
                    <option value="hold">{t(locale, "macro.incottLoopHold")}</option>
                    <option value="toggle">{t(locale, "macro.incottLoopAny")}</option>
                  </select>
                  {choice === "count" ? (
                    <input
                      type="number" min={2} max={253} value={typeof selected.repeat === "number" ? selected.repeat : count} disabled={disabled || recording}
                      aria-label={t(locale, "macro.incottTimes")}
                      onChange={(event) => { const next = Math.min(253, Math.max(2, Number(event.currentTarget.value) || 2)); setCount(next); updateSelected({ repeat: next }); }}
                    />
                  ) : null}
                </div>

                {/* Запись | Записывать задержку */}
                <button
                  type="button" className={`om-btn is-sm redragon-macro-addbtn${recording ? " is-primary" : ""}`}
                  disabled={disabled} aria-pressed={recording} data-macro-recorder-control
                  onClick={() => {
                    if (recording) { stopRecording(); return; }
                    recorded.current = [];
                    lastRecordedAt.current = null;
                    recordingRef.current = true;
                    setEvents([]);
                    setRecording(true);
                  }}
                >
                  {t(locale, recording ? "macro.stopRecording" : "macro.recordInput")}
                </button>
                <label className="redragon-macro-check">
                  <input type="checkbox" checked={recordDelay} disabled={disabled} onChange={(event) => setRecordDelay(event.currentTarget.checked)} />
                  {t(locale, "macro.recordDelay")}
                </label>

                {/* Добавить нажатие | (Поле)(Список) */}
                <button
                  type="button" className="om-btn is-sm redragon-macro-addbtn"
                  disabled={disabled || recording || !addName || hardwareEventCount + 2 > REDRAGON_MACRO_MAX_EVENTS}
                  onClick={() => addPress(addName)}
                >
                  {t(locale, "macro.addPress")}
                </button>
                <div className="redragon-macro-cell redragon-macro-cell2">
                  <input
                    className="redragon-macro-capture" type="text" readOnly value={addName}
                    placeholder={t(locale, "macro.pressAKey")} disabled={disabled || recording} aria-label={t(locale, "macro.pressAKey")}
                    onKeyDown={(event) => {
                      event.stopPropagation();
                      if (event.repeat) return;
                      if (event.key === "Meta" || event.code === "MetaLeft" || event.code === "MetaRight") { setAddName("Win"); return; }
                      if (event.key === "Control") { setAddName("Ctrl"); return; }
                      if (event.key === "Shift" || event.key === "Alt") { setAddName(event.key); return; }
                      const usage = usageForCode(event.code);
                      if (usage !== null) setAddName(keyNameForUsage(usage));
                    }}
                    onMouseDown={(event) => {
                      event.stopPropagation();
                      // Capture mouse buttons; allow left click to focus for keyboard.
                      if (event.button !== 0) event.preventDefault();
                      const code = MOUSE_BUTTON_BITS[event.button];
                      if (code !== undefined) setAddName(MOUSE_NAME[code] ?? `mouse${event.button}`);
                    }}
                    onAuxClick={(event) => { event.preventDefault(); event.stopPropagation(); }}
                    onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}
                  />
                  <select
                    className="redragon-macro-keylist" value={addName} disabled={disabled || recording} aria-label={t(locale, "macro.addPress")}
                    onChange={(event) => setAddName(event.currentTarget.value)}
                  >
                    <option value="">…</option>
                    <optgroup label={t(locale, "macro.xmModifiers")}>
                      {REDRAGON_MODIFIER_NAMES.map((name) => <option key={name} value={name}>{name}</option>)}
                    </optgroup>
                    <optgroup label={t(locale, "macro.incottKeyboard")}>
                      {REDRAGON_KEY_NAMES.map((name) => <option key={name} value={name}>{name}</option>)}
                    </optgroup>
                  </select>
                </div>

                {/* Добавить задержку | (Поле). */}
                <button
                  type="button" className="om-btn is-sm redragon-macro-addbtn"
                  disabled={disabled || recording || hardwareEventCount >= REDRAGON_MACRO_MAX_EVENTS}
                  onClick={() => insertLines([`delay ${addDelay}`])}
                >
                  {t(locale, "macro.addDelay")}
                </button>
                <input
                  className="redragon-macro-adddelayfield" type="number" min={0} max={65535} step={10} value={addDelay}
                  disabled={disabled || recording} aria-label={t(locale, "macro.delayAria")}
                  onChange={(event) => setAddDelay(Math.max(0, Math.min(65535, Number(event.currentTarget.value) || 0)))}
                />
              </div>

              <label className="keyboard-field redragon-macro-commands">
                <span>{t(locale, "macro.colInput")}</span>
                <textarea
                  ref={cmdRef}
                  className="redragon-macro-text"
                  value={text}
                  spellcheck={false}
                  disabled={disabled || recording}
                  rows={Math.min(14, Math.max(4, text.split("\n").length + 1))}
                  onChange={(event) => setTextAndEvents(event.currentTarget.value)}
                />
              </label>
              {recording ? <small className="setting-note">{tp(locale, "macro.eventsHint", { n: parsedEvents.length })}</small> : null}
              <small className="setting-note">{t(locale, "macro.m913Help")}</small>
            </>
          )}
        </section>
      </div>
    </article>
  );
}
