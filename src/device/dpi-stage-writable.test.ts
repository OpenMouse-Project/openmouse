import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as pending from "./pending-changes.ts";
import * as snapshots from "./game-profile-snapshot.ts";
import * as sharedModels from "./shared-models.ts";
import * as dpiPresets from "./dpi-presets.ts";
import * as profileKey from "./profile-key.ts";

function harness(storage = new Map<string, string>()) {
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
export function testAxisCapability(status) { return readCapabilities(status).dpiStageAxesWritable; }
export function testAngleCapability(status) { return readCapabilities(status).angleTuningWritable; }
`;
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  };
  const context = { exports, structuredClone, __BUILD_CHANNEL__: "stable", __BUILD_ID__: "test", __APP_VERSION__: "test", localStorage, window: { localStorage, setTimeout: () => 1, clearTimeout() {} }, setTimeout, clearTimeout, console, require: (name: string) => {
    if (name.endsWith("pending-changes")) return pending;
    if (name.endsWith("game-profile-snapshot")) return snapshots;
    if (name.endsWith("shared-models")) return sharedModels;
    if (name.endsWith("dpi-presets")) return dpiPresets;
    if (name.endsWith("/profile-key")) return profileKey;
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

const SHADOW = "EvoFox Shadow X Pro";
const SHADOW_STAGES = [800, 1200, 1600, 3200, 5000, 12000];
const SHADOW_KEY = "43173:8789:USB Receiver";

function shadowReceiver(control: any, { stages = SHADOW_STAGES, active = 0, model = SHADOW as string | null } = {}) {
  const writes: number[][] = [];
  control.testSelect({
    device: { vendorId: 0xa8a5, productId: 0x2255, productName: "USB Receiver" },
    async setDpi(dpi: number) { writes.push([active, dpi]); },
    async setDpiStageValue(stage: number, dpi: number) { writes.push([stage, dpi]); },
    async setActiveDpiStage(stage: number) { writes.push([stage]); },
  }, {
    brand: "K-snake", name: "USB Receiver", dpi: stages[active], activeDpiStage: active,
    dpiStages: stages, pollingRateHz: 500,
    ui: { family: "ksnake", dpiStageEditor: { maxStages: 6, minDpi: 200, maxDpi: 12000, stepDpi: 100 } },
  }, Array.from({ length: 119 }, (_, index) => 200 + index * 100));
  sharedModels.saveSelectedDeviceModel("ksnake", model, SHADOW_KEY);
  control.testFlashWrites();
  return writes;
}
const stagedKeys = () => pending.pendingChanges().map((change) => change.key);
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

test("choosing the Shadow X Pro limits what can be picked, the plain receiver keeps its full range", () => {
  const control = harness();
  shadowReceiver(control);
  assert.equal(control.applyDpiValue(6500), false);
  control.applyActiveDpiStage(5);
  assert.deepEqual(stagedKeys(), []);
  control.applyDpiStageValue(1, 9000);
  assert.equal(pending.withPendingChanges({ dpiStages: [...SHADOW_STAGES] } as any).dpiStages?.[1], 6400);
  assert.equal(control.applyDpiValue(6400), true);
  shadowReceiver(control, { model: null });
  assert.equal(control.applyDpiValue(12000), true);
  control.applyActiveDpiStage(5);
  assert.deepEqual(stagedKeys(), ["dpi", "dpi-active-stage"]);
});

test("a stage profile applies while the mouse is in Single DPI", async () => {
  const control = harness();
  const writes = shadowReceiver(control, { stages: Array(6).fill(800) });
  assert.equal(await control.flashGameProfileSnapshot({ dpiStages: SHADOW_STAGES }), "written");
  assert.deepEqual(writes, [[1, 1200], [2, 1600], [3, 3200], [4, 5000], [5, 12000]]);
});

test("a game profile is lowered to the chosen model's limits and only for that model", () => {
  const control = harness();
  const profile = { dpi: 8000, dpiStages: [800, 1200, 1600, 3200, 8000, 12000], activeDpiStage: 4, pollingRateHz: 1000 };
  shadowReceiver(control);
  assert.deepEqual(plain(control.fitGameProfileToModel(profile)), { dpi: 6400, dpiStages: [800, 1200, 1600, 3200, 6400, 12000], activeDpiStage: 4, pollingRateHz: 1000 });
  assert.deepEqual(plain(control.fitGameProfileToModel({ dpi: 12000, activeDpiStage: 5, pollingRateHz: 1000 })), { pollingRateHz: 1000 });
  assert.equal(profile.dpiStages[4], 8000);
  assert.equal(control.beginGameProfileDraft(profile), true);
  const shown = plain(control.gameProfileDraftSnapshot());
  assert.deepEqual([shown.dpi, shown.dpiStages], [6400, [800, 1200, 1600, 3200, 6400, 12000]]);
  control.endGameProfileDraft();
  shadowReceiver(control, { model: null });
  assert.equal(control.fitGameProfileToModel(profile), profile);
});

test("opening a profile above the limit keeps its stages when the mouse already has the lowered ones", () => {
  const control = harness();
  const lowered = [800, 1200, 1600, 3200, 6400, 12000];
  shadowReceiver(control, { stages: lowered });
  assert.equal(control.beginGameProfileDraft({ dpiStages: [800, 1200, 1600, 3200, 8000, 12000] }), true);
  assert.deepEqual(plain(control.gameProfileDraftSnapshot().dpiStages), lowered);
  control.endGameProfileDraft();
});

test("putting the original settings back is not limited by the chosen model", async () => {
  const control = harness();
  const writes = shadowReceiver(control, { stages: [800, 800, 800, 800, 800, 800] });
  assert.equal(await control.flashGameProfileSnapshot({ dpiStages: [800, 800, 800, 800, 9000, 12000], activeDpiStage: 5 }), "written");
  assert.deepEqual(writes, [[4, 9000], [5, 12000], [5]]);
});

test("a game profile keeps the hidden sixth stage when it is opened and edited", () => {
  const control = harness();
  shadowReceiver(control, { stages: Array(6).fill(800) });
  assert.equal(control.beginGameProfileDraft({ dpi: 800, dpiStages: SHADOW_STAGES }), true);
  control.applyDpiStageValue(1, 1000);
  assert.deepEqual(plain(control.gameProfileDraftSnapshot().dpiStages), [800, 1000, 1600, 3200, 5000, 12000]);
  control.endGameProfileDraft();
  shadowReceiver(control);
  assert.equal(control.beginGameProfileDraft({ dpi: 800, dpiStages: SHADOW_STAGES }), true);
  assert.deepEqual(plain(control.gameProfileDraftSnapshot().dpiStages), SHADOW_STAGES);
  control.endGameProfileDraft();
});

test("a Single DPI game profile fills all six stages and adds no extra setting", async () => {
  const control = harness();
  shadowReceiver(control);
  assert.equal(control.beginGameProfileDraft({}), true);
  SHADOW_STAGES.forEach((value, stage) => { if (value !== 1600) control.applyDpiStageValue(stage, 1600); });
  const saved = snapshots.sanitizeSnapshot(plain(control.gameProfileDraftSnapshot()));
  assert.deepEqual(Object.keys(saved).sort(), ["dpi", "dpiStages"]);
  control.endGameProfileDraft();
  const writes = shadowReceiver(control);
  assert.equal(await control.flashGameProfileSnapshot(saved), "written");
  assert.deepEqual(writes, [[0, 1600], [1, 1600], [3, 1600], [4, 1600], [5, 1600]]);
});

test("a settings key made in Single DPI also fills the hidden sixth stage", () => {
  const control = harness();
  shadowReceiver(control, { active: 5 });
  control.importProfileKey(profileKey.encodeProfileKey({ brand: "K-snake", name: "USB Receiver", dpi: 800, dpiStages: Array(6).fill(800), activeDpiStage: 5, pollingRateHz: 500 } as never));
  assert.deepEqual(stagedKeys(), ["dpi-stage-1", "dpi-stage-2", "dpi-stage-3", "dpi-stage-4", "dpi-stage-5"]);
});

test("one DPI above the limit for every stage is lowered on the hidden sixth stage too", () => {
  const control = harness();
  const same = Array(6).fill(8000);
  const lowered = Array(6).fill(6400);
  shadowReceiver(control);
  assert.deepEqual(plain(control.fitGameProfileToModel({ dpi: 8000, dpiStages: same })), { dpi: 6400, dpiStages: lowered });
  control.importProfileKey(profileKey.encodeProfileKey({ brand: "K-snake", name: "USB Receiver", dpi: 8000, dpiStages: same, pollingRateHz: 500 } as never));
  assert.deepEqual(pending.withPendingChanges({ dpiStages: [...SHADOW_STAGES] } as any).dpiStages, lowered);
});

test("the stages from before Single DPI are still there after a reload", () => {
  const storage = new Map<string, string>();
  const first = harness(storage);
  shadowReceiver(first);
  first.rememberDpiStagesBeforeSingle(SHADOW_STAGES);
  const reloaded = harness(storage);
  shadowReceiver(reloaded, { stages: Array(6).fill(800) });
  assert.deepEqual(plain(reloaded.dpiStagesBeforeSingle()), SHADOW_STAGES);
});
