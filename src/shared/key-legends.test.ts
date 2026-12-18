import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { COMMAND_SECTIONS, CTRL, bindingFromKeyEvent, commandForLayout, describeAssignment, hostKeyText, isAssigned, isHostKey, keyName } from "../features/buttons/logitech-commands.ts";
import { macroUsage, stepName } from "../features/buttons/logitech-macros.ts";
import { capLegend, keyLegend, learnLegend, legendsFrom, legendsFromLayoutMap, setKeyLegends, usageTyping, watchKeyLegends } from "./key-legends.ts";

afterEach(() => setKeyLegends({}));

const command = (label: string) => COMMAND_SECTIONS.flatMap((section) => section.entries).find((entry) => entry.label === label)!;
const preset = (label: string) => commandForLayout(command(label));
const learn = (...keys: [number, string][]) => setKeyLegends(legendsFrom(keys.reduce((typed, [usage, legend]) => learnLegend(typed, usage, legend), {})));
const names = (...usages: number[]) => usages.map((usage) => keyName(usage));

test("without a known layout keys keep their US names", () => {
  assert.equal(keyName(0x1c), "Y");
  assert.equal(keyName(0x27), "0");
  assert.equal(keyName(0x38), "/");
  for (const entry of COMMAND_SECTIONS.flatMap((section) => section.entries)) assert.deepEqual(commandForLayout(entry), entry);
});

test("z, y or ß alone names every key on a German board", () => {
  for (const key of [[0x1c, "Z"], [0x1d, "Y"], [0x2d, "ß"]] as [number, string][]) {
    learn(key);
    assert.deepEqual(names(0x1c, 0x1d, 0x2d, 0x2e, 0x2f, 0x35, 0x38, 0x64), ["Z", "Y", "ß", "´", "Ü", "^", "-", "<"]);
  }
});

test("a key several layouts share names only itself", () => {
  for (const key of [[0x38, "-"], [0x31, "#"], [0x33, "Ö"], [0x30, "+"]] as [number, string][]) {
    learn(key);
    assert.deepEqual(names(key[0], 0x1c, 0x1d), [key[1], "Y", "Z"]);
    assert.equal(preset("Undo").hint, "Ctrl + Z");
    assert.deepEqual(preset("Undo").target, command("Undo").target);
  }
});

test("switching layouts drops the old names, and a variant keeps its own keys", () => {
  learn([0x1c, "Z"], [0x1d, "Z"]);
  assert.deepEqual(names(0x1c, 0x1d, 0x38), ["Y", "Z", "/"]);
  learn([0x1c, "Z"], [0x14, "A"]);
  assert.deepEqual(names(0x14, 0x1c, 0x1d), ["A", "Y", "W"]);
  learn([0x1c, "Z"], [0x2d, "'"]);
  assert.deepEqual(names(0x1c, 0x1d, 0x2d, 0x33), ["Z", "Y", "'", "Ö"]);
  assert.equal(preset("Redo").hint, "Ctrl + Y");
});

test("French is told apart from German by the keys it moves, and one odd key does not lose it", () => {
  learn([0x14, "A"], [0x35, "§"], [0x36, ","]);
  assert.deepEqual(names(0x1f, 0x34, 0x1d), ["é", "Ù", "W"]);
  assert.equal(usageTyping("-"), 0x23);
});

test("a learned key wins over a US guess", () => {
  learn([0x2e, "-"]);
  assert.deepEqual(preset("Zoom out").target, { kind: "keyboard", key: 0x2e, modifiers: CTRL });
  learn([0x2d, "+"]);
  assert.deepEqual(preset("Zoom in").target, { kind: "keyboard", key: 0x2d, modifiers: CTRL });
  learn([0x38, "-"], [0x2d, "-"]);
  assert.deepEqual(preset("Zoom out").target, { kind: "keyboard", key: 0x2d, modifiers: CTRL });
});

test("without the layout API keys are learned from presses, but not from dead keys or shifted symbols", () => {
  let onKey: (event: object) => void = () => {};
  const globals = globalThis as Record<string, unknown>;
  const saved = new Map<string, string>();
  globals.window = { addEventListener: (_: string, handler: typeof onKey) => { onKey = handler; }, removeEventListener: () => {} };
  Object.defineProperty(globals, "localStorage", { configurable: true, value: { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, text: string) => saved.set(key, text) } });
  const press = (code: string, key: string, held: object = {}) => onKey({ code, key, getModifierState: () => false, ...held });
  const stop = watchKeyLegends(() => {});
  press("Minus", "?", { shiftKey: true });
  press("KeyQ", "@", { ctrlKey: true, altKey: true });
  press("Equal", "Dead");
  press("ShiftLeft", "Shift");
  press("KeyE", "é");
  assert.deepEqual(names(0x2d, 0x14, 0x08, 0x1c), ["-", "Q", "E", "Y"]);
  press("Slash", "-", { ctrlKey: true });
  assert.deepEqual(names(0x38, 0x1c), ["-", "Y"]);
  press("Minus", "-");
  assert.deepEqual(names(0x38, 0x2d), ["/", "-"]);
  press("KeyY", "z", { ctrlKey: true });
  press("Minus", "ß");
  assert.deepEqual(names(0x1c, 0x1d, 0x2d), ["Z", "Y", "ß"]);
  stop();
  setKeyLegends({});
  watchKeyLegends(() => {})();
  assert.equal(keyName(0x1c), "Z");
  delete globals.window;
  delete globals.localStorage;
});

test("Bridge shortcuts saved by letter keep their letter, recorded ones follow the layout", () => {
  learn([0x1c, "Z"]);
  const saved = { key: 0x1d, modifiers: CTRL };
  const recorded = { key: 0x1c, modifiers: CTRL, position: true };
  assert.equal(hostKeyText(saved, true), "Ctrl + Z");
  assert.equal(hostKeyText(saved, false), "Ctrl + Y");
  assert.equal(hostKeyText(recorded, true), "Ctrl + Z");
  assert.equal(isHostKey(command("Undo"), saved, true), true);
  assert.equal(isHostKey(command("Undo"), recorded, true), true);
  assert.equal(isHostKey(command("Redo"), recorded, true), false);
  assert.equal(isHostKey(preset("Undo"), recorded, false), true);
});

test("the browser's layout map names the keys it knows", () => {
  const map = new Map([["KeyZ", "y"], ["KeyY", "z"], ["Slash", "-"], ["Minus", "ß"], ["IntlBackslash", "<"], ["Enter", "Enter"]]);
  assert.deepEqual(legendsFromLayoutMap(map), { 0x1d: "Y", 0x1c: "Z", 0x38: "-", 0x2d: "ß", 0x64: "<" });
  assert.equal(capLegend("ß"), "ß");
  assert.equal(capLegend("ü"), "Ü");
  assert.equal(capLegend("ı"), "ı");
  assert.equal(capLegend("µ"), "µ");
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
  learn([0x1c, "Z"]);
  assert.equal(stepName(macroUsage("Slash")!), "-");
  assert.equal(stepName(macroUsage("KeyY")!), "Z");
  assert.equal(macroUsage("IntlBackslash"), 0x64);
  assert.equal(stepName(0xe1), "Shift");
  const binding = bindingFromKeyEvent({ code: "IntlBackslash", ctrlKey: true, shiftKey: false, altKey: false, metaKey: false });
  assert.deepEqual(binding, { kind: "keyboard", key: 0x64, modifiers: CTRL });
});
