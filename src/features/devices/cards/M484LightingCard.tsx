import { useState, type ReactNode } from "react";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import { m484LightingEffectControls, m484WritableLighting, type M484LightingPatch, type M484Rgb } from "@openmouse/keyboard-protocol/redragon";
import * as control from "../../../device/controller";
import { t } from "../../../i18n/index";
import { ColorPicker } from "../../../shared/ColorPicker";
import { OptionMenu, StepperSlider, SwitchRow } from "../../../shared/ui";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { m484LightingDirectionLabel, m484LightingEffectLabel } from "./m484-lighting.ts";

function colorValue({ r, g, b }: M484Rgb): string {
  return `#${[r, g, b].map(channel => channel.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

function parseColor(hex: string): M484Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return { r: value >> 16 & 255, g: value >> 8 & 255, b: value & 255 };
}

export function M484LightingCard({ state, locale, session, disabled }: {
  state: NonNullable<KeyboardStatus["m484"]>;
  locale: InterfaceLocale;
  session: unknown;
  disabled: boolean;
}): ReactNode {
  const [colorRevision, setColorRevision] = useState(0);
  const { lighting, lightingModes } = state.configuration;
  const capabilities = m484WritableLighting(state.identity, lighting.effect);
  const affordances = m484LightingEffectControls(lighting.effect);
  const verified = (field: keyof M484LightingPatch) => lighting.raw.length === 12 && capabilities.fields.includes(field);
  const effectOptions = lightingModes.effects.filter(effect => capabilities.effects.includes(effect))
    .map(effect => ({ value: effect, label: m484LightingEffectLabel(locale, effect) }));
  const currentEffectLabel = m484LightingEffectLabel(locale, lighting.effect);
  const displayedEffects = effectOptions.some(option => option.value === lighting.effect)
    ? effectOptions : [{ value: lighting.effect, label: currentEffectLabel, disabled: true }, ...effectOptions];
  const directionOptions = affordances.directions.map(direction => ({
    value: direction, label: m484LightingDirectionLabel(locale, lighting.effect, direction),
  }));
  const numberFormat = new Intl.NumberFormat(locale);
  const edit = async (patch: M484LightingPatch) => {
    await control.runKeyboardCommand({ kind: "m484Lighting", patch }, session);
  };
  const labels = {
    enabled: t(locale, "kb.lightingOn"), effect: t(locale, "light.effect"), brightness: t(locale, "kb.brightness"),
    speed: t(locale, "light.speed"), direction: t(locale, "kb.direction"),
    foreground: t(locale, "light.colour"), background: t(locale, "light.colour2"),
  };
  const row = (label: string, value: ReactNode) => (
    <dl className="keyboard-identity"><div><dt>{label}</dt><dd>{value}</dd></div></dl>
  );
  const slider = (field: "brightness" | "speed", maximum: number) => (
    <StepperSlider id={`m484-${field}`} label={labels[field]} value={lighting[field]}
      min={0} max={maximum} step={1} scale={[numberFormat.format(0), "", numberFormat.format(maximum)]}
      formatValue={value => numberFormat.format(value)} disabled={disabled}
      onCommit={value => edit({ [field]: value })} />
  );

  return (
    <article className="setting-card keyboard-workspace-card">
      <div className="setting-heading"><h2>{t(locale, "tab.lighting")}</h2></div>
      {verified("enabled") ? (
        <SwitchRow id="m484-lighting-enabled" label={labels.enabled} value={lighting.enabled} disabled={disabled}
          onChange={enabled => void edit({ enabled })} />
      ) : row(labels.enabled, t(locale, lighting.enabled ? "common.on" : "common.off"))}
      {verified("effect") && effectOptions.length > 0 ? (
        <OptionMenu id="m484-effect" ariaLabel={labels.effect} options={displayedEffects} value={lighting.effect} disabled={disabled}
          onChange={effect => void edit({ effect })} />
      ) : row(labels.effect, currentEffectLabel)}
      {verified("brightness") && lightingModes.maxBrightness > 0 && lighting.brightness <= lightingModes.maxBrightness
        ? slider("brightness", lightingModes.maxBrightness) : row(labels.brightness, numberFormat.format(lighting.brightness))}
      {affordances.speed ? (verified("speed") && lightingModes.maxSpeed > 0 && lighting.speed <= lightingModes.maxSpeed
        ? slider("speed", lightingModes.maxSpeed) : row(labels.speed, numberFormat.format(lighting.speed))) : null}
      {directionOptions.length > 0 ? (verified("direction")
        ? <OptionMenu id="m484-lighting-direction" ariaLabel={labels.direction} value={lighting.direction} disabled={disabled}
            options={directionOptions}
            onChange={direction => void edit({ direction })} />
        : row(labels.direction, directionOptions.find(option => option.value === lighting.direction)?.label ?? "–")) : null}
      {affordances.multicolor && verified("multicolor") ? (
        <SwitchRow id="m484-lighting-multicolor" label={t(locale, "kb.m484.multicolor")} value={lighting.colorMode === 1}
          disabled={disabled} onChange={multicolor => void edit({ multicolor })} />
      ) : null}
      {(["foreground", "background"] as const).map(field => {
        if (!affordances[field]) return null;
        const color = colorValue(lighting[field]);
        return (
          <div key={field}>
            {verified(field) ? (
              <>
                <div className="setting-heading"><h3>{labels[field]}</h3></div>
                <ColorPicker key={`${field}-${color}-${colorRevision}`} id={`m484-${field}`}
                  ariaLabel={labels[field]} value={color} disabled={disabled} onChange={hex => {
                    void edit({ [field]: parseColor(hex) }).finally(() => setColorRevision(revision => revision + 1));
                  }} />
              </>
            ) : row(labels[field], <bdi>{color}</bdi>)}
          </div>
        );
      })}
    </article>
  );
}
