import { hidKeyForCode } from "../../profiles/hid-keys.ts";

// G915 X TKL maps standard USB HID usages to LED IDs. Draw physical positions
// and only render keys that the device included in its presence bitmap.
type Key = { zone: number; label: string };
const key = (usage: number, label: string): Key => ({ zone: usage - 3, label });
const letters = (values: string): Key[] => Array.from(values, label => key(label.charCodeAt(0) - 61, label));
const modifierZone = (index: number): number => 0x68 + index;
const modifier = (index: number, label: string): Key => ({ zone: modifierZone(index), label });
const modifierCodes: Readonly<Record<string, number>> = {
  ControlLeft: 0, ShiftLeft: 1, AltLeft: 2, MetaLeft: 3,
  ControlRight: 4, ShiftRight: 5, AltRight: 6, MetaRight: 7,
};

export function g915TrailZoneForCode(code: string, shortcutModifierHeld: boolean): number | null {
  if (Object.hasOwn(modifierCodes, code)) return modifierZone(modifierCodes[code]!);
  if (shortcutModifierHeld) return null;
  const usage = code === "IntlBackslash" ? 0x64 : hidKeyForCode(code);
  return usage === null ? null : usage - 3;
}

function keyboardRows(): Key[][] {
  return [
    [key(0x29, "Esc"), ...Array.from({ length: 12 }, (_, index) => key(0x3a + index, `F${index + 1}`)), key(0x46, "PrtSc"), key(0x47, "ScrLk"), key(0x48, "Pause")],
    [key(0x35, "`"), ...Array.from({ length: 10 }, (_, index) => key(0x1e + index, String((index + 1) % 10))), key(0x2d, "−"), key(0x2e, "+"), key(0x2a, "⌫"), key(0x49, "Ins"), key(0x4a, "Home"), key(0x4b, "PgUp")],
    [key(0x2b, "Tab"), ...letters("QWERTYUIOP"), key(0x2f, "["), key(0x30, "]"), key(0x31, "\\"), key(0x4c, "Del"), key(0x4d, "End"), key(0x4e, "PgDn")],
    [key(0x39, "Caps"), ...letters("ASDFGHJKL"), key(0x33, ";"), key(0x34, "'"), key(0x32, "#"), key(0x28, "↵")],
    [modifier(1, "Shift"), key(0x64, "<"), ...letters("ZXCVBNM"), key(0x36, ","), key(0x37, "."), key(0x38, "/"), modifier(5, "Shift"), key(0x52, "↑")],
    [modifier(0, "Ctrl"), modifier(3, "Win"), modifier(2, "Alt"), key(0x2c, "␣"), modifier(6, "Alt"), modifier(7, "Win"), modifier(4, "Ctrl"), key(0x50, "←"), key(0x51, "↓"), key(0x4f, "→")],
  ];
}
export const G915_ROWS = keyboardRows();

// The PRO X 60 reports a compact usage-3 bitmap (#2250). Check the full
// keyboard range so a handful of coincidentally matching IDs isn't enough.
// Extra firmware zones above the modifiers don't change the key layout.
function hasCompactLayout(present: ReadonlySet<number>): boolean {
  for (let zone = 1; zone <= 0x6f; zone++) {
    const expected = zone <= 0x31 || (zone >= 0x33 && zone <= 0x36) || zone >= 0x61;
    if (present.has(zone) !== expected) return false;
  }
  return true;
}

export function logitechLightingRows(present: ReadonlySet<number>, g915XTkl: boolean): Key[][] {
  if (!g915XTkl && !hasCompactLayout(present)) return [];
  const rows = G915_ROWS.map(row => row.filter(key => present.has(key.zone)));
  // Only Esc survives the function row on the compact board.
  if (!g915XTkl) return [[...rows[0], ...rows[1]], ...rows.slice(2)];
  return rows;
}
