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
export function testDisconnect() {
  active = null;
  activeDevice = null;
  latestDeviceStatus = null;
}
export function testSetSettingInProgress(value) {
  settingInProgress = value;
}
export function testEndDeviceWrite() {
  endDeviceWrite();
}
export function testAttachPendingModelFlush() {
  onPendingChanges(() => {
    if (!hasPendingChanges()) flushPendingDeviceModel();
  });
}
export function testStashEverything() {
  return stashEverything();
}
export function testRestoreEverything(stash) {
  restoreEverything(stash);
}
export function testHoldGameProfileDraft(value) {
  gameProfileDraft = value ? { owner: {}, stash: { changes: [] }, touched: new Set(), rates: {}, held: {} } : null;
}
export function testGameProfileRestoreKey(device) {
  return gameProfileRestoreKey(device);
}
export function testBridgeLightspeedDevice(storageKey, key) {
  return new SharedLightspeedDevice(storageKey, "bridge", key);
}
export function testWebHidLightspeedDevice(storageKey) {
  return new SharedLightspeedDevice(storageKey);
}
export function testStagePending() {
  stagePendingChange({
    key: "deep-sleep",
    label: "Deep sleep",
    command: "Deep sleep",
    progress: "Deep sleep",
    preview: (status) => { status.deepSleepMinutes = 12; },
    apply: async () => {},
  });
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
      if (name.endsWith("i18n/index")) {
        return {
          t: (_locale: string, key: string) => key,
          tp: (_locale: string, key: string) => key,
          connectionLink: () => "wireless",
          connectionText: () => "Wireless",
          displayText: (_locale: string, value: string) => value,
          batteryStateText: (_locale: string, value: string) => value,
        };
      }
      if (name.endsWith("driver-classes")) {
        const driver = new Proxy({}, { get: (target: any, key) => target[key] ??= function () {} });
        return { ensureDriverModules: async () => driver, driverModules: () => driver };
      }
      if (name.endsWith("mouse-receivers")) {
        return {
          persistableDeviceKey: (device: { openMouseTransport?: string; key?: string; vendorId: number; productId: number; productName?: string }) => {
            if (device.openMouseTransport !== "bridge") return `${device.vendorId}:${device.productId}:${device.productName ?? ""}`;
            return device.key ? `bridge:${device.key}` : null;
          },
          receiverKey: () => "",
          forgetMouseReceiver() {},
          rememberMouseReceiver() {},
        };
      }
      if (name.endsWith("shared-lightspeed.ts") || name.endsWith("shared-lightspeed")) {
        class SharedLightspeedDevice {
          storageKey: string;
          openMouseTransport?: string;
          key?: string;
          constructor(storageKey: string, transport?: string, key?: string) {
            this.storageKey = storageKey;
            this.openMouseTransport = transport;
            this.key = key;
          }
        }
        return {
          SharedLightspeedDevice,
          closeSharedLightspeedReceivers() {},
          expandSharedLightspeed: async (devices: unknown) => devices,
          forgetSharedLightspeedInterface() {},
          isSharedLightspeedReceiver: () => false,
          onSharedLightspeedChange() {},
          retrySharedLightspeedDevice: async () => false,
        };
      }
      if (name.endsWith("shared-models")) {
        return {
          applySharedModelOverride: (value: unknown) => value,
          loadSelectedDeviceModel: () => null,
          sharedModelDpiLimits: () => undefined,
          sharedModelDpiOptions: (options: number[]) => options,
          saveSelectedDeviceModel: () => true,
          sharedModelFamilyOf: (value: { ui?: { sharedModelFamily?: string; family?: string } } | null) => value?.ui?.sharedModelFamily ?? value?.ui?.family,
        };
      }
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

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let i = 0; i < 50; i += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.fail("timed out waiting for the controller to become idle");
}

test("a disconnect during the shared-model re-read does not restore the old status", async () => {
  const control = controllerHarness();
  let finishRead: (value: typeof status) => void = () => {};
  let secondReadStarted: () => void = () => {};
  const started = new Promise<void>((resolve) => { secondReadStarted = resolve; });
  const secondRead = new Promise<typeof status>((resolve) => { finishRead = resolve; });
  let reads = 0;
  const client = {
    device: {},
    getSharedModelFamily: () => "attackshark-1d57",
    setSharedModel() {},
    getDpiOptions: async () => [800, 1600],
    readStatus: async () => {
      reads += 1;
      if (reads === 1) return status;
      secondReadStarted();
      return secondRead;
    },
  };
  control.testSelect(client, status);

  const refresh = control.refreshDeviceStatus();
  await started;
  control.testDisconnect();
  finishRead({ ...status, dpi: 3200 });
  await refresh;
  assert.equal(control.getSnapshot().status, null);
  assert.equal(control.getSnapshot().hasActiveDevice, false);
});

test("an unchanged refresh does not redraw the page", async () => {
  const control = controllerHarness();
  let finish: (value: typeof status) => void = () => {};
  const reading = new Promise<typeof status>((resolve) => { finish = resolve; });
  const client = {
    device: {},
    readStatus: async () => reading,
  };
  control.testSelect(client, status);
  let redraws = 0;
  control.subscribe(() => { redraws += 1; });

  const refresh = control.refreshDeviceStatus();
  assert.equal(control.getSnapshot().refreshInProgress, true);
  assert.equal(redraws, 0);

  finish(status);
  await refresh;
  assert.equal(control.getSnapshot().refreshInProgress, false);
  assert.equal(redraws, 0);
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
  assert.equal(control.getSnapshot().selectedDeviceModel, "Attack Shark X3");

  finish(status);
  await refresh;
  assert.equal(selected, "Attack Shark X3");
  await waitFor(() => control.getSnapshot().refreshInProgress === false && control.getSnapshot().dpiOptions?.length === 2);
  assert.deepEqual([...control.getSnapshot().dpiOptions], [800, 1600]);
  assert.equal(control.getSnapshot().status?.dpi, 1600);
});

test("a later Auto choice during a refresh replaces a queued model", async () => {
  const control = controllerHarness();
  let finish: (value: typeof status) => void = () => {};
  const reading = new Promise<typeof status>((resolve) => { finish = resolve; });
  let reads = 0;
  let selected: string | null | undefined;
  const client = {
    device: {},
    readStatus: async () => {
      reads += 1;
      return reads === 1 ? reading : status;
    },
    getDpiOptions: async () => [800, 1600],
    setSharedModel: (model: string | null) => { selected = model; },
  };
  control.testSelect(client, status);

  const refresh = control.refreshDeviceStatus();
  control.setDeviceModel("attackshark-1d57", "Attack Shark X6");
  assert.equal(control.getSnapshot().selectedDeviceModel, "Attack Shark X6");
  control.setDeviceModel("attackshark-1d57", null);
  assert.equal(control.getSnapshot().selectedDeviceModel, null);

  finish(status);
  await refresh;
  assert.equal(selected, null);
  await waitFor(() => control.getSnapshot().refreshInProgress === false && control.getSnapshot().dpiOptions?.length === 2);
  assert.deepEqual([...control.getSnapshot().dpiOptions], [800, 1600]);
  assert.equal(control.getSnapshot().status?.dpi, 1600);
});

test("a queued model waits for a setting write and then applies", async () => {
  const control = controllerHarness();
  let finish: (value: typeof status) => void = () => {};
  const reading = new Promise<typeof status>((resolve) => { finish = resolve; });
  let reads = 0;
  let selected: string | null | undefined;
  const client = {
    device: {},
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
  control.testSetSettingInProgress(true);

  finish(status);
  await refresh;
  assert.equal(selected, undefined);

  control.testEndDeviceWrite();
  assert.equal(selected, "Attack Shark X3");
  await waitFor(() => control.getSnapshot().dpiOptions?.length === 2);
  assert.deepEqual([...control.getSnapshot().dpiOptions], [800, 1600]);
});

test("a queued model is not applied to a replacement mouse", async () => {
  const control = controllerHarness();
  let finish: (value: typeof status) => void = () => {};
  const reading = new Promise<typeof status>((resolve) => { finish = resolve; });
  let selected: string | null | undefined;
  const original = {
    device: { id: "original" },
    readStatus: async () => reading,
    getDpiOptions: async () => [800, 1600],
    setSharedModel: (model: string | null) => { selected = model; },
  };
  const replacement = {
    device: { id: "replacement" },
    readStatus: async () => status,
    getDpiOptions: async () => [400, 800],
    setSharedModel: (model: string | null) => { selected = model; },
  };
  control.testSelect(original, status);

  const refresh = control.refreshDeviceStatus();
  control.setDeviceModel("attackshark-1d57", "Attack Shark X3");
  control.testSelect(replacement, status);

  finish(status);
  await refresh;
  assert.equal(selected, undefined);
  await waitFor(() => control.getSnapshot().refreshInProgress === false);
});

test("a model change is refused while a deep-sleep edit is staged", async () => {
  const control = controllerHarness();
  let selected: string | null | undefined;
  const client = {
    device: {},
    readStatus: async () => status,
    getDpiOptions: async () => [800, 1600],
    setSharedModel: (model: string | null) => { selected = model; },
  };
  control.testSelect(client, { ...status, deepSleepMinutes: 10 });
  control.testStagePending();
  try {
    assert.equal(control.getSnapshot().pending.count, 1);
    control.setDeviceModel("attackshark-1d57", "Attack Shark R1");
    assert.equal(selected, undefined);
  } finally {
    pending.clearPendingChanges();
  }
});

test("a queued model waits until staged edits are discarded", async () => {
  const control = controllerHarness();
  let finish: (value: typeof status) => void = () => {};
  const reading = new Promise<typeof status>((resolve) => { finish = resolve; });
  let reads = 0;
  let selected: string | null | undefined;
  const client = {
    device: {},
    readStatus: async () => {
      reads += 1;
      return reads === 1 ? reading : status;
    },
    getDpiOptions: async () => [800, 1600],
    setSharedModel: (model: string | null) => { selected = model; },
  };
  control.testSelect(client, { ...status, deepSleepMinutes: 10 });

  const refresh = control.refreshDeviceStatus();
  control.setDeviceModel("attackshark-1d57", "Attack Shark X3");
  control.testStagePending();
  try {
    finish(status);
    await refresh;
    assert.equal(selected, undefined);

    control.revertPendingChanges();
    assert.equal(selected, "Attack Shark X3");
    await waitFor(() => control.getSnapshot().refreshInProgress === false && control.getSnapshot().dpiOptions?.length === 2);
    assert.deepEqual([...control.getSnapshot().dpiOptions], [800, 1600]);
  } finally {
    pending.clearPendingChanges();
  }
});

test("a queued model stays put while a game-profile draft stashes staged edits", async () => {
  const control = controllerHarness();
  let finish: (value: typeof status) => void = () => {};
  const reading = new Promise<typeof status>((resolve) => { finish = resolve; });
  let reads = 0;
  let selected: string | null | undefined;
  const client = {
    device: {},
    readStatus: async () => {
      reads += 1;
      return reads === 1 ? reading : status;
    },
    getDpiOptions: async () => [800, 1600],
    setSharedModel: (model: string | null) => { selected = model; },
  };
  control.testSelect(client, { ...status, deepSleepMinutes: 10 });
  control.testAttachPendingModelFlush();

  const refresh = control.refreshDeviceStatus();
  control.setDeviceModel("attackshark-1d57", "Attack Shark X3");
  control.testStagePending();
  try {
    finish(status);
    await refresh;
    assert.equal(selected, undefined);

    const stash = control.testStashEverything();
    assert.equal(control.getSnapshot().pending.count, 0);
    assert.equal(selected, undefined);
    control.testHoldGameProfileDraft(true);
    control.setDeviceModel("attackshark-1d57", "Attack Shark R1");
    assert.equal(selected, undefined);

    control.testHoldGameProfileDraft(false);
    control.testRestoreEverything(stash);
    assert.equal(control.getSnapshot().pending.count, 1);
    assert.equal(selected, undefined);

    control.revertPendingChanges();
    assert.equal(selected, "Attack Shark X3");
    await waitFor(() => control.getSnapshot().refreshInProgress === false && control.getSnapshot().dpiOptions?.length === 2);
  } finally {
    control.testHoldGameProfileDraft(false);
    pending.clearPendingChanges();
  }
});

test("a failed model read restores the last confirmed model", async () => {
  const control = controllerHarness();
  const models: Array<string | null> = [];
  const client = {
    device: {},
    readStatus: async () => { throw new Error("offline"); },
    getDpiOptions: async () => [800, 1600],
    setSharedModel: (model: string | null) => { models.push(model); },
  };
  control.testSelect(client, status);

  control.setDeviceModel("attackshark-1d57", "Attack Shark X3");
  await waitFor(() => control.getSnapshot().refreshInProgress === false);
  assert.deepEqual(models, ["Attack Shark X3", null]);
  assert.equal(control.getSnapshot().status?.name, "Attack Shark X3");
});

test("a class client keeps this when the shared model changes", async () => {
  const control = controllerHarness();
  class AttackSharkClient {
    device = {};
    family = "1d57-x11";
    selected: string | null = null;
    setSharedModel(model: string | null) {
      if (this.family !== "1d57-x11") return;
      this.selected = model;
    }
    async readStatus() { return status; }
    async getDpiOptions() { return [800, 1600]; }
  }
  const client = new AttackSharkClient();
  control.testSelect(client, status);

  control.setDeviceModel("attackshark-1d57", "Attack Shark X3");
  assert.equal(client.selected, "Attack Shark X3");
  await waitFor(() => control.getSnapshot().refreshInProgress === false && control.getSnapshot().dpiOptions?.length === 2);
});

test("Apply now restore keys keep two Bridge Lightspeed endpoints apart", () => {
  const control = controllerHarness();
  const receiver = "hid-046dc547-aaaaaaaa";
  const first = control.testBridgeLightspeedDevice(`lightspeed:bridge:${receiver}:slot:1:mouse:1`, receiver);
  const second = control.testBridgeLightspeedDevice(`lightspeed:bridge:${receiver}:slot:2:mouse:2`, receiver);
  assert.notEqual(control.testGameProfileRestoreKey(first), control.testGameProfileRestoreKey(second));
  assert.equal(control.testGameProfileRestoreKey(first), first.storageKey);
});

test("Apply now restore keys follow a reconstructed WebHID Lightspeed endpoint", () => {
  const control = controllerHarness();
  const storageKey = "lightspeed:1133:50475:1:slot:1:mouse:1";
  const original = control.testWebHidLightspeedDevice(storageKey);
  const replacement = control.testWebHidLightspeedDevice(storageKey);
  assert.equal(control.testGameProfileRestoreKey(original), storageKey);
  assert.equal(control.testGameProfileRestoreKey(replacement), storageKey);
});
