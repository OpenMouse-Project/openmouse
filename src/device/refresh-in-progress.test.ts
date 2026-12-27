import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as pending from "./pending-changes.ts";

function controllerHarness() {
  const exports: any = {};
  const mocks = new Map();
  const source = readFileSync(new URL("./controller.ts", import.meta.url), "utf8")
    .replaceAll("import.meta.env", "({ DEV: false })") + `
export function testSelect(client, status) {
  active = client;
  activeDevice = client.device;
  latestDeviceStatus = status;
  lastRenderedStatusKey = JSON.stringify(status);
}
`;
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const localStorage = { getItem: () => null, setItem() {} };
  vm.runInNewContext(code, {
    exports, structuredClone, document: {}, localStorage,
    __BUILD_CHANNEL__: "stable", __BUILD_ID__: "test", __APP_VERSION__: "test",
    navigator: {},
    window: { localStorage, setTimeout: () => 1, clearTimeout() {} },
    require(name: string) {
      if (name.endsWith("pending-changes")) return pending;
      if (name.endsWith("interface-preferences")) return { loadInterfacePreferences: () => ({ locale: "en", reducedMotion: false }) };
      if (name.endsWith("i18n/index")) return { t: (_locale: string, key: string) => key, tp: (_locale: string, key: string) => key };
      if (!mocks.has(name)) mocks.set(name, new Proxy({}, { get: (target: any, key) => target[key] ??= function () {} }));
      return mocks.get(name);
    },
  });
  return exports;
}

const status = {
  brand: "Attack Shark",
  name: "Attack Shark X3",
  dpi: 1600,
  pollingRateHz: 1000,
  batteryPercent: null,
  batteryState: "Unknown",
  activeProfile: 1,
  connectionType: "Wireless",
  ui: { family: "attackshark", sharedModelFamily: "attackshark-1d57" },
};

test("an unchanged refresh republishes the snapshot after the model selector was disabled", async () => {
  const control = controllerHarness();
  let finish: (value: typeof status) => void = () => {};
  const reading = new Promise<typeof status>((resolve) => { finish = resolve; });
  const client = {
    device: {},
    readStatus: async () => reading,
  };
  control.testSelect(client, status);

  const refresh = control.refreshDeviceStatus();
  assert.equal(control.getSnapshot().refreshInProgress, true);

  finish(status);
  await refresh;
  assert.equal(control.getSnapshot().refreshInProgress, false);
});

test("a model choice made during a refresh is applied after the read finishes", async () => {
  const control = controllerHarness();
  let finish: (value: typeof status) => void = () => {};
  const reading = new Promise<typeof status>((resolve) => { finish = resolve; });
  let reads = 0;
  let selected: string | null | undefined;
  const device = {};
  const client = {
    device,
    readStatus: async () => {
      reads += 1;
      return reads === 1 ? reading : status;
    },
    getDpiOptions: async () => [800, 1600],
    setSharedModel: (model: string | null) => { selected = model; },
  };
  control.testSelect(client, status);

  const refresh = control.refreshDeviceStatus();
  control.setDeviceModel("attackshark-1d57", "Attack Shark X3");
  assert.equal(selected, undefined);

  finish(status);
  await refresh;
  assert.equal(selected, "Attack Shark X3");
});
