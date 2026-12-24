import { useRef, useState, type ChangeEvent, type ReactNode } from "react";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import { createM484SettingsBackup, matchesM484BackupIdentity, parseM484SettingsBackup,
  type M484SettingsBackup } from "@openmouse/keyboard-protocol/redragon";
import * as control from "../../../device/controller";
import { t, type I18nKey } from "../../../i18n/index";
import { downloadJson } from "../../../shared/download-json";
import { m484Can } from "./m484-access";
import { m484FileStem } from "./m484-key-display";
import type { InterfaceLocale } from "../../settings/interface-preferences";

type ImportResult = { backup: M484SettingsBackup } | { error: I18nKey };

export function M484BackupCard({ state, locale, session, disabled }: {
  state: NonNullable<KeyboardStatus["m484"]>;
  locale: InterfaceLocale;
  session: unknown;
  disabled: boolean;
}): ReactNode {
  const inputRef = useRef<HTMLInputElement>(null);
  const importGeneration = useRef(0);
  const [pending, setPending] = useState<{ session: unknown; result: ImportResult } | null>(null);
  const selected = pending && pending.session === session ? pending.result : null;

  const save = async (): Promise<void> => {
    if (!(await control.runKeyboardCommand({ kind: "refresh" }, session)) || control.keyboardSession() !== session) return;
    const live = control.getSnapshot().keyboard?.workspace.vendorStatus?.m484;
    if (live?.configuration.lighting.raw.length === 12) {
      downloadJson(createM484SettingsBackup(live.identity, live.configuration), `${m484FileStem(live.model.name)}-settings.json`);
    }
  };
  const choose = async ({ currentTarget }: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = currentTarget.files?.[0];
    currentTarget.value = "";
    if (!file) return;
    const generation = ++importGeneration.current;
    setPending(null);
    let result: ImportResult;
    try {
      if (file.size > 64_000) throw new RangeError();
      const backup = parseM484SettingsBackup(JSON.parse(await file.text()));
      result = matchesM484BackupIdentity(backup, state.identity) ? { backup } : { error: "kb.viaBackupWrongBoard" };
    } catch {
      result = { error: "kb.m484.backupInvalid" };
    }
    if (generation === importGeneration.current && control.keyboardSession() === session) setPending({ session, result });
  };
  const restore = async (backup: M484SettingsBackup): Promise<void> => {
    const generation = importGeneration.current;
    if (await control.runKeyboardCommand({ kind: "m484RestoreSettings", backup }, session) &&
      generation === importGeneration.current && control.keyboardSession() === session) setPending(null);
  };

  return (
    <article className="setting-card keyboard-workspace-card">
      <div className="setting-heading"><div><h2>{t(locale, "kb.viaBackupTitle")}</h2>
        <small className="setting-note">{t(locale, "kb.m484.backupNote")}</small></div></div>
      <div className="keyboard-selection-actions">
        <button type="button" className="om-btn is-sm" disabled={disabled || state.configuration.lighting.raw.length !== 12}
          onClick={() => void save()}>{t(locale, "kb.viaBackupSave")}</button>
        <button type="button" className="om-btn is-sm" disabled={disabled || !m484Can(state, "restore")}
          onClick={() => inputRef.current?.click()}>{t(locale, "kb.viaBackupLoad")}</button>
        <input ref={inputRef} type="file" accept=".json,application/json" hidden onChange={event => void choose(event)} />
      </div>
      {selected && "error" in selected ? <p className="setting-note" role="alert">{t(locale, selected.error)}</p> : null}
      {selected && "backup" in selected ? <div className="keyboard-save-confirm">
        <p>{t(locale, "kb.m484.backupConfirm")}</p>
        <button type="button" className="om-btn is-primary is-sm" disabled={disabled || !m484Can(state, "restore")}
          onClick={() => void restore(selected.backup)}>{t(locale, "kb.viaBackupRestore")}</button>
        <button type="button" className="om-btn is-ghost is-sm" disabled={disabled}
          onClick={() => setPending(null)}>{t(locale, "common.cancel")}</button>
      </div> : null}
    </article>
  );
}
