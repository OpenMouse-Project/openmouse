import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as pending from "./pending-changes.ts";
import * as snapshots from "./game-profile-snapshot.ts";

/**
 * Dispatch-level coverage for the three profile actions (copy, restore the
 * active profile, factory reset).
 *
 * `test/harpe-profile-ops.test.ts` already drives the device writes below this
 * layer. What it cannot see is the layer above: the order of the guards, the
 * status line each branch leaves behind, the toast, and the `finally` that
 * clears the busy flag and refreshes. That code lives in `asus-actions.ts`, so
 * this harness loads the real controller and swaps only the profile operations.
 *
 * The harness runs the controller in its own realm, which means `Error` has to
 * be handed to it: a host-realm error is not an `instanceof` the context's own
 * `Error`, so without it `error instanceof Error` silently reads false and the
 * toast loses the device's message. Passing the host `Error` in keeps the
 * realm boundary from changing behaviour that production has only in one realm.
 */
function loadAsusActions(): any {
  const source = readFileSync(new URL("./asus-actions.ts", import.meta.url), "utf8");
  const exports: any = {};
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  // `asus-actions.ts` runs in its own realm here, so it gets the host `Error`
  // too — see the note above on why `instanceof` needs it.
  vm.runInNewContext(code, { exports, module: { exports }, require: () => ({}), console, structuredClone, Error });
  return exports;
}

type ProfileOps = {
  copyAsusProfile(args: any, target: number): Promise<any>;
  resetActiveAsusProfile(args: any): Promise<any>;
  factoryResetAsusProfiles(args: any): Promise<void>;
};

function harness(overrides: Partial<ProfileOps> = {}) {
  pending.clearPendingChanges();
  const calls = { copy: [] as any[], reset: [] as any[], factory: [] as any[] };
  const exports: any = {};
  const mocks = new Map();
  const asusActions = loadAsusActions();
  const profileOps: ProfileOps = {
    copyAsusProfile: async (args, target) => {
      calls.copy.push({ args, target });
      return { ok: true, from: 1, to: target, syncEnabled: false };
    },
    resetActiveAsusProfile: async (args) => {
      calls.reset.push(args);
      return { ok: true, profile: 2, syncEnabled: false };
    },
    factoryResetAsusProfiles: async (args) => {
      calls.factory.push(args);
    },
    ...overrides,
  };
  const source = readFileSync(new URL("./controller.ts", import.meta.url), "utf8")
    .replaceAll("import.meta.env", "({ DEV: false })") + `
export function testSelectProfileClient(client) { clearActiveClients(); active = client; activeDevice = client.device ?? null; latestDeviceStatus = null; settingInProgress = false; }
export function testSetSettingInProgress(value) { settingInProgress = value; }
export function testSettingInProgress() { return settingInProgress; }
export function testSetGameProfileDraft(value) { gameProfileDraft = value; }
export function testReadStatus() { return readStatus; }
export function testToasts() { return toasts; }
`;
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const localStorage = { getItem: () => null };
  const context = {
    exports,
    // See the note above: the context needs the host Error for `instanceof`.
    Error,
    structuredClone,
    __BUILD_CHANNEL__: "stable",
    __BUILD_ID__: "test",
    __APP_VERSION__: "test",
    localStorage,
    window: { localStorage, setTimeout: () => 1, clearTimeout() {} },
    setTimeout,
    clearTimeout,
    console,
    require: (name: string) => {
      if (name.endsWith("pending-changes")) return pending;
      if (name.endsWith("game-profile-snapshot")) return snapshots;
      if (name.includes("asus-actions")) return asusActions;
      if (name.includes("asus-profile-ops")) return profileOps;
      if (name.endsWith("interface-preferences")) return { loadInterfacePreferences: () => ({ locale: "en", reducedMotion: false }) };
      if (name.endsWith("i18n/index")) return { t: (_locale: string, key: string) => key, tp: (_locale: string, key: string) => key, displayText: (_locale: string, text: string) => text };
      if (!mocks.has(name)) mocks.set(name, new Proxy({}, { get: (target: any, key) => target[key] ??= function () {} }));
      return mocks.get(name);
    },
  };
  vm.runInNewContext(code, context);
  return { control: exports, calls };
}

/** A client the profile-ops narrowing accepts; `pollIntervalMs: 0` keeps the
 * refresh the `finally` fires from reading a status this fake cannot answer. */
function profileClient(extra: Record<string, unknown> = {}) {
  return {
    device: {},
    pollIntervalMs: 0,
    factoryReset: async () => {},
    setProfile: async () => {},
    setDpiStageValue: async () => {},
    setLighting: async () => {},
    resetButtonBindings: async () => {},
    ...extra,
  };
}

function stagedChange() {
  return { key: "stage", label: "stage", command: "stage", progress: "stage", apply: async () => {} };
}

test("copying a profile reports the copy and clears the busy flag", async () => {
  const { control, calls } = harness();
  control.testSelectProfileClient(profileClient());

  assert.equal(await control.copyAsusProfileTo(3), true);
  assert.equal(control.testReadStatus(), "prof.ops.copied");
  assert.equal(control.testSettingInProgress(), false);
  const toasts = control.testToasts();
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].kind, "success");
  assert.equal(toasts[0].title, "prof.ops.copied");
  assert.equal(toasts[0].detail, undefined);
  assert.equal(calls.copy.length, 1);
  assert.equal(calls.copy[0].target, 3);
});

test("a copy the driver refuses reports the invalid target and toasts nothing", async () => {
  const { control } = harness({ copyAsusProfile: async () => ({ ok: false, from: 0, to: 0, syncEnabled: false }) });
  control.testSelectProfileClient(profileClient());

  assert.equal(await control.copyAsusProfileTo(9), false);
  assert.equal(control.testReadStatus(), "prof.ops.invalidTarget");
  assert.equal(control.testToasts().length, 0);
  assert.equal(control.testSettingInProgress(), false);
});

test("a copy with lighting sync on says the sync was skipped", async () => {
  const { control } = harness({ copyAsusProfile: async () => ({ ok: true, from: 2, to: 4, syncEnabled: true }) });
  control.testSelectProfileClient(profileClient());

  assert.equal(await control.copyAsusProfileTo(4), true);
  assert.equal(control.testToasts()[0].detail, "prof.ops.syncSkipped");
});

test("a client without the profile surface is refused before anything is staged", async () => {
  const { control, calls } = harness();
  control.testSelectProfileClient({ device: {}, pollIntervalMs: 0 });

  assert.equal(await control.copyAsusProfileTo(3), false);
  assert.equal(await control.resetAsusProfileDefaults(), false);
  assert.equal(await control.factoryResetAsusProfiles(), false);
  assert.equal(control.testReadStatus(), "asus.notSupported");
  assert.equal(calls.copy.length + calls.reset.length + calls.factory.length, 0);
  assert.equal(control.testToasts().length, 0);
});

test("a staged change blocks every profile action before the device write", async () => {
  const { control, calls } = harness();
  control.testSelectProfileClient(profileClient());
  pending.stagePendingChange(stagedChange());

  assert.equal(await control.copyAsusProfileTo(3), false);
  assert.equal(await control.resetAsusProfileDefaults(), false);
  assert.equal(await control.factoryResetAsusProfiles(), false);
  assert.equal(control.testReadStatus(), "prof.ops.pendingBlock");
  assert.equal(calls.copy.length + calls.reset.length + calls.factory.length, 0);
  assert.equal(control.testSettingInProgress(), false);
});

test("an open game-profile draft blocks the profile actions the same way", async () => {
  const { control, calls } = harness();
  control.testSelectProfileClient(profileClient());
  control.testSetGameProfileDraft({ rates: {} });

  assert.equal(await control.copyAsusProfileTo(3), false);
  assert.equal(control.testReadStatus(), "prof.ops.pendingBlock");
  assert.equal(calls.copy.length, 0);
});

test("a profile action started while one is in flight is refused", async () => {
  const { control, calls } = harness();
  control.testSelectProfileClient(profileClient());
  control.testSetSettingInProgress(true);

  assert.equal(await control.copyAsusProfileTo(3), false);
  assert.equal(control.testReadStatus(), "ctl.waitFlash");
  assert.equal(calls.copy.length, 0);
});

test("restoring the active profile reports the profile number", async () => {
  const { control, calls } = harness();
  control.testSelectProfileClient(profileClient());

  assert.equal(await control.resetAsusProfileDefaults(), true);
  assert.equal(control.testReadStatus(), "prof.ops.restored");
  assert.equal(control.testToasts()[0].title, "prof.ops.restored");
  assert.equal(control.testSettingInProgress(), false);
  assert.equal(calls.reset.length, 1);
  assert.deepEqual(Object.keys(calls.reset[0]).sort(), ["client", "deviceKey", "legacyDeviceKey"]);
  assert.equal(typeof calls.reset[0].deviceKey, "string");
});

test("a factory reset rewrites the records under both device keys and reports it", async () => {
  const { control, calls } = harness();
  control.testSelectProfileClient(profileClient());

  assert.equal(await control.factoryResetAsusProfiles(), true);
  assert.equal(control.testReadStatus(), "prof.ops.restoredAll");
  assert.equal(control.testToasts()[0].title, "prof.ops.restoredAll");
  assert.equal(control.testSettingInProgress(), false);
  assert.equal(calls.factory.length, 1);
  const keys = calls.factory[0].deviceKeys as string[];
  assert.equal(keys.length, 2);
  assert.ok(keys.every((key) => typeof key === "string" && key.length > 0));
  // The write-only record key falls back to the legacy key when it has none.
  assert.equal(keys[0], keys[1]);
});

test("a failing profile action keeps the device message in the toast", async () => {
  const { control } = harness({ factoryResetAsusProfiles: async () => { throw new Error("device refused the frame"); } });
  control.testSelectProfileClient(profileClient());

  assert.equal(await control.factoryResetAsusProfiles(), false);
  const toasts = control.testToasts();
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].kind, "error");
  assert.equal(toasts[0].title, "prof.ops.failed");
  assert.equal(toasts[0].detail, "device refused the frame");
  assert.equal(control.testSettingInProgress(), false);
});
