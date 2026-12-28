import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import vm from "node:vm";
import ts from "typescript";
import * as pending from "./pending-changes.ts";

function controllerHarness() {
  const exports: any = {};
  const mocks = new Map();
  const source = readFileSync(new URL("./controller.ts", import.meta.url), "utf8")
    .replaceAll("import.meta.env", "({ DEV: false })") + `
export { activateClient, refreshStatus, showDisconnectedState };
export function testStatus() { return latestDeviceStatus; }
export function testDpiOptions() { return dpiOptions; }
applyStatus = (status) => { latestDeviceStatus = status; };
refreshSidebar = async () => {};
startAutomaticRefresh = () => {};
`;
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const localStorage = { getItem: () => null, setItem() {} };
  const modules = new Proxy<Record<PropertyKey, unknown>>({}, {
    get: (target, key) => key === "then" ? undefined : target[key] ??= function () {},
  });
  vm.runInNewContext(code, {
    exports, structuredClone, document: {}, localStorage,
    __BUILD_CHANNEL__: "stable", __BUILD_ID__: "test", __APP_VERSION__: "test",
    navigator: { locks: { request: async (_name: string, _options: object, read: (lock: object) => unknown) => read({}) } },
    window: { localStorage, setTimeout: () => 1, clearTimeout() {} },
    require(name: string) {
      if (name.endsWith("pending-changes")) return pending;
      if (name.endsWith("driver-classes")) {
        return { driverModules: () => modules, ensureDriverModules: async () => modules };
      }
      if (name.endsWith("interface-preferences")) return { loadInterfacePreferences: () => ({ locale: "en" }) };
      if (name.endsWith("i18n/index")) return { t: (_locale: string, key: string) => key, tp: (_locale: string, key: string) => key };
      if (!mocks.has(name)) mocks.set(name, new Proxy({}, { get: (target: any, key) => target[key] ??= function () {} }));
      return mocks.get(name);
    },
  });
  return exports;
}

function receiverStatus(ready: boolean, dpi = 0) {
  return { name: "Attack Shark X11", dpi, ui: { x11ConfigurationAvailable: true, x11AutoReadReady: ready } };
}

test("X11 loads automatically on connect and shares that read with an explicit request", async () => {
  const control = controllerHarness();
  let reads = 0;
  let dpi = 0;
  let finish = () => {};
  const reading = new Promise<void>((resolve) => { finish = resolve; });
  const client = {
    device: {},
    getDpiOptions: () => [800],
    readStatus: async () => receiverStatus(true, dpi),
    async readX11Configuration() {
      reads++;
      await reading;
      dpi = 800;
      return receiverStatus(true, dpi);
    },
  };

  await control.activateClient(client);
  assert.equal(reads, 1);
  const explicitLoad = control.loadX11Settings();
  finish();
  assert.equal(await explicitLoad, true);
  assert.equal(control.testStatus().dpi, 800);
  await control.refreshStatus();
  await control.refreshStatus();
  assert.equal(reads, 1);

  control.showDisconnectedState();
  await control.activateClient(client);
  await setImmediate();
  assert.equal(reads, 2);
});

test("X11 waits for receiver activity and leaves a failed connection read available for manual retry", async () => {
  const control = controllerHarness();
  let ready = false;
  let reads = 0;
  const client = {
    device: {},
    getDpiOptions: () => [800],
    readStatus: async () => receiverStatus(ready),
    async readX11Configuration() {
      if (++reads === 1) throw new Error("Receiver timed out");
      return receiverStatus(ready, 800);
    },
  };

  await control.activateClient(client);
  await setImmediate();
  assert.equal(reads, 0);
  ready = true;
  await control.refreshStatus();
  await setImmediate();
  assert.equal(reads, 1);
  await control.refreshStatus();
  await setImmediate();
  assert.equal(reads, 1);
  assert.equal(await control.loadX11Settings(), true);
  assert.equal(reads, 2);
});

test("the DPI choices follow the model the loaded settings identify", async () => {
  const control = controllerHarness();
  let identified = false;
  const client = {
    device: {},
    getDpiOptions: () => identified ? [400, 18000] : [50],
    readStatus: async () => receiverStatus(false),
    async readX11Configuration() {
      identified = true;
      return receiverStatus(false, 800);
    },
  };
  await control.activateClient(client);
  assert.deepEqual([...control.testDpiOptions()], [50]);
  assert.equal(await control.loadX11Settings(), true);
  assert.deepEqual([...control.testDpiOptions()], [400, 18000]);
});
