import assert from "node:assert/strict";
import test from "node:test";
import { chordsFromSteps, hostMacro, loadMacros, macroUsage, moveDelay, onboardMacro, PAUSE, saveMacros, triggerKeyFor, type Macro } from "./logitech-macros.ts";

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

test("each delay is the wait after its step, as in G HUB", () => {
  const steps = [step(CTRL, true, 5), step(A, true, 10), step(A, false, 30), step(CTRL, false, 7), step(0x05, true, 50), step(0x05, false, 100)];
  assert.deepEqual(chordsFromSteps(steps), [
    { key: A, modifiers: 0x01, delayMs: 5, holdMs: 10, gapMs: 30 },
    { key: 0x05, modifiers: 0, delayMs: 7, holdMs: 50, gapMs: 100 },
  ]);
  assert.deepEqual(chordsFromSteps([step(PAUSE, false, 300), step(A, true), step(A, false), step(CTRL, true, 9), step(CTRL, false, 4)]), [
    { key: A, modifiers: 0, delayMs: 300, holdMs: 0, gapMs: 13 },
  ]);
});

test("a delay moves to after the step it lands on, or to the start", () => {
  const steps = [step(A, true), step(A, false, 105), step(0x05, true), step(0x05, false)];
  assert.equal(moveDelay(steps, 0, 1), null);
  const later = moveDelay(steps, 1, 2)!;
  assert.deepEqual(later.steps.map((s) => s.delay), [0, 0, 105, 0]);
  assert.equal(later.at, 2);
  const start = moveDelay(steps, 1, null)!;
  assert.deepEqual(start.steps[0], step(PAUSE, false, 105));
  assert.equal(start.at, 0);
  assert.equal(moveDelay(start.steps, 0, null), null);
  assert.equal(moveDelay(start.steps, 0, 0), null);
  const back = moveDelay(start.steps, 0, 2)!;
  assert.deepEqual(back.steps, [step(A, true), step(A, false, 105), step(0x05, true), step(0x05, false)]);
  assert.equal(back.at, 1);
  assert.equal(moveDelay(steps, 1, 9), null);
});

test("overlapping keys and modifier-only macros cannot be stored", () => {
  assert.throws(() => chordsFromSteps([step(A, true), step(0x05, true), step(0x05, false), step(A, false)]), /lgm.errOverlap/);
  assert.throws(() => onboardMacro(macro("once", [step(CTRL, true), step(CTRL, false)])), /lgm.errModifiersOnly/);
  assert.throws(() => onboardMacro(macro("once", [])), /lgm.errEmpty/);
});

test("stored macros keep their type, and a While holding part is refused", () => {
  assert.equal(onboardMacro(macro("hold")).kind, "hold");
  const sequence = { ...macro("sequence"), release: [step(0x05, true, 250), step(0x05, false)] };
  assert.deepEqual(onboardMacro(sequence).release, [{ key: 0x05, modifiers: 0, delayMs: 0, holdMs: 250, gapMs: 0 }]);
  assert.throws(() => onboardMacro({ ...sequence, hold: [step(A, true), step(A, false)] }), /lgm.errHoldPart/);
  assert.throws(() => onboardMacro(macro("toggle")), /lgm.toggleNeedsBridge/);
});

test("Bridge gets the steps as they were recorded, marked as waits after each step", () => {
  const toggle = { ...macro("toggle"), steps: [step(CTRL, true), step(A, true, 5), step(A, false), step(CTRL, false)] };
  assert.deepEqual(hostMacro(toggle), { macro: { name: "Test", mode: "toggle", steps: toggle.steps, hold: [], release: [], delays: "after" } });
});

test("a button keeps its trigger key and others take the next free one", () => {
  const triggers = { "104": { owner: "Mouse:primary:5" }, "105": { owner: "Mouse:primary:6" } };
  assert.equal(triggerKeyFor(triggers, "Mouse:primary:6"), 105);
  assert.equal(triggerKeyFor(triggers, "Mouse:primary:7"), 106);
  const full = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(104 + i), { owner: `x${i}` }]));
  assert.equal(triggerKeyFor(full, "Mouse:primary:7"), null);
});

test("macros saved with the wait before each step keep their timing", () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  store.set("openmouse.logitech-macros", JSON.stringify([macro("hold", [step(A, true, 15), step(A, false, 30), step(0x05, true, 100), step(0x05, false, 40)])]));
  const [loaded] = loadMacros(storage);
  assert.deepEqual(loaded!.steps, [step(PAUSE, false, 15), step(A, true, 30), step(A, false, 100), step(0x05, true, 40), step(0x05, false, 0)]);
  assert.equal(loaded!.delays, "after");
  saveMacros([loaded!], storage);
  assert.deepEqual(loadMacros(storage), [loaded]);
});

test("the library round-trips and ignores damaged entries", () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  saveMacros([macro("hold")], storage);
  assert.deepEqual(loadMacros(storage), [{ ...macro("hold"), delays: "after" }]);
  store.set("openmouse.logitech-macros", JSON.stringify([{ id: 1 }, { ...macro("once"), delays: "after" }, "x"]));
  assert.deepEqual(loadMacros(storage), [{ ...macro("once"), delays: "after" }]);
  store.set("openmouse.logitech-macros", "{");
  assert.deepEqual(loadMacros(storage), []);
});
