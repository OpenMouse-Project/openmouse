import { t, tp } from "../../../i18n/index";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { attackSharkCalibrationSummary, parseAttackSharkMacroHex, type AttackSharkWorkspace } from "../../../device/attackshark-workspace";
import { YC500_LIGHT_EFFECTS, type Yc500Lighting } from "@openmouse/keyboard-protocol/attackshark";
import { StepperSlider } from "../../../shared/ui";
import { ColorPicker } from "../../../shared/ColorPicker";
import { useEffect, useState, type ReactNode } from "react";

const rgbToHex = (color: { r: number; g: number; b: number }): string =>
  `#${[color.r, color.g, color.b].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
const hexToRgb = (value: string): { r: number; g: number; b: number } => ({
  r: Number.parseInt(value.slice(1, 3), 16),
  g: Number.parseInt(value.slice(3, 5), 16),
  b: Number.parseInt(value.slice(5, 7), 16),
});

function Card({ title, children }: { title: string; children: ReactNode }): ReactNode {
  return <article className="setting-card keyboard-workspace-card attackshark-card"><div className="setting-heading"><div><h2>{title}</h2></div></div>{children}</article>;
}

function LightingCard({ locale, lighting, busy }: { locale: ControlSnapshot["preferences"]["locale"]; lighting: Yc500Lighting | null; busy: boolean }): ReactNode {
  if (!lighting) {
    return <Card title={t(locale, "kb.lighting")}>
      <p className="setting-note">{t(locale, "kb.readFirst")}</p>
      <button type="button" className="om-btn" disabled={busy} onClick={() => control.applyKeyboardCommand({ kind: "attacksharkLightingRead" })}>{t(locale, "kb.refresh")}</button>
    </Card>;
  }
  return <LightingControls locale={locale} lighting={lighting} busy={busy} />;
}

function LightingControls({ locale, lighting, busy }: { locale: ControlSnapshot["preferences"]["locale"]; lighting: Yc500Lighting; busy: boolean }): ReactNode {
  const [effect, setEffect] = useState(lighting.effect);
  const [brightness, setBrightness] = useState(lighting.brightness);
  const [speed, setSpeed] = useState(lighting.speed);
  const [color, setColor] = useState(rgbToHex(lighting.rgb));
  const write = () => control.applyKeyboardCommand({
    kind: "attacksharkLighting",
    lighting: { effect, brightness, speed, option: lighting.option, dazzle: false, rgb: hexToRgb(color) },
  });
  return <Card title={t(locale, "kb.lighting")}>
    <fieldset disabled={busy} className="keyboard-fields">
      <label className="keyboard-field"><span>{t(locale, "kb.mchEffect")}</span>
        <select value={effect} onChange={(event) => setEffect(Number(event.currentTarget.value))}>
          {Object.entries(YC500_LIGHT_EFFECTS).map(([index, name]) => <option key={index} value={index}>{name}</option>)}
        </select>
      </label>
      <StepperSlider
        id="attackshark-brightness"
        label={t(locale, "kb.brightness")}
        value={brightness}
        min={0}
        max={4}
        step={1}
        scale={["0", "", "4"] as const}
        formatValue={(value) => String(value)}
        disabled={busy}
        onCommit={setBrightness}
      />
      <StepperSlider
        id="attackshark-speed"
        label={t(locale, "kb.speed")}
        value={speed}
        min={0}
        max={5}
        step={1}
        scale={["0", "", "5"] as const}
        formatValue={(value) => String(value)}
        disabled={busy}
        onCommit={setSpeed}
      />
      <div className="keyboard-field">
        <span>{t(locale, "kb.mchColor")}</span>
        <ColorPicker id="attackshark-color" value={color} ariaLabel={t(locale, "kb.mchColor")} disabled={busy} onChange={setColor} />
      </div>
      <button type="button" className="om-btn" onClick={write}>{t(locale, "kb.apply")}</button>
    </fieldset>
  </Card>;
}

function MacroCard({ locale, macro, busy }: { locale: ControlSnapshot["preferences"]["locale"]; macro: AttackSharkWorkspace["macro"]; busy: boolean }): ReactNode {
  const [slot, setSlot] = useState(macro?.slot ?? 0);
  const [text, setText] = useState(macro ? macro.data.map((value) => value.toString(16).padStart(2, "0")).join(" ") : "");
  const [error, setError] = useState<string | null>(null);
  // A successful Read returns a new macro object even when the bytes match.
  // Reset the draft then, but leave it alone when the Read failed.
  useEffect(() => {
    if (!macro) return;
    setSlot(macro.slot);
    setText(macro.data.map((value) => value.toString(16).padStart(2, "0")).join(" "));
  }, [macro]);
  const write = () => {
    const parsed = parseAttackSharkMacroHex(text);
    if (!parsed.ok) {
      setError(tp(locale, "kb.asMacroInvalidHex", { token: parsed.token }));
      return;
    }
    setError(null);
    control.applyKeyboardCommand({ kind: "attacksharkMacroWrite", slot, data: parsed.data });
  };
  return <Card title={t(locale, "kb.macro")}>
    <fieldset disabled={busy} className="keyboard-fields">
      <label className="keyboard-field"><span>{t(locale, "kb.macroSlot")}</span>
        <input type="number" min={0} max={255} value={slot} onChange={(event) => setSlot(Math.max(0, Math.min(255, Number(event.currentTarget.value))))} />
      </label>
      <button type="button" className="om-btn" onClick={() => control.applyKeyboardCommand({ kind: "attacksharkMacroRead", slot })}>{t(locale, "kb.macroRead")}</button>
      <label className="keyboard-field"><span>{t(locale, "kb.macro")}</span>
        <textarea rows={6} value={text} onChange={(event) => setText(event.currentTarget.value)} placeholder="00 00 00 00" />
      </label>
      {error ? <p className="setting-note" role="alert">{error}</p> : null}
      <button type="button" className="om-btn" onClick={write}>{t(locale, "kb.save")}</button>
      <p className="setting-note">{t(locale, "kb.readFirst")}</p>
    </fieldset>
  </Card>;
}

function CalibrationCard({ locale, calibration, busy }: { locale: ControlSnapshot["preferences"]["locale"]; calibration: AttackSharkWorkspace["calibration"]; busy: boolean }): ReactNode {
  const start = () => {
    if (!window.confirm(t(locale, "kb.calibration"))) return;
    control.applyKeyboardCommand({ kind: "attacksharkCalibration", active: true });
  };
  const summary = attackSharkCalibrationSummary(calibration);
  return <Card title={t(locale, "kb.calibration")}>
    <fieldset disabled={busy} className="keyboard-fields">
      <button type="button" className="om-btn" onClick={() => control.applyKeyboardCommand({ kind: "attacksharkCalibrationRead" })}>{t(locale, "kb.keychronCalRead")}</button>
      <button type="button" className="om-btn" onClick={start}>{t(locale, "kb.mchCalibrationStart")}</button>
      <button type="button" className="om-btn" onClick={() => control.applyKeyboardCommand({ kind: "attacksharkCalibration", active: false })}>{t(locale, "kb.mchCalibrationEnd")}</button>
      <p className="setting-note">{summary ?? t(locale, "kb.readFirst")}</p>
    </fieldset>
  </Card>;
}

/** Extra Attack Shark K85 cards, shown next to the shared trigger editor. */
export function AttackSharkExtraCards({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const keyboard = snapshot.keyboard;
  if (!keyboard || keyboard.family !== "attackshark") return null;
  const locale = snapshot.preferences.locale;
  const workspace = keyboard.workspace.attackshark;
  const busy = keyboard.trigger.busy;
  if (snapshot.workspaceTab === "lighting") {
    return <LightingCard key={JSON.stringify(workspace?.lighting ?? null)} locale={locale} lighting={workspace?.lighting ?? null} busy={busy} />;
  }
  if (snapshot.workspaceTab === "macro") {
    const macro = workspace?.macro ?? null;
    return <MacroCard key={`${macro?.slot ?? -1}:${macro?.data.join(",") ?? ""}`} locale={locale} macro={macro} busy={busy} />;
  }
  if (snapshot.workspaceTab === "performance") return <CalibrationCard locale={locale} calibration={workspace?.calibration ?? null} busy={busy} />;
  return null;
}
