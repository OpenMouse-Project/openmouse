import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { M484_MACRO_EVENT_LIMIT, REDRAGON_K721WRB_LAYOUT, type M484ManagedAssignment, type M484MacroEvent } from "@openmouse/keyboard-protocol/m484";
import { t, type I18nKey } from "../../../i18n/index";
import { OptionMenu } from "../../../shared/ui";
import type { InterfaceLocale } from "../../settings/interface-preferences";

type Special = Extract<M484ManagedAssignment, { kind: "macro" | "mt" | "dks" | "tgl" }>;
type Kind = Special["kind"];
const keys = [
  ...REDRAGON_K721WRB_LAYOUT.keys.flatMap(key => key.factoryUsage === null ? []
    : [{ value: key.factoryUsage, label: key.label, code: key.code }]),
  ...Array.from({ length: 12 }, (_, i) => ({ value: 0x68 + i, label: `F${13+i}`, code: `F${13+i}` })),
  { value: 0xe7, label: "R-Win", code: "MetaRight" },
];
export const M484_SPECIAL_LABELS: Record<Kind, I18nKey> = {
  macro: "kb.m484.macroOnce", mt: "kb.m484.modTap", dks: "kb.m484.dks", tgl: "kb.m484.toggleKey",
};
const thresholds = ["kb.m484.shallowPress", "kb.m484.deepPress", "kb.m484.deepRelease", "kb.m484.shallowRelease"] as const;
type Dks = Extract<Special, { kind: "dks" }>;
function initial(kind: Kind): Special {
  switch (kind) {
    case "macro": return { kind, events: [{ usage: 4, pressed: true, delayMs: 50 }, { usage: 4, pressed: false, delayMs: 0 }] };
    case "mt": return { kind, tapUsage: 13, holdUsage: 14, holdMs: 150 };
    case "tgl": return { kind, usage: 20 };
    case "dks": return { kind, thresholdsMm: [0.2, 3.6, 3.6, 0.2],
      actions: [{ usage: 13, steps: [1, 0, 0, 0] }, null, null, null] };
  }
}

/** Local form only. Saving stages a validated complete image; Apply is separate. */
export function M484SpecialEditor({ existing, disabled, locale, stage }: {
  existing: Special | undefined;
  disabled: boolean;
  locale: InterfaceLocale;
  stage: (value: Special) => boolean;
}): ReactNode {
  const [value, setValue] = useState<Special>(existing ?? initial("mt"));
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
    if (buffer.current.length) update({ kind: "macro", events: buffer.current.map((event, i, all) =>
      i === all.length - 1 ? { ...event, delayMs: 0 } : event) });
  };
  const capture = (event: KeyboardEvent<HTMLButtonElement>, pressed: boolean) => {
    if (!recording) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    const usage = keys.find(key => key.code === event.code)?.value;
    if (usage === undefined) return;
    const events = buffer.current;
    const latest = [...events].reverse().find(item => item.usage === usage);
    if ((latest?.pressed ?? false) === pressed) return;
    if (events.length === M484_MACRO_EVENT_LIMIT) return;
    const now = performance.now();
    const previous = events[events.length - 1];
    if (previous) previous.delayMs = Math.min(65535, Math.max(0, Math.round(now - lastTime.current)));
    lastTime.current = now;
    events.push({ usage, pressed, delayMs: 0 });
    update({ kind: "macro", events: events.map(item => ({ ...item })) });
  };
  const setDksAction = (row: number, action: Dks["actions"][number]) => {
    if (value.kind !== "dks") return;
    const actions = Array.from({ length: 4 }, (_, i) => value.actions[i] ?? null);
    actions[row] = action;
    update({ ...value, actions });
  };
  return <div className="keyboard-fields">
    <label htmlFor="m484-special-kind">{t(locale, "kb.m484.specialKind")}</label>
    <OptionMenu id="m484-special-kind" ariaLabel={t(locale, "kb.m484.specialKind")} value={value.kind}
      options={(Object.keys(M484_SPECIAL_LABELS) as Kind[]).map(kind => ({ value: kind, label: t(locale, M484_SPECIAL_LABELS[kind]) }))}
      disabled={disabled || recording} onChange={kind => update(initial(kind))} />
    {value.kind === "mt" ? <>
      {keyMenu("m484-mt-tap", "kb.m484.tapKey", value.tapUsage, tapUsage => update({ ...value, tapUsage }))}
      {keyMenu("m484-mt-hold", "kb.m484.holdKey", value.holdUsage, holdUsage => update({ ...value, holdUsage }))}
      {numberField("m484-mt-time", "kb.m484.holdTime", value.holdMs, 10, 2550, 10, holdMs => update({ ...value, holdMs }))}
    </> : null}
    {value.kind === "tgl" ? <>
      <p className="setting-note">{t(locale, "kb.m484.toggleHint")}</p>
      {keyMenu("m484-tgl-key", "kb.m484.toggleOutput", value.usage, usage => update({ ...value, usage }))}
    </> : null}
    {value.kind === "dks" ? <>
      <p className="setting-note">{t(locale, "kb.m484.dksHint")}</p>
      {thresholds.map((label, i) => <div key={label} className="keyboard-selection-actions">
        {numberField(`m484-dks-threshold-${i}`, label, value.thresholdsMm[i]!, 0.1, 4, 0.1, mm => {
          const next = [...value.thresholdsMm] as [number, number, number, number];
          next[i] = mm;
          update({ ...value, thresholdsMm: next });
        })}
      </div>)}
      {Array.from({ length: 4 }, (_, row) => {
        const action = value.actions[row] ?? null;
        return <div key={row} className="keyboard-fields">
          {keyMenu(`m484-dks-action-${row}`, "kb.m484.tapKey", action?.usage ?? 0, usage => setDksAction(row,
            usage ? { usage, steps: action?.steps ?? [1, 0, 0, 0] } : null), true)}
          {action ? <div className="keyboard-selection-actions">
            {thresholds.map((label, i) => <label key={label}>
              <input type="checkbox" checked={action.steps[i] === 1} disabled={disabled}
                onChange={event => {
                  const steps = [...action.steps] as [0 | 1, 0 | 1, 0 | 1, 0 | 1];
                  steps[i] = event.currentTarget.checked ? 1 : 0;
                  setDksAction(row, { ...action, steps });
                }} />{t(locale, label)}
            </label>)}
          </div> : null}
        </div>;
      })}
    </> : null}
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
          {t(locale, "kb.m484.macroAddTap")}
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
            options={[{ value: 1, label: t(locale, "kb.m484.keyDown") }, { value: 0, label: t(locale, "kb.m484.keyUp") }]}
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
