import assert from "node:assert/strict";
import test from "node:test";
import type { SharedMacro } from "../bridge/bridge.ts";
import {
  chordsFromSteps, hostMacro, loadMacros, macroUsage, mergeMacros, moveDelay, onboardMacro, PAUSE, playsMacro, replaceMacro, saveMacros, syncMacros, triggerKeyFor, triggerOwners, withMacro, withoutMacro,
  type Macro, type MacroChange,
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

const named = (id: string, sync?: Macro["sync"], usage = A): Macro =>
  ({ ...macro("once", [step(usage, true, 10), step(usage, false, 20)]), id, name: id, delays: "after", ...(sync && { sync }) });
const entry = (id: number, uid?: string, key = "A"): SharedMacro =>
  ({ id, ...(uid && { uid }), name: uid ?? String(id), mode: "once", steps: [{ key, down: true, delay: 10 }, { key, down: false, delay: 20 }] });

test("the shared list wins, keeps its order and brings macros made in Desktop", () => {
  const local = [named("new"), named("b", "shared"), named("a", "shared"), named("gone", "shared")];
  const { macros, changes } = mergeMacros(local, [entry(1, "a"), entry(2), entry(3, "b", "B")]);
  assert.deepEqual(macros, [named("a", "shared"), named("2", "shared"), named("b", "shared", 0x05), named("new")]);
  assert.deepEqual(changes, [[named("b", "shared"), named("b", "shared", 0x05)]]);
});

test("a change that was not sent yet survives the shared list", () => {
  const local = [named("a", "edited", 0x06), named("b", "deleted"), named("c", "edited"), named("d", "deleted")];
  const { macros, changes } = mergeMacros(local, [entry(1, "a"), entry(2, "b")]);
  assert.deepEqual(macros, [named("a", "edited", 0x06), named("b", "deleted"), named("c", "edited")]);
  assert.deepEqual(changes, []);
});

test("a shared macro with a key the web app does not know is left out", () => {
  const { macros, changes } = mergeMacros([named("a", "shared")], [entry(1, "a", "Mouse Left"), entry(2, "b")]);
  assert.deepEqual(macros, [named("b", "shared")]);
  assert.deepEqual(changes, []);
});

test("macros missing from another list are kept and sent again", () => {
  const local = [named("a", "shared"), named("b", "shared"), named("c", "deleted"), named("d", "edited")];
  const { macros } = mergeMacros(local, [entry(1, "a")], false);
  assert.deepEqual(macros.map(({ id, sync }) => [id, sync]), [["a", "shared"], ["b", undefined], ["d", "edited"]]);
});

test("a macro that was made the same in both apps is listed once", () => {
  const local = [{ ...named("mine"), name: "2" }, { ...named("other", undefined, 0x05), name: "2" }, named("twin")];
  const { macros, changes } = mergeMacros(local, [entry(2)]);
  assert.deepEqual(macros.map(({ id }) => id), ["2", "other", "twin"]);
  assert.deepEqual(changes, [[local[0], named("2", "shared")]]);
});

test("a number from another list is not taken for the same macro", () => {
  const local = [named("1", "shared"), { ...named("2", "edited"), name: "Macro 2" }, named("3", "deleted"), named("4", "shared")];
  const others: SharedMacro[] = [entry(1), { ...entry(2, undefined, "C"), name: "Macro 2" }, { ...entry(3), name: "Jump" }];
  const { macros, changes } = mergeMacros(local, others, false);
  assert.deepEqual(macros.map(({ name, sync }) => [name, sync]), [["1", "shared"], ["Macro 2", "shared"], ["Jump", "shared"], ["Macro 2", undefined], ["4", undefined]]);
  assert.ok(macros.slice(3).every(({ id }) => id.length === 36));
  assert.deepEqual(changes, [[local[1], macros[3]], [local[3], macros[4]]]);
});

test("parts a macro type does not play are no change", () => {
  const local: Macro = { ...named("a", "shared"), release: [step(A, true), step(A, false)] };
  assert.deepEqual(mergeMacros([local], [entry(1, "a")]).changes, []);
});

test("saving and deleting mark only what Bridge may already hold", () => {
  assert.deepEqual(withMacro([], named("a")).map(({ sync }) => sync), [undefined]);
  assert.deepEqual(withMacro([named("a", "shared"), named("b")], named("a", "shared", 0x05)), [named("a", "edited", 0x05), named("b")]);
  assert.deepEqual(withoutMacro([named("a", "shared"), named("b")], "a"), [named("a", "deleted"), named("b")]);
  assert.deepEqual(withoutMacro([named("a"), named("b")], "a"), [named("b")]);
});

function fakeBridge(t: test.TestContext, macros: Macro[], shared: SharedMacro[]) {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  saveMacros(macros, storage);
  store.set("openmouse.logitech-macros-list", "one");
  const state = { shared, list: "one", log: [] as string[], during: (_request: string): void => undefined, status: (_request: string): number => 200 };
  let open = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    const uid = url.split("/v1/macros/")[1];
    const request = `${init?.method ?? "GET"}${uid ? ` ${uid}` : ""}`;
    assert.equal(++open, 1, "one request at a time");
    state.log.push(request);
    const answer = structuredClone({ list: state.list, macros: state.shared });
    await new Promise((resolve) => setImmediate(resolve));
    state.during(request);
    open -= 1;
    const status = state.status(request);
    if (status !== 200) return new Response(null, { status });
    if (!uid) return Response.json(answer);
    const at = state.shared.findIndex((item) => (item.uid ?? String(item.id)) === uid);
    if (init?.method === "DELETE") state.shared = state.shared.filter((_, index) => index !== at);
    else {
      const next = { ...state.shared[at] ?? { id: state.shared.length + 1, uid }, ...JSON.parse(String(init?.body)) };
      state.shared = at < 0 ? [...state.shared, next] : state.shared.map((item, index) => (index === at ? next : item));
    }
    return Response.json({ ok: true });
  });
  const changes: MacroChange[] = [];
  return {
    state, storage, changes,
    sync: () => syncMacros((found) => changes.push(...found), storage),
    local: () => loadMacros(storage).map(({ id, sync }) => [id, sync]),
    change: (edit: (list: Macro[]) => Macro[]) => saveMacros(edit(loadMacros(storage)), storage),
  };
}

test("a sync sends new, edited and deleted macros, and the next one sends nothing", async (t) => {
  const right = named("right", undefined, 0xe4);
  const h = fakeBridge(t, [named("new"), named("a", "edited", 0x05), named("b", "deleted"), right], [entry(1, "a"), entry(2, "b")]);
  await h.sync();
  assert.deepEqual(h.state.log, ["GET", "PUT a", "DELETE b", "PUT new"]);
  assert.deepEqual(h.state.shared.map((item) => [item.uid, item.steps[0]?.key]), [["a", "B"], ["new", "A"]]);
  assert.deepEqual(h.local(), [["a", "shared"], ["new", "shared"], ["right", undefined]]);
  h.state.log = [];
  await h.sync();
  assert.deepEqual(h.state.log, ["GET"]);
  assert.deepEqual(h.changes, []);
});

test("an edit or a delete during a sync is kept and sent by the next one", async (t) => {
  for (const moment of ["GET", "PUT a"]) {
    const h = fakeBridge(t, [named("a", "edited"), named("b", "shared")], [entry(1, "a", "C"), entry(2, "b", "C")]);
    h.state.during = (request) => {
      if (request !== moment) return;
      h.state.during = () => undefined;
      h.change((list) => withoutMacro(withMacro(list, named("a", undefined, 0x05)), "b"));
    };
    await h.sync();
    await h.sync();
    assert.deepEqual(h.state.shared.map((item) => [item.uid, item.steps[0]?.key]), [["a", "B"]], moment);
    assert.deepEqual(h.local(), [["a", "shared"]], moment);
    t.mock.restoreAll();
  }
});

test("a new macro deleted while it is being sent does not come back", async (t) => {
  const h = fakeBridge(t, [named("a")], []);
  h.state.during = (request) => {
    if (request === "PUT a") h.change((list) => withoutMacro(list, "a"));
  };
  await h.sync();
  assert.deepEqual(h.local(), [["a", "deleted"]]);
  await h.sync();
  assert.deepEqual([h.local(), h.state.shared], [[], []]);
});

test("syncs run one after another, and those waiting share one run", async (t) => {
  const h = fakeBridge(t, [], []);
  const first = h.sync();
  await new Promise((resolve) => setImmediate(resolve));
  await Promise.all([first, h.sync(), h.sync(), h.sync()]);
  assert.deepEqual(h.state.log, ["GET", "GET"]);
});

test("an emptied shared file gets the macros back instead of taking them away", async (t) => {
  const h = fakeBridge(t, [named("a", "shared"), named("b", "shared")], []);
  h.state.list = "two";
  await h.sync();
  assert.deepEqual(h.state.shared.map((item) => item.uid), ["a", "b"]);
  assert.deepEqual(h.local(), [["a", "shared"], ["b", "shared"]]);
  h.state.shared = h.state.shared.slice(1);
  await h.sync();
  assert.deepEqual(h.local(), [["b", "shared"]]);
});

test("a failed sync loses nothing, and an older Bridge is no error", async (t) => {
  const local = [named("a", "edited"), named("b", "deleted"), named("c", "shared"), named("d")];
  const h = fakeBridge(t, local, [entry(1, "a", "C"), entry(2, "b"), entry(3, "c")]);
  h.state.status = () => 404;
  await h.sync();
  assert.deepEqual(loadMacros(h.storage), local);
  h.state.status = () => 500;
  await assert.rejects(h.sync(), { status: 500 });
  assert.deepEqual(loadMacros(h.storage), local);
  h.state.status = (request) => (request === "PUT a" ? 400 : 200);
  await assert.rejects(h.sync(), { status: 400 });
  assert.deepEqual(h.local(), [["a", "edited"], ["c", "shared"], ["d", "shared"]], "one refused macro does not hold up the others");
});
