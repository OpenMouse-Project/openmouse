/**
 * Browser `KeyboardEvent.code` -> HID keyboard usage.
 *
 * One table for every card that lets a user press a key to bind it. Keys outside
 * it are left out on purpose: a code with no usage would be written to a device
 * as a key it cannot name back.
 */
const KEY_BY_CODE = new Map<string, number>([
  ...Array.from({ length: 26 }, (_, i) => [`Key${String.fromCharCode(65 + i)}`, 0x04 + i] as const),
  ...Array.from({ length: 9 }, (_, i) => [`Digit${i + 1}`, 0x1e + i] as const),
  ["Digit0", 0x27],
  ...Array.from({ length: 12 }, (_, i) => [`F${i + 1}`, 0x3a + i] as const),
  ["Enter", 0x28], ["Escape", 0x29], ["Backspace", 0x2a], ["Tab", 0x2b], ["Space", 0x2c],
  ["Insert", 0x49], ["Delete", 0x4c], ["Home", 0x4a], ["End", 0x4d],
  ["PageUp", 0x4b], ["PageDown", 0x4e],
  ["ArrowUp", 0x52], ["ArrowDown", 0x51], ["ArrowLeft", 0x50], ["ArrowRight", 0x4f],
  ["CapsLock", 0x39], ["NumLock", 0x53], ["ScrollLock", 0x47],
  ["PrintScreen", 0x46], ["Pause", 0x48], ["ContextMenu", 0x65],
  ["ControlLeft", 0xe0], ["ShiftLeft", 0xe1], ["AltLeft", 0xe2], ["MetaLeft", 0xe3],
  ["ControlRight", 0xe4], ["ShiftRight", 0xe5], ["AltRight", 0xe6], ["MetaRight", 0xe7],
]);

const EXTENDED_KEY_BY_CODE = new Map<string, number>(
  Array.from({ length: 12 }, (_, i) => [`F${i + 13}`, 0x68 + i] as const),
);

export function hidKeyUsage(code: string): number | null {
  return KEY_BY_CODE.get(code) ?? EXTENDED_KEY_BY_CODE.get(code) ?? null;
}

/** Every usage the table can produce, for menus that list bindable keys. */
export const HID_KEY_USAGES: readonly number[] = [...new Set(KEY_BY_CODE.values())];

export function keyChordFromLabel(
  label: string,
  toLabel: (key: { mods: number; usage: number }) => string,
  modifierBits: readonly number[],
): { mods: number; usage: number } | null {
  for (let set = 0; set < 1 << modifierBits.length; set += 1) {
    const mods = modifierBits.reduce((sum, bit, index) => (set & (1 << index) ? sum | bit : sum), 0);
    for (let usage = 0; usage < 0x100; usage += 1) {
      if (toLabel({ mods, usage }) === label) return { mods, usage };
    }
  }
  return null;
}

/** True for a bare modifier press, which a chord recorder waits past. */
export function isModifierCode(code: string): boolean {
  return code === "ShiftLeft" || code === "ShiftRight"
    || code === "ControlLeft" || code === "ControlRight"
    || code === "AltLeft" || code === "AltRight"
    || code === "MetaLeft" || code === "MetaRight";
}
