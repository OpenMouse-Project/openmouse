import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import {
  AttackSharkHidClient,
  resetAttackSharkX11DpiState,
  resetAttackSharkX11RuntimeState,
  resetAttackSharkX3State,
} from "@openmouse/protocol/drivers/attackshark/hid";
import * as pending from "./pending-changes.ts";
import * as sharedModels from "./shared-models.ts";

type Listener = (event: { reportId: number; data: DataView }) => void;

function fakeDevice(productId: number) {
  const sent: { reportId: number; data: number[] }[] = [];
  let listener: Listener | undefined;
  const unit = {
    vendorId: 0x1d57,
    productId,
    productName: "2.4G Wireless Device",
    collections: [],
    opened: false,
    open() { (this as { opened: boolean }).opened = true; return Promise.resolve(); },
    close() { return Promise.resolve(); },
    sendFeatureReport(reportId: number, data: BufferSource) {
      sent.push({ reportId, data: [...new Uint8Array(data as ArrayBuffer)] });
      return Promise.resolve();
    },
    receiveFeatureReport() {
      return Promise.reject(new Error("no read-back"));
    },
    addEventListener(_type: string, next: Listener) { listener = next; },
    removeEventListener() { listener = undefined; },
  } as unknown as HIDDevice;
  const push = (bytes: number[]) => listener?.({ reportId: 0, data: new DataView(new Uint8Array(bytes).buffer) });
  return { unit, sent, push };
}

function controllerHarness(storage: Map<string, string>) {
  const exports: Record<string, unknown> = {};
  const mocks = new Map<string, unknown>();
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
  const localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  };
  vm.runInNewContext(code, {
    exports, structuredClone, document: {}, localStorage,
    __BUILD_CHANNEL__: "stable", __BUILD_ID__: "test", __APP_VERSION__: "test",
    navigator: {},
    window: { localStorage, setTimeout, clearTimeout },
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
        const driver = new Proxy({}, { get: (target: Record<string, unknown>, key: string) => target[key] ??= function () {} });
        return { ensureDriverModules: async () => driver, driverModules: () => driver };
      }
      if (name.endsWith("mouse-receivers")) {
        return {
          persistableDeviceKey: (device: { vendorId: number; productId: number; productName?: string }) =>
            `${device.vendorId}:${device.productId}:${device.productName ?? ""}`,
          receiverKey: () => "",
          forgetMouseReceiver() {},
          rememberMouseReceiver() {},
        };
      }
      if (name.endsWith("shared-lightspeed.ts") || name.endsWith("shared-lightspeed")) {
        class SharedLightspeedDevice {}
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
      if (name.endsWith("shared-models")) return sharedModels;
      if (!mocks.has(name)) mocks.set(name, new Proxy({}, { get: (target: Record<string, unknown>, key: string) => target[key] ??= function () {} }));
      return mocks.get(name);
    },
  });
  return exports as {
    testSelect: (client: unknown, status: unknown) => void;
    refreshDeviceStatus: () => Promise<unknown>;
    getSnapshot: () => { status?: { name?: string; ui?: { sharedModelFamily?: string } }; dpiOptions?: number[] };
  };
}

function fresh(): void {
  resetAttackSharkX11DpiState();
  resetAttackSharkX11RuntimeState();
  resetAttackSharkX3State();
}

test("a saved X3 choice is cleared when the real driver identifies an X11", async () => {
  fresh();
  const storage = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    },
  });
  try {
    const device = fakeDevice(0xfa60);
    const send = device.unit.sendFeatureReport.bind(device.unit);
    device.unit.sendFeatureReport = async (reportId, data) => {
      await send(reportId, data);
      if (reportId === 0x04 || reportId === 0x06) device.push([0x03, 0x55, 0x50, 0x00, reportId]);
    };
    const client = new AttackSharkHidClient(device.unit, { batteryWaitMs: 0, x3BurstGapMs: 0, x11QueryWaitMs: 0 });
    await client.open();
    const recordKey = `${device.unit.vendorId}:${device.unit.productId}:${device.unit.productName}`;
    assert.equal(sharedModels.saveSelectedDeviceModel("attackshark-1d57", "Attack Shark X3", recordKey), true);
    client.setSharedModel("Attack Shark X3");
    device.push([0x03, 0x55, 0x40, 0x01, 0x50]);
    assert.equal(client.getSharedModelFamily(), null);

    const control = controllerHarness(storage);
    control.testSelect(client, {
      brand: "Attack Shark",
      name: "Attack Shark X3",
      dpi: 1600,
      pollingRateHz: 1000,
      batteryPercent: null,
      batteryState: "Unknown",
      activeProfile: 1,
      connectionType: "Wireless",
      ui: { family: "attackshark", sharedModelFamily: "attackshark-1d57" },
    });
    await control.refreshDeviceStatus();

    assert.equal(client.getSharedModelFamily(), null);
    const status = await client.readStatus();
    assert.equal(status.ui?.sharedModelFamily, undefined);
    assert.notEqual(status.name, "Attack Shark X3");
    assert.equal(client.getDpiOptions().at(-1), 22000);

    device.sent.length = 0;
    assert.equal(await client.setPollingRate(500), 500);
    const polling = device.sent.filter((entry) => entry.reportId === 0x06);
    assert.deepEqual(polling, [{ reportId: 0x06, data: [0x09, 0x01, 0x02, 0xfd, 0, 0, 0, 0] }]);
    assert.equal(device.sent.some((entry) => entry.reportId === 0x0c || entry.reportId === 0x05 || entry.reportId === 0x08), false);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete (globalThis as { localStorage?: Storage }).localStorage;
  }
});

test("a saved X3 choice is applied when the real driver later reports the shared receiver", async () => {
  fresh();
  const storage = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    },
  });
  try {
    const device = fakeDevice(0xfa60);
    const client = new AttackSharkHidClient(device.unit, { batteryWaitMs: 0, x3BurstGapMs: 0, x11QueryWaitMs: 0 });
    await client.open();
    const recordKey = `${device.unit.vendorId}:${device.unit.productId}:${device.unit.productName}`;
    assert.equal(sharedModels.saveSelectedDeviceModel("attackshark-1d57", "Attack Shark X3", recordKey), true);
    device.push([0x03, 0x55, 0x40, 0x01, 0x50]);
    assert.equal(client.getSharedModelFamily(), null);

    const control = controllerHarness(storage);
    control.testSelect(client, await client.readStatus());
    await control.refreshDeviceStatus();
    assert.equal(client.getSharedModelFamily(), null);

    device.push([0x03, 0x10, 0x40, 0x01, 0x09]);
    assert.equal(client.getSharedModelFamily(), "attackshark-1d57");
    let status = await client.readStatus();
    for (let attempt = 0; attempt < 40 && status.name !== "Attack Shark X3"; attempt += 1) {
      await control.refreshDeviceStatus();
      status = await client.readStatus();
      if (status.name !== "Attack Shark X3") await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(status.ui?.sharedModelFamily, "attackshark-1d57");
    assert.equal(status.name, "Attack Shark X3");
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete (globalThis as { localStorage?: Storage }).localStorage;
  }
});
