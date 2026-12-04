import { useRef, useState, type ReactNode } from "react";
import { Keyboard } from "lucide-react";
import { applyX11Shortcut } from "../../../device/controller";
import { x11MacroKeyboardUsage, x11MacroUsageName } from "../../../device/x11-macros";
import type { ControlSnapshot } from "../../../device/types";
import { displayText, t } from "../../../i18n/index";

export function X11ShortcutCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const { locale } = snapshot.preferences;
  const mappings = snapshot.status?.buttonMappings;
  const buttons = Object.keys(mappings ?? {}).filter((name) => name !== "Left" && mappings?.[name] !== "Unknown");
  const [button, setButton] = useState("Forward");
  const selectedButton = buttons.includes(button) ? button : buttons[0] ?? "";
  const [shortcut, setShortcut] = useState<{ name: string; modifiers: number; usage: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const disabled = !selectedButton || snapshot.settingsPending || snapshot.settingInProgress || snapshot.pending.busy || snapshot.gameProfileDraft;

  return (
    <article className="setting-card" data-pending-key={buttons.map((name) => `button-${name}`).join(" ")}>
      <div className="setting-heading">
        <Keyboard aria-hidden="true" size={18} />
        <h2>{t(locale, "prof.keyboardShortcut")}</h2>
      </div>
      <label className="ksnake-macro-step-field">
        <span>{t(locale, "macro.whButton")}</span>
        <select value={selectedButton} disabled={disabled} onChange={(event) => setButton(event.currentTarget.value)}>
          {buttons.map((name) => <option key={name} value={name}>{displayText(locale, name)}</option>)}
        </select>
      </label>
      <label className="ksnake-macro-step-field">
        <span>{t(locale, "receiver.capture")}</span>
        <input ref={input} readOnly disabled={disabled} value={shortcut?.name ?? ""} onKeyDown={(event) => {
          if (event.key === "Tab") return;
          if (event.key === "Escape") {
            input.current?.blur();
            return;
          }
          const usage = x11MacroKeyboardUsage(event.code);
          if (usage === null || ["Control", "Shift", "Alt", "Meta"].includes(event.key)) return;
          event.preventDefault();
          const modifiers = [event.ctrlKey, event.shiftKey, event.altKey, event.metaKey];
          const name = [...["Ctrl", "Shift", "Alt", "Win"].filter((_, i) => modifiers[i]), x11MacroUsageName(usage)].join("+");
          setShortcut({ name, usage, modifiers: modifiers.reduce((mask, pressed, i) => pressed ? mask | (1 << i) : mask, 0) });
        }} />
      </label>
      <div className="ksnake-macro-recorder-actions">
        <button type="button" disabled={disabled || !shortcut}
          onClick={() => { if (shortcut) applyX11Shortcut(selectedButton, shortcut.modifiers, shortcut.usage, shortcut.name); }}>
          {t(locale, "prof.assignShortcut")}
        </button>
      </div>
    </article>
  );
}
