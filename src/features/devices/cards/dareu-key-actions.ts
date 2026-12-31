import {
  DAREU_EXTENSION_ACTIONS,
  describeDareuKeyBinding,
  type DareuMacroEvent,
  type DareuMacroInfo,
} from "@openmouse/keyboard-protocol/dareu";

type KeyData = readonly [number, number, number, number, number];

export const DAREU_KEY_MOUSE_BUTTONS: readonly { label: string; data: KeyData }[] = [
  { label: "Left Click", data: [1, 0, 0, 0, 0] },
  { label: "Right Click", data: [2, 0, 0, 0, 0] },
  { label: "Middle Click", data: [3, 0, 0, 0, 0] },
  { label: "Mouse Back", data: [4, 0, 0, 0, 0] },
  { label: "Mouse Forward", data: [5, 0, 0, 0, 0] },
];

const FUNCTION_LABELS: Readonly<Record<number, string>> = {
  32: "Move cursor",
  45: "Windows / Mac",
  46: "Show battery level",
  53: "LED Effect",
  54: "LED Brightness",
};

export const DAREU_LED_EFFECT_ACTION: [number, KeyData] = [53, [1, 1, 0, 0, 0]];

export const DAREU_KEY_EXTRA_ACTIONS: readonly { label: string; functionId: number; data: KeyData }[] =
  DAREU_EXTENSION_ACTIONS
    .map((action) => ({ ...action, label: FUNCTION_LABELS[action.functionId] ?? action.label }))
    .sort((a, b) => a.functionId - b.functionId);

export type DareuMacroMode = 0 | 1 | 2;

const FIRST_MACRO_FUNCTION = 12;

export const dareuMacroMode = (functionId: number): DareuMacroMode | null =>
  functionId >= FIRST_MACRO_FUNCTION && functionId <= FIRST_MACRO_FUNCTION + 2 ? (functionId - FIRST_MACRO_FUNCTION) as DareuMacroMode : null;

export const dareuMacroCount = (data: readonly number[]): number => Math.max(1, ((data[1] ?? 0) << 8) | (data[2] ?? 0));

export const dareuMacroBinding = (id: number, mode: DareuMacroMode, count: number): [number, KeyData] =>
  [FIRST_MACRO_FUNCTION + mode, mode === 0 ? [id, count >> 8, count & 0xff, 0, 0] : [id, 0, 0, 0, 0]];

export function dareuBindingLabel(
  functionId: number,
  data: readonly number[],
  macros?: readonly DareuMacroInfo[],
): string {
  if (functionId === 1) {
    return DAREU_KEY_MOUSE_BUTTONS.find((button) => button.data[0] === data[0])?.label ?? "Mouse";
  }
  if (functionId >= FIRST_MACRO_FUNCTION && functionId <= FIRST_MACRO_FUNCTION + 3) {
    const id = data[0] ?? 0;
    const match = macros?.find((m) => m.id === id);
    return match ? `${match.name} (#${id})` : `Macro #${id}`;
  }
  return FUNCTION_LABELS[functionId]
    ?? describeDareuKeyBinding(functionId, data as Parameters<typeof describeDareuKeyBinding>[1]);
}

const CHAR_TO_HID: Readonly<Record<string, readonly [number, boolean]>> = {
  " ": [0x2c, false], "\n": [0x28, false], "\t": [0x2b, false],
  "-": [0x2d, false], "_": [0x2d, true], "=": [0x2e, false], "+": [0x2e, true],
  "[": [0x2f, false], "{": [0x2f, true], "]": [0x30, false], "}": [0x30, true],
  "\\": [0x31, false], "|": [0x31, true], ";": [0x33, false], ":": [0x33, true],
  "'": [0x34, false], "\"": [0x34, true], "`": [0x35, false], "~": [0x35, true],
  ",": [0x36, false], "<": [0x36, true], ".": [0x37, false], ">": [0x37, true],
  "/": [0x38, false], "?": [0x38, true],
  "!": [0x1e, true], "@": [0x1f, true], "#": [0x20, true], "$": [0x21, true],
  "%": [0x22, true], "^": [0x23, true], "&": [0x24, true], "*": [0x25, true],
  "(": [0x26, true], ")": [0x27, true],
};

function charToHidKey(ch: string): readonly [number, boolean] | null {
  const code = ch.charCodeAt(0);
  if (code >= 97 && code <= 122) return [0x04 + (code - 97), false];
  if (code >= 65 && code <= 90) return [0x04 + (code - 65), true];
  if (code >= 49 && code <= 57) return [0x1e + (code - 49), false];
  if (code === 48) return [0x27, false];
  return CHAR_TO_HID[ch] ?? null;
}

export function vietnameseToTelex(text: string): string {
  const TONE_MAP: Record<string, string> = {
    "\u0301": "s",
    "\u0300": "f",
    "\u0309": "r",
    "\u0303": "x",
    "\u0323": "j",
  };
  let out = "";
  for (const word of text.split(/(\s+)/)) {
    if (/^\s+$/.test(word)) {
      out += word;
      continue;
    }
    let wordTone = "";
    let converted = "";
    for (const ch of word) {
      if (ch === "đ") {
        converted += "dd";
        continue;
      }
      if (ch === "Đ") {
        converted += "Dd";
        continue;
      }
      const nfd = ch.normalize("NFD");
      const base = nfd[0] ?? ch;
      let shape = "";
      for (let i = 1; i < nfd.length; i++) {
        const mark = nfd[i]!;
        if (TONE_MAP[mark]) {
          wordTone = TONE_MAP[mark]!;
        } else if (mark === "\u0302") {
          shape = base.toLowerCase();
        } else if (mark === "\u0306" || mark === "\u031b") {
          shape = "w";
        }
      }
      converted += base + shape;
    }
    out += converted + wordTone;
  }
  return out;
}

export function textToMacroEvents(text: string, delayMs: number): DareuMacroEvent[] {
  const holdDelay = Math.max(12, delayMs);
  const gapDelay = Math.max(15, delayMs);
  const events: DareuMacroEvent[] = [];
  let prevUsage: number | null = null;
  for (const ch of vietnameseToTelex(text)) {
    const mapped = charToHidKey(ch);
    if (!mapped) continue;
    const [usage, shift] = mapped;
    if (prevUsage === usage && events.length > 0 && events[events.length - 1]?.kind === "delay") {
      const last = events[events.length - 1] as { kind: "delay"; ms: number };
      last.ms = Math.max(last.ms, Math.max(20, gapDelay));
    }
    if (shift) {
      events.push({ kind: "keyDown", usage: 0xe1 }, { kind: "delay", ms: holdDelay });
    }
    events.push({ kind: "keyDown", usage }, { kind: "delay", ms: holdDelay }, { kind: "keyUp", usage });
    if (shift) {
      events.push({ kind: "delay", ms: holdDelay }, { kind: "keyUp", usage: 0xe1 });
    }
    events.push({ kind: "delay", ms: gapDelay });
    prevUsage = usage;
  }
  if (events.length > 0 && events[events.length - 1]?.kind === "delay") {
    events.pop();
  }
  return events;
}

export function debounceMacroEvents(events: readonly DareuMacroEvent[], minDelayMs = 15): DareuMacroEvent[] {
  const held = new Set<number>();
  const cleaned: DareuMacroEvent[] = [];
  for (const ev of events) {
    if (ev.kind === "keyDown") {
      if (held.has(ev.usage)) continue;
      held.add(ev.usage);
      cleaned.push(ev);
    } else if (ev.kind === "keyUp") {
      if (!held.has(ev.usage)) continue;
      held.delete(ev.usage);
      cleaned.push(ev);
    } else if (ev.kind === "delay") {
      cleaned.push({ kind: "delay", ms: Math.max(minDelayMs, ev.ms) });
    } else {
      cleaned.push(ev);
    }
  }
  return cleaned;
}

export function hidUsageToWinVk(usage: number): number | null {
  if (usage >= 0x04 && usage <= 0x1d) return 0x41 + (usage - 0x04);
  if (usage >= 0x1e && usage <= 0x26) return 0x31 + (usage - 0x1e);
  if (usage === 0x27) return 0x30;
  if (usage >= 0x3a && usage <= 0x45) return 0x70 + (usage - 0x3a);
  if (usage >= 0x68 && usage <= 0x73) return 0x7c + (usage - 0x68);
  const MAP: Record<number, number> = {
    0x28: 0x0d, 0x29: 0x1b, 0x2a: 0x08, 0x2b: 0x09, 0x2c: 0x20,
    0x2d: 0xbd, 0x2e: 0xbb, 0x2f: 0xdb, 0x30: 0xdd, 0x31: 0xdc,
    0x33: 0xba, 0x34: 0xde, 0x35: 0xc0, 0x36: 0xbc, 0x37: 0xbe, 0x38: 0xbf,
    0x47: 0x91, 0x48: 0x13, 0x49: 0x2d, 0x4a: 0x24, 0x4b: 0x21,
    0x4c: 0x2e, 0x4d: 0x23, 0x4e: 0x22,
    0x4f: 0x27, 0x50: 0x25, 0x51: 0x28, 0x52: 0x26,
  };
  return MAP[usage] ?? null;
}
