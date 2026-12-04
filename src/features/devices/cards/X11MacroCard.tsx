import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Keyboard, X } from "lucide-react";
import { applyX11Macro } from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import {
  X11_DELAY_MAX, X11_DELAY_MIN, X11_KEY_CHOICES, X11_MACRO_LIMIT, X11_MOUSE_CHOICES,
  finishX11MacroRecording, isX11MacroDelay, newX11Macro, readX11MacroLibrary,
  recordX11MacroEvent, startX11MacroRecording, writeX11MacroLibrary, x11MacroBalanced,
  x11MacroKeyboardUsage, x11MacroMouseUsage, x11MacroUnits, x11MacroUsageName,
  type X11MacroStep,
} from "../../../device/x11-macros";
import { displayText, t, tp } from "../../../i18n/index";

const PLAYBACK = ["macro.incottLoopCount", "macro.incottLoopAny", "macro.incottLoopHold"] as const;

export function X11MacroCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const { locale } = snapshot.preferences;
  const [library, setLibrary] = useState(readX11MacroLibrary);
  const [draft, setDraft] = useState(() => library[0] ?? newX11Macro(tp(locale, "macro.incottDefaultName", { n: 1 })));
  const [button, setButton] = useState("Forward");
  const [recording, setRecording] = useState(false);
  const [recordedCount, setRecordedCount] = useState(0);
  const [shortenedRelease, setShortenedRelease] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const recorder = useRef<ReturnType<typeof startX11MacroRecording> | null>(null);
  const mapping = snapshot.status?.buttonMappings;
  const buttons = Object.keys(mapping ?? {}).filter((name) => name !== "Left" && mapping?.[name] !== "Unknown");
  const selectedButton = buttons.includes(button) ? button : buttons[0] ?? "";
  const saved = library.find((macro) => macro.id === draft.id);
  const name = draft.name.trim();
  const units = x11MacroUnits(draft.steps);
  const balanced = x11MacroBalanced(draft.steps);
  const repeats = draft.playback === 0 ? draft.repeats : 1;
  const valid = name.length > 0 && units > 0 && units <= X11_MACRO_LIMIT && balanced
    && Number.isInteger(repeats) && repeats >= 1 && repeats <= 255
    && draft.steps.every((step) => isX11MacroDelay(step.delayMs));
  const assignmentDisabled = snapshot.settingInProgress || snapshot.pending.busy || snapshot.gameProfileDraft;

  const stopRecording = useCallback((): void => {
    const session = recorder.current;
    if (!session) return;
    recorder.current = null;
    setRecording(false);
    const steps = finishX11MacroRecording(session);
    setDraft((current) => ({ ...current, steps: [...current.steps, ...steps] }));
  }, []);

  useEffect(() => {
    if (!recording) return;
    function isControl(event: Event): boolean {
      return event.target instanceof Element && event.target.closest("[data-x11-recorder-control]") !== null;
    }
    function consume(event: Event): void {
      if (isControl(event)) return;
      event.preventDefault();
      event.stopPropagation();
    }
    function record(usage: number | null, down: boolean): void {
      const session = recorder.current;
      if (usage !== null && session && recordX11MacroEvent(session, usage, down, performance.now())) {
        setRecordedCount(session.steps.length);
        if (session.shortenedRelease) setShortenedRelease(true);
      }
    }
    function recordKey(event: KeyboardEvent): void {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape" && event.type === "keydown") {
        stopRecording();
        return;
      }
      record(x11MacroKeyboardUsage(event.code), event.type === "keydown");
    }
    function recordMouse(event: MouseEvent): void {
      if (isControl(event)) return;
      consume(event);
      record(x11MacroMouseUsage(event.button), event.type === "mousedown");
    }
    window.addEventListener("keydown", recordKey, true);
    window.addEventListener("keyup", recordKey, true);
    window.addEventListener("mousedown", recordMouse, true);
    window.addEventListener("mouseup", recordMouse, true);
    window.addEventListener("click", consume, true);
    window.addEventListener("auxclick", consume, true);
    window.addEventListener("contextmenu", consume, true);
    window.addEventListener("blur", stopRecording);
    return () => {
      window.removeEventListener("keydown", recordKey, true);
      window.removeEventListener("keyup", recordKey, true);
      window.removeEventListener("mousedown", recordMouse, true);
      window.removeEventListener("mouseup", recordMouse, true);
      window.removeEventListener("click", consume, true);
      window.removeEventListener("auxclick", consume, true);
      window.removeEventListener("contextmenu", consume, true);
      window.removeEventListener("blur", stopRecording);
    };
  }, [recording, stopRecording]);

  function startRecording(): void {
    const session = startX11MacroRecording();
    session.units = units;
    recorder.current = session;
    setRecordedCount(0);
    setRecording(true);
  }

  function newDraft(): void {
    setShortenedRelease(false);
    setDraft(newX11Macro(tp(locale, "macro.incottDefaultName", { n: library.length + 1 })));
  }

  function save(): void {
    if (!valid) return;
    const entry = { ...draft, name, repeats };
    const next = saved ? library.map((macro) => macro.id === entry.id ? entry : macro) : [...library, entry];
    const stored = writeX11MacroLibrary(next);
    setStorageFailed(!stored);
    if (!stored) return;
    setLibrary(next);
    setDraft(entry);
  }

  function deleteMacro(): void {
    const next = library.filter((macro) => macro.id !== draft.id);
    const stored = writeX11MacroLibrary(next);
    setStorageFailed(!stored);
    if (stored) {
      setLibrary(next);
      newDraft();
    }
  }

  function editStep(index: number, patch: Partial<X11MacroStep>): void {
    setDraft((current) => ({
      ...current,
      steps: current.steps.map((step, i) => i === index ? { ...step, ...patch } : step),
    }));
  }

  function moveStep(index: number, delta: -1 | 1): void {
    const steps = [...draft.steps];
    [steps[index], steps[index + delta]] = [steps[index + delta], steps[index]];
    setDraft({ ...draft, steps });
  }

  function addKey(): void {
    const press = { usage: 4, down: true, delayMs: X11_DELAY_MIN };
    setDraft({ ...draft, steps: [...draft.steps, press, { ...press, down: false }] });
  }

  const keyOptions = (choices: readonly number[]): ReactNode => choices.map((usage) => (
    <option key={usage} value={usage}>{displayText(locale, x11MacroUsageName(usage))}</option>
  ));

  return (
    <article className="setting-card" id="x11-macro-settings" data-pending-key={buttons.map((value) => `button-${value}`).join(" ")}>
      <div className="setting-heading">
        <Keyboard aria-hidden="true" size={18} />
        <div><h2>{t(locale, "macro.build")}</h2><p className="ksnake-macro-lead">{t(locale, "macro.incottLead")}</p></div>
      </div>
      <div className="ksnake-macro-recorder-tools incott-macro-library">
        <label className="ksnake-macro-step-field">
          <span>{t(locale, "tab.macro")}</span>
          <select value={saved?.id ?? ""} disabled={recording} onChange={(event) => {
            const selected = library.find((macro) => macro.id === event.currentTarget.value);
            if (selected) {
              setShortenedRelease(false);
              setDraft(selected);
            }
          }}>
            {!saved ? <option value="">{t(locale, "macro.incottNew")}</option> : null}
            {library.map((macro) => <option key={macro.id} value={macro.id}>{macro.name}</option>)}
          </select>
        </label>
        <label className="ksnake-macro-step-field">
          <span>{t(locale, "macro.incottName")}</span>
          <input value={draft.name} maxLength={40} disabled={recording}
            onChange={(event) => setDraft({ ...draft, name: event.currentTarget.value })} />
        </label>
        <button type="button" className="om-btn" disabled={recording} onClick={newDraft}>{t(locale, "macro.incottNew")}</button>
      </div>
      <div className="ksnake-macro-recorder-tools">
        <label className="ksnake-macro-step-field">
          <span>{t(locale, "macro.incottRepeat")}</span>
          <select value={draft.playback} disabled={recording}
            onChange={(event) => setDraft({ ...draft, playback: Number(event.currentTarget.value) })}>
            {PLAYBACK.map((label, index) => <option key={label} value={index}>{t(locale, label)}</option>)}
          </select>
        </label>
        {draft.playback === 0 ? (
          <label className="ksnake-macro-step-field">
            <span>{t(locale, "macro.incottTimes")}</span>
            <input type="number" min={1} max={255} value={Number.isNaN(draft.repeats) ? "" : draft.repeats} disabled={recording}
              onChange={(event) => setDraft({ ...draft, repeats: event.currentTarget.valueAsNumber })} />
          </label>
        ) : null}
      </div>
      <div className={`ksnake-macro-recorder${recording ? " is-recording" : ""}`}>
        <div className="ksnake-macro-recorder-tools">
          <div className="ksnake-macro-recorder-status" role="status">
            <span className="ksnake-macro-recorder-dot" aria-hidden="true" />
            <div>
              <strong>{t(locale, recording ? "macro.recording" : "macro.addActions")}</strong>
              <span>{t(locale, recording ? "x11.macroRecording" : "macro.recorderHint")}</span>
              {recording ? <span>{tp(locale, "macro.events", { n: recordedCount })}</span> : null}
            </div>
          </div>
          <div className="ksnake-macro-recorder-actions">
            <button type="button" className="om-btn" data-x11-recorder-control disabled={!recording && (!balanced || units > X11_MACRO_LIMIT - 2)}
              onClick={recording ? stopRecording : startRecording}>
              {t(locale, recording ? "macro.stopRecording" : "macro.recordInput")}
            </button>
            <button type="button" className="om-btn" disabled={recording || units > X11_MACRO_LIMIT - 2} onClick={addKey}>
              {t(locale, "macro.addManually")}
            </button>
          </div>
        </div>
      </div>
      {draft.steps.length === 0 ? <p className="field-note">{t(locale, "kb.mchMacroNoSteps")}</p> : null}
      <div className="ksnake-macro-steps">
        {draft.steps.map((step, index) => (
          <div className="incott-macro-step" key={index}>
            <span className="ksnake-macro-step-number">{index + 1}</span>
            <label className="ksnake-macro-step-field is-narrow">
              <span>{t(locale, "macro.colAction")}</span>
              <select value={step.down ? "press" : "release"} disabled={recording}
                onChange={(event) => editStep(index, { down: event.currentTarget.value === "press" })}>
                <option value="press">{t(locale, "macro.incottPress")}</option>
                <option value="release">{t(locale, "macro.incottRelease")}</option>
              </select>
            </label>
            <label className="ksnake-macro-step-field">
              <span>{t(locale, "macro.colInput")}</span>
              <select value={step.usage} disabled={recording} onChange={(event) => editStep(index, { usage: Number(event.currentTarget.value) })}>
                <optgroup label={t(locale, "macro.incottKeyboard")}>{keyOptions(X11_KEY_CHOICES)}</optgroup>
                <optgroup label={t(locale, "macro.incottMouse")}>{keyOptions(X11_MOUSE_CHOICES)}</optgroup>
              </select>
            </label>
            <label className="ksnake-macro-step-field is-narrow">
              <span>{t(locale, "macro.xmDelayBefore")} ({"ms"})</span>
              <input type="number" min={X11_DELAY_MIN} max={X11_DELAY_MAX} step={10}
                value={Number.isNaN(step.delayMs) ? "" : step.delayMs} disabled={recording}
                onChange={(event) => editStep(index, { delayMs: event.currentTarget.valueAsNumber })} />
            </label>
            <button type="button" className="om-icon-btn" disabled={recording || index === 0}
              aria-label={tp(locale, "macro.incottMoveUp", { n: index + 1 })} onClick={() => moveStep(index, -1)}><ArrowUp size={16} aria-hidden="true" /></button>
            <button type="button" className="om-icon-btn" disabled={recording || index === draft.steps.length - 1}
              aria-label={tp(locale, "macro.incottMoveDown", { n: index + 1 })} onClick={() => moveStep(index, 1)}><ArrowDown size={16} aria-hidden="true" /></button>
            <button type="button" className="om-icon-btn" disabled={recording}
              aria-label={tp(locale, "macro.removeStep", { n: index + 1 })}
              onClick={() => setDraft({ ...draft, steps: draft.steps.filter((_, i) => i !== index) })}><X size={16} aria-hidden="true" /></button>
          </div>
        ))}
      </div>
      {draft.steps.length > 0 ? <p className="field-note">{tp(locale, "x11.macroCapacity", { n: units, max: X11_MACRO_LIMIT })}</p> : null}
      {!balanced ? <p role="alert" className="ksnake-macro-notice">{t(locale, "x11.macroBalance")}</p> : null}
      {shortenedRelease ? <p role="alert" className="ksnake-macro-notice">{t(locale, "x11.macroShortenedRelease")}</p> : null}
      {storageFailed ? <p role="alert" className="ksnake-macro-notice">{t(locale, "x11.macroStorage")}</p> : null}
      <div className="ksnake-macro-recorder-tools">
        <button type="button" className="om-btn" disabled={recording || !valid || draft === saved} onClick={save}>{t(locale, "macro.save")}</button>
        <button type="button" className="om-btn" disabled={recording || !draft.steps.length}
          onClick={() => { setShortenedRelease(false); setDraft({ ...draft, steps: [] }); }}>{t(locale, "macro.incottClearSteps")}</button>
        {saved ? <button type="button" className="om-btn is-danger" disabled={recording} onClick={deleteMacro}>{t(locale, "macro.incottDelete")}</button> : null}
      </div>
      {buttons.length ? (
        <div className="ksnake-macro-recorder-tools">
          <label className="ksnake-macro-step-field">
            <span>{t(locale, "macro.whButton")}</span>
            <select value={selectedButton} disabled={recording || assignmentDisabled} onChange={(event) => setButton(event.currentTarget.value)}>
              {buttons.map((value) => <option key={value} value={value}>{displayText(locale, value)}</option>)}
            </select>
          </label>
          <button type="button" className="om-btn is-primary" disabled={recording || assignmentDisabled || !valid}
            onClick={() => applyX11Macro(selectedButton, name, draft.steps, draft.playback, repeats)}>{t(locale, "x11.macroAssign")}</button>
        </div>
      ) : null}
    </article>
  );
}
