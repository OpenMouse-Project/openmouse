import { isModifierCode } from "../../shared/hid-keys.ts";
import { keyLegend, typingKeyUsage, usLegend, usageTyping } from "../../shared/key-legends.ts";
import { LOGITECH_BUTTON_ACTIONS, type LogitechButtonAction } from "@openmouse/protocol/drivers/logitech/onboard-profiles";

export type CommandTarget =
  | { kind: "action"; action: LogitechButtonAction }
  | { kind: "keyboard"; key: number; modifiers: number }
  | { kind: "consumer"; usage: number };

export interface CommandEntry {
  id: string;
  label: string;
  hint?: string;
  target: CommandTarget;
}

export interface CommandSection {
  id: string;
  title: string;
  entries: CommandEntry[];
}

// HID keyboard modifier bits, as the profile stores them.
export const CTRL = 0x01;
export const SHIFT = 0x02;
export const ALT = 0x04;
export const META = 0x08;

// HID keyboard usages used below.
const KEY = {
  A: 0x04, C: 0x06, D: 0x07, L: 0x0f, N: 0x11, O: 0x12, S: 0x16, T: 0x17, V: 0x19, W: 0x1a, X: 0x1b, Y: 0x1c, Z: 0x1d,
  ZERO: 0x27, ESC: 0x29, TAB: 0x2b, MINUS: 0x2d, EQUALS: 0x2e, F4: 0x3d, F5: 0x3e, PRINT_SCREEN: 0x46, LEFT: 0x50, RIGHT: 0x4f,
} as const;

const KEY_NAMES: Record<number, string> = {
  0x28: "Enter", 0x29: "Esc", 0x2a: "Backspace", 0x2b: "Tab", 0x2c: "Space", 0x39: "Caps Lock", 0x53: "Num Lock",
  0x46: "Print Screen", 0x47: "Scroll Lock", 0x48: "Pause", 0x49: "Insert", 0x4a: "Home", 0x4b: "Page Up",
  0x4c: "Delete", 0x4d: "End", 0x4e: "Page Down", 0x4f: "→", 0x50: "←", 0x51: "↓", 0x52: "↑",
};

const action = (name: string, hint?: string): CommandEntry => ({
  id: `action:${name}`,
  label: name,
  hint,
  target: { kind: "action", action: name as LogitechButtonAction },
});

const stored = (entry: CommandEntry) =>
  entry.target.kind !== "action" || (LOGITECH_BUTTON_ACTIONS as readonly string[]).includes(entry.target.action);

const shortcut = (id: string, label: string, key: number, modifiers: number): CommandEntry => ({
  id: `key:${id}`,
  label,
  hint: shortcutText(key, modifiers),
  target: { kind: "keyboard", key, modifiers },
});

const media = (id: string, label: string, usage: number): CommandEntry => ({
  id: `consumer:${id}`,
  label,
  target: { kind: "consumer", usage },
});

/** A bare key with no modifiers, for the virtual keyboard list. */
const bareKey = (label: string, usage: number): CommandEntry => ({
  id: `key:${label}`,
  label,
  target: { kind: "keyboard", key: usage, modifiers: 0 },
});

const SECTIONS: readonly CommandSection[] = [
  {
    id: "mouse",
    title: "Mouse",
    entries: [
      action("Left click"), action("Right click"), action("Middle click"), action("Back"), action("Forward"),
      action("Tilt left"), action("Tilt right"), action("Scroll up"), action("Scroll down"), action("Disabled"),
    ],
  },
  {
    id: "dpi",
    title: "DPI",
    entries: [action("Next DPI"), action("Previous DPI"), action("Cycle DPI"), action("Default DPI"), action("DPI Shift")],
  },
  {
    id: "profiles",
    title: "Profiles",
    entries: [
      action("Next profile"), action("Previous profile"), action("Cycle profiles"), action("G-Shift"), action("Toggle performance mode"),
      action("Host button"), action("Battery indicator"),
    ],
  },
  {
    id: "editing",
    title: "Editing",
    entries: [
      shortcut("copy", "Copy", KEY.C, CTRL), shortcut("paste", "Paste", KEY.V, CTRL), shortcut("cut", "Cut", KEY.X, CTRL),
      shortcut("undo", "Undo", KEY.Z, CTRL), shortcut("redo", "Redo", KEY.Y, CTRL), shortcut("select-all", "Select all", KEY.A, CTRL),
      shortcut("save", "Save", KEY.S, CTRL), shortcut("open", "Open", KEY.O, CTRL), shortcut("new", "New", KEY.N, CTRL),
    ],
  },
  {
    id: "browser",
    title: "Browser",
    entries: [
      shortcut("new-tab", "New tab", KEY.T, CTRL), shortcut("close-tab", "Close tab", KEY.W, CTRL),
      shortcut("next-tab", "Next tab", KEY.TAB, CTRL), shortcut("previous-tab", "Previous tab", KEY.TAB, CTRL | SHIFT),
      shortcut("zoom-in", "Zoom in", KEY.EQUALS, CTRL), shortcut("zoom-out", "Zoom out", KEY.MINUS, CTRL),
      shortcut("zoom-reset", "Zoom reset", KEY.ZERO, CTRL), shortcut("reload", "Reload", KEY.F5, 0),
      shortcut("page-back", "Page back", KEY.LEFT, ALT), shortcut("page-forward", "Page forward", KEY.RIGHT, ALT),
    ],
  },
  {
    id: "media",
    title: "Media",
    entries: [
      media("volume-up", "Volume up", 233), media("volume-down", "Volume down", 234), media("mute", "Mute", 226),
      media("play-pause", "Play / pause", 205), media("next-track", "Next track", 181), media("previous-track", "Previous track", 182),
    ],
  },
  {
    // Virtual keyboard (issue #423): every key the profile can store, pickable
    // without a physical keypress. The record button only sees keys the
    // computer's keyboard can produce, so F13-F24 and the rarer specials are
    // only reachable from this list. F5 and Print Screen are omitted: their
    // bindings are already offered as "Reload" and "Print screen", and two
    // commands with the same binding would highlight ambiguously. Key names
    // are HID tokens and stay as code.
    id: "keys",
    title: "Keys",
    entries: [
      ...[1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24].map((n): CommandEntry => ({
        id: `key:f${n}`,
        label: `F${n}`,
        target: { kind: "keyboard", key: n <= 12 ? 0x39 + n : 0x68 + n - 13, modifiers: 0 },
      })),
      bareKey("Enter", 0x28), bareKey("Esc", 0x29), bareKey("Tab", 0x2b), bareKey("Space", 0x2c),
      bareKey("Backspace", 0x2a), bareKey("Delete", 0x4c), bareKey("Insert", 0x49),
      bareKey("Home", 0x4a), bareKey("End", 0x4d), bareKey("Page Up", 0x4b), bareKey("Page Down", 0x4e),
      bareKey("Scroll Lock", 0x47), bareKey("Pause", 0x48),
      bareKey("←", 0x50), bareKey("→", 0x4f), bareKey("↓", 0x51), bareKey("↑", 0x52),
    ],
  },
  {
    id: "system",
    title: "System",
    entries: [
      shortcut("task-manager", "Task manager", KEY.ESC, CTRL | SHIFT), shortcut("close-window", "Close window", KEY.F4, ALT),
      shortcut("desktop", "Show desktop", KEY.D, META), shortcut("screenshot", "Screenshot", KEY.S, META | SHIFT),
      shortcut("lock", "Lock screen", KEY.L, META), shortcut("print-screen", "Print screen", KEY.PRINT_SCREEN, 0),
    ],
  },
];

export const COMMAND_SECTIONS: readonly CommandSection[] = SECTIONS.map((section) => ({ ...section, entries: section.entries.filter(stored) }));

export function keyName(usage: number, legendOf = keyLegend): string {
  const legend = legendOf(usage);
  if (legend) return legend;
  if (usage >= 0x3a && usage <= 0x45) return `F${usage - 0x39}`;
  if (usage >= 0x68 && usage <= 0x73) return `F${usage - 0x68 + 13}`;
  return KEY_NAMES[usage] ?? `Key 0x${usage.toString(16)}`;
}

/** "Ctrl + Shift + Tab" for a key and its modifier bits. */
export function shortcutText(key: number, modifiers: number, legendOf = keyLegend): string {
  return [
    modifiers & CTRL ? "Ctrl" : null,
    modifiers & SHIFT ? "Shift" : null,
    modifiers & ALT ? "Alt" : null,
    modifiers & META ? "Win" : null,
    key === 0 && modifiers ? null : keyName(key, legendOf),
  ].filter(Boolean).join(" + ");
}

export type HostKey = { key: number; modifiers: number; position?: boolean };

const PRESET_LEGENDS = new Map<number, string[]>([
  ...Object.entries(KEY).filter(([name]) => name.length === 1).map(([name, usage]): [number, string[]] => [usage, [name]]),
  [KEY.ZERO, ["0"]], [KEY.MINUS, ["-"]], [KEY.EQUALS, ["=", "+"]],
]);

export function commandForLayout(entry: CommandEntry): CommandEntry {
  if (entry.target.kind !== "keyboard" || !entry.hint) return entry;
  const { key, modifiers } = entry.target;
  const local = usageTyping(...(PRESET_LEGENDS.get(key) ?? [])) ?? key;
  return { ...entry, hint: shortcutText(local, modifiers), target: { kind: "keyboard", key: local, modifiers } };
}

export const hostKeyText = (action: HostKey, byLetter: boolean): string =>
  shortcutText(action.key, action.modifiers, byLetter && !action.position ? usLegend : keyLegend);

export function isHostKey(entry: CommandEntry, action: HostKey, byLetter: boolean): boolean {
  const { target } = byLetter && action.position ? commandForLayout(entry) : entry;
  return target.kind === "keyboard" && target.key === action.key && target.modifiers === action.modifiers;
}

const MEDIA_NAMES = new Map<number, string>(
  COMMAND_SECTIONS.flatMap((section) => section.entries)
    .flatMap((entry) => (entry.target.kind === "consumer" ? [[entry.target.usage, entry.label] as [number, string]] : [])),
);

/**
 * What a stored assignment is, in words. `raw` is the 4-byte record; a keyboard
 * shortcut is 80 02 <modifiers> <key> and a media key is 80 03 <usage hi> <usage lo>.
 */
export function describeAssignment(action: string, raw: readonly number[]): string {
  if (action !== "Custom") return action;
  if (raw[0] === 0x80 && raw[1] === 0x02) return shortcutText(raw[3] ?? 0, raw[2] ?? 0);
  if (raw[0] === 0x80 && raw[1] === 0x03) {
    const usage = ((raw[2] ?? 0) << 8) | (raw[3] ?? 0);
    return MEDIA_NAMES.get(usage) ?? `Media key ${usage}`;
  }
  if (raw[0] === 0x00 && ((raw[1] ?? 0) > 0 || (raw[2] ?? 0) > 0)) return "Macro";
  return "Custom";
}

/** What is "not a real command" for the conflict check. */
const NO_COMMAND = new Set(["-", "Disabled", "Pending"]);
/** Text of a macro or an unreadable custom record: it does something, but we cannot say what. */
const isOpaque = (text: string): boolean => text === "Macro" || text === "Custom" || /-key macro$/.test(text);

/**
 * Plain-words warnings about a button layout: two buttons that do the same thing.
 * (Back or Forward left unset is not flagged: a macro or shortcut may stand in for
 * them, and the check cannot tell.) `buttons` is every button with the text it shows.
 */
export function conflictHints(buttons: readonly { label: string; text: string }[]): string[] {
  const hints: string[] = [];
  const seen = new Map<string, string[]>();
  for (const { label, text } of buttons) {
    if (NO_COMMAND.has(text) || isOpaque(text)) continue;
    seen.set(text, [...(seen.get(text) ?? []), label]);
  }
  for (const [text, labels] of seen) {
    if (labels.length > 1) hints.push(`${labels.join(" and ")} both do ${text}.`);
  }
  return hints;
}

/** True when the stored assignment is exactly this command. */
export function isAssigned(entry: CommandEntry, action: string, raw: readonly number[]): boolean {
  const target = entry.target;
  if (target.kind === "action") return action === target.action;
  if (target.kind === "keyboard") return raw[0] === 0x80 && raw[1] === 0x02 && raw[2] === target.modifiers && raw[3] === target.key;
  return raw[0] === 0x80 && raw[1] === 0x03 && (((raw[2] ?? 0) << 8) | (raw[3] ?? 0)) === target.usage;
}

const CODE_USAGE: Record<string, number> = {
  Enter: 0x28, Escape: 0x29, Backspace: 0x2a, Tab: 0x2b, Space: 0x2c, Minus: 0x2d, Equal: 0x2e,
  BracketLeft: 0x2f, BracketRight: 0x30, Backslash: 0x31, Semicolon: 0x33, Quote: 0x34, Backquote: 0x35,
  Comma: 0x36, Period: 0x37, Slash: 0x38, PrintScreen: 0x46, ScrollLock: 0x47, Pause: 0x48, Insert: 0x49,
  Home: 0x4a, PageUp: 0x4b, Delete: 0x4c, End: 0x4d, PageDown: 0x4e, ArrowRight: 0x4f, ArrowLeft: 0x50,
  ArrowDown: 0x51, ArrowUp: 0x52,
};

const DESKTOP_USAGES = new Map<string, number>([
  ...[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890"].map((name, index): [string, number] => [name, 0x04 + index]),
  ...Array.from({ length: 24 }, (_, index): [string, number] => [`F${index + 1}`, index < 12 ? 0x3a + index : 0x68 + index - 12]),
  ...Object.entries(CODE_USAGE),
  ["CapsLock", 0x39], ["NumLock", 0x53], ["IntlBackslash", 0x64],
  ["Ctrl", 0xe0], ["Shift", 0xe1], ["Alt", 0xe2], ["Win", 0xe3], ["Wait", 0],
]);
const DESKTOP_NAMES = new Map([...DESKTOP_USAGES].map(([name, usage]) => [usage, name]));

export const desktopKeyUsage = (name: string): number | null => DESKTOP_USAGES.get(name) ?? null;
export const desktopKeyName = (usage: number): string | null => DESKTOP_NAMES.get(usage) ?? null;

/** The HID usage for a KeyboardEvent.code, or null for keys the profile cannot store (modifiers, numpad, ...). */
export function usageForCode(code: string): number | null {
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return 0x04 + letter[1].charCodeAt(0) - 0x41;
  const digit = /^Digit([0-9])$/.exec(code);
  if (digit) return digit[1] === "0" ? 0x27 : 0x1d + Number(digit[1]);
  const fn = /^F([1-9]|1[0-2])$/.exec(code);
  if (fn) return 0x39 + Number(fn[1]);
  // F13-F24 sit at the end of the HID keyboard usage table. No browser key
  // event produces them on a normal keyboard, which is exactly why the virtual
  // picker below exists (issue #423): push-to-talk and macro users bind them.
  const fnHigh = /^F(1[3-9]|2[0-4])$/.exec(code);
  if (fnHigh) return 0x68 + Number(fnHigh[1]) - 13;
  return CODE_USAGE[code] ?? null;
}

/** A recorded key press as a keyboard binding, with key 0 while only modifiers are held, or null for an unstorable key. */
export function bindingFromKeyEvent(event: { code: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; metaKey: boolean }): CommandTarget | null {
  const key = typingKeyUsage(event.code) ?? usageForCode(event.code) ?? (isModifierCode(event.code) ? 0 : null);
  if (key === null) return null;
  const modifiers = (event.ctrlKey ? CTRL : 0) | (event.shiftKey ? SHIFT : 0) | (event.altKey ? ALT : 0) | (event.metaKey ? META : 0);
  if (key === 0 && modifiers === 0) return null;
  return { kind: "keyboard", key, modifiers };
}
