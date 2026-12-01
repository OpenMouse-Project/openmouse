import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LogitechRgbColor } from "@openmouse/keyboard-protocol/logitech";
import { keyboardSession, paintLogitechZones, runKeyboardCommand } from "../../../device/controller";
import { t } from "../../../i18n/index";
import { hidKeyForCode } from "../../profiles/hid-keys";
import type { InterfaceLocale } from "../../settings/interface-preferences";

function readColor(value: FormDataEntryValue | null): LogitechRgbColor {
  const rgb = Number.parseInt(String(value).slice(1), 16);
  return { red: rgb >> 16, green: (rgb >> 8) & 255, blue: rgb & 255 };
}

interface Trail {
  session: unknown;
  zones: ReadonlySet<number>;
  duration: number;
  base: LogitechRgbColor;
  color: LogitechRgbColor;
  deadlines: Map<number, ReturnType<typeof setTimeout>>;
  pending: Map<number, LogitechRgbColor>;
  writing: boolean;
  onError: () => void;
}

async function writeTrail(trail: Trail): Promise<void> {
  if (trail.writing) return;
  trail.writing = true;
  try {
    while (trail.pending.size) {
      const frame = Array.from(trail.pending, ([zone, color]) => ({ zone, ...color }));
      trail.pending.clear();
      await paintLogitechZones(trail.session, frame);
    }
  } catch {
    queueMicrotask(trail.onError);
  } finally {
    trail.writing = false;
  }
}

function stopTrail(trail: Trail): void {
  for (const [zone, timer] of trail.deadlines) {
    clearTimeout(timer);
    trail.pending.set(zone, trail.base);
  }
  trail.deadlines.clear();
  void writeTrail(trail);
}

export function LogitechKeyTrail({ locale, busy, zones, initialBase }: {
  locale: InterfaceLocale; busy: boolean; zones: readonly number[]; initialBase: string;
}): ReactNode {
  const capture = useRef<HTMLInputElement>(null);
  const active = useRef<Trail | null>(null);
  const generation = useRef(0);
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => () => {
    generation.current++;
    const trail = active.current;
    active.current = null;
    if (trail) stopTrail(trail);
  }, []);

  function stop(): void {
    const trail = active.current;
    active.current = null;
    if (trail) stopTrail(trail);
    setRunning(false);
  }

  async function start(form: HTMLFormElement): Promise<void> {
    const values = new FormData(form);
    const duration = Number(values.get("duration"));
    if (!Number.isInteger(duration) || duration < 50 || duration > 2000) return;
    const base = readColor(values.get("base"));
    const color = readColor(values.get("color"));
    const session = keyboardSession();
    const token = ++generation.current;
    setStarting(true);
    setFailed(false);
    const prepared = await runKeyboardCommand({
      kind: "logitechZoneColors", colors: zones.map(zone => ({ zone, ...base })),
    }, session);
    if (generation.current !== token) return;
    setStarting(false);
    if (!prepared) return;
    const trail: Trail = {
      session, zones: new Set(zones), duration, base, color,
      deadlines: new Map(), pending: new Map(), writing: false,
      onError: () => {
        if (active.current !== trail) return;
        setFailed(true);
        stop();
      },
    };
    active.current = trail;
    setRunning(true);
    capture.current?.focus();
  }

  return <form className="logitech-lighting-fields" onSubmit={event => {
    event.preventDefault();
    if (!running && !starting) void start(event.currentTarget);
  }}>
    <p className="setting-note">{t(locale, "kb.logitechTrailHint")}</p>
    <label className="keyboard-field"><span>{t(locale, "kb.logitechTrailBase")}</span>
      <input type="color" name="base" defaultValue={initialBase} disabled={running || starting} />
    </label>
    <label className="keyboard-field"><span>{t(locale, "kb.logitechTrailColor")}</span>
      <input type="color" name="color" defaultValue={`#${0xff3299.toString(16)}`} disabled={running || starting} />
    </label>
    <label className="keyboard-field"><span>{t(locale, "kb.logitechTrailDuration")}</span>
      <input type="number" name="duration" min={50} max={2000} step={1} defaultValue={250} required disabled={running || starting} />
    </label>
    <button type="submit" className="om-btn" disabled={busy || running || starting}>{t(locale, "kb.logitechTrailStart")}</button>
    <label className="keyboard-field"><span>{t(locale, "kb.logitechTrailCapture")}</span>
      <input ref={capture} readOnly tabIndex={running ? 0 : -1} onBlur={stop} onKeyDown={event => {
        const trail = active.current;
        if (!trail) return;
        if (event.code === "Escape") {
          event.currentTarget.blur();
          return;
        }
        if (event.repeat || event.code === "Tab" || event.ctrlKey || event.metaKey) return;
        const usage = event.code === "IntlBackslash" ? 0x64 : hidKeyForCode(event.code);
        if (usage === null || !trail.zones.has(usage - 3)) return;
        event.preventDefault();
        const zone = usage - 3;
        clearTimeout(trail.deadlines.get(zone));
        trail.pending.set(zone, trail.color);
        trail.deadlines.set(zone, setTimeout(() => {
          trail.deadlines.delete(zone);
          trail.pending.set(zone, trail.base);
          void writeTrail(trail);
        }, trail.duration));
        void writeTrail(trail);
      }} />
    </label>
    {failed ? <p role="status" className="setting-note">{t(locale, "kb.readFailed")}</p> : null}
  </form>;
}
