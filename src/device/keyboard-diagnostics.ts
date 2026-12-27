import { isMark, maskBytes, type HidLogEntry, type HidMark, type HidTrafficEntry } from "./hid-diagnostics.ts";
import type { KeyboardFrameFilter } from "./keyboard-frame-rules.ts";

let rules: Partial<Record<string, () => KeyboardFrameFilter>> = {};
const keyboardSlots = new WeakMap<HIDDevice, Set<number>>();

export async function loadKeyboardFrameRules(): Promise<void> {
  rules = (await import("./keyboard-frame-rules.ts")).KEYBOARD_FRAME_RULES;
}

export function hideKeyboardSlot(devices: readonly HIDDevice[], slot: number): void {
  for (const device of devices) keyboardSlots.set(device, new Set(keyboardSlots.get(device)).add(slot));
  void loadKeyboardFrameRules().catch(() => undefined);
}

function isMouseFrame({ reportId, bytes }: HidTrafficEntry, slots: ReadonlySet<number>): boolean {
  const slot = bytes[0] ?? 0;
  return (reportId === 0x10 || reportId === 0x11) && slot >= 1 && slot <= 6 && !slots.has(slot);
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
    const tagged = entry.keyboard ?? keyboard?.family ?? null;
    const slots = tagged === null ? keyboardSlots.get(entry.device) : undefined;
    const family = slots ? "logitech" : tagged;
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
    const result = filter(entry);
    if (slots && isMouseFrame(entry, slots)) {
      previous = null;
      rows.push(entry);
      continue;
    }
    const [limit, masked] = typeof result === "number" ? [result, -1] : result;
    const allowed = Math.max(0, limit);
    const hidden = allowed < total;
    const visible = maskBytes(hidden ? entry.bytes.slice(0, allowed) : entry.bytes)
      .split(" ").map((byte, index) => index === masked ? "**" : byte).join(" ");
    const text = hidden ? `${allowed > 0 ? `${visible} ` : ""}[${total - allowed}B hidden]` : visible;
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
