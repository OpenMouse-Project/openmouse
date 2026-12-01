import { useState, type FormEvent, type ReactNode } from "react";
import { logitechRgbMode, logitechSupportsWaveDirection, type LogitechLightingState, type LogitechRgbColor, type LogitechRgbMode, type LogitechStartupLighting, type LogitechRgbTarget, type LogitechRgbTimers, type LogitechRgbWaveDirection } from "@openmouse/keyboard-protocol/logitech";
import { Keyboard, Power } from "lucide-react";
import * as control from "../../../device/controller";
import { t, tp, type I18nKey } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { LogitechKeyTrail } from "./LogitechKeyTrail";

const MODES: Readonly<Record<LogitechRgbMode, I18nKey>> = {
  Off: "common.off", Static: "kb.logitechSolidColor", Cycling: "kb.logitechColorCycle",
  Wave: "kb.logitechRainbowWave", "Breathing single": "adv.ledBreathing", Ripple: "kb.logitechKeyRipple",
};
const WAVE_DIRECTIONS = [[1, "kb.logitechWaveRight"], [3, "kb.logitechWaveCenterOut"], [8, "kb.logitechWaveCenterIn"], [2, "kb.logitechWaveDown"]] as const;

type Props = { locale: InterfaceLocale; busy: boolean; lighting: LogitechLightingState };
const colorFromHex = (hex: string) => ({
  red: Number.parseInt(hex.slice(1, 3), 16),
  green: Number.parseInt(hex.slice(3, 5), 16),
  blue: Number.parseInt(hex.slice(5, 7), 16),
});

const PRESETS = [
  [0, 255, 255], [39, 114, 255], [160, 91, 255], [255, 48, 132],
  [255, 72, 48], [255, 183, 41], [30, 218, 112], [255, 255, 255], [0, 0, 0],
] as const;

function colorHex({ red, green, blue }: LogitechRgbColor): string {
  return `#${[red, green, blue].map(value => value.toString(16).padStart(2, "0")).join("")}`;
}

function LogitechPalette({ locale, disabled, onApply }: {
  locale: InterfaceLocale; disabled: boolean; onApply: (color: LogitechRgbColor) => void;
}): ReactNode {
  return <div className="logitech-palette" role="group" aria-label={t(locale, "kb.logitechPresets")}>
    <span>{t(locale, "kb.logitechPresets")}</span>
    {PRESETS.map(([red, green, blue]) => {
      const color = { red, green, blue };
      const hex = colorHex(color);
      return <button key={hex} type="button" className="om-btn is-icon" title={hex} aria-label={hex} disabled={disabled}
        onClick={() => onApply(color)}><span aria-hidden style={{ backgroundColor: hex }} /></button>;
    })}
  </div>;
}

// G915 X TKL maps standard USB HID usages to LED IDs. Draw physical positions
// and only render keys that the device included in its presence bitmap.
type Key = { zone: number; label: string };
const key = (usage: number, label: string): Key => ({ zone: usage - 3, label });
const letters = (values: string): Key[] => Array.from(values, label => key(label.charCodeAt(0) - 61, label));
const modifier = (index: number, label: string): Key => ({ zone: 0x68 + index, label });

function keyboardRows(): Key[][] {
  return [
    [key(0x29, "Esc"), ...Array.from({ length: 12 }, (_, index) => key(0x3a + index, `F${index + 1}`)), key(0x46, "PrtSc"), key(0x47, "ScrLk"), key(0x48, "Pause")],
    [key(0x35, "`"), ...Array.from({ length: 10 }, (_, index) => key(0x1e + index, String((index + 1) % 10))), key(0x2d, "−"), key(0x2e, "+"), key(0x2a, "⌫"), key(0x49, "Ins"), key(0x4a, "Home"), key(0x4b, "PgUp")],
    [key(0x2b, "Tab"), ...letters("QWERTYUIOP"), key(0x2f, "["), key(0x30, "]"), key(0x31, "\\"), key(0x4c, "Del"), key(0x4d, "End"), key(0x4e, "PgDn")],
    [key(0x39, "Caps"), ...letters("ASDFGHJKL"), key(0x33, ";"), key(0x34, "'"), key(0x32, "#"), key(0x28, "↵")],
    [modifier(1, "Shift"), key(0x64, "<"), ...letters("ZXCVBNM"), key(0x36, ","), key(0x37, "."), key(0x38, "/"), modifier(5, "Shift"), key(0x52, "↑")],
    [modifier(0, "Ctrl"), modifier(3, "Win"), modifier(2, "Alt"), key(0x2c, "␣"), modifier(6, "Alt"), modifier(7, "Win"), modifier(4, "Ctrl"), key(0x50, "←"), key(0x51, "↓"), key(0x4f, "→")],
  ];
}

const hardwareKeys: readonly { zone: number; label: I18nKey }[] = [
  { zone: 0xd2, label: "kb.logitechLogo" },
  { zone: 0x99, label: "kb.brightness" },
  { zone: 0x9e, label: "prof.prevTrack" },
  { zone: 0x9b, label: "map.playPause" },
  { zone: 0x9d, label: "prof.nextTrack" },
  { zone: 0x9c, label: "prof.mute" },
];
const spaceZone = 0x2c - 3;
// USB HID usages 0x53–0x63 are the numeric keypad. The TKL firmware
// advertises their LED IDs even though the chassis has no number pad.
const numpadLedKeys = ["Num", "/", "*", "−", "+", "↵", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "."];

export function LogitechZoneEditor({ locale, busy, lighting, mapped }: Props & { mapped: boolean }): ReactNode {
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const present = new Set(lighting.zones.filter(zone => zone > 0 && zone < 255));
  const auxiliary = mapped ? hardwareKeys.filter(entry => present.has(entry.zone)) : [];
  const rows = mapped ? keyboardRows() : [];
  const mappedZones = rows.flatMap(row => row.filter(key => present.has(key.zone)).map(key => key.zone));
  const visible = new Set([...rows.flat(), ...auxiliary].map(entry => entry.zone));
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

  function button(zone: number, label: string, isSpace = false): ReactNode {
    const chosen = selected.has(zone);
    return <button key={zone} className={`keyboard-key${isSpace ? " logitech-spacebar" : ""}${chosen ? " is-selected" : ""}`} type="button" disabled={busy}
      aria-pressed={chosen} aria-label={isSpace ? t(locale, "key.space") : undefined} onClick={() => toggle(zone)}>{label}</button>;
  }

  function applyColor(color: LogitechRgbColor): void {
    if (active.length) void control.applyKeyboardCommand({ kind: "logitechZoneColors", colors: active.map(zone => ({ ...color, zone })) });
  }

  return <article className="setting-card keyboard-workspace-card">
    <div className="setting-heading"><Keyboard aria-hidden /><h2>{t(locale, "kb.logitechZoneEditor")}</h2></div>
    <p className="setting-note">{t(locale, "kb.selectionHint")}</p>
    {rows.length ? <div className="keyboard-key-deck logitech-lighting-deck" dir="ltr">
      {auxiliary.length ? <div className="logitech-lighting-row">
        {auxiliary.map(entry => button(entry.zone, t(locale, entry.label)))}
      </div> : null}
      {rows.map((row, index) => <div key={index} className="logitech-lighting-row">
        {row.filter(entry => present.has(entry.zone)).map(entry => button(entry.zone, entry.label, entry.zone === spaceZone))}
      </div>)}
    </div> : null}
    {extra.length ? <details open={!mapped}>
      <summary>{t(locale, "kb.logitechOtherZones")}</summary>
      {mapped ? <p className="setting-note">{t(locale, "kb.logitechFirmwareLedsHint")}</p> : null}
      <div className="logitech-lighting-row">
        {extra.map(zone => {
          const keypadKey = mapped ? numpadLedKeys[zone - 80] : undefined;
          return button(zone, keypadKey
            ? tp(locale, "kb.logitechNumpad", { key: keypadKey })
            : tp(locale, "kb.logitechLedId", { id: `0x${zone.toString(16).toUpperCase().padStart(2, "0")}` }));
        })}
      </div>
    </details> : null}
    <form className="logitech-lighting-controls" onSubmit={event => {
      event.preventDefault();
      applyColor(colorFromHex(String(new FormData(event.currentTarget).get("color"))));
    }}>
      <button type="button" className="om-btn" disabled={busy} onClick={() => setSelected(present)}>{t(locale, "kb.selectAll")}</button>
      <button type="button" className="om-btn" disabled={busy || !active.length} onClick={() => setSelected(new Set())}>{t(locale, "kb.clearSelection")}</button>
      <output>{tp(locale, "kb.selectedCount", { n: active.length })}</output>
      <label className="keyboard-field"><span>{t(locale, "kb.logitechSolidColor")}</span>
        <input type="color" name="color" disabled={busy} />
      </label>
      <button type="submit" className="om-btn" disabled={busy || !active.length}>{t(locale, "common.apply")}</button>
    </form>
    <LogitechPalette locale={locale} disabled={busy || !active.length} onApply={applyColor} />
    <p className="setting-note">{t(locale, "kb.logitechColorNoReadback")}</p>
    {mappedZones.length ? <>
      <form className="logitech-lighting-fields" onSubmit={event => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const start = colorFromHex(String(values.get("primary")));
        const end = colorFromHex(String(values.get("secondary")));
        const colors = rows.flatMap(row => row.flatMap(({ zone }, index) => {
          if (!present.has(zone)) return [];
          const mix = (first: number, last: number) => Math.round(first + (last - first) * index / Math.max(1, row.length - 1));
          return [{ zone, red: mix(start.red, end.red), green: mix(start.green, end.green), blue: mix(start.blue, end.blue) }];
        }));
        void control.applyKeyboardCommand({ kind: "logitechZoneColors", colors });
      }}>
        <p className="setting-note">{t(locale, "kb.logitechAurora")}</p>
        <label className="keyboard-field"><span>{t(locale, "kb.logitechPrimaryColor")}</span>
          <input type="color" name="primary" disabled={busy} defaultValue={colorHex({ red: 0, green: 238, blue: 220 })} />
        </label>
        <label className="keyboard-field"><span>{t(locale, "kb.logitechSecondaryColor")}</span>
          <input type="color" name="secondary" disabled={busy} defaultValue={colorHex({ red: 180, green: 50, blue: 255 })} />
        </label>
        <button type="submit" className="om-btn" disabled={busy}>{t(locale, "common.apply")}</button>
      </form>
      <LogitechKeyTrail locale={locale} busy={busy} zones={mappedZones} />
    </> : null}
  </article>;
}

export function LogitechClusterEffects({ locale, busy, lighting, target, idleBrightness }: Props & {
  target: LogitechRgbTarget; idleBrightness?: boolean;
}): ReactNode {
  const [cluster, setCluster] = useState("");
  const [mode, setMode] = useState<LogitechRgbMode>("Static");
  const [color, setColor] = useState(colorHex({ red: 0, green: 255, blue: 255 }));
  const [intensity, setIntensity] = useState(String(lighting.idleBrightness ?? ""));
  const [periods, setPeriods] = useState<Partial<Record<LogitechRgbMode, string>>>({});
  const [direction, setDirection] = useState<LogitechRgbWaveDirection>(1);
  const allClusters = lighting.rgbZones;
  const clusters = cluster === "" ? allClusters : allClusters.filter(zone => zone.index === Number(cluster));
  const supports = (zone: (typeof allClusters)[number], effect: LogitechRgbMode): boolean =>
    zone.effects.some(info => logitechRgbMode(info.id) === effect);
  const modes = (Object.keys(MODES) as LogitechRgbMode[]).filter(effect => {
    if (effect === "Ripple" && target === "idle") return false;
    const count = clusters.filter(zone => supports(zone, effect)).length;
    return count > 0 && (count === 1 || count === clusters.length);
  });
  const selectedMode = modes.includes(mode) ? mode : modes[0];
  const waveClusters = clusters.filter(zone => supports(zone, "Wave"));
  const directions = selectedMode === "Wave" ? WAVE_DIRECTIONS.filter(([value]) =>
    waveClusters.every(zone => zone.effects.some(effect => logitechSupportsWaveDirection(effect, value)))) : [];
  const selectedDirection = directions.some(([value]) => value === direction) ? direction : directions[0]?.[0];
  const usesColor = selectedMode === "Static" || selectedMode === "Breathing single" || selectedMode === "Ripple";
  const usesPeriod = selectedMode !== undefined && selectedMode !== "Off" && selectedMode !== "Static";
  const minPeriod = selectedMode === "Ripple" ? 2 : 1;
  const maxPeriod = selectedMode === "Ripple" ? 200 : 65535;
  const period = selectedMode ? periods[selectedMode] ?? "" : "";
  const validPeriod = !usesPeriod || period === "" || (Number.isInteger(Number(period)) && Number(period) >= minPeriod && Number(period) <= maxPeriod);
  const validIntensity = !idleBrightness || intensity === "" || (Number.isInteger(Number(intensity)) && Number(intensity) >= 0 && Number(intensity) <= 100);

  function chooseMode(effect: LogitechRgbMode): void {
    setMode(effect);
    if (cluster !== "") return;
    const matching = allClusters.filter(zone => supports(zone, effect));
    if (matching.length === 1 && allClusters.length > 1) setCluster(String(matching[0]!.index));
  }

  function apply(effect: LogitechRgbMode, rgb?: LogitechRgbColor, periodMs?: number): void {
    if (!validIntensity) return;
    const matching = clusters.filter(zone => supports(zone, effect));
    // At most one explicit target is needed when a mode is unavailable on the logo.
    const destination = cluster !== "" ? Number(cluster)
      : matching.length === 1 && clusters.length > 1 ? matching[0]!.index : undefined;
    void control.applyKeyboardCommand({
      kind: "logitechRgbEffect", mode: effect, cluster: destination,
      target, color: rgb, periodMs, direction: effect === "Wave" ? selectedDirection : undefined,
      intensity: idleBrightness && intensity !== "" ? Number(intensity) : undefined,
    });
  }

  return <>
    <form className="logitech-lighting-fields" onSubmit={event => {
      event.preventDefault();
      if (selectedMode && validPeriod) {
        apply(selectedMode, usesColor ? colorFromHex(color) : undefined, usesPeriod && period !== "" ? Number(period) : undefined);
      }
    }}>
      <label className="keyboard-field"><span>{t(locale, "kb.logitechTargetZone")}</span>
        <select value={cluster} disabled={busy} onChange={event => {
          const value = event.currentTarget.value;
          if (value === "" && !allClusters.every(zone => supports(zone, mode))) setMode("Static");
          setCluster(value);
        }}>
          <option value="">{t(locale, "kb.logitechAllZones")}</option>
          {lighting.rgbZones.map(zone =>
            <option key={zone.index} value={String(zone.index)}>{zone.location === 1 ? t(locale, "map.keysSection")
              : zone.location === 2 ? t(locale, "kb.logitechLogo") : tp(locale, "kb.logitechZoneNumber", { n: zone.index + 1 })}</option>)}
        </select>
      </label>
      <label className="keyboard-field"><span>{t(locale, "kb.logitechRgbEffect")}</span>
        <select value={selectedMode ?? ""} disabled={busy || !modes.length} onChange={event => chooseMode(event.currentTarget.value as LogitechRgbMode)}>
          {modes.map(effect => <option key={effect} value={effect}>{t(locale, MODES[effect])}</option>)}
        </select>
      </label>
      <label className="keyboard-field"><span>{t(locale, "dpi.color")}</span>
        <input type="color" value={color} disabled={busy || !usesColor} onChange={event => setColor(event.currentTarget.value)} />
      </label>
      {usesPeriod ? <label className="keyboard-field"><span>{t(locale, "kb.logitechEffectPeriod")}</span>
        <input type="number" min={minPeriod} max={maxPeriod} step={1} placeholder="–" value={period} disabled={busy}
          onChange={event => {
            const value = event.currentTarget.value;
            setPeriods(current => ({ ...current, [selectedMode]: value }));
          }} />
      </label> : null}
      {directions.length > 1 ? <label className="keyboard-field"><span>{t(locale, "kb.logitechWaveDirection")}</span>
        <select value={selectedDirection} disabled={busy} onChange={event => setDirection(Number(event.currentTarget.value) as LogitechRgbWaveDirection)}>
          {directions.map(([value, name]) => <option key={value} value={value}>{t(locale, name)}</option>)}
        </select>
      </label> : null}
      {idleBrightness ? <label className="keyboard-field"><span>{t(locale, "kb.logitechIdleBrightness")}</span>
        <input type="number" min={0} max={100} step={1} placeholder="–" value={intensity} disabled={busy} onChange={event => setIntensity(event.currentTarget.value)} />
      </label> : null}
      <button type="submit" className="om-btn" disabled={busy || !selectedMode || !validIntensity || !validPeriod}>{t(locale, "common.apply")}</button>
    </form>
    <LogitechPalette locale={locale} disabled={busy || !modes.includes("Static") || !validIntensity} onApply={rgb => {
      setMode("Static");
      setColor(colorHex(rgb));
      apply("Static", rgb);
    }} />
  </>;
}

export function LogitechInactivity({ locale, busy, timers }: { locale: InterfaceLocale; busy: boolean; timers: LogitechRgbTimers }): ReactNode {
  function apply(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const dim = String(data.get("dim") ?? "");
    const off = String(data.get("off") ?? "");
    void control.applyKeyboardCommand({
      kind: "logitechRgbTimers",
      timers: { dimAfterSeconds: dim === "" ? null : Number(dim), offAfterDimSeconds: off === "" ? null : Number(off) },
    });
  }

  return <form key={`${timers.dimAfterSeconds}:${timers.offAfterDimSeconds}`} className="logitech-lighting-fields" onSubmit={apply}>
    <label className="keyboard-field"><span>{t(locale, "kb.logitechIdleAfter")}</span>
      <input type="number" name="dim" min={0} max={65534} step={1} placeholder={t(locale, "kb.logitechNever")} defaultValue={timers.dimAfterSeconds ?? ""} disabled={busy} />
    </label>
    <label className="keyboard-field"><span>{t(locale, "kb.logitechLightsOffAfter")}</span>
      <input type="number" name="off" min={0} max={65534} step={1} placeholder={t(locale, "kb.logitechNever")} defaultValue={timers.offAfterDimSeconds ?? ""} disabled={busy} />
    </label>
    <button type="submit" className="om-btn" disabled={busy}>{t(locale, "common.apply")}</button>
    <p className="setting-note">{t(locale, "kb.logitechTimerHint")}</p>
  </form>;
}

export function LogitechStartupEditor({ locale, busy, startup }: { locale: InterfaceLocale; busy: boolean; startup: LogitechStartupLighting }): ReactNode {
  const primary = colorHex(startup.primary);
  const secondary = colorHex(startup.secondary);

  function apply(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void control.applyKeyboardCommand({
      kind: "logitechStartupLighting",
      settings: {
        enabled: data.has("enabled"),
        primary: colorFromHex(String(data.get("primary"))),
        secondary: colorFromHex(String(data.get("secondary"))),
      },
    });
  }

  return <article className="setting-card keyboard-workspace-card">
    <div className="setting-heading"><Power aria-hidden /><h2>{t(locale, "kb.logitechStartup")}</h2></div>
    <form key={`${startup.enabled}:${primary}:${secondary}`} className="logitech-lighting-fields" onSubmit={apply}>
      <label className="keyboard-field"><span>{t(locale, "prof.enable")}</span>
        <input name="enabled" type="checkbox" defaultChecked={startup.enabled} disabled={busy} />
      </label>
      <label className="keyboard-field"><span>{t(locale, "kb.logitechPrimaryColor")}</span>
        <input name="primary" type="color" defaultValue={primary} disabled={busy} />
      </label>
      <label className="keyboard-field"><span>{t(locale, "kb.logitechSecondaryColor")}</span>
        <input name="secondary" type="color" defaultValue={secondary} disabled={busy} />
      </label>
      <button type="submit" className="om-btn" disabled={busy}>{t(locale, "common.apply")}</button>
    </form>
  </article>;
}
