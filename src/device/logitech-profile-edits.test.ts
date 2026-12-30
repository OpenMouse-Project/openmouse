import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as bridge from "../features/bridge/bridge.ts";
import * as macros from "../features/buttons/logitech-macros.ts";
import * as pending from "./pending-changes.ts";

const source = readFileSync(new URL("./controller.ts", import.meta.url), "utf8").replaceAll("import.meta.env", "({ DEV: false })") + `
export function testOpen(client, profiles) {
  active = client; activeDevice = client.device; latestDeviceStatus = { name: "Mouse" };
  onboardProfiles = profiles; editedProfile = profiles[0].sector; lastDeviceMode = "Onboard";
}
`;
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

const F13 = 104;
const F24 = 115;
const toggle = (id: string): macros.Macro =>
  ({ id, name: id, mode: "toggle", steps: [{ usage: 4, down: true, delay: 0 }, { usage: 4, down: false, delay: 0 }], hold: [], release: [], delays: "after" });

function harness(t: test.TestContext, triggerMacros: Record<string, macros.TriggerMacro> = {}) {
  pending.clearPendingChanges();
  const log: string[] = [];
  const state = { online: true, refuse: false, stored: { application: {}, device: { id: "Logitech:Mouse", name: "Mouse" }, enabled: true, settings: { dpi: 800, pollingRateHz: null, snapshot: { hostButtons: {}, triggerMacros } } } as any };
  t.mock.method(globalThis, "fetch", async (_url: string, init?: RequestInit) => {
    if (!state.online) throw new TypeError("offline");
    if (init?.method === "PUT") {
      state.stored = JSON.parse(String(init.body));
      log.push("bridge");
    }
    return Response.json(state.stored);
  });
  const button = (n: number, raw = [0x80, 0x01, 0x00, 0x04]) => ({ button: n, action: "Custom", raw });
  const profile = (sector: number) => ({ sector, name: `P${sector}`, enabled: true, isCurrent: sector === 1, dpiStages: [], buttonAssignments: [button(3), button(4)], gShiftAssignments: [] as ReturnType<typeof button>[] });
  const profiles = [profile(1), profile(2)];
  class LogitechHidppClient {
    device = {};
    writes: any[] = [];
    async writeActiveProfile(values: any): Promise<void> {
      if (state.refuse) throw new Error("refused");
      this.writes.push(values);
      log.push("mouse");
    }
    async readOnboardProfiles() { return profiles; }
    async readStatus(): Promise<never> { throw new Error("no status"); }
    async setCurrentProfile(): Promise<void> { log.push("switch"); }
    async resetAllOnboardProfiles(): Promise<void> { log.push("reset"); }
  }
  const mods = { LogitechHidppClient, supportsFactoryReset: () => true };
  const exports: any = {};
  const mocks = new Map();
  const localStorage = { getItem: () => null };
  const window = { localStorage, setTimeout: () => 1, clearTimeout() {}, confirm: () => log.push("asked") > 0 };
  vm.runInNewContext(code, { exports, structuredClone, __BUILD_CHANNEL__: "stable", __BUILD_ID__: "test", __APP_VERSION__: "test", localStorage, window, setTimeout, clearTimeout, console, require: (name: string) => {
    if (name.endsWith("pending-changes")) return pending;
    if (name.endsWith("logitech-macros")) return macros;
    if (name.endsWith("bridge/bridge")) return bridge;
    if (name.endsWith("bridge-hid")) return { isBridgeHidActive: () => state.online };
    if (name.endsWith("driver-classes")) return { driverModules: () => mods, ensureDriverModules: async () => mods };
    if (name.endsWith("interface-preferences")) return { loadInterfacePreferences: () => ({ locale: "en", reducedMotion: true }) };
    if (name.endsWith("i18n/index")) return { t: (_locale: string, key: string) => key, tp: (_locale: string, key: string) => key, displayText: String, displayTemplate: String };
    if (!mocks.has(name)) mocks.set(name, new Proxy({}, { get: (target: any, key) => target[key] ??= function () {} }));
    return mocks.get(name);
  } });
  const client = new LogitechHidppClient();
  exports.testOpen(client, profiles);
  const body = (id: string, owner: string) => ({ ...macros.hostMacro(toggle(id)).macro, owner });
  return {
    control: exports, client, profiles, state, log, button, body,
    staged: () => pending.pendingChanges().map((change) => change.key),
    triggers: () => state.stored.settings.snapshot.triggerMacros,
    sentKeys: () => Array.from(client.writes.at(-1).buttonMacros, (item: any) => item.steps[0].key),
  };
}

test("opening another profile drops every staged edit, opening the same one drops none", async (t) => {
  const h = harness(t);
  await h.control.applyLogitechButtonAssignment("primary", 3, "Back");
  h.control.openOnboardProfile(1);
  assert.deepEqual(h.staged(), ["logitech-profile-button-primary-3"]);
  assert.deepEqual(h.log, []);
  h.control.openOnboardProfile(2);
  assert.deepEqual(h.staged(), []);
  assert.deepEqual(h.log, ["asked"]);
});

test("switching the mouse to another profile asks once, before it switches", async (t) => {
  const h = harness(t);
  await h.control.applyLogitechButtonAssignment("primary", 3, "Back");
  await h.control.selectOnboardProfile(2);
  assert.deepEqual(h.log, ["asked", "switch"]);
  assert.deepEqual(h.staged(), []);
});

test("a Toggle macro reaches Bridge when the mouse is written, not when it is staged", async (t) => {
  const h = harness(t);
  const stored = { [F24]: h.body("A", "Mouse:1:primary:3") };
  h.state.stored.settings.snapshot.triggerMacros = stored;
  await h.control.applyLogitechToggle("primary", 3, toggle("B"));
  h.control.revertPendingChanges();
  assert.deepEqual(h.triggers(), stored);
  await h.control.applyLogitechToggle("primary", 3, toggle("B"));
  assert.deepEqual(h.log, []);
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.deepEqual(h.log, ["mouse", "bridge"]);
  assert.deepEqual(h.sentKeys(), [F24]);
  assert.deepEqual(h.triggers(), { [F24]: h.body("B", "Mouse:1:primary:3") });
  assert.equal(h.state.stored.settings.dpi, 800);
});

test("staged Toggle macros and plain keys of any profile never share a hidden key", async (t) => {
  const h = harness(t);
  h.profiles[1]!.gShiftAssignments = [h.button(3, [0x80, 0x02, 0x00, F24])];
  await h.control.applyLogitechButtonAssignment("g-shift", 4, { kind: "keyboard", key: F24 - 1, modifiers: 0 });
  await Promise.all([h.control.applyLogitechToggle("primary", 3, toggle("A")), h.control.applyLogitechToggle("primary", 4, toggle("B"))]);
  await h.control.flashPendingChanges();
  assert.deepEqual(h.sentKeys(), [F24 - 2, F24 - 3]);
  assert.deepEqual(Object.keys(h.triggers()), [String(F24 - 3), String(F24 - 2)]);
});

test("each profile keeps its own Toggle macro, and an entry without a profile is replaced", async (t) => {
  const h = harness(t);
  h.state.stored.settings.snapshot.triggerMacros = { [F13]: h.body("old", "Mouse:primary:3"), [F13 + 1]: h.body("other", "Mouse:primary:4") };
  await h.control.applyLogitechToggle("primary", 3, toggle("A"));
  await h.control.flashPendingChanges();
  h.control.openOnboardProfile(2);
  await h.control.applyLogitechToggle("primary", 3, toggle("B"));
  await h.control.flashPendingChanges();
  assert.deepEqual(h.triggers(), {
    [F13 + 1]: h.body("other", "Mouse:primary:4"),
    [F24 - 2]: h.body("B", "Mouse:2:primary:3"),
    [F24]: h.body("A", "Mouse:1:primary:3"),
  });
});

test("a Toggle macro leaves Bridge once its button was written with something else", async (t) => {
  const h = harness(t);
  const stored = { [F24]: h.body("A", "Mouse:1:primary:3"), [F24 - 1]: h.body("B", "Mouse:2:primary:3") };
  h.state.stored.settings.snapshot.triggerMacros = stored;
  await h.control.applyLogitechButtonAssignment("primary", 3, "Back");
  h.state.refuse = true;
  assert.equal(await h.control.flashPendingChanges(), "failed");
  assert.deepEqual(h.triggers(), stored);
  h.state.refuse = false;
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.deepEqual(h.triggers(), { [F24 - 1]: stored[F24 - 1] });
});

test("resetting every profile takes this mouse's Toggle macros out of Bridge", async (t) => {
  const other = { [F24 - 1]: { owner: "Mouse 2:1:primary:3" } as macros.TriggerMacro };
  const h = harness(t, { ...other, [F24]: { owner: "Mouse:2:primary:3" } as macros.TriggerMacro });
  await h.control.resetLogitechProfiles();
  assert.deepEqual(h.log, ["asked", "reset", "bridge"]);
  assert.deepEqual(h.triggers(), other);
});

test("a plain assignment does not create a default profile in Bridge", async (t) => {
  const h = harness(t);
  h.state.stored = null;
  await h.control.applyLogitechButtonAssignment("primary", 3, "Back");
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.deepEqual(h.log, ["mouse"]);
});

test("without Bridge a plain assignment is written and a Toggle macro is not", async (t) => {
  const h = harness(t);
  await h.control.applyLogitechToggle("primary", 4, toggle("A"));
  h.state.online = false;
  assert.equal(await h.control.flashPendingChanges(), "failed");
  assert.deepEqual(h.log, []);
  h.control.revertPendingChanges();
  await h.control.applyLogitechButtonAssignment("primary", 3, "Back");
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.deepEqual(h.log, ["mouse"]);
});
