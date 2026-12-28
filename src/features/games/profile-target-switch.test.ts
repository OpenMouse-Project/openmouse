import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as snapshots from "../../device/game-profile-snapshot.ts";
import * as oldNames from "../../device/old-device-names.ts";
import * as noir from "../../device/noir.ts";
import * as local from "./local-applications.ts";

const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
function harness(initialProfiles?: any[], gameMetadata: object = {}, names = ["A", "B"], brand = "Fake") {
  let owner: object = {};
  let selected = 0;
  let draft: snapshots.GameProfileSnapshot | null = null;
  let profiles: any[] = initialProfiles ?? [800, 1600].map((dpi, i) => ({ application: { name: "Test", localId: "local:test", executable: "test.exe", path: "C:/test.exe" }, device: { id: `Fake:${i ? "B" : "A"}`, name: i ? "B" : "A" }, enabled: i === 1, settings: { dpi, snapshot: { dpi }, pollingRateHz: null } }));
  const slots: any[] = [];
  let cursor = 0;
  let effects: (() => void)[] = [];
  let tree: any;
  const timers = new Map<number, () => void>();
  let timerId = 0;
  const requests: { profiles: any[]; resolve: () => void; reject: () => void }[] = [];
  let delayed = false;
  let ignoreWrites = false;
  const toasts: unknown[][] = [];
  let apps: any[] = [{ id: "local:test", name: "Test", executable: "test.exe", path: "C:/test.exe", kind: "game", ...gameMetadata }];
  const order: string[] = [];
  const react = {
    useRef(initial: unknown) { return slots[cursor++] ??= { current: initial }; },
    useState(initial: unknown) { const i = cursor++; const state = slots[i] ??= { value: initial }; return [state.value, (value: any) => { state.value = typeof value === "function" ? value(state.value) : value; }]; },
    useEffect(effect: () => any, deps: unknown[] = []) {
      const i = cursor++; const prior = slots[i];
      if (prior && deps.length === prior.deps.length && deps.every((value, j) => Object.is(value, prior.deps[j]))) return;
      effects.push(() => { prior?.cleanup?.(); slots[i] = { deps, cleanup: effect() }; });
    },
  };
  const control = {
    getGameProfileOwner: () => owner,
    beginGameProfileDraft(value: any) { draft = plain(value); return true; },
    endGameProfileDraft(target = owner) { if (target === owner) draft = null; },
    resetGameProfileDraft(value: any) { draft = plain(value); },
    gameProfileDraftSnapshot: () => draft,
    selectAuthorizedDevice(index: number) { selected = index; owner = {}; draft = null; },
    pushToast: (...args: unknown[]) => toasts.push(args),
    hasGameProfileApplyToRestore: () => false,
    restoreGameProfileApply: async () => {},
  };
  const exports: any = {};
  const code = ts.transpileModule(readFileSync(new URL("./GameProfilePanel.tsx", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, AbortController, setTimeout: (callback: () => void) => { timers.set(++timerId, callback); return timerId; }, clearTimeout: (id: number) => timers.delete(id), require: (name: string) => {
    if (name === "react") return react;
    if (name === "react/jsx-runtime") return { jsx: (type: unknown, props: unknown) => ({ type, props }), jsxs: (type: unknown, props: unknown) => ({ type, props }) };
    if (name.endsWith("controller")) return control;
    if (name.endsWith("game-profile-snapshot")) return snapshots;
    if (name.endsWith("old-device-names")) return oldNames;
    if (name.endsWith("/bridge")) return { bridgeLocalApplications: async () => plain(apps), saveBridgeLocalApplications: async (next: any[]) => { order.push("apps"); apps = plain(next); }, bridgeProfiles: async () => plain(profiles), saveBridgeProfiles: async (next: any[]) => { order.push("profiles"); if (delayed) await new Promise<void>((resolve, reject) => requests.push({ profiles: plain(next), resolve: () => { profiles = plain(next); resolve(); }, reject: () => reject(new Error("offline")) })); else { if (!ignoreWrites) profiles = plain(next); requests.push({ profiles: plain(next), resolve() {}, reject() {} }); } } };
    if (name.endsWith("bridge-hid")) return { subscribeBridgeHidActive: () => () => {} };
    if (name.endsWith("local-applications")) return local;
    if (name.endsWith("useBridgeProfileApplier")) return { profileTarget: (profile: any) => profile.settings.snapshot };
    if (name.endsWith("workspace-tabs")) return { availableWorkspaceTabs: () => [] };
    if (name.endsWith("/noir.ts")) return noir;
    if (name.endsWith("availability")) return { cardAvailability: () => ({}) };
    if (name.endsWith("i18n/index")) return { t: (_: unknown, key: string) => key, tp: (_: unknown, key: string) => key, displayText: (_: unknown, text: string) => text };
    return {};
  } });
  function render() {
    cursor = 0; effects = [];
    tree = exports.GameProfilePanel({ snapshot: { devices: names.map((name: string, index: number) => ({ selected: selected === index, index, name, detail: brand })), preferences: { locale: "en" }, deviceStatus: { name: names[selected] }, settingInProgress: false, gameProfileDraft: draft !== null, pending: { keys: [] } }, game: { id: "local:test", source: "local", name: "Test", executables: ["test.exe"], ...gameMetadata }, onBack() {} });
    effects.forEach((effect) => effect());
  }
  function nodes(node: any): any[] { if (!node || typeof node !== "object") return []; if (Array.isArray(node)) return node.flatMap((entry) => nodes(entry)); return [node, ...nodes(node.props?.children)]; }
  return { rename(index: number, name: string) { names[index] = name; render(); render(); }, render, hasText(text: string) { return nodes(tree).some((node) => node.props?.children === text); }, async ready() { render(); await settle(); render(); render(); }, select(index: number) { nodes(tree).filter((node) => node.type === "button" && node.props.className?.includes("game-profile-select"))[index].props.onClick(); }, toggle() { nodes(tree).find((node) => node.props?.role === "switch").props.onClick(); }, focusSwitch: () => nodes(tree).filter((node) => node.props?.role === "switch")[1], apps: () => plain(apps), order, clear() { nodes(tree).find((node) => node.props?.className?.includes("game-profile-clear")).props.onClick(); }, retry() { nodes(tree).find((node) => node.props?.className?.includes("game-profile-retry")).props.onClick(); }, enabled: () => nodes(tree).find((node) => node.props?.role === "switch").props["aria-checked"], edit(dpi: number) { draft = { dpi }; render(); }, tick() { const pending = [...timers.values()]; timers.clear(); pending.forEach((callback) => callback()); }, requests, profiles: () => plain(profiles), draft: () => plain(draft), ignoreWrites(value: boolean) { ignoreWrites = value; }, delay() { delayed = true; }, toasts, changeOwnerBeforeRender() { owner = {}; draft = null; }, newSession() { owner = {}; draft = null; render(); render(); }, remount() { slots.length = 0; draft = null; render(); }, unmount() { slots.forEach((slot) => slot?.cleanup?.()); } };
}

test("switch mid-debounce flushes only A and old completion cannot change B or a later A session", async () => {
  const h = harness(); await h.ready(); h.delay();
  h.edit(900); h.select(1); h.render(); h.render(); await settle();
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].profiles.find((entry) => entry.device.name === "A").settings.dpi, 900);
  assert.deepEqual(h.draft(), { dpi: 1600 });
  h.requests[0].resolve(); await settle(); h.render();
  h.select(0); h.render(); h.render();
  assert.deepEqual(h.draft(), { dpi: 900 });
  h.newSession(); assert.deepEqual(h.draft(), { dpi: 900 });
});

test("autosave, toggle and clear are serialized and stale debounce cannot undo clear", async () => {
  const h = harness(); await h.ready(); h.delay();
  h.edit(900); h.tick(); await settle();
  h.edit(1000); h.toggle(); h.render(); h.clear(); h.render(); h.tick(); await settle();
  assert.equal(h.requests.length, 1);
  h.requests[0].resolve(); await settle();
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[1].profiles.find((entry) => entry.device.name === "A").settings.dpi, 1000);
  assert.equal(h.requests[1].profiles.find((entry) => entry.device.name === "A").enabled, true);
  h.requests[1].resolve(); await settle();
  assert.equal(h.requests.length, 3);
  assert.equal(h.requests[2].profiles.some((entry) => entry.device.name === "A"), false);
  assert.equal(h.requests[2].profiles.find((entry) => entry.device.name === "B").settings.dpi, 1600);
  h.requests[2].resolve(); await settle(); h.render(); h.tick(); await settle();
  assert.equal(h.requests.length, 3); assert.deepEqual(h.draft(), {}); assert.equal(h.enabled(), false);
});

test("failed autosave keeps draft and offers an explicit successful retry", async () => {
  const h = harness(); await h.ready(); h.delay();
  h.edit(900); h.tick(); await settle(); h.requests[0].reject(); await settle(); h.render();
  assert.deepEqual(h.draft(), { dpi: 900 }); assert.equal(h.profiles()[0].settings.dpi, 800);
  assert.equal(h.toasts.some((entry) => entry[0] === "error"), true);
  h.retry(); await settle(); assert.equal(h.requests.length, 2);
  h.requests[1].resolve(); await settle(); h.render(); h.tick(); await settle();
  assert.equal(h.profiles().find((entry: any) => entry.device.name === "A").settings.dpi, 900);
  assert.equal(h.requests.length, 2);
});

test("unmount flushes a pending edit once", async () => {
  const h = harness(); await h.ready(); h.edit(900); h.unmount(); await settle(); h.tick(); await settle();
  assert.equal(h.requests.length, 1);
  assert.equal(h.profiles().find((entry: any) => entry.device.name === "A").settings.dpi, 900);
});

test("same-model session ownership is checked before a delayed dispatch, even before render", async () => {
  const h = harness(); await h.ready(); h.edit(900); h.changeOwnerBeforeRender(); h.tick(); await settle();
  assert.equal(h.requests.length, 0);
  h.render(); h.render(); assert.deepEqual(h.draft(), { dpi: 800 });
});

test("old A completion cannot acknowledge B edits and B saves read the completed A write", async () => {
  const h = harness(); await h.ready(); h.delay(); h.edit(900); h.tick(); await settle();
  h.select(1); h.render(); h.render(); h.edit(1700); h.tick(); await settle();
  assert.equal(h.requests.length, 1);
  h.requests[0].resolve(); await settle(); h.render();
  assert.deepEqual(h.draft(), { dpi: 1700 }); assert.equal(h.requests.length, 2);
  assert.equal(h.requests[1].profiles.find((entry) => entry.device.name === "A").settings.dpi, 900);
  assert.equal(h.requests[1].profiles.find((entry) => entry.device.name === "B").settings.dpi, 1700);
  h.requests[1].resolve(); await settle(); h.render(); h.tick(); await settle(); assert.equal(h.requests.length, 2);
});

test("a disconnected stored target cannot donate its settings to the selected mouse", async () => {
  const h = harness([{ application: { localId: "local:test" }, device: { id: "Fake:Absent", name: "Absent" }, enabled: true, settings: { dpi: 6400, snapshot: { dpi: 6400 } } }]);
  await h.ready(); assert.deepEqual(h.draft(), {}); assert.equal(h.enabled(), false); h.tick(); await settle(); assert.equal(h.requests.length, 0);
});

test("reopening a panel waits for its previous queued write before loading saved values", async () => {
  const h = harness(); await h.ready(); h.delay(); h.edit(900); h.tick(); await settle();
  h.unmount(); h.remount(); await settle(); h.render(); h.render(); assert.equal(h.draft(), null);
  h.requests[0].resolve(); await settle(); h.render(); h.render(); assert.deepEqual(h.draft(), { dpi: 900 });
});

test("a fulfilled but unacknowledged profile save is not committed and stays retryable", async () => {
  const h = harness(); await h.ready(); h.ignoreWrites(true); h.edit(900); h.tick(); await settle(); h.render();
  assert.equal(h.toasts.some((entry) => entry[0] === "error"), true); assert.deepEqual(h.draft(), { dpi: 900 });
  h.ignoreWrites(false); h.retry(); await settle(); h.render(); assert.equal(h.requests.length, 2);
  assert.equal(h.profiles().find((entry: any) => entry.device.name === "A").settings.dpi, 900);
});

test("legacy focused panels explain unsupported focus without relabeling running apps", async () => {
  const focused = harness(undefined, { kind: "app" }); await focused.ready(); assert.equal(focused.hasText("localApps.focusedLimit"), true);
  const running = harness(undefined, { kind: "app", activation: "running" }); await running.ready(); assert.equal(running.hasText("localApps.focusedLimit"), false); assert.equal(running.hasText("localApps.gameHint"), true);
});

test("bundle panels display the selected bundle while profile metadata keeps the actual executable", async () => {
  const h = harness(undefined, { path: "/Applications/Editor.app/Contents/MacOS/Editor", bundlePath: "/Applications/Editor.app" });
  await h.ready(); assert.equal(h.hasText("/Applications/Editor.app"), true);
});

test("select B loads B1600 and enabled state without persisting A800 into B", async () => {
  const h = harness(); await h.ready();
  assert.deepEqual(h.draft(), { dpi: 800 }); assert.equal(h.enabled(), false);
  h.select(1); h.render(); h.render(); await settle();
  assert.deepEqual(h.draft(), { dpi: 1600 }); assert.equal(h.enabled(), true);
  assert.equal(h.requests.length, 0); assert.equal(h.profiles()[1].settings.dpi, 1600);
});

test("local focus toggle saves a pending edit first and locks until its own save lands", async () => {
  const h = harness(); await h.ready(); h.toggle(); await settle(); h.render();
  h.edit(900); h.focusSwitch().props.onClick(); h.render();
  assert.equal(h.focusSwitch().props.disabled, true);
  await settle(); h.render();
  assert.deepEqual(h.order.slice(-2), ["profiles", "apps"]);
  assert.equal(h.profiles().find((entry: any) => entry.device.name === "A").settings.dpi, 900);
  assert.equal(h.apps()[0].activation, "focused");
  assert.equal(h.focusSwitch().props.disabled, false);
  assert.equal(h.focusSwitch().props["aria-checked"], true);
});

const sharkProfile = (model: string, dpi: number) => ({ application: { name: "Test", localId: "local:test", executable: "test.exe", path: "C:/test.exe" }, device: { id: `Attack Shark:Attack Shark ${model}`, name: `Attack Shark ${model}` }, enabled: true, settings: { dpi, snapshot: { dpi }, pollingRateHz: null } });

test("a profile saved under a mouse's old name opens under the new name", async () => {
  const h = harness([sharkProfile("R1", 800)], {}, ["Attack Shark X3"], "Attack Shark");
  await h.ready();
  assert.deepEqual(h.draft(), { dpi: 800 }); assert.equal(h.enabled(), true);
  h.edit(1600); h.tick(); await settle();
  assert.deepEqual(h.profiles().map((entry: any) => [entry.device.id, entry.settings.dpi]), [["Attack Shark:Attack Shark X3", 1600], ["Attack Shark:Attack Shark R1", 800]]);
});

test("clearing turns the profile under a mouse's old name off without deleting it", async () => {
  const h = harness([sharkProfile("R1", 800)], {}, ["Attack Shark X6"], "Attack Shark");
  await h.ready(); h.clear(); await settle();
  assert.deepEqual(h.profiles().map((entry: any) => [entry.device.name, entry.settings.dpi, entry.enabled]), [["Attack Shark R1", 800, false], ["Attack Shark X6", null, false]]);
  h.remount(); await h.ready();
  assert.deepEqual(h.draft(), {}); assert.equal(h.enabled(), false);
});

const UNIDENTIFIED = "mouse (2.4 GHz receiver)";
const stored = (h: any) => h.profiles().map((entry: any) => [entry.device.name, entry.settings.dpi, entry.enabled]);

test("saving a mouse's own profile puts it ahead of the one under its old name", async () => {
  const h = harness([sharkProfile("R1", 800)], {}, ["Attack Shark X3"], "Attack Shark");
  await h.ready();
  assert.deepEqual(h.draft(), { dpi: 800 });
  h.edit(1700); h.tick(); await settle();
  assert.deepEqual(stored(h), [["Attack Shark X3", 1700, true], ["Attack Shark R1", 800, true]]);
});

test("the profile a mouse uses on its cable survives an edit on the receiver", async () => {
  const wired = { ...sharkProfile("R1", 800), device: { id: "Attack Shark:Attack Shark mouse (wired)", name: "Attack Shark mouse (wired)" } };
  const h = harness([wired], {}, ["Attack Shark X11"], "Attack Shark");
  await h.ready(); h.edit(1600); h.tick(); await settle();
  assert.deepEqual(stored(h), [["Attack Shark mouse (wired)", 800, true], ["Attack Shark X11", 1600, false]]);
});

test("an old profile that is off does not move the mouse's own one ahead of other mice", async () => {
  const other = { ...sharkProfile("R1", 400), device: { id: "Logitech:G502", name: "G502" } };
  const h = harness([{ ...sharkProfile("R1", 800), enabled: false }, other], {}, ["Attack Shark X3"], "Attack Shark");
  await h.ready(); h.edit(1600); h.toggle(); await settle();
  assert.deepEqual(stored(h).map(([name]: any) => name), ["Attack Shark R1", "G502", "Attack Shark X3"]);
});

test("changing a profile that is off leaves the one under the old name on", async () => {
  const h = harness([sharkProfile("R1", 800), { ...sharkProfile("X3", 1600), enabled: false }], {}, ["Attack Shark X3"], "Attack Shark");
  await h.ready(); h.edit(1700); h.tick(); await settle();
  assert.deepEqual(stored(h), [["Attack Shark X3", 1700, false], ["Attack Shark R1", 800, true]]);
  h.render(); h.toggle(); await settle(); h.render(); h.toggle(); await settle();
  assert.deepEqual(stored(h).map(([, , on]: any) => on), [false, false]);
});

test("clearing a profile that is off also turns off the one under the old name", async () => {
  const h = harness([sharkProfile("R1", 800), { ...sharkProfile("X3", 1600), enabled: false }], {}, ["Attack Shark X3"], "Attack Shark");
  await h.ready(); h.clear(); await settle();
  assert.deepEqual(stored(h).map(([name, , on]: any) => [name, on]), [["Attack Shark R1", false], ["Attack Shark X3", false]]);
});

test("an edit made before the mouse was identified wins over an older profile", async () => {
  const neutral = { ...sharkProfile("R1", 900), device: { id: `Attack Shark:Attack Shark ${UNIDENTIFIED}`, name: `Attack Shark ${UNIDENTIFIED}` } };
  const h = harness([sharkProfile("R1", 800), neutral], {}, ["Attack Shark X3"], "Attack Shark");
  await h.ready();
  assert.deepEqual(h.draft(), { dpi: 900 });
});

test("a real R1 keeps its profile when an X3 is used too", async (context) => {
  const values = new Map<string, string>();
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) } });
  context.after(() => { if (before) Object.defineProperty(globalThis, "localStorage", before); else Reflect.deleteProperty(globalThis, "localStorage"); });
  oldNames.noteIdentifiedMouse("Attack Shark R1");
  const h = harness([sharkProfile("R1", 800)], {}, ["Attack Shark X3"], "Attack Shark");
  await h.ready();
  assert.deepEqual(h.draft(), {});
  h.edit(1600); h.tick(); await settle();
  assert.deepEqual(h.profiles().map((entry: any) => [entry.device.name, entry.settings.dpi]), [["Attack Shark R1", 800], ["Attack Shark X3", 1600]]);
});

test("a mouse that is not identified yet leaves the saved profiles alone and shows its own once it is", async () => {
  const h = harness([sharkProfile("X3", 1600)], {}, [`Attack Shark ${UNIDENTIFIED}`], "Attack Shark");
  await h.ready();
  assert.deepEqual(h.draft(), {});
  h.rename(0, "Attack Shark X3");
  assert.deepEqual(h.draft(), { dpi: 1600 }); assert.equal(h.enabled(), true);
  h.tick(); await settle();
  assert.deepEqual(h.profiles().map((entry: any) => [entry.device.name, entry.settings.dpi]), [["Attack Shark X3", 1600]]);
});

test("an edit made just before the mouse is identified is kept", async () => {
  const h = harness([], {}, [`Attack Shark ${UNIDENTIFIED}`], "Attack Shark");
  await h.ready(); h.edit(900);
  h.rename(0, "Attack Shark X6"); await settle();
  assert.deepEqual(h.draft(), { dpi: 900 });
  h.edit(950); h.tick(); await settle();
  assert.deepEqual(stored(h), [[`Attack Shark ${UNIDENTIFIED}`, 900, false], ["Attack Shark X6", 950, false]]);
});

test("an edit that could not be saved while the mouse was identified offers a retry", async () => {
  const h = harness([], {}, [`Attack Shark ${UNIDENTIFIED}`], "Attack Shark");
  await h.ready(); h.delay(); h.edit(900);
  h.rename(0, "Attack Shark X6"); await settle();
  h.requests.at(-1)!.reject(); await settle(); h.render();
  h.retry(); await settle(); h.requests.at(-1)!.resolve(); await settle();
  assert.deepEqual(stored(h), [["Attack Shark X6", 900, false]]);
});

test("a profile turned off under an old name also opens as off for the next mouse", async () => {
  const h = harness([sharkProfile("R1", 800), sharkProfile("X3", 1600)], {}, ["Attack Shark X3", "Attack Shark X6"], "Attack Shark");
  await h.ready(); h.clear(); await settle();
  h.select(1); h.render(); h.render();
  assert.equal(h.enabled(), false);
  h.edit(1700); h.tick(); await settle();
  assert.deepEqual(stored(h).find(([name]: any) => name === "Attack Shark X6"), ["Attack Shark X6", 1700, false]);
});

test("saving another mouse does not undo a turn-on that is waiting for a retry", async () => {
  const name = `Attack Shark ${UNIDENTIFIED}`;
  const neutral = { ...sharkProfile("R1", 900), device: { id: `Attack Shark:${name}`, name }, enabled: false };
  const h = harness([neutral], {}, [name, "Attack Shark X6"], "Attack Shark");
  await h.ready(); h.delay(); h.toggle(); await settle();
  h.requests.at(-1)!.reject(); await settle(); h.render();
  h.select(1); h.render(); h.render(); h.edit(1700); h.tick(); await settle();
  h.requests.at(-1)!.resolve(); await settle(); h.render();
  h.select(0); h.render(); h.render();
  assert.equal(h.enabled(), true);
  h.retry(); await settle(); h.requests.at(-1)!.resolve(); await settle();
  assert.deepEqual(stored(h).find(([saved]: any) => saved === name), [name, 900, true]);
});

test("retrying a failed clear still turns off the profile under the old name", async () => {
  const h = harness([sharkProfile("R1", 800), { ...sharkProfile("X3", 1600), enabled: false }], {}, ["Attack Shark X3"], "Attack Shark");
  await h.ready(); h.delay(); h.clear(); await settle();
  h.requests.at(-1)!.reject(); await settle(); h.render();
  h.retry(); await settle(); h.requests.at(-1)!.resolve(); await settle();
  assert.deepEqual(stored(h).map(([name, , on]: any) => [name, on]), [["Attack Shark R1", false], ["Attack Shark X3", false]]);
});
