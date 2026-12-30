import { Check, ChevronRight, Minus, Plus, SlidersHorizontal } from "lucide-react";
import { createContext, useContext, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { t, tp } from "../../../i18n/index";
import { useUiLocale } from "../../../shared/ui-locale";
import type { ControlSnapshot } from "../../../device/types";
import { getSnapshot } from "../../../device/controller";
import { liveTarget, readUnavailable, type WorkspaceDevice } from "../../../device/workspace-feedback";
import { verifiedDeviceSettings } from "../../../device/traits";

export type MouseSnapshot = ControlSnapshot & {
  status: NonNullable<ControlSnapshot["status"]>;
  deviceStatus: NonNullable<ControlSnapshot["deviceStatus"]>;
};
export type PanelProps = { snapshot: MouseSnapshot; kind: WorkspaceDevice };
export type Page = "performance" | "clicks" | "buttons" | "profiles" | "bhop" | "device" | "macro";
export const locked = (s: ControlSnapshot) => s.settingInProgress || s.settingsPending || s.pending.busy
  || !!s.workspaceFeedback?.conflict || !!s.workspaceFeedback?.stale;
/** A proposal may stay visible while its original reading is unavailable. */
export const unreported = (s: MouseSnapshot, key: string) =>
  !s.pending.keys.includes(key) && readUnavailable(s.deviceStatus, s.workspaceFeedback, key);

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="om-panel mw-editor">
    <h2><SlidersHorizontal size={16} aria-hidden="true" />{title}</h2>
    {children}
  </section>;
}

export function Jump({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return <button className="mw-jump" type="button" disabled={disabled} onClick={onClick}>
    {children}<ChevronRight size={16} aria-hidden="true" />
  </button>;
}

export type Choice<T extends string | number> = readonly [T, string, boolean?];
export function Choices<T extends string | number>({ label, options, value, onChange, disabled, tabs, className = "" }: {
  label: string; options: readonly Choice<T>[]; value: T | null | undefined; onChange: (v: T) => void;
  disabled?: boolean; tabs?: boolean; className?: string;
}) {
  return <div className={`${tabs ? "mw-tabs" : "mw-choices"} ${className}`} role="group" aria-label={label}>
    {options.map(([v, name, unavailable]) => (
      <button type="button" key={v} disabled={disabled || unavailable} aria-pressed={value === v}
        onClick={() => onChange(v)}>{name}</button>
    ))}
  </div>;
}

export function Toggle({ label, value, onChange, disabled, note }: {
  label: string; value?: boolean | "mixed" | "unknown" | null; onChange: (v: boolean) => void; disabled?: boolean; note?: string;
}) {
  const locale = useUiLocale();
  return <div className="mw-field">
    <div className="mw-row">
      <strong>{label}</strong>
      {typeof value === "boolean" ? (
        <button type="button" className="mw-toggle" role="switch" aria-label={label} aria-checked={value}
          disabled={disabled} onClick={() => onChange(!value)}>
          <span>{t(locale, value ? "common.on" : "common.off")}</span>
          <span className="mw-track"><i>{value && <Check size={12} aria-hidden="true" />}</i></span>
        </button>
      ) : value === "mixed" || value === "unknown" ? (
        <div className="mw-inline">
          <small>{t(locale, value === "mixed" ? "tmr.mixed" : "diag.notReported")}</small>
          <Choices label={label} value={null} disabled={disabled}
            options={[[1, t(locale, "common.on")], [0, t(locale, "common.off")]]} onChange={v => onChange(!!v)} />
        </div>
      ) : <small>{t(locale, "diag.notReported")}</small>}
    </div>
    {note && <small>{note}</small>}
  </div>;
}

export const WorkspaceContext = createContext({ preview: false, target: "" });

// An onboard slot can be open for editing while a different profile is running.
export function editTarget(s: ControlSnapshot) {
  return JSON.stringify([s.activeDeviceRecordKey ?? s.activeDeviceKey, liveTarget(s.deviceStatus),
    s.editedProfile, s.profile.entry?.sector, s.gameProfileDraft]);
}

export function canCommit(target: string) {
  // Blur can fire during removal, before the new controls have mounted.
  const now = getSnapshot();
  return !!verifiedDeviceSettings(now.deviceStatus) && !locked(now) && target === editTarget(now);
}

export function Reading({ value, pending, stale }: { value?: string | null; pending?: boolean; stale?: boolean }) {
  const locale = useUiLocale();
  const { preview } = useContext(WorkspaceContext);
  return <div className="mw-row mw-reading">
    <small>{value == null ? t(locale, "diag.notReported")
      : preview ? `${t(locale, "ws.preview")} · ${value}` : tp(locale, stale ? "ws.lastReading" : "tmr.reported", { mode: value })}</small>
    {pending && <strong>{t(locale, "tmr.pending")}</strong>}
  </div>;
}

type SliderProps = {
  label: string; min: number; max: number; step?: number; value?: number | null; onChange: (v: number) => void;
  disabled?: boolean; vertical?: boolean; format?: (value: number) => string; mixed?: boolean;
  detail?: ReactNode; meter?: ReactNode; numbers?: readonly number[]; unknown?: boolean;
};

export function Slider(props: SliderProps) {
  const { target } = useContext(WorkspaceContext);
  return <SliderField key={target} target={target} {...props} />;
}

/** Hold a drag locally, then stage once. This also keeps Instant flash to one write. */
function SliderField({ target, label, min, max, step = 1, value, onChange, disabled, vertical, format = String,
  mixed, unknown, detail, meter, numbers }: SliderProps & { target: string }) {
  const locale = useUiLocale();
  const [draft, setDraft] = useState<number | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const gesture = useRef<{ pointer: number | null; pending: number | null; cancelled: boolean } | null>(null);
  const current = draft ?? value;
  const index = current == null ? min : numbers ? numbers.indexOf(current) : current;
  const at = (v: number) => numbers ? numbers[v] : v;
  const valid = !(unknown && draft == null) && current != null && index >= min && index <= max;
  const push = (v: number) => {
    if (!disabled && (v !== value || unknown) && v != null && canCommit(target)) onChange(v);
  };
  const begin = (pointer: number | null, selectMin: boolean) => {
    // The native thumb already sits at min for a mixed or unknown value.
    gesture.current = { pointer, pending: selectMin && !valid ? at(min) : null, cancelled: false };
  };
  const finish = (pointer: number | null, cancelled = false) => {
    const edit = gesture.current;
    if (!edit || edit.pointer !== pointer) return;
    gesture.current = null;
    setDraft(null);
    if (!cancelled && !edit.cancelled && edit.pending != null) push(edit.pending);
  };
  const commit = () => {
    if (text === null) return;
    const v = Number(text);
    const good = text.trim() !== "" && !!numbers?.includes(v);
    setInvalid(!good);
    setText(null);
    if (good) push(v);
  };
  const display = valid ? format(current) : t(locale, mixed && !unknown ? "tmr.mixed" : "diag.notReported");
  const ratio = valid && max > min ? (index - min) / (max - min) : 0;
  const range = <div className={`mw-slider-rail${valid ? "" : " is-empty"}`}
    style={{ "--mw-fill": `${ratio * 100}%` } as CSSProperties}>
    <input type="range" min={min} max={max} step={step} value={valid ? index : min} aria-label={label}
      disabled={disabled || max <= min || (!valid && !mixed && !unknown)} aria-valuetext={display}
      aria-orientation={vertical ? "vertical" : "horizontal"}
      onPointerDown={e => {
        if (e.button !== 0 || gesture.current) return;
        begin(e.pointerId, true);
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }}
      onPointerUp={e => finish(e.pointerId)} onPointerCancel={e => finish(e.pointerId, true)}
      onLostPointerCapture={e => finish(e.pointerId, true)}
      onBlur={() => finish(null)}
      onKeyDown={e => {
        if (e.key === "Escape" && gesture.current) {
          gesture.current.cancelled = true;
          setDraft(null);
        } else if (!gesture.current && /^(Arrow|Home|End|Page)/.test(e.key)) begin(null, e.key === "Home");
      }}
      onKeyUp={e => { if (/^(Arrow|Home|End|Page)/.test(e.key)) finish(null); }}
      onInput={e => {
        const v = at(e.currentTarget.valueAsNumber);
        const edit = gesture.current;
        if (!edit) push(v);
        else if (!edit.cancelled) { edit.pending = v; setDraft(v); }
        else e.currentTarget.value = String(valid ? index : min);
      }} />
    {meter}
  </div>;
  return <div className={`mw-scale${vertical ? " is-vertical" : ""}`}>
    {vertical && range}
    <div className="mw-scale-body">
      {vertical && <small>{format(at(min))}</small>}
      <div className="mw-scale-center">
        <strong>{label}</strong>
        <div className="mw-number">
          {numbers && !disabled
            ? <input type="number" min={at(min)} max={at(max)} inputMode="numeric" value={text ?? (valid ? current : "")}
              aria-invalid={invalid} aria-label={label} placeholder={t(locale, "diag.unknown")}
              onInput={e => { setText(e.currentTarget.value); setInvalid(false); }}
              onBlur={commit} onKeyDown={e => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") { setText(null); setInvalid(false); }
              }} />
            : <bdi>{display}</bdi>}
          {numbers && !disabled && <small>{"DPI"}</small>}
        </div>
        {invalid && <small role="alert" className="mw-error">{t(locale, "ws.dpiInvalid")}</small>}
        {detail}
        {!disabled && <div className="mw-nudge">
          {([-1, 1] as const).map(d => <button key={d} type="button" className="om-btn is-sm"
            disabled={!valid || index + d * step < min || index + d * step > max}
            aria-label={`${d === -1 ? "−" : "+"} ${label}`} onClick={() => push(at(index + d * step))}>
            {d < 0 ? <Minus size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
          </button>)}
        </div>}
      </div>
      {vertical && <small>{format(at(max))}</small>}
    </div>
    {!vertical && <>
      {range}
      <div className="mw-row"><small>{format(at(min))}</small><small>{format(at(max))}</small></div>
    </>}
  </div>;
}
