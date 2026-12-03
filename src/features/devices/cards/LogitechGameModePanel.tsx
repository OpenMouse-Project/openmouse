import { useState, type ReactNode } from "react";
import { G915_X_TKL_FACTORY_BLOCKS, G915_X_TKL_GAME_MODE_KEYS, type LogitechGameModeState } from "@openmouse/keyboard-protocol/logitech";
import { Lock } from "lucide-react";
import * as control from "../../../device/controller";
import { readLogitechGameModeSelection, saveLogitechGameModeSelection } from "../../../device/logitech-game-mode-storage";
import { t } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { G915_ROWS } from "./logitech-g915-layout";

const SPANISH_LAYOUT = 15;
const SPANISH_LEGENDS: Readonly<Record<number, string>> = {
  0x2d: "'", 0x2e: "¡", 0x2f: "`", 0x30: "+", 0x32: "Ç", 0x33: "Ñ", 0x34: "´", 0x35: "º", 0x38: "−",
};

export default function LogitechGameModePanel({ locale, busy, state, deviceId }: {
  locale: InterfaceLocale; busy: boolean; state: LogitechGameModeState; deviceId: string | null;
}): ReactNode {
  const [selected, setSelected] = useState(() => new Set(readLogitechGameModeSelection(deviceId, state.controls) ?? []));
  const available = new Set(state.controls);
  const selection = [...selected].filter(id => available.has(id));
  const spanish = state.layoutCode === SPANISH_LAYOUT;

  async function apply(): Promise<void> {
    if (await control.runKeyboardCommand({ kind: "logitechGameModeKeys", disabled: selection })) saveLogitechGameModeSelection(deviceId, selection);
  }

  function key(id: number, label: string, space = false): ReactNode {
    if (!available.has(id)) return null;
    const fixed = G915_X_TKL_FACTORY_BLOCKS.includes(id);
    const pressed = fixed || selected.has(id);
    const name = space ? t(locale, "key.space") : label;
    return <button key={id} type="button" className={`keyboard-key${space ? " logitech-spacebar" : ""}${pressed ? " is-selected" : ""}`}
      aria-pressed={pressed} aria-label={fixed ? `${name} (${t(locale, "kb.logitechGameModeFixed")})` : name}
      disabled={busy || fixed} onClick={() => setSelected(current => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      })}>
      {label}{fixed ? <Lock size={10} aria-hidden /> : null}
    </button>;
  }

  return <article className="setting-card keyboard-workspace-card" aria-busy={busy}>
    <div className="setting-heading">
      <h2>{t(locale, "tab.gameMode")}</h2>
      <span>{t(locale, state.active ? "common.on" : "common.off")}</span>
    </div>
    <p className="setting-note">{t(locale, "kb.logitechGameModeHint")}</p>
    <div className="keyboard-key-deck logitech-lighting-deck logitech-game-mode-deck" dir="ltr">
      <div className="logitech-lighting-row">
        {key(0x018a, "LIGHTSPEED")}{key(0x0159, "Bluetooth")}{key(0x0184, t(locale, "kb.brightness"))}
        {key(0x00e4, t(locale, "prof.prevTrack"))}{key(0x00e5, t(locale, "map.playPause"))}
        {key(0x00e6, t(locale, "prof.nextTrack"))}{key(0x00e7, t(locale, "prof.mute"))}
      </div>
      {G915_ROWS.map((row, index) => <div className="logitech-lighting-row" key={index}>
        {row.map(({ zone, label }) => {
          const usage = zone >= 0x68 ? 0xe0 + zone - 0x68 : zone + 3;
          if (spanish && usage === 0x31) return null;
          if (usage === 0xe7) return key(0x004f, t(locale, "kb.logitechGameModeMenu"));
          const id = G915_X_TKL_GAME_MODE_KEYS.get(usage);
          return id === undefined ? null : key(id, (spanish ? SPANISH_LEGENDS[usage] : undefined) ?? label, usage === 0x2c);
        })}
      </div>)}
    </div>
    <p className="setting-note">{t(locale, "kb.logitechGameModeReplace")}</p>
    <div className="keyboard-inline-form">
      <button type="button" className="om-btn" disabled={busy} onClick={() => void apply()}>{t(locale, "common.apply")}</button>
      <button type="button" className="om-btn" disabled={busy || !selection.length} onClick={() => setSelected(new Set())}>
        {t(locale, "kb.logitechGameModeClear")}
      </button>
      <button type="button" className="om-btn" disabled={busy} onClick={() => void control.applyKeyboardCommand({ kind: "logitechRefresh" })}>
        {t(locale, "kb.refresh")}
      </button>
    </div>
  </article>;
}
