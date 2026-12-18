import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { COMMAND_SECTIONS, CTRL, bindingFromKeyEvent, commandForLayout, describeAssignment, isAssigned, keyName } from "../features/buttons/logitech-commands.ts";
import { macroUsage, stepName } from "../features/buttons/logitech-macros.ts";
import { capLegend, keyLegend, learnLegend, legendsFrom, legendsFromLayoutMap, setKeyLegends, usageTyping } from "./key-legends.ts";

afterEach(() => setKeyLegends({}));

const preset = (label: string) => commandForLayout(COMMAND_SECTIONS.flatMap((section) => section.entries).find((entry) => entry.label === label)!);

test("without a known layout keys keep their US names", () => {
  assert.equal(keyName(0x1c), "Y");
  assert.equal(keyName(0x27), "0");
  assert.equal(keyName(0x38), "/");
  for (const entry of COMMAND_SECTIONS.flatMap((section) => section.entries)) assert.deepEqual(commandForLayout(entry), entry);
});

test("one German key press names every key on the board", () => {
  for (const [usage, legend] of [[0x1c, "Z"], [0x2d, "ß"], [0x38, "-"], [0x2f, "Ü"]] as const) {
    setKeyLegends(legendsFrom(learnLegend({}, usage, legend)));
    assert.deepEqual([0x1c, 0x1d, 0x2d, 0x2e, 0x2f, 0x35, 0x38, 0x64].map(keyName), ["Z", "Y", "ß", "´", "Ü", "^", "-", "<"]);
  }
});

test("switching back to a US board drops the German names, and an unknown layout keeps what was typed", () => {
  const german = learnLegend({}, 0x1c, "Z");
  assert.deepEqual(legendsFrom(learnLegend(german, 0x38, "/")), { 0x38: "/" });
  const swiss = learnLegend(german, 0x2d, "'");
  assert.deepEqual(legendsFrom(swiss), { 0x1c: "Z", 0x2d: "'" });
});

test("French is told apart from German by the keys it moves", () => {
  setKeyLegends(legendsFrom(learnLegend({}, 0x14, "A")));
  assert.equal(keyLegend(0x1f), "é");
  assert.equal(usageTyping("-"), 0x23);
});

test("the browser's layout map names the keys it knows", () => {
  const map = new Map([["KeyZ", "y"], ["KeyY", "z"], ["Slash", "-"], ["Minus", "ß"], ["IntlBackslash", "<"], ["Enter", "Enter"]]);
  assert.deepEqual(legendsFromLayoutMap(map), { 0x1d: "Y", 0x1c: "Z", 0x38: "-", 0x2d: "ß", 0x64: "<" });
  assert.equal(capLegend("ß"), "ß");
  assert.equal(capLegend("ü"), "Ü");
});

test("ready-made shortcuts use the key that types their letter", () => {
  setKeyLegends(legendsFrom(learnLegend({}, 0x2d, "ß")));
  const undo = preset("Undo");
  assert.deepEqual(undo.target, { kind: "keyboard", key: 0x1c, modifiers: CTRL });
  assert.equal(undo.hint, "Ctrl + Z");
  assert.equal(isAssigned(undo, "Custom", [0x80, 0x02, CTRL, 0x1c]), true);
  assert.equal(describeAssignment("Custom", [0x80, 0x02, CTRL, 0x1d]), "Ctrl + Y");
  assert.equal(preset("Redo").hint, "Ctrl + Y");
  assert.deepEqual([preset("Zoom in").target, preset("Zoom in").hint], [{ kind: "keyboard", key: 0x30, modifiers: CTRL }, "Ctrl + +"]);
  assert.deepEqual(preset("Zoom out").target, { kind: "keyboard", key: 0x38, modifiers: CTRL });
  assert.equal(preset("Zoom reset").hint, "Ctrl + 0");
  assert.equal(preset("Next tab").hint, "Ctrl + Tab");
});

test("macros and recorded shortcuts store the physical key and show its German name", () => {
  setKeyLegends(legendsFrom(learnLegend({}, 0x38, "-")));
  assert.equal(stepName(macroUsage("Slash")!), "-");
  assert.equal(stepName(macroUsage("KeyY")!), "Z");
  assert.equal(macroUsage("IntlBackslash"), 0x64);
  assert.equal(stepName(0xe1), "Shift");
  const binding = bindingFromKeyEvent({ code: "IntlBackslash", ctrlKey: true, shiftKey: false, altKey: false, metaKey: false });
  assert.deepEqual(binding, { kind: "keyboard", key: 0x64, modifiers: CTRL });
});
