import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { logitechRgbMode, type LogitechAnimationSlot, type LogitechKeyboardState, type LogitechOnboardEffect, type LogitechOnboardLightingTarget, type LogitechOnboardLightingMode, type LogitechOnboardMemory, type LogitechOnboardProfile, type LogitechOnboardProfileChanges } from "@openmouse/keyboard-protocol/logitech";
import { Layers } from "lucide-react";
import * as control from "../../../device/controller";
import { readLogitechGameModeSelection } from "../../../device/logitech-game-mode-storage";
import { t, tp, type I18nKey } from "../../../i18n/index";
import { Segmented } from "../../../shared/ui";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { LogitechOnboardAssignments } from "./LogitechOnboardAssignments";
import { LogitechOnboardAnimations } from "./LogitechOnboardAnimations";
import { logitechFormColor } from "./logitech-lighting-frames";

const EFFECTS: Readonly<Record<LogitechOnboardLightingMode, I18nKey>> = {
  Off: "common.off", Static: "kb.logitechSolidColor", Cycling: "kb.logitechColorCycle",
  Wave: "kb.logitechRainbowWave", "Breathing single": "adv.ledBreathing", Ripple: "kb.logitechKeyRipple",
};

const TARGETS = ["keys", "logo", "idleKeys", "idleLogo"] as const;
const LABELS: Record<LogitechOnboardLightingTarget, I18nKey> = {
  keys: "kb.logitechOnboardLighting", logo: "kb.logitechLogo", idleKeys: "kb.logitechOnboardIdleKeys", idleLogo: "kb.logitechOnboardIdleLogo",
};
const hasColor = (mode: string) => mode === "Static" || mode === "Breathing single" || mode === "Ripple";
const hasPeriod = (mode: string) => mode === "Breathing single" || mode === "Cycling" || mode === "Wave" || mode === "Ripple";

function StoredEffectField({ locale, target, effect, modes, animations = [] }: {
  locale: InterfaceLocale; target: LogitechOnboardLightingTarget; effect: LogitechOnboardEffect;
  modes: readonly LogitechOnboardLightingMode[]; animations?: readonly LogitechAnimationSlot[];
}): ReactNode {
  const [mode, setMode] = useState("keep");
  const currentMode = logitechRgbMode(effect.effectId);
  const color = effect.color ? [effect.color.red, effect.color.green, effect.color.blue] : [255, 255, 255];
  const hex = `#${color.map(value => value.toString(16).padStart(2, "0")).join("")}`;
  const savedMode = currentMode ? t(locale, EFFECTS[currentMode]) : animations.find(item => item.slot === effect.animationSlot)?.name;
  const current = effect.color ? `${savedMode}, ${hex}` : savedMode;
  return <>
    <label className="keyboard-field"><span>{t(locale, LABELS[target])}</span>
      <select name={target} value={mode} onChange={event => setMode(event.currentTarget.value)}>
        <option value="keep">{t(locale, "kb.logitechOnboardKeep")}{current ? ` (${current})` : ""}</option>
        {modes.map(item => <option key={item} value={item}>{t(locale, EFFECTS[item])}</option>)}
        {animations.filter(item => item.name).map(item => <option key={item.slot} value={`animation:${item.slot}`}>{item.name}</option>)}
      </select>
    </label>
    {hasColor(mode) ? <label className="keyboard-field"><span>{t(locale, "kb.logitechPrimaryColor")}</span>
      <input name={`${target}:color`} type="color" defaultValue={hex} />
    </label> : null}
    {hasPeriod(mode) ? <label className="keyboard-field"><span>{t(locale, "kb.logitechEffectPeriod")}</span>
      <input key={mode} name={`${target}:period`} type="number" min={mode === "Ripple" ? 2 : 1} max={mode === "Ripple" ? 200 : 65535}
        defaultValue={mode === currentMode && effect.periodMs ? effect.periodMs : mode === "Ripple" ? 50 : 3000} required />
    </label> : null}
  </>;
}

function OnboardProfileEditor({ locale, busy, profile, state, animations, gameModeKeys }: {
  locale: InterfaceLocale; busy: boolean; profile: LogitechOnboardProfile; state: LogitechKeyboardState;
  animations?: readonly LogitechAnimationSlot[]; gameModeKeys: readonly number[] | null;
}): ReactNode {
  const modes = (target: LogitechOnboardLightingTarget) => {
    const location = target === "logo" || target === "idleLogo" ? 2 : 1;
    const items = state.lighting?.rgbZones.find(item => item.location === location)?.effects ?? [];
    return [...new Set(items.flatMap(item => {
      const mode = logitechRgbMode(item.id);
      return mode && (mode !== "Ripple" || target === "keys") ? [mode] : [];
    }))];
  };
  const effectField = (target: LogitechOnboardLightingTarget) => <StoredEffectField key={target} locale={locale} target={target}
    effect={profile.effects[target]} modes={modes(target)} animations={target === "keys" ? animations : undefined} />;
  const [invalidTimers, setInvalidTimers] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const dim = values.get("dim"), off = values.get("off");
    const dimAfterSeconds = dim ? Number(dim) : null;
    const offAfterSeconds = off ? Number(off) : null;
    if (dimAfterSeconds !== null && offAfterSeconds !== null && offAfterSeconds < dimAfterSeconds) {
      setInvalidTimers(true);
      return;
    }
    const changes: LogitechOnboardProfileChanges = {};
    const name = String(values.get("name") ?? "").trim();
    if (name !== profile.name) changes.name = name;
    if (dimAfterSeconds !== profile.dimAfterSeconds) changes.dimAfterSeconds = dimAfterSeconds;
    if (offAfterSeconds !== profile.offAfterSeconds) changes.offAfterSeconds = offAfterSeconds;
    for (const target of TARGETS) {
      const mode = values.get(target);
      if (mode === "animation:0" || mode === "animation:1") changes.animationSlot = mode === "animation:0" ? 0 : 1;
      if (typeof mode !== "string" || !Object.hasOwn(EFFECTS, mode)) continue;
      changes.lightingByTarget ??= {};
      changes.lightingByTarget[target] = {
        mode: mode as LogitechOnboardLightingMode,
        ...(hasColor(mode) ? { color: logitechFormColor(values.get(`${target}:color`)) } : {}),
        ...(hasPeriod(mode) ? { periodMs: Number(values.get(`${target}:period`)) } : {}),
      };
    }
    if (values.has("gameMode") && gameModeKeys !== null) changes.gameModeDisabledKeys = gameModeKeys;
    void control.applyKeyboardCommand({ kind: "logitechOnboardSave", slot: profile.slot, revision: profile.revision, changes });
  }

  return <form className="keyboard-fields" onSubmit={submit} onInput={() => invalidTimers && setInvalidTimers(false)}>
    <fieldset className="logitech-lighting-fields" disabled={busy}>
      <label className="keyboard-field"><span>{t(locale, "kb.logitechOnboardName")}</span>
        <input name="name" type="text" defaultValue={profile.name} maxLength={12} autoComplete="off" />
      </label>
      {effectField("keys")}
      <label className="keyboard-field"><span>{t(locale, "kb.logitechDimAfter")}</span>
        <input name="dim" type="number" min={profile.dimAfterSeconds === 0 ? 0 : 1} max={65534} defaultValue={profile.dimAfterSeconds ?? ""} placeholder={t(locale, "kb.logitechNever")} />
      </label>
      <label className="keyboard-field"><span>{t(locale, "kb.logitechLightsOffAfter")}</span>
        <input name="off" type="number" min={profile.offAfterSeconds === 0 ? 0 : 1} max={65534} defaultValue={profile.offAfterSeconds ?? ""} placeholder={t(locale, "kb.logitechNever")} />
      </label>
    </fieldset>
    <details>
      <summary>{t(locale, "kb.logitechOnboardExtraLighting")}</summary>
      <fieldset className="logitech-lighting-fields" disabled={busy}>{TARGETS.slice(1).map(effectField)}</fieldset>
    </details>
    {gameModeKeys !== null ? <label className="keyboard-inline-form">
      <input name="gameMode" type="checkbox" disabled={busy} /> <span>{t(locale, "kb.logitechOnboardGameMode")}</span>
    </label> : null}
    {invalidTimers ? <p role="alert" className="setting-note">{t(locale, "kb.logitechOnboardTimers")}</p> : null}
    <div className="keyboard-inline-form">
      <button type="submit" className="om-btn" disabled={busy}>{t(locale, "common.save")}</button>
      <button type="button" className="om-btn" disabled={busy}
        onClick={() => void control.applyKeyboardCommand({ kind: "logitechOnboardActivate", slot: profile.slot })}>
        {t(locale, "kb.logitechOnboardActivate")}
      </button>
    </div>
  </form>;
}

export default function LogitechOnboardPanel({ locale, busy, memory, deviceId, state }: {
  locale: InterfaceLocale; busy: boolean; memory?: LogitechOnboardMemory; deviceId: string | null; state: LogitechKeyboardState;
}): ReactNode {
  const attempted = useRef(false);
  const [slot, setSlot] = useState<number | null>(null);
  useEffect(() => {
    if (busy || attempted.current) return;
    attempted.current = true;
    void control.applyKeyboardCommand({ kind: "logitechOnboardRead" });
  }, [busy]);

  const profile = memory?.profiles.find(item => item.slot === (slot ?? memory.activeSlot));
  const gameModeKeys = state.gameMode ? readLogitechGameModeSelection(deviceId, state.gameMode.controls) : null;

  return <article className="setting-card keyboard-workspace-card logitech-onboard-panel" aria-busy={busy}>
    <div className="setting-heading"><Layers aria-hidden /><h2>{t(locale, "kb.logitechOnboardTitle")}</h2></div>
    {memory ? <>
      <p className="setting-note">{t(locale, "kb.logitechOnboardHint")}</p>
      <div className="keyboard-fields">
        <Segmented ariaLabel={t(locale, "tab.profiles")} disabled={busy} value={profile?.slot ?? memory.activeSlot}
          options={memory.profiles.map(item => ({ value: item.slot, label: item.name || tp(locale, "prof.profileName", { n: item.slot }) }))} onChange={setSlot} />
        <p className="setting-note">{memory.enabled ? tp(locale, "kb.logitechOnboardActiveSlot", { n: memory.activeSlot }) : t(locale, "kb.logitechOnboardOff")}</p>
      </div>
    </> : null}
    {profile ? <OnboardProfileEditor key={`${profile.slot}:${profile.revision}`} locale={locale} busy={busy} profile={profile} state={state} animations={memory?.animations} gameModeKeys={gameModeKeys} /> : null}
    {profile && state.gameMode ? <LogitechOnboardAssignments key={profile.slot} locale={locale} busy={busy} profile={profile} gameMode={state.gameMode} /> : null}
    {memory?.animations?.length && state.lighting?.zones.length ? <LogitechOnboardAnimations
      locale={locale} busy={busy} slots={memory.animations} available={state.lighting.zones} /> : null}
    <div className="keyboard-inline-form">
      <button type="button" className="om-btn" disabled={busy} onClick={() => void control.applyKeyboardCommand({ kind: "logitechOnboardRead" })}>{t(locale, "prof.reload")}</button>
      {memory?.enabled ? <button type="button" className="om-btn" disabled={busy} onClick={() => void control.applyKeyboardCommand({ kind: "logitechOnboardLeave" })}>
        {t(locale, "kb.logitechOnboardLeave")}
      </button> : null}
    </div>
  </article>;
}
