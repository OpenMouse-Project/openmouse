import { isMark, maskBytes, type HidLogEntry, type HidTrafficEntry } from "./hid-diagnostics.ts";
import type { KeyboardFrameFilter } from "./keyboard-frame-rules.ts";

let rules: Partial<Record<string, () => KeyboardFrameFilter>> = {};

export async function loadKeyboardFrameRules(): Promise<void> {
  rules = (await import("./keyboard-frame-rules.ts")).KEYBOARD_FRAME_RULES;
}

export interface ShownTraffic {
  rows: HidLogEntry[];
  text(row: HidTrafficEntry): string;
}

export function keyboardErrorText(message: string): string {
  return message
    .replace(/\b(?:(?:0x)?[0-9a-f]{2}\b[\s,:]*){4,}|\b(?:0x)?[0-9a-f]{9,}\b/gi, "[bytes hidden]")
    .replace(/"[^"]*"|“[^”]*”/g, "[text hidden]");
}

export function shownTraffic(entries: readonly HidLogEntry[], activeFamily: string | null): ShownTraffic {
  const filters = new Map<HIDDevice, Map<string, KeyboardFrameFilter>>();
  const texts = new Map<HidTrafficEntry, string>();
  const rows: HidLogEntry[] = [];
  let previous: { row: HidTrafficEntry; text: string } | null = null;
  for (const row of entries) {
    const family = isMark(row) ? null : row.keyboard ?? activeFamily;
    if (isMark(row) || family === null) {
      previous = null;
      rows.push(row);
      continue;
    }
    let perFamily = filters.get(row.device);
    if (!perFamily) filters.set(row.device, perFamily = new Map());
    let filter = perFamily.get(family);
    if (!filter) perFamily.set(family, filter = rules[family]?.() ?? (() => 0));
    const total = row.bytes.length;
    const allowed = Math.max(0, filter(row));
    if (allowed >= total) {
      previous = null;
      texts.set(row, maskBytes(row.bytes));
      rows.push(row);
      continue;
    }
    const text = `${allowed > 0 ? `${maskBytes(row.bytes.slice(0, allowed))} ` : ""}[${total - allowed}B hidden]`;
    if (previous && !row.error && previous.text === text && previous.row.device === row.device
      && previous.row.dir === row.dir && previous.row.reportId === row.reportId) {
      texts.set(previous.row, `${text} repeated`);
      continue;
    }
    previous = row.error ? null : { row, text };
    texts.set(row, text);
    rows.push(row);
  }
  return { rows, text: (row) => texts.get(row) ?? maskBytes(row.bytes) };
}
