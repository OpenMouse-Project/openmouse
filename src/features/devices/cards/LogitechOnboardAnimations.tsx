import { useState, type FormEvent, type ReactNode } from "react";
import type { LogitechAnimationSlot, LogitechRgbColor } from "@openmouse/keyboard-protocol/logitech";
import { applyKeyboardCommand } from "../../../device/controller";
import { t, tp } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { G915_ROWS } from "./logitech-g915-layout";
import { auroraColors, circularFrames, LOGITECH_RAINBOW_STEPS, logitechFormColor, logitechLedPositions } from "./logitech-lighting-frames";

const primaryColor = `#${0x00eedc.toString(16).padStart(6, "0")}`;
const secondaryColor = `#${0xb432ff.toString(16)}`;

type Kind = "fixed" | "aurora" | "circle";

export function LogitechOnboardAnimations({ locale, busy, slots, available }: {
  locale: InterfaceLocale; busy: boolean; slots: readonly LogitechAnimationSlot[]; available: readonly number[];
}): ReactNode {
  const [slot, setSlot] = useState<0 | 1>(slots.find(item => item.name === null)?.slot ?? 0);
  const [kind, setKind] = useState<Kind>("aurora");
  const [paint, setPaint] = useState(primaryColor);
  const [byKey, setByKey] = useState<ReadonlyMap<number, string>>(new Map());
  const positions = logitechLedPositions(G915_ROWS, available.filter(zone => zone > 0));
  const present = new Set(positions.map(({ zone }) => zone));
  const current = slots.find(item => item.slot === slot);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (!current || (current.name && !fields.has("replace"))) return;
    const color = (name: string): LogitechRgbColor => logitechFormColor(fields.get(name));
    const base = color("primary");
    const phase = circularFrames(positions);
    const frames = kind === "circle" ? Array.from({ length: LOGITECH_RAINBOW_STEPS }, (_, step) => ({ colors: phase(step) }))
      : [{ colors: kind === "aurora" ? auroraColors(positions, base, color("secondary"))
        : positions.map(({ zone }) => ({ zone, ...(byKey.has(zone) ? logitechFormColor(byKey.get(zone)!) : base) })) }];
    void applyKeyboardCommand({ kind: "logitechOnboardAnimationSave", slot, expectedName: current.name,
      animation: { name: String(fields.get("name")), frames, frameMs: kind === "circle" ? Math.round(Number(fields.get("period")) / LOGITECH_RAINBOW_STEPS) : 1000 } });
  }

  return <details>
    <summary>{t(locale, "kb.logitechOnboardAnimations")}</summary>
    <form className="keyboard-fields" onSubmit={submit}>
      <p className="setting-note">{t(locale, "kb.logitechOnboardAnimationHint")}</p>
      <fieldset className="logitech-lighting-fields" disabled={busy}>
        <label className="keyboard-field"><span>{t(locale, "kb.logitechOnboardAnimationSlot")}</span>
          <select value={slot} onChange={event => setSlot(Number(event.currentTarget.value) as 0 | 1)}>
            {slots.map(item => <option key={item.slot} value={item.slot}>
              {tp(locale, "kb.logitechOnboardAnimationShortcut", { n: item.slot + 8 })}{item.name ? ` · ${item.name}` : ""}
            </option>)}
          </select>
        </label>
        <label className="keyboard-field"><span>{t(locale, "kb.logitechOnboardAnimationName")}</span>
          <input name="name" type="text" defaultValue="OpenMouse" maxLength={31} required pattern="[ -~]+" autoComplete="off" />
        </label>
        <label className="keyboard-field"><span>{t(locale, "kb.logitechOnboardLighting")}</span>
          <select value={kind} onChange={event => setKind(event.currentTarget.value as Kind)}>
            <option value="fixed">{t(locale, "kb.logitechOnboardFixedKeys")}</option>
            <option value="aurora">{t(locale, "kb.logitechAurora")}</option>
            <option value="circle">{t(locale, "kb.logitechCircularRainbow")}</option>
          </select>
        </label>
        {kind === "circle" ? <label className="keyboard-field"><span>{t(locale, "kb.logitechEffectPeriod")}</span>
          <input name="period" type="number" min={1000} max={10000} defaultValue={3000} required />
        </label> : <label className="keyboard-field"><span>{t(locale, "kb.logitechPrimaryColor")}</span>
          <input name="primary" type="color" defaultValue={primaryColor} />
        </label>}
        {kind === "aurora" ? <label className="keyboard-field"><span>{t(locale, "kb.logitechSecondaryColor")}</span>
          <input name="secondary" type="color" defaultValue={secondaryColor} />
        </label> : null}
        {kind === "fixed" ? <label className="keyboard-field"><span>{t(locale, "kb.logitechOnboardPaint")}</span>
          <input type="color" value={paint} onChange={event => setPaint(event.currentTarget.value)} />
        </label> : null}
      </fieldset>
      {kind === "fixed" ? <div className="keyboard-key-deck logitech-lighting-deck" dir="ltr">
        {G915_ROWS.map((row, i) => <div key={i} className="logitech-lighting-row">
          {row.filter(({ zone }) => present.has(zone)).map(({ zone, label }) => <button key={zone} type="button"
            className={`keyboard-key${byKey.has(zone) ? " is-selected" : ""}`} disabled={busy} aria-pressed={byKey.has(zone)}
            onClick={() => setByKey(keys => {
              const next = new Map(keys);
              if (next.get(zone) === paint) next.delete(zone);
              else next.set(zone, paint);
              return next;
            })}>
            {label}{byKey.has(zone) ? <span style={{ backgroundColor: byKey.get(zone), inlineSize: 8, blockSize: 3 }} aria-hidden /> : null}
          </button>)}
        </div>)}
      </div> : null}
      {current?.name ? <label className="keyboard-inline-form" key={`${slot}:${current.name}`}>
        <input name="replace" type="checkbox" required disabled={busy} />{t(locale, "kb.logitechOnboardAnimationReplace")}
      </label> : null}
      <div className="keyboard-inline-form"><button type="submit" className="om-btn" disabled={busy || !positions.length}>{t(locale, "common.save")}</button></div>
    </form>
  </details>;
}
