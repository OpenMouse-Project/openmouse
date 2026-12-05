import { useState, type ReactNode } from "react";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { displayText, t } from "../../../i18n/index";

function colorValue({ r, g, b }: { r: number; g: number; b: number }): string {
  return `#${[r, g, b].map(channel => channel.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

export function M484KeyboardPanel({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const keyboard = snapshot.keyboard;
  if (!keyboard) return null;

  const { locale } = snapshot.preferences;
  const { workspaceTab } = snapshot;
  const state = keyboard.workspace.vendorStatus?.m484;
  const layout = state?.model.layout;
  const config = state?.configuration;
  const selected = config?.keys.find(key => key.index === selectedIndex) ?? config?.keys[0];
  const selectedLabel = layout?.keys.find(key => key.index === selected?.index)?.label;
  const lighting = config?.lighting;
  const travelFormat = new Intl.NumberFormat(locale, { style: "unit", unit: "millimeter", maximumFractionDigits: 3 });

  return (
    <section className="keyboard-panel" data-workspace-host role="tabpanel" aria-labelledby={`workspace-tab-${workspaceTab}`}>
      {keyboard.trigger.statusText ? <output className="keyboard-status" role="status">{displayText(locale, keyboard.trigger.statusText)}</output> : null}
      {workspaceTab === "overview" ? (
        <article className="setting-card keyboard-identity-card">
          <div className="setting-heading"><h2>{keyboard.name}</h2></div>
          <dl className="keyboard-identity">
            <div><dt>{t(locale, "kb.identityFirmware")}</dt><dd><bdi>{[keyboard.identity.firmwareVersion, state?.identity.build].filter(Boolean).join(" · ")}</bdi></dd></div>
            {state ? <div><dt>{t(locale, "kb.boardId")}</dt><dd><bdi>{state.identity.board} · {state.model.databaseName}</bdi></dd></div> : null}
          </dl>
          <button type="button" className="om-btn" disabled={keyboard.trigger.busy || keyboard.faulted} onClick={() => void control.applyKeyboardCommand({ kind: "refresh" })}>
            {t(locale, "kb.refresh")}
          </button>
        </article>
      ) : null}
      {workspaceTab === "performance" && config && layout ? (
        <article className="setting-card keyboard-workspace-card">
          <div className="setting-heading"><h2>{t(locale, "kb.keychronTravel")}</h2></div>
          <div className="keyboard-key-deck">
            <div className="m484-key-layout" role="group" aria-label={t(locale, "kb.keychronKeys")} style={{ aspectRatio: `${layout.width} / ${layout.height}` }}>
              {layout.keys.map(key => {
                const position = {
                  insetInlineStart: `${100 * key.x / layout.width}%`, top: `${100 * key.y / layout.height}%`,
                  width: `${100 * key.width / layout.width}%`, height: `${100 * key.height / layout.height}%`,
                };
                if (key.shape === "knob") return <span key={key.index} className="keyboard-key m484-key-knob" style={position} role="img" aria-label={key.label} title={key.label}>{"◉"}</span>;
                return (
                  <button type="button" key={key.index} className={`keyboard-key${key.index === selected?.index ? " is-selected" : ""}`}
                    aria-pressed={key.index === selected?.index} style={position} onClick={() => setSelectedIndex(key.index)} title={key.label}>
                    {key.label}
                  </button>
                );
              })}
            </div>
          </div>
          {selected ? (
            <dl className="keyboard-identity" aria-label={selectedLabel}>
              <div><dt>{t(locale, "kb.travel")}</dt><dd>{travelFormat.format(selected.actuationSteps * config.travelLimits.stepMm)}</dd></div>
              <div><dt>{t(locale, "kb.rapidGroup")}</dt><dd>{t(locale, selected.mode === 0 ? "common.off" : "common.on")}</dd></div>
              {selected.mode !== 0 ? <>
                <div><dt>{t(locale, "kb.rapidTriggerPress")}</dt><dd>{travelFormat.format(selected.rapidPressSteps * config.travelLimits.stepMm)}</dd></div>
                <div><dt>{t(locale, "kb.rapidTriggerRelease")}</dt><dd>{travelFormat.format(selected.rapidReleaseSteps * config.travelLimits.stepMm)}</dd></div>
              </> : null}
              {config.pollingRateHz !== null ? <div><dt>{t(locale, "kb.pollingRate")}</dt><dd>{`${config.pollingRateHz} Hz`}</dd></div> : null}
            </dl>
          ) : null}
        </article>
      ) : null}
      {workspaceTab === "lighting" && lighting ? (
        <article className="setting-card keyboard-workspace-card">
          <div className="setting-heading"><h2>{t(locale, "tab.lighting")}</h2></div>
          <dl className="keyboard-identity">
            <div><dt>{t(locale, "kb.lightingOn")}</dt><dd>{t(locale, lighting.enabled ? "common.on" : "common.off")}</dd></div>
            <div><dt>{t(locale, "light.effect")}</dt><dd>{lighting.effect}</dd></div>
            <div><dt>{t(locale, "kb.brightness")}</dt><dd>{lighting.brightness}</dd></div>
            <div><dt>{t(locale, "kb.speed")}</dt><dd>{lighting.speed}</dd></div>
            <div><dt>{t(locale, "light.colour")}</dt><dd><bdi>{colorValue(lighting.foreground)}</bdi></dd></div>
            <div><dt>{t(locale, "light.colour2")}</dt><dd><bdi>{colorValue(lighting.background)}</bdi></dd></div>
          </dl>
        </article>
      ) : null}
    </section>
  );
}
