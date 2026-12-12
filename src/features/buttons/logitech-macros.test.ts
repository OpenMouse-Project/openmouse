import assert from "node:assert/strict";
import test from "node:test";
import { chordsFromSteps, hostMacro, loadMacros, macroUsage, onboardMacro, saveMacros, triggerKeyFor, type Macro } from "./logitech-macros.ts";

const A = 0x04;
const CTRL = 0xe0;
const step = (usage: number, down: boolean, delay = 0) => ({ usage, down, delay });
const macro = (mode: Macro["mode"], steps = [step(A, true), step(A, false, 20)]): Macro =>
  ({ id: "m", name: "Test", mode, steps, hold: [], release: [] });

test("key codes map to HID usages, modifiers included", () => {
  assert.equal(macroUsage("KeyA"), A);
  assert.equal(macroUsage("ControlLeft"), CTRL);
  assert.equal(macroUsage("MetaRight"), 0xe7);
  assert.equal(macroUsage("F13"), 0x68);
  assert.equal(macroUsage("Numpad5"), null);
});

test("presses and releases become the chords the mouse stores", () => {
  const steps = [step(CTRL, true), step(A, true, 10), step(A, false, 30), step(CTRL, false), step(0x05, true, 50), step(0x05, false, 5)];
  assert.deepEqual(chordsFromSteps(steps), [
    { key: A, modifiers: 0x01, delayMs: 0 },
    { key: 0x05, modifiers: 0, delayMs: 50 },
  ]);
});

test("overlapping keys and modifier-only macros cannot be stored", () => {
  assert.throws(() => chordsFromSteps([step(A, true), step(0x05, true), step(0x05, false), step(A, false)]), /lgm.errOverlap/);
  assert.throws(() => onboardMacro(macro("once", [step(CTRL, true), step(CTRL, false)])), /lgm.errModifiersOnly/);
  assert.throws(() => onboardMacro(macro("once", [])), /lgm.errEmpty/);
});

test("stored macros keep their type, and a While holding part is refused", () => {
  assert.equal(onboardMacro(macro("hold")).kind, "hold");
  const sequence = { ...macro("sequence"), release: [step(0x05, true, 250), step(0x05, false)] };
  assert.deepEqual(onboardMacro(sequence).release, [{ key: 0x05, modifiers: 0, delayMs: 250 }]);
  assert.throws(() => onboardMacro({ ...sequence, hold: [step(A, true), step(A, false)] }), /lgm.errHoldPart/);
  assert.throws(() => onboardMacro(macro("toggle")), /lgm.toggleNeedsBridge/);
});

test("Bridge gets the steps as they were recorded", () => {
  const toggle = { ...macro("toggle"), steps: [step(CTRL, true), step(A, true, 5), step(A, false), step(CTRL, false)] };
  assert.deepEqual(hostMacro(toggle), { macro: { name: "Test", mode: "toggle", steps: toggle.steps, hold: [], release: [] } });
});

test("a button keeps its trigger key and others take the next free one", () => {
  const triggers = { "104": { owner: "Mouse:primary:5" }, "105": { owner: "Mouse:primary:6" } };
  assert.equal(triggerKeyFor(triggers, "Mouse:primary:6"), 105);
  assert.equal(triggerKeyFor(triggers, "Mouse:primary:7"), 106);
  const full = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(104 + i), { owner: `x${i}` }]));
  assert.equal(triggerKeyFor(full, "Mouse:primary:7"), null);
});

test("the library round-trips and ignores damaged entries", () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  saveMacros([macro("hold")], storage);
  assert.deepEqual(loadMacros(storage), [macro("hold")]);
  store.set("openmouse.logitech-macros", JSON.stringify([{ id: 1 }, macro("once"), "x"]));
  assert.deepEqual(loadMacros(storage), [macro("once")]);
  store.set("openmouse.logitech-macros", "{");
  assert.deepEqual(loadMacros(storage), []);
});
