import { displayText } from "../i18n/index";
import { useUiLocale } from "./ui-locale";
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

/** Geometry of the angle fan, in viewBox units. Values are plotted at their real degrees from vertical. */
const VIEW_W = 360;
const VIEW_H = 240;
const CENTRE_X = VIEW_W / 2;
const CENTRE_Y = 166;
const RADIUS = 118;
const ARC_PAD = 8;
const POINTER_INNER = 46;

function pointAt(degrees: number, radius = RADIUS): { x: number; y: number } {
  const angle = (degrees * Math.PI) / 180;
  return { x: CENTRE_X + radius * Math.sin(angle), y: CENTRE_Y - radius * Math.cos(angle) };
}

/** Gear Link marks these values; other ranges show only the ones they contain. */
function tickValues(min: number, max: number): number[] {
  return [...new Set([min, -10, -5, 0, 5, 10, max])]
    .filter((value) => Number.isInteger(value) && value >= min && value <= max)
    .sort((a, b) => a - b);
}

/**
 * Angle fan modelled on Gear Link's angle page. Values sit at their real
 * degrees from vertical, so the guide line runs along the mouse's centreline
 * instead of spreading the range across a half circle.
 */
export function AngleDial({
  id,
  label,
  value,
  min,
  max,
  step,
  formatValue,
  imageSrc,
  disabled,
  pendingKey,
  onCommit,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  formatValue: (shown: number) => string;
  imageSrc?: string;
  disabled?: boolean;
  pendingKey?: string;
  onCommit: (next: number) => void | Promise<void>;
}): ReactNode {
  const __uiLocale = useUiLocale();
  const [dragging, setDragging] = useState<number | null>(null);
  const active = useRef(false);
  const pending = useRef(false);
  const revision = useRef(0);
  const shown = dragging ?? value;
  const shownText = useMemo(() => formatValue(shown), [formatValue, shown]);
  // Keep the degree sign out of the centred line box: the dial's centre line
  // runs through the mouse, so the numeral, not the numeral plus unit, has to
  // sit on that axis.
  const shownUnit = shownText.endsWith("°") ? "°" : "";
  const shownNumber = shownUnit ? shownText.slice(0, -1) : shownText;
  const ticks = useMemo(() => tickValues(min, max), [min, max]);

  const commit = (next: number): void => {
    if (disabled || pending.current) return;
    const stepped = min + Math.round((next - min) / step) * step;
    const committed = Math.max(min, Math.min(max, Number(stepped.toFixed(4))));
    const current = ++revision.current;
    pending.current = true;
    setDragging(committed);
    const settle = (): void => {
      if (revision.current !== current) return;
      pending.current = false;
      setDragging(null);
    };
    try {
      Promise.resolve(onCommit(committed)).then(settle, settle);
    } catch (error) {
      settle();
      throw error;
    }
  };

  const valueAtPointer = (event: PointerEvent<HTMLDivElement>): number => {
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = ((event.clientX - rect.left) / Math.max(1, rect.width)) * VIEW_W - CENTRE_X;
    const dy = ((event.clientY - rect.top) / Math.max(1, rect.height)) * VIEW_H - CENTRE_Y;
    // Pointer below the axis has no useful angle; the nearest end wins.
    if (dy >= 0) return dx < 0 ? min : max;
    const degrees = (Math.atan2(dx, -dy) * 180) / Math.PI;
    return Math.max(min, Math.min(max, degrees));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (disabled || pending.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const dy = ((event.clientY - rect.top) / Math.max(1, rect.height)) * VIEW_H - CENTRE_Y;
    if (dy > 20) return;
    active.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(Math.round(valueAtPointer(event)));
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (!active.current || pending.current) return;
    setDragging(Math.round(valueAtPointer(event)));
  };

  const release = (event: PointerEvent<HTMLDivElement>): void => {
    if (!active.current) return;
    active.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    commit(valueAtPointer(event));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (disabled) return;
    const next = event.key === "ArrowLeft" || event.key === "ArrowDown" ? shown - step
      : event.key === "ArrowRight" || event.key === "ArrowUp" ? shown + step
        : event.key === "PageDown" ? shown - step * 5
          : event.key === "PageUp" ? shown + step * 5
            : event.key === "Home" ? min
              : event.key === "End" ? max
                : null;
    if (next === null) return;
    event.preventDefault();
    commit(next);
  };

  const pointerEnd = pointAt(shown, RADIUS - 10);
  const inner = pointAt(shown, POINTER_INNER);
  const arcStart = pointAt(min - ARC_PAD);
  const arcEnd = pointAt(max + ARC_PAD);

  return (
    <div className="angle-dial" data-pending-key={pendingKey}>
      <div className="angle-dial-labels" aria-hidden="true">
        {ticks.map((tick) => (
          <span key={`scale-${tick}`} className={tick === shown ? "is-active" : ""}>
            {tick > 0 ? `+${tick}` : `${tick}`}
          </span>
        ))}
      </div>
      <div
        id={id}
        className="angle-dial-stage"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={displayText(__uiLocale, label)}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={shown}
        aria-valuetext={displayText(__uiLocale, shownText)}
        aria-disabled={disabled || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
        onKeyDown={onKeyDown}
      >
        {imageSrc ? (
          <img
            className="angle-dial-device"
            src={imageSrc}
            alt=""
            draggable={false}
            style={{ transform: `translateX(-50%) rotate(${shown}deg)` }}
          />
        ) : null}
        <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} aria-hidden="true">
          <path
            className="angle-dial-arc"
            d={`M ${arcStart.x} ${arcStart.y} A ${RADIUS} ${RADIUS} 0 0 1 ${arcEnd.x} ${arcEnd.y}`}
          />
          {ticks.map((tick) => {
            const outer = pointAt(tick, RADIUS + 3);
            const innerTick = pointAt(tick, RADIUS - 7);
            return (
              <line
                key={`tick-${tick}`}
                className="angle-dial-tick"
                x1={innerTick.x}
                y1={innerTick.y}
                x2={outer.x}
                y2={outer.y}
              />
            );
          })}
          <line className="angle-dial-pointer" x1={inner.x} y1={inner.y} x2={pointerEnd.x} y2={pointerEnd.y} />
        </svg>
        {ticks.map((tick) => {
          const point = pointAt(tick);
          return (
            <span
              key={`mark-${tick}`}
              className={`angle-dial-mark${tick === shown ? " is-active" : ""}`}
              style={{ left: `${(point.x / VIEW_W) * 100}%`, top: `${(point.y / VIEW_H) * 100}%` }}
              aria-hidden="true"
            >
              <i />
            </span>
          );
        })}
      </div>
      <output className="angle-dial-value">
        <span>{displayText(__uiLocale, shownNumber)}</span>
        {shownUnit ? <span className="angle-dial-degree" aria-hidden="true">{shownUnit}</span> : null}
      </output>
    </div>
  );
}
