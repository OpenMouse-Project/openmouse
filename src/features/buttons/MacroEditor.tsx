import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { t, tp, type I18nKey } from "../../i18n/index";
import { useUiLocale } from "../../shared/ui-locale";
import { MACRO_MODES, macroUsage, moveDelay, PAUSE, stepName, type Macro, type MacroMode, type MacroStep } from "./logitech-macros";

type Part = "steps" | "hold" | "release";

export const MODE_KEYS: Record<MacroMode, [I18nKey, I18nKey]> = {
  once: ["lgm.once", "lgm.onceHint"],
  hold: ["lgm.hold", "lgm.holdHint"],
  toggle: ["lgm.toggle", "lgm.toggleHint"],
  sequence: ["lgm.sequence", "lgm.sequenceHint"],
};
const DELAYS = [0, 10, 20, 50, 100, 250];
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
  const [picked, setPicked] = useState<{ part: Part; index: number } | null>(null);
  const [dragging, setDragging] = useState<{ part: Part; from: number } | null>(null);
  const [over, setOver] = useState<string | null>(null);

  useEffect(() => {
    setDraft(macro);
    setRecording(null);
    setPicked(null);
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
      const recorded = last.current === null ? null : Math.min(60000, Math.round(now - last.current));
      last.current = now;
      const step: MacroStep = { usage, down: event.type === "keydown", delay: fixedDelay ?? 0 };
      setDraft((current) => {
        if (!current) return current;
        const steps = current[recording];
        const previous = steps.at(-1);
        const timed = fixedDelay === null && recorded !== null && previous ? [...steps.slice(0, -1), { ...previous, delay: recorded }] : steps;
        return { ...current, [recording]: [...timed, step] };
      });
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

  const move = (part: Part, from: number, to: number | null): void => {
    const moved = draft && moveDelay(draft[part], from, to);
    if (!moved) return;
    setDraft({ ...draft, [part]: moved.steps });
    setPicked({ part, index: moved.at });
  };

  const removeDelay = (part: Part, index: number): void => {
    setDraft((current) => current && {
      ...current,
      [part]: current[part].map((step, i) => (i === index ? { ...step, delay: 0 } : step)).filter((step) => step.usage !== PAUSE || step.delay > 0),
    });
    setPicked(null);
  };

  const drop = (part: Part, to: number | null) => {
    const key = `${part}:${to}`;
    return {
      "data-over": over === key || undefined,
      onDragEnter: (event: DragEvent) => {
        if (dragging?.part !== part) return;
        event.preventDefault();
        setOver(key);
      },
      onDragOver: (event: DragEvent) => {
        if (dragging?.part === part) event.preventDefault();
      },
      onDragLeave: () => setOver((current) => (current === key ? null : current)),
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        if (dragging?.part === part) move(part, dragging.from, to);
        setDragging(null);
        setOver(null);
      },
    };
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
                {DELAYS.map((ms) => <option key={ms} value={ms}>{ms ? `${ms} ms` : t(locale, "lgm.noDelay")}</option>)}
              </select>
              <small className="setting-description">{t(locale, "lgm.delayHint")}</small>
            </label>
            {parts.map((part) => {
              const list = draft[part];
              const lead = list[0]?.usage === PAUSE;
              const index = picked?.part === part ? picked.index : -1;
              const edit = list[index];
              const earlier = !edit || edit.usage === PAUSE || !edit.delay ? undefined : index === 0 || (index === 1 && lead) ? null : index - 1;
              const later = edit?.delay && index + 1 < list.length ? index + 1 : undefined;
              const chosen = (at: number) => picked?.part === part && picked.index === at;
              const choose = (at: number) => setPicked(chosen(at) ? null : { part, index: at });
              return (
              <section key={part} className="macro-editor-part">
                <div className="macro-editor-part-head">
                  {parts.length > 1 ? <h3>{t(locale, PART_KEYS[part])}</h3> : null}
                  <button
                    type="button"
                    className="button-map-record"
                    aria-pressed={recording === part}
                    disabled={recording !== null && recording !== part}
                    onClick={() => {
                      setPicked(null);
                      setRecording(recording === part ? null : part);
                    }}
                  >{t(locale, recording === part ? "lgm.stop" : "lgm.record")}</button>
                  <button type="button" className="button-map-record" disabled={!list.length || recording !== null} onClick={() => {
                    setPicked(null);
                    setDraft({ ...draft, [part]: list.slice(0, -1) });
                  }}>{t(locale, "lgm.removeLast")}</button>
                  <button type="button" className="button-map-record" disabled={!list.length || recording !== null} onClick={() => {
                    setPicked(null);
                    setDraft({ ...draft, [part]: [] });
                  }}>{t(locale, "lgm.clear")}</button>
                </div>
                {recording === part ? <small className="setting-description" role="status">{t(locale, "lgm.recording")}</small> : null}
                <ol className="macro-editor-steps" data-dragging={dragging?.part === part || undefined}>
                  {list.length ? (
                    <>
                      {lead ? null : <li><span className="macro-editor-gap" {...drop(part, null)} /></li>}
                      {list.map((step, at) => (
                        <Fragment key={at}>
                          {step.usage === PAUSE ? null : (
                            <li>
                              <button type="button" className="macro-editor-key" aria-pressed={chosen(at)} disabled={recording !== null} onClick={() => choose(at)} {...drop(part, at)}>
                                {stepName(step.usage)} {step.down ? "↓" : "↑"}
                              </button>
                            </li>
                          )}
                          <li>
                            {step.delay ? (
                              <button
                                type="button"
                                className="macro-editor-wait"
                                aria-pressed={chosen(at)}
                                aria-label={tp(locale, "lgm.wait", { ms: step.delay })}
                                disabled={recording !== null}
                                draggable
                                onClick={() => choose(at)}
                                onDragStart={(event) => {
                                  event.dataTransfer?.setData("text/plain", String(step.delay));
                                  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
                                  setDragging({ part, from: at });
                                }}
                                onDragEnd={() => {
                                  setDragging(null);
                                  setOver(null);
                                }}
                                {...drop(part, step.usage === PAUSE ? null : at)}
                              >{`${step.delay} ms`}</button>
                            ) : <span className="macro-editor-gap" {...drop(part, step.usage === PAUSE ? null : at)} />}
                          </li>
                        </Fragment>
                      ))}
                    </>
                  ) : <li><small>{t(locale, "lgm.empty")}</small></li>}
                </ol>
                {edit ? (
                  <div className="macro-editor-wait-edit">
                    <span>{edit.usage === PAUSE ? t(locale, "lgm.waitStart") : tp(locale, "lgm.waitAfter", { step: `${stepName(edit.usage)} ${edit.down ? "↓" : "↑"}` })}</span>
                    <input
                      type="number"
                      className="macro-editor-delay"
                      min={0}
                      max={60000}
                      value={edit.delay}
                      aria-label={t(locale, "lgm.delayLabel")}
                      onChange={(event) => setDelay(part, index, event.currentTarget.value)}
                    />
                    <small>ms</small>
                    <button type="button" className="button-map-record" disabled={earlier === undefined} onClick={() => earlier !== undefined && move(part, index, earlier)}>{t(locale, "lgm.earlier")}</button>
                    <button type="button" className="button-map-record" disabled={later === undefined} onClick={() => later !== undefined && move(part, index, later)}>{t(locale, "lgm.later")}</button>
                    <button type="button" className="button-map-record" disabled={!edit.delay} onClick={() => removeDelay(part, index)}>{t(locale, "lgm.removeDelay")}</button>
                    <button type="button" className="button-map-record" onClick={() => setPicked(null)}>{t(locale, "common.done")}</button>
                  </div>
                ) : null}
              </section>
              );
            })}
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
