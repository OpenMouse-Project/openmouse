import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as pending from "./pending-changes.ts";
import * as profileKey from "./profile-key.ts";
import * as dpiPresets from "./dpi-presets.ts";
import * as sharedModels from "./shared-models.ts";

const STATUS = {
  brand: "Ninjutso", name: "Ninjutso Sora", dpi: 800, dpiStages: [400, 800], activeDpiStage: 1,
  pollingRateHz: 1000, liftOffDistance: "Low", savedSettings: '{"unit":"current"}',
};
const BACKUP_BACKUP = '{"unit":"backup"}';
const BACKUP = profileKey.encodeProfileKey({
  ...STATUS, dpi: 3200, dpiStages: [1600, 3200, 6400], pollingRateHz: 500, savedSettings: BACKUP_BACKUP,
} as never);

/** Loads the real controller around a fake mouse that keeps its own backup, as in `asus-button-write.test.ts`. */
function harness({ instantFlash = false, status = STATUS } = {}) {
  pending.clearPendingChanges();
  const calls: unknown[][] = [];
  const scheduled: Array<() => void> = [];
  const mocks = new Map();
  const control: any = {};
  const source = readFileSync(new URL("./controller.ts", import.meta.url), "utf8")
    .replaceAll("import.meta.env", "({ DEV: false })") + `
export function testSelect(client, status) { clearActiveClients(); active = client; activeDevice = client.device; latestDeviceStatus = status; settingInProgress = false; dpiOptions = [400, 900, 1200]; }
export function testSetSettingInProgress(value) { settingInProgress = value; }
export function testToasts() { return toasts; }
`;
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const localStorage = { getItem: () => null };
  vm.runInNewContext(code, {
    exports: control, Error, structuredClone, setTimeout, clearTimeout, console, localStorage,
    __BUILD_CHANNEL__: "stable", __BUILD_ID__: "test", __APP_VERSION__: "test",
    window: { localStorage, setTimeout: (callback: () => void) => scheduled.push(callback), clearTimeout() {} },
    require: (name: string) => {
      if (name.endsWith("pending-changes")) return pending;
      if (name.endsWith("/profile-key")) return profileKey;
      if (name.endsWith("/dpi-presets")) return dpiPresets;
      if (name.endsWith("shared-models")) return sharedModels;
      if (name.endsWith("interface-preferences")) return { loadInterfacePreferences: () => ({ locale: "en", reducedMotion: false, instantFlash }) };
      if (name.endsWith("i18n/index")) return { t: (_: string, key: string) => key, tp: (_: string, key: string) => key, displayText: (_: string, text: string) => text };
      if (!mocks.has(name)) mocks.set(name, new Proxy({}, { get: (target: any, key) => target[key] ??= function () {} }));
      return mocks.get(name);
    },
  });
  // Recorded on completion, so a write that does not wait for the one before it shows up.
  const record = (method: string, delayMs = 0) => async (value: unknown) => {
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    calls.push([method, value]);
  };
  control.testSelect({
    device: {}, restoreSettings: record("restoreSettings", 20), setActiveDpiStage: record("setActiveDpiStage"),
    setPollingRate: record("setPollingRate"), setLiftOffDistance: record("setLiftOffDistance"),
    setDpiStageCount: record("setDpiStageCount"), setDpiStageValue: record("setDpiStageValue"),
  }, structuredClone(status));
  scheduled.length = 0;
  return { control, calls, scheduled };
}

/** Applies the staged changes; `duringRestore` runs while the first write is still on its way. */
async function flash(control: any, scheduled: Array<() => void>, duringRestore?: () => void): Promise<void> {
  void control.flashPendingChanges();
  for (let round = 0; round < 20; round += 1) {
    for (const callback of scheduled.splice(0)) callback();
    await new Promise((resolve) => setTimeout(resolve, 5));
    if (round === 0) duringRestore?.();
  }
}

test("an imported backup replaces staged edits, shows its known values and restores the active stage", async () => {
  const { control, calls, scheduled } = harness();
  control.applyLiftOffDistance("High");
  assert.equal(pending.pendingChangeCount(), 1);
  control.importProfileKey(BACKUP);
  assert.deepEqual(pending.pendingChanges().map((change) => change.key), ["saved-settings", "dpi-active-stage"]);

  const shown = pending.withPendingChanges(structuredClone(STATUS) as never);
  // The controller runs in its own realm, whose arrays a strict comparison tells apart.
  assert.deepEqual([shown.dpi, [...shown.dpiStages!], shown.activeDpiStage, shown.pollingRateHz], [3200, [1600, 3200, 6400], 1, 500]);
  await flash(control, scheduled);
  assert.deepEqual(calls, [["restoreSettings", BACKUP_BACKUP], ["setActiveDpiStage", 1]]);
});

test("switching mice during a restore writes nothing to the new one", async () => {
  const { control, calls, scheduled } = harness();
  control.importProfileKey(BACKUP);
  const other: unknown[] = [];
  await flash(control, scheduled, () => control.testSelect(
    { device: {}, setActiveDpiStage: async (stage: number) => { other.push(stage); } }, structuredClone(STATUS)));
  assert.deepEqual(calls, [["restoreSettings", BACKUP_BACKUP]]);
  assert.deepEqual(other, []);
});

test("a stage count refused during a flash keeps the staged edits", () => {
  const { control } = harness({ status: {
    ...STATUS, dpiStages: [400], activeDpiStage: 0, ui: { dpiStageEditor: { countEditable: true, maxStages: 4 } },
  } as never });
  control.applyDpiStageCount(3);
  control.applyDpiStageValue(2, 1200);
  control.testSetSettingInProgress(true);
  control.applyDpiStageCount(1);
  assert.equal(pending.pendingChangeCount(), 2);
});

test("enlarging a one-stage backup keeps the selected stage through later edits", () => {
  const initial = {
    ...STATUS, dpiStages: [400, 800, 1600, 3200], activeDpiStage: 0,
    ui: { dpiStageEditor: { countEditable: true, maxStages: 4 } },
  };
  const single = profileKey.encodeProfileKey({
    ...STATUS, dpiStages: [1600], activeDpiStage: 0, savedSettings: BACKUP_BACKUP,
  } as never);
  const { control } = harness({ status: initial });
  control.importProfileKey(single);
  control.applyDpiStageCount(2);
  control.applyActiveDpiStage(1);
  control.applyDpiStageCount(3);
  assert.ok(pending.pendingChanges().some((change) => change.key === "dpi-active-stage"));
});

test("revising a staged stage count keeps the write order and a selection that is still valid", () => {
  const { control } = harness({ status: {
    ...STATUS, dpiStages: [400], activeDpiStage: 0, ui: { dpiStageEditor: { countEditable: true, maxStages: 4 } },
  } as never });
  control.applyDpiStageCount(3);
  control.applyActiveDpiStage(1);
  control.applyDpiStageCount(2);
  // The mouse still has one stage, so the second must exist before it is selected.
  assert.deepEqual(pending.pendingChangeBatches().map(([change]) => change!.key), ["dpi-stage-count", "dpi-active-stage"]);
});

test("taking back a staged stage drops the edits made to it", () => {
  const { control } = harness({ status: {
    ...STATUS, dpiStages: [400], activeDpiStage: 0, ui: { dpiStageEditor: { countEditable: true, maxStages: 4 } },
  } as never });
  control.applyDpiStageCount(3);
  control.applyDpiStageValue(1, 900);
  control.applyDpiStageValue(2, 1200);
  control.applyActiveDpiStage(2);
  assert.equal(pending.pendingChangeCount(), 4);
  control.applyDpiStageCount(2);
  assert.deepEqual(pending.pendingChanges().map((change) => change.key).sort(), ["dpi-stage-1", "dpi-stage-count"]);
});

test("an invalid backup leaves earlier staged edits untouched", () => {
  const { control, calls } = harness();
  control.applyLiftOffDistance("High");
  const bad = profileKey.encodeProfileKey({ ...STATUS, savedSettings: "not-json" } as never);
  control.importProfileKey(bad);
  assert.deepEqual(pending.pendingChanges().map((change) => change.key), ["lift-off-distance"]);
  assert.deepEqual(calls, []);
  assert.equal(control.testToasts().length, 1);
});

test("an edit staged after a backup is kept and written after it", async () => {
  const { control, calls, scheduled } = harness();
  control.importProfileKey(BACKUP);
  // Matches the mouse now, but not once the backup is on it.
  control.applyPollingRate(1000);
  assert.equal(pending.pendingChangeCount(), 3);
  assert.equal(pending.pendingChangeBatches()[0]![0]!.key, "saved-settings");
  assert.equal(pending.withPendingChanges(structuredClone(STATUS) as never).pollingRateHz, 1000);
  await flash(control, scheduled);
  assert.deepEqual(calls, [["restoreSettings", BACKUP_BACKUP], ["setActiveDpiStage", 1], ["setPollingRate", 1000]]);
});

test("an imported backup waits for Apply with instant flash on", async () => {
  const { control, calls, scheduled } = harness({ instantFlash: true });
  control.importProfileKey(BACKUP);
  // Enough rounds for a flash to pause, write and refresh, had one been queued.
  for (let round = 0; round < 10; round += 1) {
    for (const callback of scheduled.splice(0)) callback();
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(pending.pendingChangeCount(), 2);
  assert.deepEqual(calls, []);
});

test("an import during a flash leaves the staged edits alone", () => {
  const { control } = harness();
  control.applyLiftOffDistance("High");
  control.testSetSettingInProgress(true);
  control.importProfileKey(BACKUP);
  assert.deepEqual(pending.pendingChanges().map((change) => change.key.includes("saved")), [false]);
  assert.equal(control.testToasts().length, 0);
});

test("a key exported with edits staged matches the backup it carries", () => {
  const { control } = harness();
  control.applyPollingRate(500);
  const decoded = profileKey.decodeProfileKey(control.exportProfileKey());
  assert.ok(decoded.ok);
  assert.equal(decoded.payload.pollingRateHz, 1000);
});
