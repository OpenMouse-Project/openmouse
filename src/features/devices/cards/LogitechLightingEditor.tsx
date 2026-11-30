import { useState, type FormEvent, type ReactNode } from "react";
import { logitechRgbMode, type LogitechLightingState, type LogitechRgbMode, type LogitechRgbTarget, type LogitechRgbTimers } from "@openmouse/keyboard-protocol/logitech";
import * as control from "../../../device/controller";
import { t, tp, type I18nKey } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";

const MODES: Readonly<Record<LogitechRgbMode, I18nKey>> = {
  Off: "common.off", Static: "kb.logitechSolidColor", Cycling: "rgb.effect.cycle",
  Wave: "rgb.effect.wave", "Breathing single": "rgb.effect.breath",
};

type Props = { locale: InterfaceLocale; busy: boolean; lighting: LogitechLightingState };
const colorFromHex = (hex: string) => ({
  red: Number.parseInt(hex.slice(1, 3), 16),
  green: Number.parseInt(hex.slice(3, 5), 16),
  blue: Number.parseInt(hex.slice(5, 7), 16),
});

// G915 X TKL maps standard USB HID usages to LED IDs. Draw physical positions
// and only render keys that the device included in its presence bitmap.
type Key = { zone: number; label: string };
const key = (usage: number, label: string): Key => ({ zone: usage - 3, label });
const letters = (values: string): Key[] => Array.from(values, label => key(label.charCodeAt(0) - 61, label));
const modifier = (index: number, label: string): Key => ({ zone: 0x68 + index, label });

function keyboardRows(): Key[][] {
  return [
    [key(0x29, "Esc"), ...Array.from({ length: 12 }, (_, index) => key(0x3a + index, `F${index + 1}`)), key(0x46, "PrtSc"), key(0x47, "ScrLk"), key(0x48, "Pause")],
    [...Array.from({ length: 10 }, (_, index) => key(0x1e + index, String((index + 1) % 10))), key(0x2d, "−"), key(0x2e, "+"), key(0x2a, "⌫"), key(0x49, "Ins"), key(0x4a, "Home"), key(0x4b, "PgUp")],
    [key(0x2b, "Tab"), ...letters("QWERTYUIOP"), key(0x2f, "["), key(0x30, "]"), key(0x4c, "Del"), key(0x4d, "End"), key(0x4e, "PgDn")],
    [key(0x39, "Caps"), ...letters("ASDFGHJKL"), key(0x33, ";"), key(0x34, "'"), key(0x32, "#"), key(0x28, "↵")],
    [modifier(1, "Shift"), key(0x64, "<"), ...letters("ZXCVBNM"), key(0x36, ","), key(0x37, "."), key(0x38, "/"), modifier(5, "Shift"), key(0x52, "↑")],
    [modifier(0, "Ctrl"), modifier(3, "Win"), modifier(2, "Alt"), key(0x2c, "␣"), modifier(6, "Alt"), modifier(7, "Win"), modifier(4, "Ctrl"), key(0x50, "←"), key(0x51, "↓"), key(0x4f, "→")],
  ];
}

const hardwareKeys: readonly Key[] = [
  { zone: 0x99, label: "☀" }, { zone: 0x9b, label: "▶" }, { zone: 0x9c, label: "🔇" },
  { zone: 0x9d, label: "⏭" }, { zone: 0x9e, label: "⏮" },
];

export function LogitechZoneEditor({ locale, busy, lighting, mapped }: Props & { mapped: boolean }): ReactNode {
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const present = new Set(lighting.zones.filter(zone => zone > 0 && zone < 255));
  const rows = mapped ? [...keyboardRows(), hardwareKeys] : [];
  const visible = new Set(rows.flat().map(entry => entry.zone));
  const extra = [...present].filter(zone => !visible.has(zone));
  const active = [...selected].filter(zone => present.has(zone));

  function toggle(zone: number): void {
    setSelected(current => {
      const next = new Set(current);
      if (next.has(zone)) next.delete(zone);
      else next.add(zone);
      return next;
    });
  }

  function button(zone: number, label: string): ReactNode {
    const chosen = selected.has(zone);
    return <button key={zone} className={`keyboard-key${chosen ? " is-selected" : ""}`} type="button" disabled={busy}
      aria-pressed={chosen} title={tp(locale, "kb.logitechZoneNumber", { n: zone })} onClick={() => toggle(zone)}>{label}</button>;
  }

  function apply(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!active.length) return;
    const rgb = colorFromHex(String(new FormData(event.currentTarget).get("color")));
    void control.applyKeyboardCommand({ kind: "logitechZoneColors", colors: active.map(zone => ({ ...rgb, zone })) });
  }

  return <article className="setting-card keyboard-workspace-card is-wide">
    <div className="setting-heading"><h2>{t(locale, "kb.logitechZoneEditor")}</h2></div>
    <p className="setting-note">{t(locale, "kb.selectionHint")}</p>
    {rows.length ? <div className="keyboard-key-deck logitech-lighting-deck" dir="ltr">
      {rows.map((row, index) => <div key={index} className="logitech-lighting-row">
        {row.filter(entry => present.has(entry.zone)).map(entry => button(entry.zone, entry.label))}
      </div>)}
    </div> : null}
    {extra.length ? <details open={!mapped}>
      <summary>{t(locale, "kb.logitechOtherZones")}</summary>
      <div className="logitech-lighting-row">
        {extra.map(zone => button(zone, tp(locale, "kb.logitechZoneNumber", { n: zone })))}
      </div>
    </details> : null}
    <form className="logitech-lighting-controls" onSubmit={apply}>
      <button type="button" className="om-btn" disabled={busy} onClick={() => setSelected(present)}>{t(locale, "kb.selectAll")}</button>
      <button type="button" className="om-btn" disabled={busy || !active.length} onClick={() => setSelected(new Set())}>{t(locale, "kb.clearSelection")}</button>
      <output>{tp(locale, "kb.selectedCount", { n: active.length })}</output>
      <label className="keyboard-field"><span>{t(locale, "kb.logitechSolidColor")}</span>
        <input type="color" name="color" disabled={busy} />
      </label>
      <button type="submit" className="om-btn" disabled={busy || !active.length}>{t(locale, "common.apply")}</button>
    </form>
    <p className="setting-note">{t(locale, "kb.logitechColorNoReadback")}</p>
  </article>;
}

export function LogitechClusterEffects({ locale, busy, lighting }: Props): ReactNode {
  const [cluster, setCluster] = useState("");
  const [mode, setMode] = useState<LogitechRgbMode>("Off");
  const [target, setTarget] = useState<LogitechRgbTarget>("active");
  const clusters = cluster === "" ? lighting.rgbZones : lighting.rgbZones.filter(zone => zone.index === Number(cluster));
  const modes = (Object.keys(MODES) as LogitechRgbMode[]).filter(effect =>
    clusters.length && clusters.every(zone => zone.effects.some(info => logitechRgbMode(info.id) === effect)));
  const selectedMode = modes.includes(mode) ? mode : modes[0];
  const usesColor = selectedMode === "Static" || selectedMode === "Breathing single";

  function apply(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!selectedMode) return;
    void control.applyKeyboardCommand({
      kind: "logitechRgbEffect", mode: selectedMode, cluster: cluster === "" ? undefined : Number(cluster),
      target: lighting.timers ? target : "active", color: usesColor ? colorFromHex(String(new FormData(event.currentTarget).get("color"))) : undefined,
    });
  }

  return <article className="setting-card keyboard-workspace-card">
    <div className="setting-heading"><h2>{t(locale, "kb.logitechClusterEffects")}</h2></div>
    <form className="keyboard-fields" onSubmit={apply}>
      <label className="keyboard-field"><span>{t(locale, "kb.logitechTargetZone")}</span>
        <select value={cluster} disabled={busy} onChange={event => setCluster(event.currentTarget.value)}>
          <option value="">{t(locale, "kb.logitechAllZones")}</option>
          {lighting.rgbZones.map(zone =>
            <option key={zone.index} value={String(zone.index)}>{tp(locale, "kb.logitechZoneNumber", { n: zone.index + 1 })}</option>)}
        </select>
      </label>
      {lighting.timers ? <label className="keyboard-field"><span>{t(locale, "kb.logitechEffectWhen")}</span>
        <select value={target} disabled={busy} onChange={event => setTarget(event.currentTarget.value as LogitechRgbTarget)}>
          <option value="active">{t(locale, "kb.logitechEffectActive")}</option>
          <option value="idle">{t(locale, "kb.logitechInactivity")}</option>
        </select>
      </label> : null}
      <label className="keyboard-field"><span>{t(locale, "kb.logitechRgbEffect")}</span>
        <select value={selectedMode ?? ""} disabled={busy || !modes.length} onChange={event => setMode(event.currentTarget.value as LogitechRgbMode)}>
          {modes.map(effect => <option key={effect} value={effect}>{t(locale, MODES[effect])}</option>)}
        </select>
      </label>
      {usesColor ? <label className="keyboard-field"><span>{t(locale, "kb.logitechSolidColor")}</span>
        <input type="color" name="color" disabled={busy} />
      </label> : null}
      <button type="submit" className="om-btn" disabled={busy || !selectedMode}>{t(locale, "common.apply")}</button>
    </form>
    <p className="setting-note">{t(locale, "kb.logitechRgbNoReadback")}</p>
  </article>;
}

export function LogitechInactivity({ locale, busy, timers }: { locale: InterfaceLocale; busy: boolean; timers: LogitechRgbTimers }): ReactNode {
  const readSeconds = (data: FormData, name: string) => {
    const value = String(data.get(name) ?? "");
    return value === "" ? null : Number(value);
  };

  function apply(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void control.applyKeyboardCommand({
      kind: "logitechRgbTimers",
      timers: { dimAfterSeconds: readSeconds(data, "dim"), offAfterDimSeconds: readSeconds(data, "off") },
    });
  }

  return <article className="setting-card keyboard-workspace-card">
    <div className="setting-heading"><h2>{t(locale, "kb.logitechInactivity")}</h2></div>
    <form key={`${timers.dimAfterSeconds}:${timers.offAfterDimSeconds}`} className="keyboard-fields" onSubmit={apply}>
      <label className="keyboard-field"><span>{t(locale, "kb.logitechDimAfter")}</span>
        <input type="number" name="dim" min={0} max={65534} step={1} placeholder={t(locale, "kb.logitechNever")} defaultValue={timers.dimAfterSeconds ?? ""} disabled={busy} />
      </label>
      <label className="keyboard-field"><span>{t(locale, "kb.logitechLightsOffAfter")}</span>
        <input type="number" name="off" min={0} max={65534} step={1} placeholder={t(locale, "kb.logitechNever")} defaultValue={timers.offAfterDimSeconds ?? ""} disabled={busy} />
      </label>
      <p className="setting-note">{t(locale, "kb.logitechTimerHint")}</p>
      <button type="submit" className="om-btn" disabled={busy}>{t(locale, "common.apply")}</button>
    </form>
  </article>;
}
