import { useEffect, useId, useRef, useState } from "react";
import type { InterfaceLocale } from "../settings/interface-preferences";
import { t } from "../../i18n/index";

type Depth = number | null;
type Sample = { time: number; depths: [Depth, Depth] };

export function TravelGraph({ locale, subscribe, maximum, ticks, tickLabel, format, thresholds }: {
  locale: InterfaceLocale;
  subscribe: (listener: (left: Depth, right: Depth) => void) => () => void;
  maximum: number;
  ticks: readonly number[];
  tickLabel?: (value: number) => string;
  format: (value: number) => string;
  thresholds: readonly [Depth, Depth];
}) {
  const [samples, setSamples] = useState<Sample[]>([]);
  const received = useRef<Sample[]>([]);
  const traces = useRef<Array<SVGPolylineElement | null>>([]);
  const activeTraces = useRef<Array<SVGPolylineElement | null>>([]);
  const areas = useRef<Array<SVGPathElement | null>>([]);
  const limits = useRef(thresholds);
  limits.current = thresholds;
  const plotId = useId().replace(/:/g, "");
  const height = (value: number) => 10 + Math.max(0, Math.min(maximum, value)) / maximum * 220;
  useEffect(() => {
    const clear = () => { received.current = []; setSamples([]); };
    const stop = subscribe((left, right) => {
      const depths = [left, right].map(value => value !== null && Number.isFinite(value) ? value : null) as [Depth, Depth];
      if (depths.every(value => value === null)) { clear(); return; }
      const time = performance.now();
      received.current = [...received.current.filter(sample => time - sample.time < 3000), { time, depths }].slice(-300);
      setSamples(received.current);
    });
    const stale = setInterval(() => {
      const last = received.current[received.current.length - 1];
      if (last && performance.now() - last.time > 1500) clear();
    }, 500);
    let frame = 0;
    const draw = () => {
      const now = performance.now();
      const at = (time: number) => 598 - (now - time) / 3000 * 566;
      for (const side of [0, 1] as const) {
        const visible = received.current.filter(sample => now - sample.time <= 3000 && sample.depths[side] !== null);
        const points = visible.map(sample => `${at(sample.time)},${height(sample.depths[side]!)}`).join(" ");
        traces.current[side]?.setAttribute("points", points);
        activeTraces.current[side]?.setAttribute("points", points);
        const threshold = limits.current[side];
        const first = visible[0], last = visible[visible.length - 1];
        areas.current[side]?.setAttribute("d", first && last && threshold !== null
          ? `M${at(first.time)},${height(threshold)} L${points.replaceAll(" ", " L")} L${at(last.time)},${height(threshold)} Z` : "");
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => { stop(); clearInterval(stale); cancelAnimationFrame(frame); };
  }, [subscribe, maximum]);
  const latest = samples[samples.length - 1];
  return <div className="magnetic-travel">
    <strong>{t(locale, "magnetic.liveTravel")}</strong>
    {!latest ? <p role="status">{t(locale, "magnetic.waitingTravel")}</p> : null}
    <div className="magnetic-travel-grid">
      {([0, 1] as const).map(side => {
        const threshold = thresholds[side];
        const depth = latest?.depths[side] ?? null;
        const label = t(locale, side === 0 ? "adv.leftButton" : "adv.rightButton");
        const clipId = `${plotId}-${side}`;
        const line = height(threshold ?? maximum);
        return <figure key={side}>
          <figcaption><span>{label}</span><output aria-live="off" data-actuated={depth !== null && threshold !== null && depth >= threshold}>{depth === null ? "-" : format(depth)}</output></figcaption>
          <svg viewBox="0 0 600 250" role="img" aria-label={label}>
            <defs><clipPath id={clipId}><rect x="32" y={line} width="566" height={230 - line} /></clipPath></defs>
            {ticks.map(value => <g key={value}>
              <line className="magnetic-travel-gridline" x1="32" x2="598" y1={height(value)} y2={height(value)} />
              <text x="0" y={height(value) + 4}>{tickLabel ? tickLabel(value) : value}</text>
            </g>)}
            {threshold !== null ? <line className="magnetic-travel-threshold" x1="32" x2="598" y1={line} y2={line} /> : null}
            <polyline className="magnetic-travel-line" ref={node => { traces.current[side] = node; }} />
            <g clipPath={`url(#${clipId})`}>
              <path className="magnetic-travel-active-area" ref={node => { areas.current[side] = node; }} />
              <polyline className="magnetic-travel-line magnetic-travel-active-line" ref={node => { activeTraces.current[side] = node; }} />
            </g>
          </svg>
        </figure>;
      })}
    </div>
  </div>;
}
