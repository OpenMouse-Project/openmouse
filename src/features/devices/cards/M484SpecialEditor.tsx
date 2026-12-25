import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { appendM484RecordedEvent, finishM484Recording } from "./m484-macro-recording.ts";
import { M484_MACRO_EVENT_LIMIT, type M484ManagedAssignment, type M484MacroEvent } from "@openmouse/keyboard-protocol/redragon";
import { t, type I18nKey } from "../../../i18n/index";
import { OptionMenu } from "../../../shared/ui";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { M484DksEditor } from "./M484DksEditor";
import { m484DksDefaultDeepMm, type M484KeyboardUsage } from "./m484-assignment-picker";

type Special = Extract<M484ManagedAssignment, { kind: "macro" | "mt" | "dks" | "tgl" }>;
type Kind = Special["kind"];
const rightWin: M484KeyboardUsage = { value: 0xe7, label: "R-Win", code: "MetaRight" };
export const M484_SPECIAL_LABELS: Record<Kind, I18nKey> = {
  macro: "kb.m484.macroOnce", mt: "kb.m484.modTap", dks: "kb.m484.dks", tgl: "kb.m484.toggleKey",
};
function initial(kind: Kind, deepMm: number): Special {
  switch (kind) {
    case "macro": return { kind, events: [{ usage: 4, pressed: true, delayMs: 50 }, { usage: 4, pressed: false, delayMs: 0 }] };
    case "mt": return { kind, tapUsage: 13, holdUsage: 14, holdMs: 150 };
    case "tgl": return { kind, usage: 20 };
    case "dks": return { kind, thresholdsMm: [0.2, deepMm, deepMm, 0.2],
      actions: [{ usage: 13, steps: [1, 0, 0, 0] }, null, null, null] };
  }
}

/** Local form only. Saving stages a validated complete image; Apply is separate. */
export function M484SpecialEditor({ existing, disabled, locale, stage, usages, measuredFullPressMm = null }: {
  existing: Special | undefined;
  /** The connected model's keyboard outputs. */
  usages: readonly M484KeyboardUsage[];
  /** The model's measured full press, if known; keeps the default DKS deep point reachable. */
  measuredFullPressMm?: number | null;
  disabled: boolean;
  locale: InterfaceLocale;
  stage: (value: Special) => boolean;
}): ReactNode {
  const keys = [...usages, rightWin];
  const deepMm = m484DksDefaultDeepMm(measuredFullPressMm);
  const [value, setValue] = useState<Special>(existing ?? initial("mt", deepMm));
  const [recording, setRecording] = useState(false);
  const buffer = useRef<M484MacroEvent[]>([]);
  const lastTime = useRef(0);
  const [bad, setBad] = useState(false);
  const update = (next: Special) => { setValue(next); setBad(false); };
  const keyMenu = (id: string, label: I18nKey, usage: number, change: (usage: number) => void, optional = false) => (
    <div className="keyboard-fields">
      <label htmlFor={id}>{t(locale, label)}</label>
      <OptionMenu id={id} ariaLabel={t(locale, label)} value={usage}
        options={optional ? [{ value: 0, label: t(locale, "kb.m484.noAction") }, ...keys] : keys}
        onChange={change} disabled={disabled || recording} />
    </div>
  );
  const numberField = (id: string, label: I18nKey, n: number, min: number, max: number, step: number, change: (n: number) => void) => (
    <label htmlFor={id}>{t(locale, label)}
      <input id={id} type="number" min={min} max={max} step={step} value={Number.isFinite(n) ? n : ""}
        disabled={disabled || recording} onChange={event => change(event.currentTarget.value === "" ? NaN : Number(event.currentTarget.value))} />
    </label>
  );
  const stop = () => {
    setRecording(false);
    buffer.current = finishM484Recording(buffer.current, performance.now() - lastTime.current);
    if (buffer.current.length) update({ kind: "macro", events: buffer.current });
  };
  const capture = (event: KeyboardEvent<HTMLButtonElement>, pressed: boolean) => {
    if (!recording) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    const usage = keys.find(key => key.code === event.code)?.value;
    if (usage === undefined) return;
    const events = buffer.current;
    const now = performance.now();
    const next = appendM484RecordedEvent(events, usage, pressed, events.length ? now - lastTime.current : null);
    if (next === events) return;
    buffer.current = next;
    lastTime.current = now;
    update({ kind: "macro", events: buffer.current });
  };
  return <div className="keyboard-fields">
    <label htmlFor="m484-special-kind">{t(locale, "kb.m484.specialKind")}</label>
    <OptionMenu id="m484-special-kind" ariaLabel={t(locale, "kb.m484.specialKind")} value={value.kind}
      options={(Object.keys(M484_SPECIAL_LABELS) as Kind[]).map(kind => ({ value: kind, label: t(locale, M484_SPECIAL_LABELS[kind]) }))}
      disabled={disabled || recording} onChange={kind => update(initial(kind, deepMm))} />
    {value.kind === "mt" ? <>
      {keyMenu("m484-mt-tap", "kb.m484.tapKey", value.tapUsage, tapUsage => update({ ...value, tapUsage }))}
      {keyMenu("m484-mt-hold", "kb.viaMacroTypeDown", value.holdUsage, holdUsage => update({ ...value, holdUsage }))}
      {numberField("m484-mt-time", "kb.m484.holdTime", value.holdMs, 10, 2550, 10, holdMs => update({ ...value, holdMs }))}
    </> : null}
    {value.kind === "tgl" ? <>
      <p className="setting-note">{t(locale, "kb.m484.toggleHint")}</p>
      {keyMenu("m484-tgl-key", "kb.m484.toggleOutput", value.usage, usage => update({ ...value, usage }))}
    </> : null}
    {value.kind === "dks" ? <M484DksEditor value={value} keys={keys} locale={locale} disabled={disabled} update={update} /> : null}
    {value.kind === "macro" ? <>
      <p className="setting-note">{t(locale, "kb.m484.macroHint")}</p>
      <div className="keyboard-selection-actions">
        <button type="button" className="om-btn is-sm" disabled={disabled} aria-pressed={recording}
          onClick={event => {
            if (recording) stop();
            else { buffer.current = []; lastTime.current = 0; setRecording(true); update({ kind: "macro", events: [] }); event.currentTarget.focus(); }
          }}
          onKeyDown={event => capture(event, true)} onKeyUp={event => capture(event, false)}
          onBlur={() => { if (recording) stop(); }}>{t(locale, recording ? "kb.glStopRecording" : "kb.glRecord")}</button>
        <button type="button" className="om-btn is-sm" disabled={disabled || recording || value.events.length > M484_MACRO_EVENT_LIMIT - 2}
          onClick={() => update({ kind: "macro", events: [...value.events, { usage: 4, pressed: true, delayMs: 50 }, { usage: 4, pressed: false, delayMs: 0 }] })}>
          {t(locale, "kb.m484.addTap")}
        </button>
        <button type="button" className="om-btn is-sm" disabled={disabled || recording} onClick={() => update({ kind: "macro", events: [] })}>{t(locale, "kb.glClear")}</button>
        <output>{value.events.length} / {M484_MACRO_EVENT_LIMIT}</output>
      </div>
      {value.events.map((event, i) => {
        const edit = (patch: Partial<M484MacroEvent>) => update({ ...value, events: value.events.map((item, index) => index === i ? { ...item, ...patch } : item) });
        return <div key={i} className="keyboard-selection-actions">
          {keyMenu(`m484-macro-key-${i}`, "kb.m484.tapKey", event.usage, usage => edit({ usage }))}
          <label htmlFor={`m484-macro-type-${i}`}>{t(locale, "kb.m484.macroEvent")}</label>
          <OptionMenu id={`m484-macro-type-${i}`} ariaLabel={t(locale, "kb.m484.macroEvent")} value={event.pressed ? 1 : 0}
            options={[{ value: 1, label: t(locale, "macro.stepDown") }, { value: 0, label: t(locale, "macro.stepUp") }]}
            disabled={disabled || recording} onChange={pressed => edit({ pressed: pressed === 1 })} />
          {numberField(`m484-macro-delay-${i}`, "kb.m484.delayAfter", event.delayMs, 0, i === value.events.length - 1 ? 0 : 65535, 1, delayMs => edit({ delayMs }))}
          <button type="button" className="om-btn is-sm" disabled={disabled || recording}
            onClick={() => update({ ...value, events: value.events.filter((_, index) => index !== i).map((item, index, list) =>
              index === list.length - 1 ? { ...item, delayMs: 0 } : item) })}>{t(locale, "kb.glDelete")}</button>
        </div>;
      })}
    </> : null}
    <button type="button" className="om-btn is-sm" disabled={disabled || recording} onClick={() => setBad(!stage(value))}>
      {t(locale, "kb.m484.stageAssignment")}
    </button>
    {bad ? <p className="setting-note" role="alert">{t(locale, "kb.m484.invalidAssignment")}</p> : null}
  </div>;
}
