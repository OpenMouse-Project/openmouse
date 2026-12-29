import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as bridge from "../features/bridge/bridge.ts";
import * as macros from "../features/buttons/logitech-macros.ts";
import * as pending from "./pending-changes.ts";
import * as feedback from "./workspace-feedback.ts";
import * as traits from "./traits.ts";
import * as profilesModule from "@openmouse/protocol/drivers/logitech/onboard-profiles";
import { superstrikePreview } from "./preview/superstrike.ts";
import { connectionLink, connectionText } from "../i18n/index.ts";

const source = readFileSync(new URL("./controller.ts", import.meta.url), "utf8").replaceAll("import.meta.env", "({ DEV: false })") + `
export function testOpen(client, profiles) {
  active = client; activeDevice = client.device; latestDeviceStatus = { name: "Mouse" };
  onboardProfiles = profiles; editedProfile = profiles[0].sector; lastDeviceMode = "Onboard";
}
export function testSuperstrike(demo) {
  Object.assign(active, demo.methods);
  onboardProfiles = demo.profiles;
  dpiOptions = demo.dpiOptions;
  applyStatus(demo.status);
}
export function testState() {
  return structuredClone({ live: latestDeviceStatus, preview: withPendingChanges(latestDeviceStatus),
    feedback: workspaceFeedback, editedProfile, plan: dpiSlotPlan, profiles: onboardProfiles, busy: settingInProgress });
}
export function testDisconnect() { clearActiveClients(); }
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
  const mods = { ...profilesModule, LogitechHidppClient, supportsFactoryReset: () => true };
  const exports: any = {};
  const mocks = new Map();
  const localStorage = { getItem: () => null };
  const window = { localStorage, setInterval, clearInterval, setTimeout: () => 1, clearTimeout() {}, confirm: () => log.push("asked") > 0 };
  vm.runInNewContext(code, { exports, document: { title: "" }, structuredClone, __BUILD_CHANNEL__: "stable", __BUILD_ID__: "test", __APP_VERSION__: "test", localStorage, window, setTimeout, clearTimeout, console, require: (name: string) => {
    if (name.endsWith("pending-changes")) return pending;
    if (name.endsWith("workspace-feedback.ts")) return feedback;
    if (name.endsWith("traits")) return traits;
    if (name.endsWith("logitech-macros")) return macros;
    if (name.endsWith("bridge/bridge")) return bridge;
    if (name.endsWith("bridge-hid")) return { isBridgeHidActive: () => state.online };
    if (name.endsWith("driver-classes")) return { driverModules: () => mods, ensureDriverModules: async () => mods };
    if (name.endsWith("interface-preferences")) return { loadInterfacePreferences: () => ({ locale: "en", reducedMotion: true }) };
    if (name.endsWith("i18n/index")) return { connectionLink, connectionText, t: (_locale: string, key: string) => key, tp: (_locale: string, key: string) => key, displayText: String, displayTemplate: String };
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

function superstrike(t: test.TestContext, x3 = false) {
  const h = harness(t);
  const demo = superstrikePreview(x3);
  h.control.testSuperstrike(demo);
  return { ...h, demo, stateNow: () => h.control.testState(), client: h.client as unknown as typeof demo.methods };
}

test("X2 and X3 offer different wired limits and an open slot never switches the live profile", async t => {
  const h = superstrike(t);
  const c = h.control;
  assert.equal(Math.max(...c.profileReportRateOptions("wired")), 1000);
  assert.equal(Math.max(...c.profileReportRateOptions("wireless")), 8000);
  c.openOnboardProfile(2);
  assert.equal(h.stateNow().editedProfile, 2);
  assert.equal(h.stateNow().live.activeProfile, 1);
  c.setProfileReportRate("wired", 8000);
  assert.deepEqual(h.staged(), []);
  c.setDpiSlotAxis(0, "y", 1300, false);
  c.setProfileReportRate("wireless", 2000);
  c.applyBunnyHopMs(240);
  assert.equal(h.stateNow().plan.stages[0].x, 1600);
  assert.equal(h.stateNow().plan.stages[0].y, 1300);
  await c.switchWorkspaceProfile(2);
  assert.equal(h.stateNow().live.activeProfile, 1);
  assert.equal(await c.flashPendingChanges(), "written");
  assert.ok(h.stateNow().feedback.results.every((r: any) => r.destination === "onboard" && r.outcome === "saved" && r.sector === 2));
  assert.equal(h.stateNow().feedback.results.length, 3);
  assert.equal(h.stateNow().live.dpi, 800);
  assert.equal(h.stateNow().profiles[1].bunnyHoppingMs, 240);
  await c.switchWorkspaceProfile(2);
  const switched = h.stateNow();
  assert.equal(switched.feedback.results[0].outcome, "confirmed");
  assert.equal(switched.live.activeProfile, 2);
  assert.equal(switched.live.dpi, 1600);
  assert.equal(switched.live.dpiY, 1300);
  assert.equal(switched.live.pollingRateHz, 2000);
  await c.switchWorkspaceProfile(3);
  assert.equal(h.stateNow().live.activeProfile, 2);
  c.testSuperstrike(superstrikePreview(true));
  assert.equal(Math.max(...c.profileReportRateOptions("wired")), 8000);
});

test("a mode change is explicit and the mouse can disagree or fail to answer", async t => {
  const h = superstrike(t, true);
  h.control.openOnboardProfile("host");
  assert.equal(h.stateNow().live.deviceMode, "Onboard");
  await h.control.switchWorkspaceProfile("host");
  assert.equal(h.stateNow().live.deviceMode, "Host");
  assert.equal(h.stateNow().live.hostBunnyHopMs, undefined);
  h.client.setCurrentProfile = async () => {};
  await h.control.switchWorkspaceProfile(2);
  assert.equal(h.stateNow().feedback.results[0].outcome, "different");
  assert.equal(h.stateNow().live.activeProfile, 1);
  h.client.readStatus = async () => { throw new Error("no reply"); };
  await h.control.switchWorkspaceProfile(2);
  assert.equal(h.stateNow().feedback.results[0].outcome, "sent");
  assert.equal(h.stateNow().feedback.stale, true);
  assert.equal(h.stateNow().busy, false);
});

test("HITS Both edits one field, preserving left and right settings and the running target", async t => {
  const h = superstrike(t);
  const c = h.control;
  c.openOnboardProfile(2);
  c.editHits("right", { haptics: 1, rapidTriggerEnabled: false });
  c.editHits("both", { actuation: 7 });
  const before = h.stateNow();
  assert.equal(before.live.analogButtonTuning.buttons[0].actuation, 3);
  assert.equal(before.preview.analogButtonTuning.buttons[0].haptics, 3);
  assert.equal(before.preview.analogButtonTuning.buttons[1].haptics, 1);
  assert.equal(before.preview.analogButtonTuning.buttons[1].rapidTriggerEnabled, false);
  assert.equal(await c.flashPendingChanges(), "written");
  const { feedback, live } = h.stateNow();
  assert.deepEqual(feedback.results.map((r: any) => [r.key, r.destination, r.outcome]), [
    ["analog-button-0", "live", "confirmed"], ["analog-button-1", "live", "confirmed"], ["hits", "onboard", "saved"],
  ]);
  assert.equal(live.activeProfile, 1);
  await c.switchWorkspaceProfile(2);
  assert.equal(h.stateNow().live.analogButtonTuning.buttons[0].actuation, 6);
  await c.switchWorkspaceProfile(1);
  assert.equal(h.stateNow().live.analogButtonTuning.buttons[0].actuation, 7);
});

test("a newer HITS reading overrides a contradictory live receipt, separately from storage", async t => {
  const h = superstrike(t, true);
  const read = h.client.readStatus;
  h.client.readStatus = async () => {
    const latest = await read();
    latest.analogButtonTuning!.buttons[0]!.rapidTriggerEnabled = true;
    return latest;
  };
  h.control.editHits("both", { rapidTriggerEnabled: false });
  assert.equal(await h.control.flashPendingChanges(), "partial");
  assert.deepEqual(h.stateNow().feedback.results.map((r: any) => [r.key, r.outcome]), [
    ["analog-button-0", "different"], ["analog-button-1", "confirmed"], ["hits", "saved"],
  ]);
  assert.equal(h.stateNow().live.analogButtonTuning.buttons[0].rapidTriggerEnabled, true);
  assert.equal(h.stateNow().feedback.proposed.status.analogButtonTuning.buttons[0].rapidTriggerEnabled, false);
});

test("a hardware profile switch during HITS cannot redirect the flash write to another slot", async t => {
  const h = superstrike(t);
  h.control.openOnboardProfile(2);
  h.control.editHits("left", { actuation: 7 });
  const store = h.client.writeActiveProfile;
  h.client.writeActiveProfile = async values => {
    await h.client.setCurrentProfile(2);
    assert.equal(values.sector, 1);
    await store(values);
  };
  assert.equal(await h.control.flashPendingChanges(), "written");
  const { feedback, live } = h.stateNow();
  assert.equal(live.activeProfile, 2);
  assert.equal(live.analogButtonTuning.buttons[0].actuation, 6);
  assert.equal(feedback.results[0].outcome, "sent");
  assert.deepEqual(feedback.results[1], { key: "hits", destination: "onboard", sector: 1, outcome: "saved" });
  await h.control.switchWorkspaceProfile(1);
  assert.equal(h.stateNow().live.analogButtonTuning.buttons[0].actuation, 7);
});

test("HITS cannot write an unidentified sector", async t => {
  const h = superstrike(t);
  h.demo.status.activeProfile = null;
  h.control.testSuperstrike(h.demo);
  const read = h.client.readStatus;
  h.client.readStatus = async () => ({ ...await read(), activeProfile: null });
  const writes: string[] = [];
  h.client.writeActiveProfile = async () => { writes.push("write"); };
  h.client.persistAnalogButtonTuning = async () => { writes.push("persist"); };
  h.control.editHits("left", { haptics: 0 });
  assert.equal(await h.control.flashPendingChanges(), "partial");
  assert.deepEqual(writes, []);
  assert.equal(h.stateNow().feedback.results[0].outcome, "confirmed");
  assert.equal(h.stateNow().feedback.results.at(-1).outcome, "failed");
});

test("an onboard HITS failure preserves live confirmation and leaves storage retryable", async t => {
  const h = superstrike(t);
  const persist = h.client.writeActiveProfile;
  h.client.writeActiveProfile = async () => { throw new Error("cannot store"); };
  h.control.editHits("both", { haptics: 0 });
  assert.equal(await h.control.flashPendingChanges(), "partial");
  assert.deepEqual(h.stateNow().feedback.results.map((r: any) => r.outcome), ["confirmed", "confirmed", "failed"]);
  assert.equal(h.stateNow().live.analogButtonTuning.buttons[0].haptics, 0);
  assert.deepEqual(h.staged(), ["analog-button-0", "analog-button-1"]);
  h.client.writeActiveProfile = persist;
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.equal(h.stateNow().feedback.results.at(-1).outcome, "saved");
  assert.deepEqual(h.staged(), []);
});

test("restaging a shared edit after a failed save persists even the side that matches live", async t => {
  const h = superstrike(t);
  const save = h.client.writeActiveProfile;
  h.client.writeActiveProfile = async () => { throw new Error("cannot store"); };
  h.control.editHits("right", { actuation: 6 });
  h.control.editHits("both", { haptics: 0 });
  assert.equal(await h.control.flashPendingChanges(), "partial");
  h.control.editHits("both", { actuation: 3 });
  h.control.editHits("both", { rapidTrigger: 2 });
  assert.deepEqual(h.staged(), ["analog-button-0", "analog-button-1"]);
  h.client.writeActiveProfile = save;
  assert.equal(await h.control.flashPendingChanges(), "written");
  await h.control.switchWorkspaceProfile(2);
  await h.control.switchWorkspaceProfile(1);
  assert.deepEqual(h.stateNow().live.analogButtonTuning.buttons.map((b: any) => [b.actuation, b.haptics]),
    [[3, 0], [3, 0]]);
  h.control.editHits("both", { haptics: 0 });
  assert.deepEqual(h.staged(), []);
});

test("a failed second HITS write keeps the first side pending until discard", async t => {
  const h = superstrike(t);
  const write = h.client.setAnalogButtonTuning;
  h.client.setAnalogButtonTuning = async (i, v) => {
    if (i === 1) throw new Error("right failed");
    await write(i, v);
  };
  h.control.editHits("both", { haptics: 0 });
  assert.equal(await h.control.flashPendingChanges(), "partial");
  h.control.editHits("both", { actuation: 3 });
  assert.deepEqual(h.staged(), ["analog-button-0", "analog-button-1"]);
  h.control.revertPendingChanges();
  h.control.editHits("left", { haptics: 0 });
  assert.deepEqual(h.staged(), []);
});

test("a live profile change blocks the entire batch before the first stored write", async t => {
  const h = superstrike(t);
  const calls: string[] = [];
  h.control.setProfileReportRate("wireless", 2000);
  h.control.editHits("left", { haptics: 0 });
  h.demo.status.activeProfile = 2;
  h.control.testSuperstrike(h.demo);
  h.control.editHits("both", { actuation: 8 });
  assert.deepEqual(h.staged(), ["logitech-profile-rate", "analog-button-0"]);
  h.client.writeActiveProfile = async () => { calls.push("profile"); };
  h.client.setAnalogButtonTuning = async () => { calls.push("live"); };
  assert.equal(await h.control.flashPendingChanges(), "failed");
  assert.deepEqual(calls, []);
  assert.deepEqual(h.staged(), ["logitech-profile-rate", "analog-button-0"]);
});

test("live sensitivity never silently takes an onboard SUPERSTRIKE into Host mode", async t => {
  const h = superstrike(t);
  h.control.applyLogitechAxisDpi(1200, 1300);
  assert.equal(await h.control.flashPendingChanges(), "failed");
  assert.equal(h.stateNow().live.deviceMode, "Onboard");
  assert.equal(h.stateNow().live.dpi, 800);
  h.control.revertPendingChanges();
  await h.control.switchWorkspaceProfile("host");
  h.control.applyLogitechAxisDpi(1200, 1300);
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.equal(h.stateNow().live.dpiY, 1300);
  assert.equal(h.stateNow().feedback.results[0].outcome, "confirmed");
});

test("a blocked browser save keeps Host bunny hop as last sent, never mouse confirmed", async t => {
  const h = superstrike(t);
  await h.control.switchWorkspaceProfile("host");
  h.control.applyHostBunnyHopMs(150);
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.deepEqual(h.stateNow().feedback.results.map((r: any) => [r.destination, r.outcome]),
    [["host", "sent"], ["browser", "failed"]]);
  assert.equal(h.stateNow().live.hostBunnyHopMs, 150);
  assert.equal(await h.control.flashGameProfileSnapshot({ hostBunnyHopMs: 200 }), "written");
  assert.equal(h.stateNow().live.hostBunnyHopMs, 200);
});

test("a failed first side never claims a write on an unattempted second side", async t => {
  const h = superstrike(t);
  h.client.setAnalogButtonTuning = async () => { throw new Error("no confirmation"); };
  h.control.editHits("both", { actuation: 9 });
  assert.equal(await h.control.flashPendingChanges(), "failed");
  assert.deepEqual(h.stateNow().feedback.results, [{ key: "analog-button-0", destination: "live", outcome: "failed" }]);
  h.control.revertPendingChanges();
  assert.equal(h.stateNow().preview.analogButtonTuning.buttons[1].actuation, 3);
  assert.deepEqual(h.staged(), []);
});

test("a lost connection stops a HITS batch before the second side or onboard save", async t => {
  const h = superstrike(t);
  const written: string[] = [];
  h.client.setAnalogButtonTuning = async index => { written.push(String(index)); h.control.testDisconnect(); };
  h.client.persistAnalogButtonTuning = async () => { written.push("storage"); };
  h.client.writeActiveProfile = async () => { written.push("storage"); };
  h.control.editHits("both", { actuation: 2 });
  assert.equal(await h.control.flashPendingChanges(), "stale");
  assert.deepEqual(written, ["0"]);
  assert.equal(h.stateNow().feedback, undefined);
});


test("the HITS meter subscribes only while visible and drops late events", t => {
  const h = superstrike(t);
  const events: unknown[] = [];
  let press: (a: number, b: number) => void;
  Object.assign(h.client, {
    onAnalogPress(listener: typeof press) { press = listener; return () => events.push("unsubscribe"); },
    async startAnalogPressStream() { events.push("armed"); },
    async stopAnalogPressStream() { events.push("disarmed"); },
  });
  const stop = h.control.watchButtonDepth((...values: number[]) => events.push(values));
  try {
    press!(0, 5);
    press!(10, 2);
  } finally {
    stop();
  }
  press!(1, 1);
  assert.deepEqual(events, ["armed", [0, 5], [10, 2], "unsubscribe", "disarmed"]);
});
