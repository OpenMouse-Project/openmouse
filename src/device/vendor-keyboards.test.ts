import assert from "node:assert/strict";
import test from "node:test";
import { createKeyboardClient, createSupportedClient, listLogicalDevices } from "./device-clients.ts";
import { HID_FILTERS } from "./hid-filters.ts";
import { availableKeyboardWorkspaceTabs } from "../features/devices/workspace-tabs.ts";
import { AttackSharkR82KeyboardClient } from "./attackshark-r82-keyboard.ts";

function device(vendorId: number, productId: number, usagePage: number, usage: number): HIDDevice {
  return { vendorId, productId, productName: "Keyboard", opened: false,
    collections: [{ usagePage, usage, inputReports: [], outputReports: [], featureReports: [], children: [] }],
  } as unknown as HIDDevice;
}

for (const [brand, vendorId, productId, usagePage, usage] of [
  ["razer", 0x1532, 0x02a6, 0x0001, 0x0002],
  ["logitech", 0x046d, 0xc352, 0xff00, 0x0002],
  ["steelseries", 0x1038, 0x1628, 0xffc0, 0x0001],
  ["attackshark-r82", 0x3151, 0x502d, 0xffff, 0x0002],
] as const) {
  test(`${brand} command collection routes to a keyboard rather than a mouse`, async () => {
    const config = device(vendorId, productId, usagePage, usage);
    const boot = device(vendorId, productId, 0x0001, 0x0006);
    assert.equal(createKeyboardClient(config)?.family, brand);
    assert.equal(await createSupportedClient(config), null);
    assert.equal(createKeyboardClient(boot), null);
    assert.deepEqual(await listLogicalDevices([boot, config]), [config]);
    assert.ok(HID_FILTERS.some(filter => filter.vendorId === vendorId && filter.productId === productId
      && filter.usagePage === usagePage && filter.usage === usage));
    assert.ok(availableKeyboardWorkspaceTabs(brand).includes("overview"));
  });
}

test("Razer and Logitech mice cannot acquire keyboard controls from a shared HID collection", () => {
  assert.equal(createKeyboardClient(device(0x1532, 0x00c1, 0x0001, 0x0002)), null);
  assert.equal(createKeyboardClient(device(0x046d, 0xc094, 0xff00, 0x0002)), null);
  assert.equal(createKeyboardClient(device(0x3151, 0x5029, 0xffff, 0x0002)), null);
});

function attackSharkFake(model: number, firmware: number) {
  const reports: Uint8Array[] = [];
  const actuation = Array.from({ length: 128 }, () => 300);
  const hid = {
    vendorId: 0x3151,
    productId: 0x502d,
    productName: "USB Keyboard",
    opened: false,
    collections: [{ usagePage: 0xffff, usage: 0x0002, inputReports: [], outputReports: [], featureReports: [{ reportId: 0 }], children: [] }],
    open: async () => { hid.opened = true; },
    close: async () => { hid.opened = false; },
    sendFeatureReport: async (_reportId: number, data: BufferSource) => {
      const frame = Uint8Array.from(data as Uint8Array);
      reports.push(frame);
      if (frame[0] === 0x65) {
        const page = frame[3] ?? 0;
        for (let index = 0; index < 28 && page * 28 + index < 128; index += 1) {
          actuation[page * 28 + index] = (frame[8 + index * 2] ?? 0) | ((frame[9 + index * 2] ?? 0) << 8);
        }
      }
    },
    receiveFeatureReport: async () => {
      const frame = reports.at(-1);
      const reply = new Uint8Array(64);
      if (frame?.[0] === 0xe5) {
        const page = frame[3] ?? 0;
        for (let index = 0; index < 32; index += 1) {
          const count = actuation[page * 32 + index] ?? 0;
          reply[index * 2] = count & 0xff;
          reply[index * 2 + 1] = count >>> 8;
        }
      } else {
        reply.set([0x8f, model & 0xff, model >>> 8, 0, 0, 0, 0, firmware & 0xff, firmware >>> 8]);
      }
      return new DataView(reply.buffer);
    },
  } as unknown as HIDDevice;
  return { client: new AttackSharkR82KeyboardClient(hid), reports };
}

test("R82 HE refresh reads actuation and apply writes all slots with read-back", async () => {
  const { client, reports } = attackSharkFake(2844, 0x0507);
  const initial = await client.command({ kind: "refresh" });
  assert.ok(initial.attackSharkActuation?.every((value) => value === 300));

  const updated = await client.command({ kind: "attackSharkSetActuation", count: 280 });
  assert.ok(updated.attackSharkActuation?.every((value) => value === 280));
  const writes = reports.filter((frame) => frame[0] === 0x65);
  assert.equal(writes.length, 5);
  assert.equal(writes.at(-1)?.[4], 1);
});

test("X68 HE settings stay locked while the page only knows the R82 HE travel scale", async () => {
  const { client, reports } = attackSharkFake(2902, 0x0314);
  assert.equal((await client.readIdentity()).name, "Attack Shark X68 HE");
  for (const command of [
    { kind: "refresh" },
    { kind: "attackSharkReadKeymap" },
    { kind: "attackSharkReadRelease" },
    { kind: "attackSharkSetActuation", count: 300 },
    { kind: "attackSharkSetKeyActuation", slot: 9, count: 300 },
    { kind: "attackSharkSetKeyRelease", slot: 9, count: 300 },
  ] as const) {
    await assert.rejects(client.command(command), /can't read or change the settings of the Attack Shark X68 HE yet/);
  }
  assert.ok(reports.every((frame) => frame[0] === 0x8f));
});
