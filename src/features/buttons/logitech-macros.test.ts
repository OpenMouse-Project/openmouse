import assert from "node:assert/strict";
import test from "node:test";
import {
  chordsFromSteps, hostMacro, loadMacros, macroUsage, moveDelay, onboardMacro, PAUSE, playsMacro, replaceMacro, saveMacros, triggerKeyFor, triggerOwners, type Macro,
} from "./logitech-macros.ts";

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
  assert.deepEqual(hostMacro(toggle), { macro: { id: "m", name: "Test", mode: "toggle", steps: toggle.steps, hold: [], release: [], delays: "after" } });
});

test("hidden keys are given out from the top, away from the ones Desktop takes", () => {
  const button = (n: number, sector = 1) => triggerOwners("Mouse", sector, "primary", n);
  const owner = button(3)[0]!;
  assert.equal(triggerKeyFor({}, button(3), [], 12), 115);
  assert.equal(triggerKeyFor({}, button(3), [], 8), 111, "a Mac has no F21 to F24");
  assert.equal(triggerKeyFor({ "114": { owner } }, button(3), [], 12), 114, "a button keeps its key");
  assert.equal(triggerKeyFor({ "114": { owner } }, button(3, 2), [], 12), 115, "but not for another profile");
  assert.equal(triggerKeyFor({ "114": { owner } }, button(3), [114], 12), 115, "nor when another button sends that key");
  assert.equal(triggerKeyFor({ "104": { owner } }, button(3), [], 12), 115, "nor when it lies in Desktop's range");
  assert.equal(triggerKeyFor({ "114": { owner: "Mouse:primary:3" } }, button(3), [], 12), 114, "saved before profiles were told apart");
  assert.equal(triggerKeyFor({ "115": { owner } }, button(4), [], 12), 113, "F23 comes last, keyboards send it for Copilot");
  assert.equal(triggerKeyFor({ "115": { owner } }, button(4), [114, 113], 12), 112);
  const full = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(104 + i), { owner: `x${i}` }]));
  assert.equal(triggerKeyFor(full, button(3), [], 12), null);
  assert.equal(triggerKeyFor({ ...full, "104": { owner } }, button(3), [], 12), 104);
});

test("an edited macro replaces every copy Bridge holds of it, and only those", () => {
  const old = { ...macro("toggle"), delays: "after" as const };
  const edited = { ...old, name: "Renamed", steps: [step(0x05, true, 40), step(0x05, false)] };
  const copy = hostMacro(old).macro;
  const { id: _id, delays: _delays, ...released } = { ...copy, steps: [step(A, true), step(A, false), step(0x05, true, 20), step(0x05, false)] };
  const twin = { ...copy, id: "other" };
  const stored = {
    hostButtons: { 8: { macro: copy }, 16: { key: A, modifiers: 0 } },
    triggerMacros: { "115": { ...copy, owner: "a" }, "114": { ...twin, owner: "b" }, "113": { ...released, owner: "c" } },
  };
  replaceMacro(stored, old, edited);
  assert.deepEqual(stored.hostButtons, { 8: hostMacro(edited), 16: { key: A, modifiers: 0 } });
  assert.deepEqual(stored.triggerMacros["115"], { ...hostMacro(edited).macro, owner: "a" });
  assert.deepEqual(stored.triggerMacros["114"], { ...twin, owner: "b" });
  assert.deepEqual(stored.triggerMacros["113"], { ...released, owner: "c" }, "same name, other steps");
  const before = { ...old, steps: [step(A, true), step(A, false, 20), step(0x05, true), step(0x05, false)] };
  replaceMacro(stored, before, edited);
  assert.deepEqual(stored.triggerMacros["113"], { ...hostMacro(edited).macro, owner: "c" }, "saved by a released version, without an id");
  replaceMacro(stored, edited, { ...edited, mode: "hold" });
  assert.equal(stored.triggerMacros["115"].mode, "toggle", "a hidden key is only tapped, so it cannot hold");
});

test("a button shows a macro as its own only while it plays the same steps", () => {
  const saved = { ...macro("hold"), delays: "after" as const };
  const { macro: body } = hostMacro(saved);
  assert.equal(playsMacro(body, saved), true);
  assert.equal(playsMacro({ ...body, steps: body.steps.map(({ usage, down, delay }) => ({ delay, down, usage })) }, saved), true);
  assert.equal(playsMacro(body, { ...saved, steps: [step(A, true, 90), step(A, false)] }), false);
  assert.equal(playsMacro(body, { ...saved, id: "other" }), false);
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
