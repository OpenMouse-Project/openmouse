import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as pending from "./pending-changes.ts";
import * as snapshots from "./game-profile-snapshot.ts";
import * as sharedModels from "./shared-models.ts";
import * as dpiPresets from "./dpi-presets.ts";

function harness(storage = new Map<string, string>(), confirm = () => false) {
  pending.clearPendingChanges();
  const exports: any = {};
  const mocks = new Map();
  const source = readFileSync(new URL("./controller.ts", import.meta.url), "utf8").replaceAll("import.meta.env", "({ DEV: false })") + `
export function testSelect(client, status, options) { clearActiveClients(); clearPendingChanges(); active = client; activeDevice = client.device; latestDeviceStatus = status ?? { name: "Fixed stages", dpi: 800, dpiStages: [400, 800, 1600], pollingRateHz: 1000, ui: { dpiStageEditor: { maxStages: 3 } } }; dpiOptions = options ?? [400, 800, 1200, 1600, 3200]; }
export function testFlashWrites() {
  flashPendingChanges = async () => {
    for (const change of pendingChanges()) await change.apply();
    return "written";
  };
}
export function testModelKey() { return modelKey("ksnake"); }
export function testAxisCapability(status) { return readCapabilities(status).dpiStageAxesWritable; }
export function testAngleCapability(status) { return readCapabilities(status).angleTuningWritable; }
`;
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  };
  const context = { exports, structuredClone, __BUILD_CHANNEL__: "stable", __BUILD_ID__: "test", __APP_VERSION__: "test", localStorage, window: { localStorage, confirm, setTimeout: () => 1, clearTimeout() {} }, setTimeout, clearTimeout, console, require: (name: string) => {
    if (name.endsWith("pending-changes")) return pending;
    if (name.endsWith("game-profile-snapshot")) return snapshots;
    if (name.endsWith("shared-models")) return sharedModels;
    if (name.endsWith("dpi-presets")) return dpiPresets;
    if (name.endsWith("driver-classes")) return { driverModules: () => new Proxy({}, { get: () => function () {} }), ensureDriverModules: async () => ({}) };
    if (name.endsWith("interface-preferences")) return { loadInterfacePreferences: () => ({ locale: "en", reducedMotion: false }) };
    if (name.endsWith("i18n/index")) return { t: (_locale: string, key: string) => key, tp: (_locale: string, key: string) => key };
    if (!mocks.has(name)) mocks.set(name, new Proxy({}, { get: (target: any, key) => target[key] ??= function () {} }));
    return mocks.get(name);
  } };
  vm.runInNewContext(code, context);
  return exports;
}

test("a shared driver can mark the sensor angle read-only for one model", () => {
  const control = harness();
  control.testSelect({ device: {}, async setAngleTuning() {} });
  assert.equal(control.testAngleCapability({ ui: { angleTuningWritable: false } }), false);
  assert.equal(control.testAngleCapability({ ui: { angleTuningWritable: true } }), true);
  assert.equal(control.testAngleCapability({ ui: {} }), true);
});

test("a mouse with fixed DPI stages gets no stage-value write", () => {
  const control = harness();
  control.testSelect({ device: {} });
  control.applyDpiStageValue(1, 1200);
  assert.deepEqual(pending.pendingChanges().map((change) => change.key), []);
});

test("a mouse that can rewrite a stage still gets the write", () => {
  const control = harness();
  control.testSelect({ device: {}, async setDpiStageValue() {} });
  control.applyDpiStageValue(1, 1200);
  assert.deepEqual(pending.pendingChanges().map((change) => change.key), ["dpi-stage-1"]);
});

test("Shadow X Pro selection limits staged writes without changing the shared driver", () => {
  const control = harness();
  control.testSelect({ device: {}, async setDpi() {}, async setDpiStageValue() {}, async setActiveDpiStage() {} }, {
    brand: "K-snake", name: "USB Receiver", dpi: 800, activeDpiStage: 0,
    dpiStages: [800, 1200, 1600, 3200, 5000, 12000], pollingRateHz: 500,
    ui: { family: "ksnake", dpiStageEditor: { maxStages: 6, minDpi: 200, maxDpi: 12000, stepDpi: 100 } },
  }, [200, 800, 6400, 6500, 12000]);
  const key = control.testModelKey();
  sharedModels.saveSelectedDeviceModel("ksnake", "EvoFox Shadow X Pro", key);
  try {
    control.applyActiveDpiStage(5);
    control.applyDpiStageValue(5, 800);
    assert.equal(control.applyDpiValue(6500), false);
    assert.deepEqual(pending.pendingChanges(), []);
    assert.equal(control.applyDpiValue(6400), true);
  } finally {
    sharedModels.saveSelectedDeviceModel("ksnake", null, key);
  }
  assert.equal(control.applyDpiValue(12000), true);
});

test("DPI values use the range of the pending active stage", () => {
  const control = harness();
  control.testSelect({ device: {}, async setDpi() {}, async setActiveDpiStage() {} }, {
    name: "AULA SC590 Pro",
    dpi: 800,
    dpiStages: [800, 1600, 2400, 3200, 4000, 8000],
    activeDpiStage: 0,
    pollingRateHz: 1000,
    ui: { dpiStageEditor: {
      maxStages: 6, minDpi: 100, maxDpi: 12000, stepDpi: 100,
      stageLimits: { 5: { minDpi: 200, maxDpi: 20000, stepDpi: 200 } },
    } },
  }, [800, 8100, 20000]);
  assert.equal(control.applyDpiValue(20000), false);
  control.applyActiveDpiStage(5);
  assert.equal(control.applyDpiValue(8100), false);
  assert.equal(control.applyDpiValue(20000), true);
  assert.deepEqual(pending.pendingChanges().map((change) => change.key), ["dpi-active-stage", "dpi"]);
});

test("enabling a DPI stage previews its stored X/Y values", () => {
  const control = harness();
  const status = {
    name: "L7 Ultra", dpi: 4000, dpiY: 4000, dpiStages: [4000], dpiStagesY: [4000],
    dpiStoredStages: [4000, 40000, 2000, 3200, 6400, 42000],
    dpiStoredStagesY: [4000, 24000, 2000, 3200, 6400, 42000],
    activeDpiStage: 0, pollingRateHz: 4000,
    ui: { dpiStageEditor: { maxStages: 6, countEditable: true } },
  };
  control.testSelect({ device: {}, async setDpiStageCount() {} }, status);
  control.applyDpiStageCount(2);
  const preview = pending.withPendingChanges(status as any);
  assert.deepEqual(Array.from(preview.dpiStages ?? []), [4000, 40000]);
  assert.deepEqual(Array.from(preview.dpiStagesY ?? []), [4000, 24000]);
});

test("axis editing is exposed only when the device reports that capability", () => {
  const control = harness();
  control.testSelect({ device: {}, async setDpiStageAxes() {} });
  assert.equal(control.testAxisCapability({ ui: { family: "mchose" }, supportsSeparateDpiAxes: false }), false);
  assert.equal(control.testAxisCapability({ ui: { family: "mchose" }, supportsSeparateDpiAxes: true }), true);
  assert.equal(control.testAxisCapability({ ui: { family: "mchose" }, supportsSeparateDpiAxes: true, dpiStages: undefined }), true,
    "a temporary config read failure does not erase the model capability");
  assert.equal(control.testAxisCapability({ supportsSeparateDpiAxes: false }), true,
    "other manufacturers retain the existing method-based capability");
});

test("Shadow X Pro rejects incompatible game targets but restores the full physical table", async () => {
  const control = harness();
  const writes: number[][] = [];
  const device = { vendorId: 0xa8a5, productId: 0x2255, productName: "USB Receiver" };
  control.testSelect({
    device,
    async setDpiStageValue(stage: number, dpi: number) { writes.push([stage, dpi]); },
    async setActiveDpiStage(stage: number) { writes.push([stage]); },
  }, {
    brand: "K-snake", name: "USB Receiver", dpi: 800, activeDpiStage: 0,
    dpiStages: [800, 800, 800, 800, 800, 800], pollingRateHz: 500,
    ui: { family: "ksnake", dpiStageEditor: { maxStages: 6, minDpi: 200, maxDpi: 12000, stepDpi: 100 } },
  }, [200, 800, 1600, 6400, 12000]);
  sharedModels.saveSelectedDeviceModel("ksnake", "EvoFox Shadow X Pro", device);
  assert.equal(await control.flashGameProfileSnapshot({ activeDpiStage: 5 }), "rejected");
  assert.equal(await control.flashGameProfileSnapshot({ dpi: 12000 }), "rejected");
  assert.deepEqual(pending.pendingChanges(), []);
  control.applyGameProfileSnapshot({ dpiStages: [800, 800, 800, 800, 800, 12000], activeDpiStage: 5 }, true);
  for (const change of pending.pendingChanges()) await change.apply();
  assert.deepEqual(writes, [[5, 12000], [5]]);
  pending.clearPendingChanges();
  control.applyDpiStageValue(5, 1600, "single");
  assert.deepEqual(pending.pendingChanges().map((change) => change.key), ["dpi-stage-5"]);
});

function shadowReceiver(control: any, writes: number[][] = [], dpiStages = [800, 1200, 1600, 3200, 5000, 12000], options = dpiStages) {
  const device = { vendorId: 0xa8a5, productId: 0x2255, productName: "USB Receiver" };
  control.testSelect({
    device,
    async setDpiStageValue(stage: number, dpi: number) { writes.push([stage, dpi]); },
  }, {
    brand: "K-snake", name: "USB Receiver", dpi: dpiStages[5], activeDpiStage: 5,
    dpiStages, pollingRateHz: 500,
    ui: { family: "ksnake", dpiStageEditor: { maxStages: 6, minDpi: 200, maxDpi: 12000, stepDpi: 100 } },
  }, [...options, 6400]);
  sharedModels.saveSelectedDeviceModel("ksnake", "EvoFox Shadow X Pro", device);
  return dpiStages;
}

test("Single DPI survives saving, reopening and replaying a game profile with slot six active", async () => {
  const control = harness();
  const writes: number[][] = [];
  const stages = shadowReceiver(control, writes);
  control.testFlashWrites();
  assert.equal(control.beginGameProfileDraft({}), true);
  stages.forEach((value, stage) => {
    if (value !== 800) control.applyDpiStageValue(stage, 800, "single");
  });
  const saved = snapshots.sanitizeSnapshot(JSON.parse(JSON.stringify(control.gameProfileDraftSnapshot())));
  assert.equal(saved.singleDpi, true);
  assert.deepEqual(saved.dpiStages, Array(6).fill(800));
  control.resetGameProfileDraft(saved);
  assert.equal(control.gameProfileDraftSnapshot().singleDpi, true);
  control.endGameProfileDraft();
  assert.equal(await control.flashGameProfileSnapshot(saved), "written");
  assert.deepEqual(writes, [[1, 800], [2, 800], [3, 800], [4, 800], [5, 800]]);
});

test("a stage profile applies while the mouse is in Single DPI", async () => {
  const control = harness();
  const writes: number[][] = [];
  const stages = [800, 1200, 1600, 3200, 5000, 12000];
  shadowReceiver(control, writes, Array(6).fill(800), stages);
  control.testFlashWrites();
  assert.equal(await control.flashGameProfileSnapshot({ dpiStages: stages }), "written");
  assert.deepEqual(writes, [[1, 1200], [2, 1600], [3, 3200], [4, 5000], [5, 12000]]);
});

test("choosing Single after equalizing the visible stages allows later replay to slot six", async () => {
  const control = harness();
  shadowReceiver(control, [], [1600, 800, 800, 800, 800, 800]);
  assert.equal(control.beginGameProfileDraft({}), true);
  control.applyDpiStageValue(0, 800);
  assert.equal(control.gameProfileDraftSnapshot().singleDpi, undefined);
  control.recordSingleDpiSelection(800);
  assert.deepEqual(pending.pendingChanges().map((change) => change.key), ["dpi-stage-0"]);
  const saved = snapshots.sanitizeSnapshot(JSON.parse(JSON.stringify(control.gameProfileDraftSnapshot())));
  assert.equal(saved.singleDpi, true);
  control.endGameProfileDraft();

  const writes: number[][] = [];
  shadowReceiver(control, writes, [800, 800, 800, 800, 800, 12000]);
  control.testFlashWrites();
  assert.equal(await control.flashGameProfileSnapshot(saved), "written");
  assert.deepEqual(writes, [[5, 800]]);
});

test("choosing an already matching Single preset saves the full table without staging writes", () => {
  const control = harness();
  shadowReceiver(control, [], Array(6).fill(800));
  assert.equal(control.beginGameProfileDraft({}), true);
  control.recordSingleDpiSelection(800);
  assert.equal(control.gameProfileDraftSnapshot().singleDpi, true);
  assert.deepEqual(control.gameProfileDraftSnapshot().dpiStages, Array(6).fill(800));
  assert.deepEqual(pending.pendingChanges(), []);
});

test("WebHID stage recovery after reload requires explicit receiver confirmation", () => {
  const storage = new Map<string, string>();
  const first = harness(storage);
  const stages = shadowReceiver(first);
  assert.equal(first.rememberDpiStagesBeforeSingle(stages), true);
  assert.deepEqual(Array.from(first.dpiStagesBeforeSingle()), stages);
  let accepted = false;
  const reload = harness(storage, () => accepted);
  shadowReceiver(reload);
  assert.equal(reload.dpiStagesBeforeSingle(), null);
  accepted = true;
  assert.deepEqual(Array.from(reload.dpiStagesBeforeSingle()), stages);
});
