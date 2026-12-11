import { useEffect, useRef, useState, type ReactNode } from "react";
import { t, tp, type I18nKey } from "../../i18n/index";
import { useUiLocale } from "../../shared/ui-locale";
import { MACRO_MODES, macroUsage, stepName, type Macro, type MacroMode, type MacroStep } from "./logitech-macros";

type Part = "steps" | "hold" | "release";

export const MODE_KEYS: Record<MacroMode, [I18nKey, I18nKey]> = {
  once: ["lgm.once", "lgm.onceHint"],
  hold: ["lgm.hold", "lgm.holdHint"],
  toggle: ["lgm.toggle", "lgm.toggleHint"],
  sequence: ["lgm.sequence", "lgm.sequenceHint"],
};
const DELAYS = [10, 20, 50, 100, 250];
const PART_KEYS: Record<Part, I18nKey> = { steps: "lgm.partPress", hold: "lgm.partHold", release: "lgm.partRelease" };

export function MacroEditor({ macro, toggleReady, onSave, onClose }: {
  macro: Macro | null;
  toggleReady: boolean;
  onSave: (macro: Macro) => void;
  onClose: () => void;
}): ReactNode {
  const locale = useUiLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<Macro | null>(macro);
  const [recording, setRecording] = useState<Part | null>(null);
  const last = useRef<number | null>(null);
  const [fixedDelay, setFixedDelay] = useState<number | null>(null);

  useEffect(() => {
    setDraft(macro);
    setRecording(null);
    const element = dialog.current;
    if (!element) return;
    if (macro && !element.open) element.showModal();
    if (!macro && element.open) element.close();
  }, [macro]);

  useEffect(() => {
    if (!recording) return;
    last.current = null;
    const onKey = (event: KeyboardEvent): void => {
      const usage = macroUsage(event.code);
      if (usage === null || event.repeat) return;
      event.preventDefault();
      event.stopPropagation();
      const now = performance.now();
      const recorded = last.current === null ? 0 : Math.min(60000, Math.round(now - last.current));
      const delay = fixedDelay ?? recorded;
      last.current = now;
      const step: MacroStep = { usage, down: event.type === "keydown", delay };
      setDraft((current) => current && { ...current, [recording]: [...current[recording], step] });
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
    };
  }, [recording, fixedDelay]);

  const setDelay = (part: Part, index: number, value: string): void => {
    const delay = Math.max(0, Math.min(60000, Math.round(Number(value) || 0)));
    setDraft((current) => current && { ...current, [part]: current[part].map((step, i) => (i === index ? { ...step, delay } : step)) });
  };

  const parts: Part[] = draft?.mode === "sequence" ? ["steps", "hold", "release"] : ["steps"];
  const total = draft ? parts.reduce((sum, part) => sum + draft[part].length, 0) : 0;

  return (
    <dialog ref={dialog} className="support-dialog macro-editor" aria-labelledby="macro-editor-title" onClose={onClose}>
      {draft ? (
        <div className="support-dialog-inner">
          <header className="om-dialog-head">
            <h2 id="macro-editor-title">{draft.name || t(locale, "lgm.new")}</h2>
            <button type="button" className="om-icon-btn" onClick={onClose} aria-label={t(locale, "common.close")}>×</button>
          </header>
          <div className="om-dialog-body">
            <label className="profile-key-field">
              <span>{t(locale, "lgm.name")}</span>
              <input value={draft.name} maxLength={40} onChange={(event) => setDraft({ ...draft, name: event.currentTarget.value })} />
            </label>
            <label className="profile-key-field">
              <span>{t(locale, "lgm.type")}</span>
              <select value={draft.mode} onChange={(event) => setDraft({ ...draft, mode: event.currentTarget.value as MacroMode })}>
                {MACRO_MODES.map((mode) => <option key={mode} value={mode} disabled={mode === "toggle" && !toggleReady}>{t(locale, MODE_KEYS[mode][0])}</option>)}
              </select>
              <small className="setting-description">{t(locale, MODE_KEYS[draft.mode][1])}</small>
              {toggleReady ? null : <small className="setting-description">{t(locale, "lgm.toggleNeedsBridge")}</small>}
            </label>
            <label className="profile-key-field">
              <span>{t(locale, "lgm.delayNew")}</span>
              <select value={fixedDelay ?? ""} onChange={(event) => setFixedDelay(event.currentTarget.value === "" ? null : Number(event.currentTarget.value))}>
                <option value="">{t(locale, "lgm.asRecorded")}</option>
                {DELAYS.map((ms) => <option key={ms} value={ms}>{`${ms} ms`}</option>)}
              </select>
            </label>
            {parts.map((part) => (
              <section key={part} className="macro-editor-part">
                <div className="macro-editor-part-head">
                  {parts.length > 1 ? <h3>{t(locale, PART_KEYS[part])}</h3> : null}
                  <button
                    type="button"
                    className="button-map-record"
                    aria-pressed={recording === part}
                    disabled={recording !== null && recording !== part}
                    onClick={() => setRecording(recording === part ? null : part)}
                  >{t(locale, recording === part ? "lgm.stop" : "lgm.record")}</button>
                  <button type="button" className="button-map-record" disabled={!draft[part].length || recording !== null} onClick={() => setDraft({ ...draft, [part]: draft[part].slice(0, -1) })}>{t(locale, "lgm.removeLast")}</button>
                  <button type="button" className="button-map-record" disabled={!draft[part].length || recording !== null} onClick={() => setDraft({ ...draft, [part]: [] })}>{t(locale, "lgm.clear")}</button>
                </div>
                {recording === part ? <small className="setting-description" role="status">{t(locale, "lgm.recording")}</small> : null}
                <ol className="macro-editor-steps">
                  {draft[part].length ? draft[part].map((step, index) => (
                    <li key={index}>
                      <input
                        type="number"
                        className="macro-editor-delay"
                        min={0}
                        max={60000}
                        value={step.delay}
                        aria-label={t(locale, "lgm.delayLabel")}
                        title={tp(locale, "lgm.wait", { ms: step.delay })}
                        onChange={(event) => setDelay(part, index, event.currentTarget.value)}
                      />
                      <small>ms</small>
                      <span>{stepName(step.usage)} {step.down ? "↓" : "↑"}</span>
                    </li>
                  )) : <li><small>{t(locale, "lgm.empty")}</small></li>}
                </ol>
              </section>
            ))}
          </div>
          <footer className="om-dialog-foot">
            <button type="button" className="om-btn" onClick={onClose}>{t(locale, "common.cancel")}</button>
            <button
              type="button"
              className="connect-button"
              disabled={!total || recording !== null || !draft.name.trim()}
              onClick={() => onSave({ ...draft, name: draft.name.trim() })}
            >{t(locale, "common.save")}</button>
          </footer>
        </div>
      ) : null}
    </dialog>
  );
}
