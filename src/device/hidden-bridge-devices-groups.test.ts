import assert from "node:assert/strict";
import test from "node:test";

import { listLogicalDevices, logicalDeviceGroups } from "./device-clients.ts";
import { hideBridgeDevices, resetHiddenBridgeDevicesForTests, unhideBridgeDevice } from "./hidden-bridge-devices.ts";

const stored = new Map<string, string>();
const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

function bridgeDevice(key: string, productId = 0x00b7, productName = "Razer DeathAdder V3 Pro"): HIDDevice {
  return {
    productName,
    vendorId: 0x1532,
    productId,
    key,
    openMouseTransport: "bridge",
    collections: [],
    opened: false,
  } as unknown as HIDDevice;
}

test.beforeEach(() => {
  stored.clear();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    },
  });
  resetHiddenBridgeDevicesForTests();
});

test.afterEach(() => {
  resetHiddenBridgeDevicesForTests();
  if (originalLocalStorage) Object.defineProperty(globalThis, "localStorage", originalLocalStorage);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

test("removed DeathAdder Bridge tiles stay out of the device list", async () => {
  const live = bridgeDevice("hid-153200b6-00112233", 0x00b6);
  const deadWireless = bridgeDevice("hid-153200b7-44556677");
  const deadReceiver = bridgeDevice("hid-153200b7-8899aabb", 0x00b7, "USB Receiver");
  const devices = [live, deadWireless, deadReceiver];

  assert.equal((await logicalDeviceGroups(devices)).length, 3);
  assert.equal((await listLogicalDevices(devices)).length, 3);

  assert.equal(hideBridgeDevices([deadWireless, deadReceiver]), 2);

  assert.equal((await logicalDeviceGroups(devices)).length, 1);
  assert.deepEqual(await listLogicalDevices(devices), [live]);
});

test("a hidden Bridge tile returns after unhideBridgeDevice", async () => {
  const device = bridgeDevice("hid-1532007b-00112233");
  hideBridgeDevices([device]);
  resetHiddenBridgeDevicesForTests();

  assert.equal((await logicalDeviceGroups([device])).length, 0);

  unhideBridgeDevice(device);
  resetHiddenBridgeDevicesForTests();

  assert.equal((await logicalDeviceGroups([device])).length, 1);
});

test("an older session-keyed Bridge tile can be removed for this session", async () => {
  const device = bridgeDevice("hid-2");
  assert.equal((await logicalDeviceGroups([device])).length, 1);

  assert.equal(hideBridgeDevices([device]), 1);
  assert.equal((await logicalDeviceGroups([device])).length, 0);

  resetHiddenBridgeDevicesForTests();
  assert.equal((await logicalDeviceGroups([device])).length, 1);
});
