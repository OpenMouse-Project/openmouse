import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LogitechRgbColor } from "@openmouse/keyboard-protocol/logitech";
import { applyKeyboardCommand, keyboardSession, paintLogitechZones, runKeyboardCommand } from "../../../device/controller";
import { t } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { LogitechKeyTrail } from "./LogitechKeyTrail";

export type LogitechPerKeyEffect = "trail" | "aurora" | "circle";

interface LedPosition { zone: number; x: number; y: number }
interface EffectProps { locale: InterfaceLocale; busy: boolean; positions: readonly LedPosition[] }
interface Animation { timer?: ReturnType<typeof setTimeout> }

const rainbow = [
  [255, 0, 0], [255, 128, 0], [255, 255, 0], [128, 255, 0],
  [0, 255, 0], [0, 255, 128], [0, 255, 255], [0, 128, 255],
  [0, 0, 255], [128, 0, 255], [255, 0, 255], [255, 0, 128],
] as const;

function formColor(value: FormDataEntryValue | null): LogitechRgbColor {
  const rgb = Number.parseInt(String(value).slice(1), 16);
  return { red: rgb >> 16, green: (rgb >> 8) & 255, blue: rgb & 255 };
}

function Aurora({ locale, busy, positions }: EffectProps): ReactNode {
  return <form className="logitech-lighting-fields" onSubmit={event => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const start = formColor(values.get("primary"));
    const end = formColor(values.get("secondary"));
    const colors = positions.map(({ zone, x }) => {
      const mix = (first: number, last: number) => Math.round(first + (last - first) * x);
      return { zone, red: mix(start.red, end.red), green: mix(start.green, end.green), blue: mix(start.blue, end.blue) };
    });
    void applyKeyboardCommand({ kind: "logitechZoneColors", colors });
  }}>
    <label className="keyboard-field"><span>{t(locale, "kb.logitechPrimaryColor")}</span>
      <input type="color" name="primary" disabled={busy} defaultValue={`#${0x00eedc.toString(16).padStart(6, "0")}`} />
    </label>
    <label className="keyboard-field"><span>{t(locale, "kb.logitechSecondaryColor")}</span>
      <input type="color" name="secondary" disabled={busy} defaultValue={`#${0xb432ff.toString(16)}`} />
    </label>
    <button type="submit" className="om-btn" disabled={busy}>{t(locale, "common.apply")}</button>
  </form>;
}

function CircularRainbow({ locale, busy, positions }: EffectProps): ReactNode {
  const animation = useRef<Animation | null>(null);
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => () => {
    clearTimeout(animation.current?.timer);
    animation.current = null;
  }, []);

  function stop(): void {
    clearTimeout(animation.current?.timer);
    animation.current = null;
    setRunning(false);
  }

  async function start(period: number): Promise<void> {
    if (animation.current || !Number.isInteger(period) || period < 1000 || period > 10000) return;
    const run: Animation = {};
    animation.current = run;
    setRunning(true);
    setFailed(false);
    const session = keyboardSession();
    const bands = positions.map(({ zone, x, y }) => {
      const turns = Math.atan2(y - 0.5, (x - 0.5) * 2.4) / (2 * Math.PI);
      return { zone, band: Math.round(turns * rainbow.length) + rainbow.length };
    });
    const frame = (phase: number) => bands.map(({ zone, band }) => {
      const [red, green, blue] = rainbow[(band + rainbow.length - phase) % rainbow.length]!;
      return { zone, red, green, blue };
    });
    const ready = await runKeyboardCommand({ kind: "logitechZoneColors", colors: frame(0) }, session);
    if (animation.current !== run) return;
    if (!ready) {
      stop();
      return;
    }
    const started = performance.now();
    const delay = Math.max(100, period / rainbow.length);
    let previousPhase = 0;
    async function tick(): Promise<void> {
      if (animation.current !== run) return;
      const phase = Math.floor((performance.now() - started) * rainbow.length / period) % rainbow.length;
      try {
        if (phase !== previousPhase) {
          await paintLogitechZones(session, frame(phase), false);
          previousPhase = phase;
        }
      } catch {
        if (animation.current === run) {
          stop();
          setFailed(true);
        }
        return;
      }
      if (animation.current === run) run.timer = setTimeout(tick, delay);
    }
    run.timer = setTimeout(tick, delay);
  }

  return <form className="logitech-lighting-fields" onSubmit={event => {
    event.preventDefault();
    void start(Number(new FormData(event.currentTarget).get("period")));
  }}>
    <label className="keyboard-field"><span>{t(locale, "kb.logitechEffectPeriod")}</span>
      <input type="number" name="period" min={1000} max={10000} step={1} defaultValue={3000} required disabled={running} />
    </label>
    {running ? <button type="button" className="om-btn" onClick={stop}>{t(locale, "map.stop")}</button>
      : <button type="submit" className="om-btn" disabled={busy}>{t(locale, "common.apply")}</button>}
    <p className="setting-note">{t(locale, "kb.logitechCircularHint")}</p>
    {failed ? <p role="status" className="setting-note">{t(locale, "kb.readFailed")}</p> : null}
  </form>;
}

export default function LogitechPerKeyEffects({ effect, locale, busy, rows, available, initialBase }: {
  effect: LogitechPerKeyEffect; locale: InterfaceLocale; busy: boolean;
  rows: readonly (readonly { zone: number }[])[]; available: readonly number[]; initialBase: string;
}): ReactNode {
  const present = new Set(available);
  const positions = rows.flatMap((row, y) => row.flatMap(({ zone }, x) => present.has(zone)
    ? [{ zone, x: x / Math.max(1, row.length - 1), y: y / Math.max(1, rows.length - 1) }] : []));
  if (effect === "trail") return <LogitechKeyTrail locale={locale} busy={busy} zones={positions.map(({ zone }) => zone)} initialBase={initialBase} />;
  if (effect === "aurora") return <Aurora locale={locale} busy={busy} positions={positions} />;
  return <CircularRainbow locale={locale} busy={busy} positions={positions} />;
}
