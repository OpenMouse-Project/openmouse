import { isMark, maskBytes, type HidLogEntry, type HidMark, type HidTrafficEntry } from "./hid-diagnostics.ts";
import type { KeyboardFrameFilter } from "./keyboard-frame-rules.ts";

let rules: Partial<Record<string, () => KeyboardFrameFilter>> = {};

export async function loadKeyboardFrameRules(): Promise<void> {
  rules = (await import("./keyboard-frame-rules.ts")).KEYBOARD_FRAME_RULES;
}

export interface ActiveKeyboard {
  readonly family: string;
  readonly device: Pick<HIDDevice, "vendorId" | "productId">;
}

export interface ShownTraffic {
  rows: HidLogEntry[];
  text(row: HidTrafficEntry): string;
}

export function keyboardErrorText(message: string): string {
  return message
    .replace(/\b(?:(?:0x)?[0-9a-f]{2}\b[\s,:]*){4,}|\b(?:0x)?[0-9a-f]{9,}\b/gi, "[bytes hidden]")
    .replace(/"[\s\S]*"|“[\s\S]*”/g, "[text hidden]");
}

function keyboardMark(mark: HidMark, { device }: ActiveKeyboard): HidMark | null {
  if (!mark.label.startsWith("WebHID ")) {
    return mark.keyboard
      ? { ...mark, label: keyboardErrorText(mark.label), detail: mark.detail && keyboardErrorText(mark.detail) }
      : null;
  }
  const own = `(VID 0x${device.vendorId.toString(16)} PID 0x${device.productId.toString(16)};`;
  if (mark.label.includes("(VID 0x") && !mark.label.includes(own)) return null;
  if (!mark.detail?.includes("(VID 0x")) return mark;
  return { ...mark, detail: mark.detail.split(" · ").map((part) => part.includes(own) ? part : "other device").join(" · ") };
}

export function shownTraffic(entries: readonly HidLogEntry[], keyboard: ActiveKeyboard | null): ShownTraffic {
  const filters = new Map<HIDDevice, Map<string, KeyboardFrameFilter>>();
  const texts = new Map<HidTrafficEntry, string>();
  const repeats = new Set<HidTrafficEntry>();
  const rows: HidLogEntry[] = [];
  let previous: { source: HidTrafficEntry; shown: HidTrafficEntry; text: string } | null = null;
  for (const entry of entries) {
    if (isMark(entry)) {
      const mark = keyboard ? keyboardMark(entry, keyboard) : entry;
      if (!mark) continue;
      previous = null;
      rows.push(mark);
      continue;
    }
    const family = entry.keyboard ?? keyboard?.family ?? null;
    if (family === null) {
      previous = null;
      rows.push(entry);
      continue;
    }
    let perFamily = filters.get(entry.device);
    if (!perFamily) filters.set(entry.device, perFamily = new Map());
    let filter = perFamily.get(family);
    if (!filter) perFamily.set(family, filter = rules[family]?.() ?? (() => 0));
    const total = entry.bytes.length;
    const allowed = Math.max(0, filter(entry));
    const hidden = allowed < total;
    const text = hidden
      ? `${allowed > 0 ? `${maskBytes(entry.bytes.slice(0, allowed))} ` : ""}[${total - allowed}B hidden]`
      : maskBytes(entry.bytes);
    if (hidden && previous && !entry.error && previous.text === text && previous.source.device === entry.device
      && previous.source.dir === entry.dir && previous.source.reportId === entry.reportId) {
      repeats.add(previous.shown);
      continue;
    }
    const shown = entry.error ? { ...entry, error: keyboardErrorText(entry.error) } : entry;
    if (entry.repeated) repeats.add(shown);
    texts.set(shown, text);
    rows.push(shown);
    previous = hidden && !entry.error ? { source: entry, shown, text } : null;
  }
  return { rows, text: (row) => `${texts.get(row) ?? maskBytes(row.bytes)}${repeats.has(row) ? " repeated" : ""}` };
}
