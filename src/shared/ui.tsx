import { displayText } from "../i18n/index";
import { useUiLocale } from "./ui-locale";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  Activity, ArrowUpFromLine, AudioWaveform, Check, ChevronDown, Combine, Crosshair, Gauge, Gem, Hand,
  LightbulbOff, Minus, MousePointerClick, Plus, Radar, Rocket, Ruler, ShieldCheck, Timer, Vibrate, Waves, Zap,
  type LucideIcon,
} from "lucide-react";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import { batteryFillWidth, batteryIconState, batteryLevel } from "./battery-icon";
import { selectedPollingStep } from "./polling-rate";
import { t } from "../i18n/index";
import type { InterfaceLocale } from "../features/settings/interface-preferences";

export function SwitchButton({
  id,
  value,
  label,
  disabled,
  onChange,
}: {
  id?: string;
  value: boolean | null | undefined;
  label?: string;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}): ReactNode {
  const __uiLocale = useUiLocale();
  const unsupported = value === null || value === undefined;
  return (
    <button
      id={id}
      className={`switch-button${unsupported ? " is-na" : value ? " is-on" : ""}`}
      type="button"
      role="switch"
      aria-checked={unsupported ? false : value}
      aria-label={displayText(__uiLocale, label ? (unsupported ? `${label}, unavailable on this device` : label) : undefined)}
      disabled={unsupported || disabled}
      onClick={() => onChange(value !== true)}
    >
      {unsupported ? (
        <span className="switch-na">{displayText(__uiLocale, "N/A")}</span>
      ) : (
        <span className="switch-thumb" aria-hidden="true">
          {value ? <Check size={10} strokeWidth={3.4} /> : null}
        </span>
      )}
    </button>
  );
}

export const FEATURE_ICONS: readonly [RegExp, LucideIcon][] = [
  [/motion-sync/, Activity],
  [/angle-snap/, Ruler],
  [/ripple/, Waves],
  [/slamclick/, MousePointerClick],
  [/jitter/, AudioWaveform],
  [/glass/, Gem],
  [/max-fps/, Gauge],
  [/led-lift-off/, LightbulbOff],
  [/handed/, Hand],
  [/lift-off|lod/, ArrowUpFromLine],
  [/debounce/, Timer],
  [/mistouch|wheel-guard/, ShieldCheck],
  [/combination/, Combine],
  [/turbo|hyper/, Zap],
  [/performance-mode/, Rocket],
  [/long-range/, Radar],
  [/wheel-accel/, Gauge],
  [/haptic/, Vibrate],
  [/sensor|cpi|dpi/, Crosshair],
];

function featureIcon(id: string | undefined): LucideIcon | null {
  if (!id) return null;
  for (const [pattern, icon] of FEATURE_ICONS) if (pattern.test(id)) return icon;
  return null;
}

export function SwitchRow({
  id,
  label,
  value,
  disabled,
  onChange,
  hidden,
  labelId,
  icon,
  title,
}: {
  id?: string;
  label: string;
  value: boolean | null | undefined;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  hidden?: boolean;
  labelId?: string;
  icon?: LucideIcon;
  title?: string;
}): ReactNode {
  const __uiLocale = useUiLocale();
  if (hidden) return null;
  const Icon = icon ?? featureIcon(id);
  const unsupported = value === null || value === undefined;
  const state = unsupported ? "na" : value ? "on" : "off";
  const inert = unsupported || disabled === true;
  return (
    <div
      className={`switch-row${Icon ? " has-icon" : ""}`}
      title={title}
      data-state={state}
      data-inert={inert ? "true" : undefined}
      onClick={(event) => {
        if (inert || (event.target as HTMLElement).closest("button, a, input, select, label")) return;
        onChange(value !== true);
      }}
    >
      {Icon ? (
        <span className="switch-row-icon" aria-hidden="true">
          <Icon strokeWidth={1.8} />
        </span>
      ) : null}
      <span id={labelId} className="switch-row-label">{displayText(__uiLocale, label)}</span>
      <SwitchButton id={id} value={value} label={displayText(__uiLocale, label)} disabled={disabled} onChange={onChange} />
    </div>
  );
}

export interface SegmentedOption<T> {
  value: T;
  label: string;
  hidden?: boolean;
  disabled?: boolean;
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
  disabled,
  id,
}: {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T | null | undefined;
  onChange: (next: T) => void;
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
  id?: string;
}): ReactNode {
  const __uiLocale = useUiLocale();
  return (
    <div id={id} className={["segmented", className].filter(Boolean).join(" ")} role="group" aria-label={displayText(__uiLocale, ariaLabel)}>
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          hidden={option.hidden}
          className={option.value === value ? "selected" : ""}
          aria-pressed={option.value === value}
          disabled={disabled || option.disabled || option.hidden}
          onClick={() => onChange(option.value)}
        >
          {displayText(__uiLocale, option.label)}
        </button>
      ))}
    </div>
  );
}

export interface OptionMenuChoice<T> {
  value: T;
  label: string;
  hidden?: boolean;
  disabled?: boolean;
}

/**
 * Unified dropdown replacing every native `<select>` in the mouse-option
 * cards. One visual language (trigger + popover listbox), full keyboard
 * support, theme-token-only styling. The trigger keeps the caller's `id`
 * so existing selectors and tests keep working.
 */
export function OptionMenu<T extends string | number>({
  id,
  options,
  value,
  onChange,
  ariaLabel,
  disabled,
}: {
  id?: string;
  options: ReadonlyArray<OptionMenuChoice<T>>;
  value: T | null | undefined;
  onChange: (next: T) => void;
  ariaLabel: string;
  disabled?: boolean;
}): ReactNode {
  const __uiLocale = useUiLocale();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<T | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const visible = options.filter((option) => !option.hidden);
  const current = visible.find((option) => option.value === value) ?? null;

  useEffect(() => {
    if (!open) return;
    setActive(value ?? null);
    const close = (event: MouseEvent): void => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", key);
    };
  }, [open, value]);

  const choose = (next: T): void => {
    setOpen(false);
    triggerRef.current?.focus();
    if (next !== value) onChange(next);
  };

  const moveActive = (direction: 1 | -1): void => {
    const enabled = visible.filter((option) => !option.disabled);
    if (enabled.length === 0) return;
    const index = enabled.findIndex((option) => option.value === active);
    const next = enabled[(index + direction + enabled.length) % enabled.length];
    if (!next) return;
    setActive(next.value);
    document.getElementById(`${menuId}-${String(next.value)}`)?.focus();
  };

  return (
    <div ref={rootRef} className={`option-menu${open ? " is-open" : ""}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className="option-menu-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={displayText(__uiLocale, ariaLabel)}
        disabled={disabled}
        onClick={(event) => {
          event.stopPropagation();
          if (!disabled) setOpen(!open);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            if (!disabled) setOpen(true);
          }
        }}
      >
        <span>{displayText(__uiLocale, current?.label ?? "—")}</span>
        <ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
      </button>
      {open && !disabled ? (
        <ul
          id={menuId}
          className="option-menu-list"
          role="listbox"
          aria-label={displayText(__uiLocale, ariaLabel)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              moveActive(1);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              moveActive(-1);
            } else if (event.key === "Tab") {
              setOpen(false);
            }
          }}
        >
          {visible.map((option) => (
            <li
              key={String(option.value)}
              id={`${menuId}-${String(option.value)}`}
              role="option"
              tabIndex={option.disabled ? -1 : 0}
              aria-selected={option.value === value}
              aria-disabled={option.disabled}
              className={option.value === value ? "is-selected" : ""}
              onClick={() => {
                if (!option.disabled) choose(option.value);
              }}
              onKeyDown={(event) => {
                if ((event.key === "Enter" || event.key === " ") && !option.disabled) {
                  event.preventDefault();
                  choose(option.value);
                }
              }}
            >
              {displayText(__uiLocale, option.label)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * Unified stepper + slider replacing the old hand-rolled
 * `.angle-tuning-control` clones (debounce, anti-mistouch, angle-tune,
 * sensor rotation). Drag previews locally and commits on release;
 * steppers commit immediately. Format the readout via `formatValue`
 * (e.g. `12 ms`, `+5°`) — the same text doubles as the slider's
 * screen-reader value, so it stays locale-neutral.
 */
export function StepperSlider({
  id,
  label,
  badge,
  toggle,
  value,
  min,
  max,
  step,
  scale,
  formatValue,
  disabled,
  pendingKey,
  onCommit,
  parseReadout,
  track,
  scaleAt,
}: {
  id: string;
  label: string;
  /** Small pill next to the label, e.g. "Locked" for write-locked rows. */
  badge?: string;
  /**
   * Optional control (e.g. an on/off SwitchRow) rendered at the top of the
   * same zone, above the slider head.
   */
  toggle?: ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  scale: readonly [string, string, string];
  formatValue: (shown: number) => string;
  disabled?: boolean;
  pendingKey?: string;
  onCommit: (next: number) => void | Promise<void>;
  /**
   * Makes the readout an in-place field: it still follows the slider live,
   * and clicking it lets the user type a value. Returns the value to commit
   * for the typed text, or null to keep the current one.
   */
  parseReadout?: (text: string) => number | null;
  /**
   * Maps a value onto the track (0 at the left end, 1 at the right) and a
   * dragged track position back to a value, e.g. to put a default in the
   * middle of an uneven range or snap to it. The buttons still step values.
   */
  track?: { toPosition: (value: number) => number; fromPosition: (position: number) => number };
  /** Values the three scale labels stand for; each label is then centred under the thumb at that value. */
  scaleAt?: readonly [number, number, number];
}): ReactNode {
  const __uiLocale = useUiLocale();
  const [dragging, setDragging] = useState<number | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const cancelTyped = useRef(false);
  const input = useRef<HTMLInputElement | null>(null);
  const pending = useRef(false);
  const revision = useRef(0);
  const shown = dragging ?? value;
  const clamp = (next: number): number => Math.max(min, Math.min(max, next));
  const span = Math.max(Number.EPSILON, max - min);
  /** Track steps for a mapped track: fine enough that every value can be reached by dragging. */
  const TRACK_STEPS = 1000;
  const toPosition = (next: number): number => track ? track.toPosition(next) : (next - min) / span;
  const fromInput = (raw: number): number => track ? track.fromPosition(raw / TRACK_STEPS) : raw;
  const latestFromInput = useRef(fromInput);
  latestFromInput.current = fromInput;
  const commit = (next: number): void => {
    if (disabled || pending.current) return;
    const committed = clamp(next);
    const current = ++revision.current;
    pending.current = true;
    setDragging(committed);
    const settle = (): void => {
      if (revision.current !== current) return;
      pending.current = false;
      setDragging(null);
    };
    try {
      // Hold the preview until asynchronous device write/read-back finishes.
      // A failed write then falls back to the last confirmed prop value.
      Promise.resolve(onCommit(committed)).then(settle, settle);
    } catch (error) {
      settle();
      throw error;
    }
  };
  const latestCommit = useRef(commit);
  latestCommit.current = commit;
  useEffect(() => {
    const element = input.current;
    if (!element) return;
    // React/Preact compat maps JSX onChange to input events. The native
    // change event commits a range only at release (or a keyboard edit).
    const change = (): void => latestCommit.current(latestFromInput.current(Number(element.value)));
    element.addEventListener("change", change);
    return () => {
      element.removeEventListener("change", change);
      revision.current++;
    };
  }, []);
  // The readout formats twice per render (visible text and the accessible
  // value); compute once and reuse, and keep the fill style referentially
  // stable so unchanged values skip style recalculation.
  const shownText = useMemo(() => formatValue(shown), [formatValue, shown]);
  const position = toPosition(shown);
  const fillStyle = useMemo(() => ({ "--fill": `${position * 100}%` }), [position]);
  return (
    <div className="stepper-slider" data-pending-key={pendingKey}>
      {toggle ? <div className="stepper-slider-toggle">{toggle}</div> : null}
      <div className="stepper-slider-head">
        <span className="stepper-slider-title">
          <span>{displayText(__uiLocale, label)}</span>
          {badge ? <em className="stepper-slider-badge">{displayText(__uiLocale, badge)}</em> : null}
        </span>
        {parseReadout ? (
          <input
            id={`${id}-value`}
            className="stepper-slider-readout"
            type="text"
            inputMode="decimal"
            aria-label={displayText(__uiLocale, label)}
            disabled={disabled}
            value={typed ?? displayText(__uiLocale, shownText)}
            onFocus={(event) => { setTyped(event.currentTarget.value); event.currentTarget.select(); }}
            onChange={(event) => setTyped(event.currentTarget.value)}
            onBlur={() => {
              const next = typed === null || cancelTyped.current ? null : parseReadout(typed);
              cancelTyped.current = false;
              setTyped(null);
              if (next !== null && next !== value) commit(next);
            }}
            onKeyDown={(event) => {
              if (event.isComposing || event.keyCode === 229) return;
              if (event.key !== "Enter" && event.key !== "Escape") return;
              event.preventDefault();
              cancelTyped.current = event.key === "Escape";
              event.currentTarget.blur();
            }}
          />
        ) : <output id={`${id}-value`} htmlFor={id}>{displayText(__uiLocale, shownText)}</output>}
      </div>
      <div className="stepper-slider-inputs">
        <button
          type="button"
          aria-label={displayText(__uiLocale, `${label}: decrease`)}
          disabled={disabled || shown <= min}
          onClick={() => commit(shown - step)}
        >
          <Minus size={14} strokeWidth={2.2} aria-hidden="true" />
        </button>
        <input
          id={id}
          ref={input}
          type="range"
          min={track ? 0 : min}
          max={track ? TRACK_STEPS : max}
          step={track ? 1 : step}
          value={track ? Math.round(position * TRACK_STEPS) : shown}
          disabled={disabled}
          aria-label={displayText(__uiLocale, label)}
          aria-valuetext={shownText}
          style={fillStyle}
          onInput={(event) => setDragging(fromInput(Number(event.currentTarget.value)))}
          onKeyDown={track ? (event) => {
            const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
            const delta = { ArrowUp: step, ArrowDown: -step, ArrowRight: rtl ? -step : step, ArrowLeft: rtl ? step : -step,
              PageUp: step * 10, PageDown: -step * 10 }[event.key];
            const next = event.key === "Home" ? min : event.key === "End" ? max : delta === undefined ? null : value + delta;
            if (next === null) return;
            event.preventDefault();
            commit(next);
          } : undefined}
          onPointerCancel={() => { if (!pending.current) setDragging(null); }}
          onBlur={() => { if (!pending.current) setDragging(null); }}
        />
        <button
          type="button"
          aria-label={displayText(__uiLocale, `${label}: increase`)}
          disabled={disabled || shown >= max}
          onClick={() => commit(shown + step)}
        >
          <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>
      {scaleAt ? (
        <div className="stepper-slider-scale is-placed" aria-hidden="true">
          {scale.map((text, index) => (
            <span key={index} style={{ "--at": toPosition(scaleAt[index]!) } as CSSProperties}>{displayText(__uiLocale, text)}</span>
          ))}
        </div>
      ) : (
        <div className="stepper-slider-scale" aria-hidden="true">
          <span>{displayText(__uiLocale, scale[0])}</span><i>{displayText(__uiLocale, scale[1])}</i><span>{displayText(__uiLocale, scale[2])}</span>
        </div>
      )}
    </div>
  );
}

/**
 * StepperSlider plus a number field for typing an exact value. Both commit
 * through the caller, so the device write and its read-back stay the only
 * source of truth; the field is never edited optimistically. A null value
 * leaves the field empty.
 */
export function SliderField({ unit, value, ...props }: Omit<Parameters<typeof StepperSlider>[0], "value"> & { value: number | null; unit: string }): ReactNode {
  const { min, max, step, label, disabled, onCommit } = props;
  const places = (String(step).split(".")[1] ?? "").length;
  const shown = value == null ? "" : value.toFixed(places);
  const [text, setText] = useState(shown);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(shown);
  }, [shown, focused]);
  const commitText = (): void => {
    const next = Number(text.replace(",", "."));
    // The shown value is the first key's; with a Mixed badge, typing it again applies it to the rest.
    if (text.trim() === "" || !Number.isFinite(next) || next < min || next > max || (next.toFixed(places) === shown && !props.badge)) {
      setText(shown);
      return;
    }
    setText(next.toFixed(places));
    void onCommit(Number(next.toFixed(places)));
  };
  return (
    <div className="slider-field">
      <StepperSlider {...props} value={value ?? min} />
      <label className="slider-field-input">
        <span>{unit}</span>
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          inputMode="decimal"
          aria-label={label}
          disabled={disabled}
          value={text}
          onFocus={() => setFocused(true)}
          onChange={(event) => setText(event.currentTarget.value)}
          onBlur={() => { setFocused(false); commitText(); }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            event.currentTarget.blur();
          }}
        />
      </label>
    </div>
  );
}

function shortRate(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}K` : String(hz);
}

export function RateSlider({
  id,
  options,
  valueHz,
  label,
  disabled,
  hidden,
  onChange,
  locale = "en",
  hoursAt,
}: {
  id?: string;
  options: number[];
  valueHz: number | null;
  label?: string;
  disabled?: boolean;
  hidden?: boolean;
  onChange: (hz: number) => void;
  locale?: InterfaceLocale;
  /** Full-charge hours at a rate, when known; shown in each button's tooltip and under the buttons. */
  hoursAt?: (hz: number) => number | null;
  /** Kept for callers that used to hide the readout; buttons always show it. */
  bubble?: boolean;
}): ReactNode {
  if (options.length === 0) return <div id={id} className="rate-slider" hidden={hidden} />;
  const selected = selectedPollingStep(options, valueHz);

  return (
    <div id={id} className="rate-slider" hidden={hidden}>
      {label ? (
        <div className="rate-slider-head">
          <span>{displayText(locale, label)}</span>
          <output>{displayText(locale, selected === null ? "—" : options[selected]?.toLocaleString() ?? "—")} Hz</output>
        </div>
      ) : null}
      <div className="rate-slider-buttons" role="group" aria-label={displayText(locale, label ?? t(locale, "perf.reportRate"))}>
        {options.map((rate, step) => {
          const on = step === selected;
          return (
            <button
              key={rate}
              type="button"
              className={on ? "is-on" : ""}
              aria-pressed={on}
              disabled={disabled}
              title={displayText(locale, hoursAt?.(rate) != null ? `${rate.toLocaleString()} Hz - about ${Math.round(hoursAt(rate) as number)} h per charge` : `${rate.toLocaleString()} Hz`)}
              onClick={() => onChange(rate)}
            >
              {displayText(locale, shortRate(rate))}
            </button>
          );
        })}
      </div>
      {selected !== null && hoursAt?.(options[selected] ?? 0) != null ? (
        <small className="rate-slider-hours">{displayText(locale, `About ${Math.round(hoursAt?.(options[selected] ?? 0) as number)} h per full charge at ${options[selected]?.toLocaleString()} Hz`)}
        </small>
      ) : null}
    </div>
  );
}

export function BatteryIcon({
  percent,
  state,
}: {
  percent: number | null | undefined;
  state: MouseStatus["batteryState"];
}): ReactNode {
  const kind = batteryIconState(percent, state);
  const level = batteryLevel(percent, state);
  const maskId = useId();
  const TRACK = { x: 2.85, y: 2.85, width: 19.3, height: 9.3, radius: 2.1 };
  const BOLT = "M14.3 3.1 9.3 9.2h3.1l-.9 3.9 5.2-6.2h-3.1l.7-3.8Z";
  const DEAD_CROSS = "m9.9 5.7 5.2 3.9M15.1 5.7 9.9 9.6";
  return (
    <svg className={`battery-icon is-${kind}`} viewBox="0 0 30 15" aria-hidden="true" focusable="false">
      <rect className="battery-shell" x="0.85" y="0.85" width="23.3" height="13.3" rx="3.6" />
      <rect className="battery-cap" x="25.5" y="4.9" width="2.7" height="5.2" rx="1.35" />
      <rect className="battery-track" x={TRACK.x} y={TRACK.y} width={TRACK.width} height={TRACK.height} rx={TRACK.radius} />
      {kind === "charging" ? (
        <>
          <mask id={maskId}>
            <rect x="0" y="0" width="30" height="15" fill="#fff" />
            <path d={BOLT} fill="#000" stroke="#000" strokeWidth="1.8" strokeLinejoin="round" />
          </mask>
          {level === null ? null : (
            <rect
              className="battery-fill"
              mask={`url(#${maskId})`}
              x={TRACK.x}
              y={TRACK.y}
              width={batteryFillWidth(level).toFixed(2)}
              height={TRACK.height}
              rx={TRACK.radius}
            />
          )}
          <path className="battery-bolt" d={BOLT} />
        </>
      ) : kind === "dead" ? (
        <path className="battery-dead" d={DEAD_CROSS} />
      ) : level !== null ? (
        <rect
          className="battery-fill"
          x={TRACK.x}
          y={TRACK.y}
          width={batteryFillWidth(level).toFixed(2)}
          height={TRACK.height}
          rx={TRACK.radius}
        />
      ) : null}
    </svg>
  );
}

export function Collapsible({
  id,
  className,
  overline,
  title,
  open,
  onToggle,
  hidden,
  children,
}: {
  id?: string;
  className: string;
  overline: string;
  title: string;
  open: boolean;
  onToggle?: (open: boolean) => void;
  hidden?: boolean;
  children: ReactNode;
}): ReactNode {
  const __uiLocale = useUiLocale();
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.open = open;
  }, [open]);
  return (
    <details
      id={id}
      ref={ref}
      className={className}
      hidden={hidden}
      onToggle={(event) => onToggle?.((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>
        <span>
          <small>{displayText(__uiLocale, overline)}</small>
          {displayText(__uiLocale, title)}
        </span>
        <i aria-hidden="true" />
      </summary>
      <div className={className === "egg-experimental" ? "egg-experimental-body" : "egg-collapsible-body"}>
        {children}
      </div>
    </details>
  );
}
