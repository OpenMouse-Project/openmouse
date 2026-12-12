import assert from "node:assert/strict";
import test from "node:test";

import { persistableDeviceKey } from "./mouse-receivers.ts";

function bridge(key: string): HIDDevice {
  return { openMouseTransport: "bridge", key, vendorId: 0x0b05, productId: 0x1b63, productName: "ROG Harpe Ace Mini" } as unknown as HIDDevice;
}

function webHid(productName: string): HIDDevice {
  return { vendorId: 0x0b05, productId: 0x1b63, productName } as unknown as HIDDevice;
}

test("a stable Bridge key keeps two identical mice apart", () => {
  const first = persistableDeviceKey(bridge("hid-0b051b63-aaaaaaaa"));
  const second = persistableDeviceKey(bridge("hid-0b051b63-bbbbbbbb"));

  assert.equal(first, "bridge:hid-0b051b63-aaaaaaaa");
  assert.equal(second, "bridge:hid-0b051b63-bbbbbbbb");
  assert.notEqual(first, second);
});

test("a per-session Bridge key is never persisted", () => {
  // `hid-2` can name a different device after the next reload.
  assert.equal(persistableDeviceKey(bridge("hid-2")), null);
});

test("WebHID falls back to vendor/product/name because it exposes no serial or path", () => {
  assert.equal(
    persistableDeviceKey(webHid("ROG Harpe Ace Mini")),
    `${0x0b05}:${0x1b63}:ROG Harpe Ace Mini`,
  );
  // Same key `receiverKey` has always produced, so remembered names survive.
  assert.equal(persistableDeviceKey(webHid("")), `${0x0b05}:${0x1b63}:`);
});
