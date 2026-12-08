/**
 * Physical key layout of the Attack Shark K85 (82 keys plus a three-action
 * knob), reconstructed from the vendor driver's Common82_SG9000 definition.
 *
 * The firmware addresses keys by an electrical matrix slot, so the same
 * position can hold a different key after a remap. This module pairs each slot
 * with its factory key from the vendor's default matrix, which keeps the
 * on-screen keyboard in physical order.
 */

export interface K85LayoutKey {
  name: string;
  /** HID usage for a plain key. */
  usage?: number;
  /** Full four-byte matrix entry for a composite key (Fn, knob, ...). */
  code?: readonly [number, number, number, number];
}

export interface K85Position {
  row: number;
  col: number;
  name: string;
}

/** The K85 factory key matrix, 128 four-byte slots. */
export const K85_DEFAULT_MATRIX: readonly number[] = [
  0, 0, 41, 0, 0, 0, 53, 0, 0, 0, 43, 0, 0, 0, 57, 0,
  0, 0, 225, 0, 0, 0, 224, 0, 0, 0, 0, 0, 0, 0, 30, 0,
  0, 0, 20, 0, 0, 0, 4, 0, 0, 0, 100, 0, 0, 0, 0, 0,
  0, 0, 58, 0, 0, 0, 31, 0, 0, 0, 26, 0, 0, 0, 22, 0,
  0, 0, 29, 0, 0, 0, 227, 0, 0, 0, 59, 0, 0, 0, 32, 0,
  0, 0, 8, 0, 0, 0, 7, 0, 0, 0, 27, 0, 0, 0, 226, 0,
  0, 0, 60, 0, 0, 0, 33, 0, 0, 0, 21, 0, 0, 0, 9, 0,
  0, 0, 6, 0, 0, 0, 0, 0, 0, 0, 61, 0, 0, 0, 34, 0,
  0, 0, 23, 0, 0, 0, 10, 0, 0, 0, 25, 0, 3, 0, 226, 0,
  0, 0, 62, 0, 0, 0, 35, 0, 0, 0, 28, 0, 0, 0, 11, 0,
  0, 0, 5, 0, 0, 0, 44, 0, 0, 0, 63, 0, 0, 0, 36, 0,
  0, 0, 24, 0, 0, 0, 13, 0, 0, 0, 17, 0, 3, 0, 234, 0,
  0, 0, 64, 0, 0, 0, 37, 0, 0, 0, 12, 0, 0, 0, 14, 0,
  0, 0, 16, 0, 3, 0, 233, 0, 0, 0, 65, 0, 0, 0, 38, 0,
  0, 0, 18, 0, 0, 0, 15, 0, 0, 0, 54, 0, 0, 0, 230, 0,
  0, 0, 66, 0, 0, 0, 39, 0, 0, 0, 19, 0, 0, 0, 51, 0,
  0, 0, 55, 0, 10, 1, 0, 0, 0, 0, 67, 0, 0, 0, 45, 0,
  0, 0, 47, 0, 0, 0, 52, 0, 0, 0, 56, 0, 0, 0, 228, 0,
  0, 0, 68, 0, 0, 0, 46, 0, 0, 0, 48, 0, 0, 0, 0, 0,
  0, 0, 229, 0, 0, 0, 80, 0, 0, 0, 69, 0, 0, 0, 42, 0,
  0, 0, 49, 0, 0, 0, 40, 0, 0, 0, 82, 0, 0, 0, 81, 0,
  0, 0, 76, 0, 0, 0, 74, 0, 0, 0, 75, 0, 0, 0, 78, 0,
  0, 0, 77, 0, 0, 0, 79, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
];

const key = (name: string, usage: number): K85LayoutKey => ({ name, usage });
const codeKey = (name: string, code: readonly [number, number, number, number]): K85LayoutKey => ({ name, code });

/** Rows in physical order, matching the vendor driver's keyboard drawing. */
export const K85_LAYOUT_ROWS: readonly (readonly K85LayoutKey[])[] = [
  [key("Esc", 0x29), key("F1", 0x3a), key("F2", 0x3b), key("F3", 0x3c), key("F4", 0x3d), key("F5", 0x3e), key("F6", 0x3f), key("F7", 0x40), key("F8", 0x41), key("F9", 0x42), key("F10", 0x43), key("F11", 0x44), key("F12", 0x45), key("Del", 0x4c)],
  [key("`", 0x35), key("1", 0x1e), key("2", 0x1f), key("3", 0x20), key("4", 0x21), key("5", 0x22), key("6", 0x23), key("7", 0x24), key("8", 0x25), key("9", 0x26), key("0", 0x27), key("-", 0x2d), key("=", 0x2e), key("Backspace", 0x2a), key("Home", 0x4a)],
  [key("Tab", 0x2b), key("Q", 0x14), key("W", 0x1a), key("E", 0x08), key("R", 0x15), key("T", 0x17), key("Y", 0x1c), key("U", 0x18), key("I", 0x0c), key("O", 0x12), key("P", 0x13), key("[", 0x2f), key("]", 0x30), key("\\", 0x31), key("PgUp", 0x4b)],
  [key("Caps", 0x39), key("A", 0x04), key("S", 0x16), key("D", 0x07), key("F", 0x09), key("G", 0x0a), key("H", 0x0b), key("J", 0x0d), key("K", 0x0e), key("L", 0x0f), key(";", 0x33), key("'", 0x34), key("Enter", 0x28), key("PgDn", 0x4e)],
  [key("L-Shift", 0xe1), key("Z", 0x1d), key("X", 0x1b), key("C", 0x06), key("V", 0x19), key("B", 0x05), key("N", 0x11), key("M", 0x10), key(",", 0x36), key(".", 0x37), key("/", 0x38), key("ISO \\", 0x64), key("R-Shift", 0xe5), key("End", 0x4d)],
  [key("LCtrl", 0xe0), key("Win", 0xe3), key("LAlt", 0xe2), key("Space", 0x2c), key("RAlt", 0xe6), codeKey("Fn", [3, 0, 226, 0]), key("RCtrl", 0xe4), key("Left", 0x50), key("Down", 0x51), key("Up", 0x52), key("Right", 0x4f)],
  [codeKey("Knob down", [3, 0, 234, 0]), codeKey("Knob up", [3, 0, 233, 0]), codeKey("Knob press", [10, 1, 0, 0])],
];

function sameCode(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

const positionBySlot = new Map<number, K85Position>();
const slotByPosition = new Map<string, number>();

for (let slot = 0; slot < K85_DEFAULT_MATRIX.length / 4; slot += 1) {
  const entry = K85_DEFAULT_MATRIX.slice(slot * 4, slot * 4 + 4);
  if (!entry.some((value) => value !== 0)) continue;
  for (let row = 0; row < K85_LAYOUT_ROWS.length; row += 1) {
    const keys = K85_LAYOUT_ROWS[row]!;
    for (let col = 0; col < keys.length; col += 1) {
      const candidate = keys[col]!;
      const matches = candidate.code
        ? sameCode(entry, candidate.code)
        : entry[0] === 0 && entry[3] === 0 && candidate.usage !== undefined && entry[2] === candidate.usage;
      const id = `${row}:${col}`;
      if (!matches || positionBySlot.has(slot) || slotByPosition.has(id)) continue;
      positionBySlot.set(slot, { row, col, name: candidate.name });
      slotByPosition.set(id, slot);
    }
  }
}

/** Physical position of a matrix slot, or null for an unused slot. */
export function k85PositionForSlot(slot: number): K85Position | null {
  return positionBySlot.get(slot) ?? null;
}

/** Matrix slot behind a physical key position. */
export function k85SlotForPosition(row: number, col: number): number | null {
  return slotByPosition.get(`${row}:${col}`) ?? null;
}

/** Every mapped key, for tests and callers that build the full keyboard. */
export function k85MappedKeys(): Array<{ slot: number; position: K85Position }> {
  return [...positionBySlot.entries()].map(([slot, position]) => ({ slot, position }));
}
