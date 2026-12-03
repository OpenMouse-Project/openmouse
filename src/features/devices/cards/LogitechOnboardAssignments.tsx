import { useState, type FormEvent, type ReactNode } from "react";
import { G915_X_TKL_GAME_MODE_KEYS, type LogitechGameModeState, type LogitechOnboardProfile } from "@openmouse/keyboard-protocol/logitech";
import { applyKeyboardCommand } from "../../../device/controller";
import { t } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { G915_ROWS } from "./logitech-g915-layout";

const modifiers = [[1, "Ctrl"], [2, "Shift"], [4, "Alt"], [8, "Meta"]] as const;

function ShortcutTarget({ locale, initial, options }: {
  locale: InterfaceLocale; initial: number; options: readonly { usage: number; label: string }[];
}): ReactNode {
  const [target, setTarget] = useState(initial);
  return <label className="keyboard-field"><span>{t(locale, "kb.logitechOnboardTargetKey")}</span>
    <select name="target" value={target} onChange={event => setTarget(Number(event.currentTarget.value))}>
      <option value={0}>{t(locale, "kb.logitechOnboardOriginalKey")}</option>
      {initial !== 0 && !options.some(key => key.usage === initial) ? <option value={initial}>{`HID ${initial}`}</option> : null}
      {options.map(key => <option key={key.usage} value={key.usage}>{key.label}</option>)}
    </select>
  </label>;
}

export function LogitechOnboardAssignments({ locale, busy, profile, gameMode }: {
  locale: InterfaceLocale; busy: boolean; profile: LogitechOnboardProfile; gameMode: LogitechGameModeState;
}): ReactNode {
  const [source, setSource] = useState(0x3e);
  const options = G915_ROWS.flat().filter(({ zone }) => zone < 0x68).flatMap(({ zone, label }) => {
    const usage = zone + 3;
    if (gameMode.layoutCode === 15 && usage === 0x31) return [];
    const id = G915_X_TKL_GAME_MODE_KEYS.get(usage);
    const index = id === undefined ? -1 : gameMode.controls.indexOf(id);
    return index < 0 ? [] : [{ usage, index, label: usage === 0x2c ? t(locale, "key.space") : label }];
  });
  const current = profile.bindings?.find(binding => binding.index === options.find(option => option.usage === source)?.index);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const target = Number(data.get("target"));
    const bits = modifiers.reduce((mask, [bit]) => data.has(String(bit)) ? mask | bit : mask, 0);
    void applyKeyboardCommand({ kind: "logitechOnboardSave", slot: profile.slot, revision: profile.revision,
      changes: { binding: { sourceUsage: source, targetUsage: target || null, modifiers: bits } } });
  }

  return <details>
    <summary>{t(locale, "prof.assign")}</summary>
    {profile.bindings === null ? <p className="setting-note">{t(locale, "kb.notReported")}</p> : <form className="keyboard-fields" onSubmit={submit}>
      <p className="setting-note">{t(locale, "kb.logitechOnboardAssignmentHint")}</p>
      <fieldset className="logitech-lighting-fields" disabled={busy} key={`${source}:${profile.revision}`}>
        <label className="keyboard-field"><span>{t(locale, "kb.logitechOnboardSourceKey")}</span>
          <select value={source} onChange={event => setSource(Number(event.currentTarget.value))}>
            {options.map(key => <option key={key.usage} value={key.usage}>{key.label}</option>)}
          </select>
        </label>
        <ShortcutTarget locale={locale} initial={current?.usage ?? 0} options={options} />
        <div className="keyboard-inline-form" role="group" aria-label={t(locale, "prof.keyboardShortcut")}>
          {modifiers.map(([bit, label]) => <label key={bit}><input type="checkbox" name={String(bit)} defaultChecked={Boolean((current?.modifiers ?? 0) & bit)} /> {label}</label>)}
        </div>
      </fieldset>
      <div className="keyboard-inline-form"><button type="submit" className="om-btn" disabled={busy}>{t(locale, "common.save")}</button></div>
    </form>}
  </details>;
}
