import assert from "node:assert/strict";
import test from "node:test";
import { bridgeDeviceHideKey, hideBridgeDevices, isBridgeDeviceHidden, resetHiddenBridgeDevicesForTests, unhideBridgeDevice } from "./hidden-bridge-devices.ts";

const STORAGE_KEY = "openmouse.hidden-bridge-devices";
const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
let store: Map<string, string>;

function bridgeDevice(key: string): HIDDevice {
  return { openMouseTransport: "bridge", key, vendorId: 0x1532, productId: 0x00b7, productName: "Razer DeathAdder V3 Pro", collections: [] } as unknown as HIDDevice;
}

const stableKey = "hid-153200b7-00112233";

function useStorage(value: Storage): void {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value });
}

test.beforeEach(() => {
  store = new Map<string, string>();
  useStorage({
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  } as Storage);
  resetHiddenBridgeDevicesForTests();
});

test.afterEach(() => {
  resetHiddenBridgeDevicesForTests();
  if (originalLocalStorage) Object.defineProperty(globalThis, "localStorage", originalLocalStorage);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

test("hideBridgeDevices hides Bridge cards and ignores other devices", () => {
  const bridge = bridgeDevice(stableKey);
  const unstable = bridgeDevice("hid-1");
  const webhid = { vendorId: 0x1532, productId: 0x00b7, productName: "Mouse", collections: [] } as unknown as HIDDevice;

  assert.equal(bridgeDeviceHideKey(bridge), `bridge:${stableKey}`);
  assert.equal(bridgeDeviceHideKey(unstable), "bridge:hid-1");
  assert.equal(bridgeDeviceHideKey(webhid), null);
  assert.equal(bridgeDeviceHideKey(bridgeDevice("")), null);
  assert.equal(hideBridgeDevices([bridge, unstable, webhid, bridge]), 2);
  assert.equal(isBridgeDeviceHidden(bridge), true);
  assert.equal(isBridgeDeviceHidden(unstable), true);
  assert.equal(isBridgeDeviceHidden(webhid), false);
});

test("unhideBridgeDevice removes a persisted bridge key", () => {
  const bridge = bridgeDevice(stableKey);
  hideBridgeDevices([bridge]);

  unhideBridgeDevice(bridge);

  resetHiddenBridgeDevicesForTests();
  assert.equal(isBridgeDeviceHidden(bridge), false);
});

test("hidden bridge keys survive a reload of the storage cache", () => {
  store.set(STORAGE_KEY, JSON.stringify([`bridge:${stableKey}`]));
  resetHiddenBridgeDevicesForTests();

  assert.equal(isBridgeDeviceHidden(bridgeDevice(stableKey)), true);
});

test("session-numbered Bridge keys are not persisted", () => {
  hideBridgeDevices([bridgeDevice("hid-1")]);
  resetHiddenBridgeDevicesForTests();

  assert.equal(isBridgeDeviceHidden(bridgeDevice("hid-1")), false);
});

test("hiding a device keeps keys another tab hid in the meantime", () => {
  const first = bridgeDevice(stableKey);
  const second = bridgeDevice("hid-153200b7-00445566");
  // This tab loads its cache before the second key is stored.
  assert.equal(isBridgeDeviceHidden(first), false);
  store.set(STORAGE_KEY, JSON.stringify([`bridge:${second.key}`]));

  hideBridgeDevices([first]);

  assert.deepEqual(JSON.parse(store.get(STORAGE_KEY) ?? "[]"), [`bridge:${second.key}`, `bridge:${first.key}`]);
  resetHiddenBridgeDevicesForTests();
  assert.equal(isBridgeDeviceHidden(second), true);
  assert.equal(isBridgeDeviceHidden(first), true);
});

test("a corrupt hidden-key entry starts with an empty set", () => {
  store.set(STORAGE_KEY, "{not json");
  resetHiddenBridgeDevicesForTests();

  assert.equal(isBridgeDeviceHidden(bridgeDevice(stableKey)), false);
});

test("blocked storage still hides for the current session", () => {
  useStorage({
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
    removeItem() { throw new Error("blocked"); },
  } as unknown as Storage);
  resetHiddenBridgeDevicesForTests();
  const bridge = bridgeDevice(stableKey);

  assert.doesNotThrow(() => hideBridgeDevices([bridge]));

  assert.equal(isBridgeDeviceHidden(bridge), true);
});
