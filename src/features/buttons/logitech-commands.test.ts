import assert from "node:assert/strict";
import test from "node:test";

import { encodeButtonAssignment, LOGITECH_BUTTON_ACTIONS } from "@openmouse/protocol/drivers/logitech/onboard-profiles";
import { ALT, COMMAND_SECTIONS, CTRL, META, SHIFT, bindingFromKeyEvent, conflictHints, describeAssignment, isAssigned, keyName, shortcutText, usageForCode, desktopKeyName, desktopKeyUsage } from "./logitech-commands.ts";

const entries = COMMAND_SECTIONS.flatMap((section) => section.entries);

test("F13 to F24 record and read back, so a rarely used key can be assigned", () => {
  assert.equal(usageForCode("F13"), 0x68);
  assert.equal(usageForCode("F24"), 0x73);
  assert.equal(usageForCode("F25"), null);
  assert.equal(keyName(0x68), "F13");
  assert.equal(keyName(0x73), "F24");
  assert.equal(shortcutText(0x68, CTRL), "Ctrl + F13");
});

test("every command has a unique id", () => {
  assert.equal(new Set(entries.map((entry) => entry.id)).size, entries.length);
});

test("every mouse action the profile can store is offered once", () => {
  const offered = entries.flatMap((entry) => (entry.target.kind === "action" ? [entry.target.action] : [])).sort();
  assert.deepEqual(offered, [...LOGITECH_BUTTON_ACTIONS].sort());
});

test("shortcut names read the way G HUB writes them", () => {
  assert.equal(shortcutText(0x06, CTRL), "Ctrl + C");
  assert.equal(shortcutText(0x2b, CTRL | SHIFT), "Ctrl + Shift + Tab");
  assert.equal(shortcutText(0x16, META | SHIFT), "Shift + Win + S");
  assert.equal(shortcutText(0x3d, ALT), "Alt + F4");
  assert.equal(keyName(0x27), "0");
  assert.equal(keyName(0x1e), "1");
  assert.equal(keyName(0x3e), "F5");
  assert.equal(keyName(0xe0), "Key 0xe0");
});

test("F13-F24 map to the HID usages at the end of the keyboard table", () => {
  assert.equal(usageForCode("F12"), 0x45);
  assert.equal(usageForCode("F13"), 0x68);
  assert.equal(usageForCode("F24"), 0x73);
  assert.equal(keyName(0x68), "F13");
  assert.equal(keyName(0x73), "F24");
  assert.equal(shortcutText(0x68, 0), "F13");
  // A keyboard that does have the keys records them like any other.
  const binding = bindingFromKeyEvent({ code: "F13", ctrlKey: false, shiftKey: false, altKey: false, metaKey: false });
  assert.deepEqual(binding, { kind: "keyboard", key: 0x68, modifiers: 0 });
});

test("a modifier pressed alone records as that modifier with no key", () => {
  const press = (code: string, mods: Partial<Record<"ctrlKey" | "shiftKey" | "altKey" | "metaKey", boolean>>) =>
    bindingFromKeyEvent({ code, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });
  assert.deepEqual(press("ShiftLeft", { shiftKey: true }), { kind: "keyboard", key: 0, modifiers: SHIFT });
  assert.deepEqual(press("AltRight", { ctrlKey: true, altKey: true }), { kind: "keyboard", key: 0, modifiers: CTRL | ALT });
  assert.deepEqual(press("MetaLeft", { metaKey: true }), { kind: "keyboard", key: 0, modifiers: META });
  assert.equal(press("ShiftLeft", {}), null);
  assert.equal(shortcutText(0, SHIFT), "Shift");
  assert.equal(shortcutText(0, CTRL | ALT), "Ctrl + Alt");
  assert.equal(describeAssignment("Custom", [0x80, 0x02, META, 0x00]), "Win");
});

test("the virtual keyboard offers keys without needing a keypress", () => {
  const keys = COMMAND_SECTIONS.find((section) => section.id === "keys");
  assert.ok(keys);
  for (let n = 13; n <= 24; n += 1) {
    assert.ok(keys.entries.some((entry) => entry.label === `F${n}`), `F${n} is offered`);
  }
  for (const label of ["Enter", "Delete", "Page Up", "Scroll Lock"]) {
    assert.ok(keys.entries.some((entry) => entry.label === label), `${label} is offered`);
  }
  // Bare keys bind with no modifiers.
  const enter = keys.entries.find((entry) => entry.label === "Enter");
  assert.deepEqual(enter?.target, { kind: "keyboard", key: 0x28, modifiers: 0 });
  // No entry anywhere duplicates another command's binding: two identical
  // bindings would highlight ambiguously in the picker.
  const bindings = new Set(entries.map((entry) => JSON.stringify(entry.target)));
  assert.equal(bindings.size, entries.length);
});

test("every command, written into a profile sector, reads back as that command and no other", () => {
  const blank = new Uint8Array(255).fill(0x00);
  for (const entry of entries) {
    const binding = entry.target.kind === "action" ? entry.target.action : entry.target;
    const written = [...encodeButtonAssignment(blank, 8, "primary", 4, binding)];
    // Button 4's record is the only thing that changed besides the checksum at the end.
    const changed = written.map((byte, index) => (byte !== blank[index] && index < 253 ? index : -1)).filter((index) => index >= 0);
    if (changed.length === 0) continue;
    const start = changed[0] - (changed[0] % 4);
    const raw = written.slice(start, start + 4);
    const label = entry.target.kind === "action" ? entry.target.action : "Custom";
    assert.equal(isAssigned(entry, label, raw), true, `${entry.id} is recognised`);
    const mistaken = entries.filter((other) => other.id !== entry.id && isAssigned(other, label, raw));
    assert.deepEqual(mistaken.map((other) => other.id), [], `${entry.id} is not mistaken for another command`);
  }
});

test("a stored keyboard or media assignment is described, and anything else is Custom", () => {
  assert.equal(describeAssignment("Custom", [0x80, 0x02, CTRL, 0x06]), "Ctrl + C");
  assert.equal(describeAssignment("Custom", [0x80, 0x03, 0x00, 233]), "Volume up");
  assert.equal(describeAssignment("Custom", [0x80, 0x03, 0x12, 0x34]), "Media key 4660");
  assert.equal(describeAssignment("Custom", [0x12, 0x34, 0x56, 0x78]), "Custom");
  assert.equal(describeAssignment("Forward", [0x80, 0x01, 0x00, 0x10]), "Forward");
});

test("a recorded key press becomes the HID key and modifiers the profile stores", () => {
  const press = (code: string, mods: Partial<Record<"ctrlKey" | "shiftKey" | "altKey" | "metaKey", boolean>> = {}) =>
    bindingFromKeyEvent({ code, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });
  assert.deepEqual(press("KeyC", { ctrlKey: true }), { kind: "keyboard", key: 0x06, modifiers: CTRL });
  assert.deepEqual(press("Digit0"), { kind: "keyboard", key: 0x27, modifiers: 0 });
  assert.deepEqual(press("F5"), { kind: "keyboard", key: 0x3e, modifiers: 0 });
  assert.deepEqual(press("Tab", { ctrlKey: true, shiftKey: true }), { kind: "keyboard", key: 0x2b, modifiers: CTRL | SHIFT });
  // Every usage we can record is named the way the card shows it back.
  for (const code of ["KeyA", "KeyZ", "Digit1", "Digit9", "F1", "F12", "ArrowUp", "Delete", "Space"]) {
    assert.ok(!keyName(usageForCode(code)!).startsWith("Key 0x"), code);
  }
});

test("a macro record is described as a macro", () => {
  assert.equal(describeAssignment("Custom", [0x00, 0x04, 0x07, 0x00]), "Macro");
  assert.equal(describeAssignment("Custom", [0x00, 0x07, 0x00, 0x00]), "Macro");
  assert.equal(describeAssignment("Custom", [0x00, 0x00, 0x00, 0x00]), "Custom");
});

test("two buttons doing the same thing are called out, and nothing else is", () => {
  const layout = (...texts: string[]) => ["Primary click", "Secondary click", "Middle click", "Forward", "Back"]
    .map((label, index) => ({ label, text: texts[index] }));
  assert.deepEqual(conflictHints(layout("Left click", "Right click", "Middle click", "Forward", "Back")), []);
  assert.deepEqual(conflictHints(layout("Left click", "Right click", "Middle click", "Back", "Back")), ["Forward and Back both do Back."]);
  assert.deepEqual(conflictHints(layout("Left click", "Right click", "Disabled", "Disabled", "Disabled")), []);
  // A macro, a shortcut or a custom record never produces a hint of its own.
  assert.deepEqual(conflictHints(layout("Left click", "Right click", "Macro", "2-key macro", "Ctrl + C")), []);
});

test("Desktop's key names map to the same keys both ways", () => {
  const desktop: [string, number][] = [
    ["A", 0x04], ["Z", 0x1d], ["1", 0x1e], ["9", 0x26], ["0", 0x27], ["F1", 0x3a], ["F12", 0x45], ["F13", 0x68], ["F24", 0x73],
    ["Enter", 0x28], ["Escape", 0x29], ["Backspace", 0x2a], ["Tab", 0x2b], ["Space", 0x2c], ["Minus", 0x2d], ["Equal", 0x2e],
    ["BracketLeft", 0x2f], ["BracketRight", 0x30], ["Backslash", 0x31], ["Semicolon", 0x33], ["Quote", 0x34], ["Backquote", 0x35],
    ["Comma", 0x36], ["Period", 0x37], ["Slash", 0x38], ["CapsLock", 0x39], ["PrintScreen", 0x46], ["ScrollLock", 0x47], ["Pause", 0x48],
    ["Insert", 0x49], ["Home", 0x4a], ["PageUp", 0x4b], ["Delete", 0x4c], ["End", 0x4d], ["PageDown", 0x4e], ["ArrowRight", 0x4f],
    ["ArrowLeft", 0x50], ["ArrowDown", 0x51], ["ArrowUp", 0x52], ["NumLock", 0x53], ["IntlBackslash", 0x64],
    ["Ctrl", 0xe0], ["Shift", 0xe1], ["Alt", 0xe2], ["Win", 0xe3], ["Wait", 0],
  ];
  for (const [name, usage] of desktop) {
    assert.equal(desktopKeyUsage(name), usage, name);
    assert.equal(desktopKeyName(usage), name);
  }
  const known = Array.from({ length: 0x100 }, (_, usage) => desktopKeyName(usage)).filter((name) => name !== null);
  assert.equal(known.length, 26 + 10 + 24 + 37);
  for (const name of known) assert.equal(desktopKeyName(desktopKeyUsage(name)!), name);
  for (const name of ["Mouse Left", "KeyA", "Digit1", "F25", "a", "", "toString"]) assert.equal(desktopKeyUsage(name), null, name);
  for (const usage of [0x32, 0x65, 0xe4, 0xe7]) assert.equal(desktopKeyName(usage), null);
});
