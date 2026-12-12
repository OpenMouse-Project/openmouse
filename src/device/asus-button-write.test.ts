import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as pending from "./pending-changes.ts";
import * as snapshots from "./game-profile-snapshot.ts";

/**
 * The five ASUS actions live in `asus-actions.ts` now, so the harness has to
 * load that file for real instead of stubbing it like the controller's other
 * dependencies. It takes everything it needs through `AsusDeps` and imports
 * nothing at runtime, which is why it can run on its own here.
 *
 * Both realms get the host `Error`: each `runInNewContext` has its own, so a
 * host-thrown error is not an `instanceof` the context's constructor and
 * `error instanceof Error` reads false while the code in production has one
 * realm. Without this the toasts lose the device's message and the assertions
 * below could not check it.
 */
function loadAsusActions(): any {
  const source = readFileSync(new URL("./asus-actions.ts", import.meta.url), "utf8");
  const exports: any = {};
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, module: { exports }, require: () => ({}), console, structuredClone, Error });
  return exports;
}

function harness() {
  pending.clearPendingChanges();
  const exports: any = {};
  const mocks = new Map();
  const asusActions = loadAsusActions();
  const source = readFileSync(new URL("./controller.ts", import.meta.url), "utf8")
    .replaceAll("import.meta.env", "({ DEV: false })") + `
export function testSelectButtonClient(client) { clearActiveClients(); active = client; activeDevice = client.device ?? null; latestDeviceStatus = null; settingInProgress = false; }
export function testSettingInProgress() { return settingInProgress; }
export function testToasts() { return toasts; }
`;
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const localStorage = { getItem: () => null };
  const context = { exports, Error, structuredClone, __BUILD_CHANNEL__: "stable", __BUILD_ID__: "test", __APP_VERSION__: "test", localStorage, window: { localStorage, setTimeout: () => 1, clearTimeout() {} },   setTimeout, clearTimeout, console, require: (name: string) => {
    if (name.endsWith("pending-changes")) return pending;
    if (name.endsWith("game-profile-snapshot")) return snapshots;
    if (name.includes("asus-actions")) return asusActions;
    if (name.endsWith("interface-preferences")) return { loadInterfacePreferences: () => ({ locale: "en", reducedMotion: false }) };
    if (name.endsWith("i18n/index")) return { t: (_locale: string, key: string) => key, tp: (_locale: string, key: string) => key, displayText: (_locale: string, text: string) => text };
    if (!mocks.has(name)) mocks.set(name, new Proxy({}, { get: (target: any, key) => target[key] ??= function () {} }));
    return mocks.get(name);
  } };
  vm.runInNewContext(code, context);
  return exports;
}

function buttonClient(write: () => Promise<void>) {
  return { device: {}, setButtonBinding: write, resetButtonBindings: async () => {} };
}

test("a successful button write reports true and leaves no busy state", async () => {
  const control = harness();
  control.testSelectButtonClient(buttonClient(async () => {}));

  assert.equal(await control.applyAsusButtonBinding("back", { type: "default" }), true);
  assert.equal(control.testSettingInProgress(), false);
  assert.equal(control.testToasts().length, 0);
});

test("a rejected button write reports false, raises a toast and clears the busy flag", async () => {
  const control = harness();
  control.testSelectButtonClient(buttonClient(async () => {
    throw new Error("device rejected the frame");
  }));

  assert.equal(await control.applyAsusButtonBinding("back", { type: "default" }), false);
  assert.equal(control.testSettingInProgress(), false);
  const toasts = control.testToasts();
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].kind, "error");
  assert.equal(toasts[0].title, "asus.saveFailed");
  assert.equal(toasts[0].detail, "device rejected the frame");
});

test("a device without button remapping reports false without starting a write", async () => {
  const control = harness();
  control.testSelectButtonClient({ device: {} });

  assert.equal(await control.applyAsusButtonBinding("back", { type: "default" }), false);
  assert.equal(control.testSettingInProgress(), false);
});

test("a second write while one is in flight is refused without touching the device", async () => {
  const control = harness();
  let writes = 0;
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  control.testSelectButtonClient(buttonClient(async () => {
    writes += 1;
    await gate;
  }));

  const first = control.applyAsusButtonBinding("back", { type: "default" });
  assert.equal(await control.applyAsusButtonBinding("back", { type: "disabled" }), false);
  release();
  assert.equal(await first, true);
  assert.equal(writes, 1);
  assert.equal(control.testSettingInProgress(), false);
});

test("resetting all buttons succeeds, including the locked left click", async () => {
  const control = harness();
  let resets = 0;
  control.testSelectButtonClient({
    device: {},
    setButtonBinding: async () => ({ type: "default" }),
    resetButtonBindings: async () => { resets += 1; },
  });

  assert.equal(await control.resetAsusButtonBindings(), true);
  assert.equal(resets, 1);
  assert.equal(control.testSettingInProgress(), false);
});

test("a rejected reset reports false and clears the busy flag", async () => {
  const control = harness();
  control.testSelectButtonClient({
    device: {},
    setButtonBinding: async () => ({ type: "default" }),
    resetButtonBindings: async () => { throw new Error("save failed"); },
  });

  assert.equal(await control.resetAsusButtonBindings(), false);
  assert.equal(control.testSettingInProgress(), false);
  const toasts = control.testToasts();
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].title, "asus.saveFailed");
  assert.equal(toasts[0].detail, "save failed");
});
