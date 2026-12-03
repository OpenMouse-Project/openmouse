import { useEffect, useRef, useState, type ReactNode } from "react";
import { applyKeyboardCommand, keyboardSession, paintLogitechZones, runKeyboardCommand } from "../../../device/controller";
import { t } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { LogitechKeyTrail } from "./LogitechKeyTrail";
import { auroraColors, circularFrames, LOGITECH_RAINBOW_STEPS, logitechFormColor, logitechLedPositions } from "./logitech-lighting-frames";

export type LogitechPerKeyEffect = "trail" | "aurora" | "circle";

interface EffectProps { locale: InterfaceLocale; busy: boolean; positions: ReturnType<typeof logitechLedPositions> }
interface Animation { timer?: ReturnType<typeof setTimeout> }

function Aurora({ locale, busy, positions }: EffectProps): ReactNode {
  return <form className="logitech-lighting-fields" onSubmit={event => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const colors = auroraColors(positions, logitechFormColor(values.get("primary")), logitechFormColor(values.get("secondary")));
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
    const frame = circularFrames(positions);
    const ready = await runKeyboardCommand({ kind: "logitechZoneColors", colors: frame(0) }, session);
    if (animation.current !== run) return;
    if (!ready) {
      stop();
      return;
    }
    const started = performance.now();
    const delay = Math.max(100, period / LOGITECH_RAINBOW_STEPS);
    let previousPhase = 0;
    async function tick(): Promise<void> {
      if (animation.current !== run) return;
      const phase = Math.floor((performance.now() - started) * LOGITECH_RAINBOW_STEPS / period) % LOGITECH_RAINBOW_STEPS;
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
  const positions = logitechLedPositions(rows, available);
  if (effect === "trail") return <LogitechKeyTrail locale={locale} busy={busy} zones={positions.map(({ zone }) => zone)} initialBase={initialBase} />;
  if (effect === "aurora") return <Aurora locale={locale} busy={busy} positions={positions} />;
  return <CircularRainbow locale={locale} busy={busy} positions={positions} />;
}
