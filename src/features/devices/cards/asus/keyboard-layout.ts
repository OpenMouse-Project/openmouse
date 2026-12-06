import type { I18nKey } from "../../../../i18n/index";

/**
 * One key on the US ANSI 104-key board Gear Link shows for the keyboard
 * function. Positions and sizes are in key units, so the board renders at any
 * width by scaling a single `--u` custom property.
 */
export interface AsusKeyboardKey {
  /** HID Keyboard/Keypad usage (page 0x07), which is exactly what `51 21` stores. */
  usage: number;
  /** Legend printed on the cap. */
  legend: string;
  x: number;
  y: number;
  w: number;
  /** Taller keys (keypad `+` and `Enter`) span two rows. */
  h?: number;
}

/** Board size in key units, matching the US ANSI 104 layout below. */
export const ASUS_KEYBOARD_WIDTH = 22.5;
export const ASUS_KEYBOARD_HEIGHT = 6.25;

/**
 * The 104 keys laid out like a real US keyboard. Rows start at the function
 * row (y=0); the typing rows are 1.25 units apart, as on the hardware.
 */
export const ASUS_KEYBOARD_ROWS: readonly (readonly AsusKeyboardKey[])[] = [
  [
    { usage: 0x29, legend: "Esc", x: 0, y: 0, w: 1 },
    { usage: 0x3a, legend: "F1", x: 2, y: 0, w: 1 },
    { usage: 0x3b, legend: "F2", x: 3, y: 0, w: 1 },
    { usage: 0x3c, legend: "F3", x: 4, y: 0, w: 1 },
    { usage: 0x3d, legend: "F4", x: 5, y: 0, w: 1 },
    { usage: 0x3e, legend: "F5", x: 6.5, y: 0, w: 1 },
    { usage: 0x3f, legend: "F6", x: 7.5, y: 0, w: 1 },
    { usage: 0x40, legend: "F7", x: 8.5, y: 0, w: 1 },
    { usage: 0x41, legend: "F8", x: 9.5, y: 0, w: 1 },
    { usage: 0x42, legend: "F9", x: 11, y: 0, w: 1 },
    { usage: 0x43, legend: "F10", x: 12, y: 0, w: 1 },
    { usage: 0x44, legend: "F11", x: 13, y: 0, w: 1 },
    { usage: 0x45, legend: "F12", x: 14, y: 0, w: 1 },
    { usage: 0x46, legend: "PrtSc", x: 15.25, y: 0, w: 1 },
    { usage: 0x47, legend: "ScrLk", x: 16.25, y: 0, w: 1 },
    { usage: 0x48, legend: "Pause", x: 17.25, y: 0, w: 1 },
  ],
  [
    { usage: 0x35, legend: "`", x: 0, y: 1.25, w: 1 },
    { usage: 0x1e, legend: "1", x: 1, y: 1.25, w: 1 },
    { usage: 0x1f, legend: "2", x: 2, y: 1.25, w: 1 },
    { usage: 0x20, legend: "3", x: 3, y: 1.25, w: 1 },
    { usage: 0x21, legend: "4", x: 4, y: 1.25, w: 1 },
    { usage: 0x22, legend: "5", x: 5, y: 1.25, w: 1 },
    { usage: 0x23, legend: "6", x: 6, y: 1.25, w: 1 },
    { usage: 0x24, legend: "7", x: 7, y: 1.25, w: 1 },
    { usage: 0x25, legend: "8", x: 8, y: 1.25, w: 1 },
    { usage: 0x26, legend: "9", x: 9, y: 1.25, w: 1 },
    { usage: 0x27, legend: "0", x: 10, y: 1.25, w: 1 },
    { usage: 0x2d, legend: "-", x: 11, y: 1.25, w: 1 },
    { usage: 0x2e, legend: "=", x: 12, y: 1.25, w: 1 },
    { usage: 0x2a, legend: "Bksp", x: 13, y: 1.25, w: 2 },
    { usage: 0x49, legend: "Ins", x: 15.25, y: 1.25, w: 1 },
    { usage: 0x4a, legend: "Home", x: 16.25, y: 1.25, w: 1 },
    { usage: 0x4b, legend: "PgUp", x: 17.25, y: 1.25, w: 1 },
    { usage: 0x53, legend: "Num", x: 18.5, y: 1.25, w: 1 },
    { usage: 0x54, legend: "/", x: 19.5, y: 1.25, w: 1 },
    { usage: 0x55, legend: "*", x: 20.5, y: 1.25, w: 1 },
    { usage: 0x56, legend: "-", x: 21.5, y: 1.25, w: 1 },
  ],
  [
    { usage: 0x2b, legend: "Tab", x: 0, y: 2.25, w: 1.5 },
    { usage: 0x14, legend: "Q", x: 1.5, y: 2.25, w: 1 },
    { usage: 0x1a, legend: "W", x: 2.5, y: 2.25, w: 1 },
    { usage: 0x08, legend: "E", x: 3.5, y: 2.25, w: 1 },
    { usage: 0x15, legend: "R", x: 4.5, y: 2.25, w: 1 },
    { usage: 0x17, legend: "T", x: 5.5, y: 2.25, w: 1 },
    { usage: 0x1c, legend: "Y", x: 6.5, y: 2.25, w: 1 },
    { usage: 0x18, legend: "U", x: 7.5, y: 2.25, w: 1 },
    { usage: 0x0c, legend: "I", x: 8.5, y: 2.25, w: 1 },
    { usage: 0x12, legend: "O", x: 9.5, y: 2.25, w: 1 },
    { usage: 0x13, legend: "P", x: 10.5, y: 2.25, w: 1 },
    { usage: 0x2f, legend: "[", x: 11.5, y: 2.25, w: 1 },
    { usage: 0x30, legend: "]", x: 12.5, y: 2.25, w: 1 },
    { usage: 0x31, legend: "\\", x: 13.5, y: 2.25, w: 1.5 },
    { usage: 0x4c, legend: "Del", x: 15.25, y: 2.25, w: 1 },
    { usage: 0x4d, legend: "End", x: 16.25, y: 2.25, w: 1 },
    { usage: 0x4e, legend: "PgDn", x: 17.25, y: 2.25, w: 1 },
    { usage: 0x59, legend: "7", x: 18.5, y: 2.25, w: 1 },
    { usage: 0x5a, legend: "8", x: 19.5, y: 2.25, w: 1 },
    { usage: 0x5b, legend: "9", x: 20.5, y: 2.25, w: 1 },
    { usage: 0x57, legend: "+", x: 21.5, y: 2.25, w: 1, h: 2 },
  ],
  [
    { usage: 0x39, legend: "Caps", x: 0, y: 3.25, w: 1.75 },
    { usage: 0x04, legend: "A", x: 1.75, y: 3.25, w: 1 },
    { usage: 0x16, legend: "S", x: 2.75, y: 3.25, w: 1 },
    { usage: 0x07, legend: "D", x: 3.75, y: 3.25, w: 1 },
    { usage: 0x09, legend: "F", x: 4.75, y: 3.25, w: 1 },
    { usage: 0x0a, legend: "G", x: 5.75, y: 3.25, w: 1 },
    { usage: 0x0b, legend: "H", x: 6.75, y: 3.25, w: 1 },
    { usage: 0x0d, legend: "J", x: 7.75, y: 3.25, w: 1 },
    { usage: 0x0e, legend: "K", x: 8.75, y: 3.25, w: 1 },
    { usage: 0x0f, legend: "L", x: 9.75, y: 3.25, w: 1 },
    { usage: 0x33, legend: ";", x: 10.75, y: 3.25, w: 1 },
    { usage: 0x34, legend: "'", x: 11.75, y: 3.25, w: 1 },
    { usage: 0x28, legend: "Enter", x: 12.75, y: 3.25, w: 2.25 },
    { usage: 0x5c, legend: "4", x: 18.5, y: 3.25, w: 1 },
    { usage: 0x5d, legend: "5", x: 19.5, y: 3.25, w: 1 },
    { usage: 0x5e, legend: "6", x: 20.5, y: 3.25, w: 1 },
  ],
  [
    { usage: 0xe1, legend: "Shift", x: 0, y: 4.25, w: 2.25 },
    { usage: 0x1d, legend: "Z", x: 2.25, y: 4.25, w: 1 },
    { usage: 0x1b, legend: "X", x: 3.25, y: 4.25, w: 1 },
    { usage: 0x06, legend: "C", x: 4.25, y: 4.25, w: 1 },
    { usage: 0x19, legend: "V", x: 5.25, y: 4.25, w: 1 },
    { usage: 0x05, legend: "B", x: 6.25, y: 4.25, w: 1 },
    { usage: 0x11, legend: "N", x: 7.25, y: 4.25, w: 1 },
    { usage: 0x10, legend: "M", x: 8.25, y: 4.25, w: 1 },
    { usage: 0x36, legend: ",", x: 9.25, y: 4.25, w: 1 },
    { usage: 0x37, legend: ".", x: 10.25, y: 4.25, w: 1 },
    { usage: 0x38, legend: "/", x: 11.25, y: 4.25, w: 1 },
    { usage: 0xe5, legend: "Shift", x: 12.25, y: 4.25, w: 2.75 },
    { usage: 0x52, legend: "Up", x: 16.25, y: 4.25, w: 1 },
    { usage: 0x5f, legend: "1", x: 18.5, y: 4.25, w: 1 },
    { usage: 0x60, legend: "2", x: 19.5, y: 4.25, w: 1 },
    { usage: 0x61, legend: "3", x: 20.5, y: 4.25, w: 1 },
    { usage: 0x58, legend: "Enter", x: 21.5, y: 4.25, w: 1, h: 2 },
  ],
  [
    { usage: 0xe0, legend: "Ctrl", x: 0, y: 5.25, w: 1.25 },
    { usage: 0xe3, legend: "Win", x: 1.25, y: 5.25, w: 1.25 },
    { usage: 0xe2, legend: "Alt", x: 2.5, y: 5.25, w: 1.25 },
    { usage: 0x2c, legend: "Space", x: 3.75, y: 5.25, w: 6.25 },
    { usage: 0xe6, legend: "Alt", x: 10, y: 5.25, w: 1.25 },
    { usage: 0xe7, legend: "Win", x: 11.25, y: 5.25, w: 1.25 },
    { usage: 0x65, legend: "Menu", x: 12.5, y: 5.25, w: 1.25 },
    { usage: 0xe4, legend: "Ctrl", x: 13.75, y: 5.25, w: 1.25 },
    { usage: 0x50, legend: "Left", x: 15.25, y: 5.25, w: 1 },
    { usage: 0x51, legend: "Down", x: 16.25, y: 5.25, w: 1 },
    { usage: 0x4f, legend: "Right", x: 17.25, y: 5.25, w: 1 },
    { usage: 0x62, legend: "0", x: 18.5, y: 5.25, w: 2 },
    { usage: 0x63, legend: ".", x: 20.5, y: 5.25, w: 1 },
  ],
];

export const ASUS_KEYBOARD_KEYS: readonly AsusKeyboardKey[] = ASUS_KEYBOARD_ROWS.flat();

/**
 * A keyboard the selector can show. The mouse stores US HID usages, so the
 * layout only changes the legends printed on the board: picking French shows
 * AZERTY letters while the stored byte is still the same physical key (US Q
 * for French A). Keys without an override keep the US legend.
 */
export interface AsusKeyboardLayout {
  id: string;
  /** Language name shown next to the code; proper names like Dvorak would use `name`. */
  labelKey: I18nKey;
  /** HID usage -> legend, for keys this layout prints differently. */
  legends?: Readonly<Record<number, string>>;
}

const QWERTZ: Readonly<Record<number, string>> = {
  // Y and Z swap, and the punctuation keys carry German legends.
  0x1c: "Z", 0x1d: "Y",
  0x2d: "ß", 0x2e: "´", 0x2f: "ü", 0x30: "+", 0x31: "#",
  0x33: "ö", 0x34: "ä", 0x35: "^", 0x38: "-",
};

const AZERTY: Readonly<Record<number, string>> = {
  // Number row symbols and the rearranged letter block.
  0x1e: "&", 0x1f: "é", 0x20: "\"", 0x21: "'", 0x22: "(", 0x23: "-",
  0x24: "è", 0x25: "_", 0x26: "ç", 0x27: "à", 0x2d: ")", 0x2e: "=", 0x35: "²",
  0x04: "Q", 0x14: "A", 0x1a: "Z", 0x1d: "W",
  0x10: ",", 0x33: "M", 0x36: ";", 0x37: ":", 0x38: "!",
  0x2f: "^", 0x30: "$", 0x31: "*",
};

/** Layouts the selector offers. US is the base; the others override their legends. */
export const ASUS_KEYBOARD_LAYOUTS: readonly AsusKeyboardLayout[] = [
  { id: "us", labelKey: "set.english" },
  { id: "de", labelKey: "set.german", legends: QWERTZ },
  { id: "fr", labelKey: "set.french", legends: AZERTY },
];

/** The legend for a key in a layout, falling back to the US legend. */
export function legendFor(layout: AsusKeyboardLayout, key: AsusKeyboardKey): string {
  return layout.legends?.[key.usage] ?? key.legend;
}
