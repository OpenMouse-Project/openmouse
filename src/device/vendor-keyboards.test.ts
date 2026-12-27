import assert from "node:assert/strict";
import test from "node:test";
import { createKeyboardClient, createSupportedClient, listLogicalDevices } from "./device-clients.ts";
import { HID_FILTERS } from "./hid-filters.ts";
import { availableKeyboardWorkspaceTabs } from "../features/devices/workspace-tabs.ts";
import { ensureLocale, tp } from "../i18n/index.ts";
import { AttackSharkR82KeyboardClient, attackSharkCount, attackSharkMm } from "./attackshark-r82-keyboard.ts";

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
  const columns = new Map<number, number[]>();
  const column = (subop: number): number[] => {
    if (!columns.has(subop)) columns.set(subop, Array.from({ length: 128 }, () => 300));
    return columns.get(subop)!;
  };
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
        const values = column(frame[1] ?? 0);
        const first = frame[2] === 0 ? frame[3] ?? 0 : (frame[3] ?? 0) * 28;
        for (let index = 0; index < (frame[2] === 0 ? 1 : 28) && first + index < 128; index += 1) {
          values[first + index] = (frame[8 + index * 2] ?? 0) | ((frame[9 + index * 2] ?? 0) << 8);
        }
      }
    },
    receiveFeatureReport: async () => {
      const frame = reports.at(-1);
      const reply = new Uint8Array(64);
      if (frame?.[0] === 0xe5) {
        const page = frame[3] ?? 0;
        for (let index = 0; index < 32; index += 1) {
          const count = column(frame[1] ?? 0)[page * 32 + index] ?? 0;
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

for (const [model, firmware, name, countsPerMm, minCount, maxCount] of [
  [2844, 0x0507, "Attack Shark R82 HE", 200, 20, 660],
  [2902, 0x0314, "Attack Shark X68 HE", 100, 10, 330],
] as const) {
  test(`${name} reports its own name and keeps writes inside its travel range`, async () => {
    const { client, reports } = attackSharkFake(model, firmware);
    assert.equal(client.name, "USB Keyboard");
    assert.equal((await client.readIdentity()).name, name);
    assert.equal(client.name, name);
    const { vendorStatus, attackSharkRelease } = await client.command({ kind: "refresh" });
    assert.equal(vendorStatus?.attackshark?.countsPerMm, countsPerMm);
    assert.equal(attackSharkRelease?.length, 128);
    for (const count of [minCount, maxCount]) {
      assert.ok((await client.command({ kind: "attackSharkSetActuation", count })).attackSharkActuation?.every((value) => value === count));
      assert.equal((await client.command({ kind: "attackSharkSetKeyActuation", slot: 9, count })).attackSharkActuation?.[9], count);
      assert.equal((await client.command({ kind: "attackSharkSetKeyRelease", slot: 9, count })).attackSharkRelease?.[9], count);
    }
    const written = reports.filter((frame) => frame[0] === 0x65).length;
    for (const count of [0, minCount - 1, maxCount + 1, minCount + 0.5]) {
      await assert.rejects(client.command({ kind: "attackSharkSetActuation", count }), RangeError);
      await assert.rejects(client.command({ kind: "attackSharkSetKeyActuation", slot: 9, count }), RangeError);
      await assert.rejects(client.command({ kind: "attackSharkSetKeyRelease", slot: 9, count }), RangeError);
    }
    assert.equal(reports.filter((frame) => frame[0] === 0x65).length, written);
  });
}

test("Attack Shark release read also returns the travel scale", async () => {
  const { client } = attackSharkFake(2902, 0x0314);
  const update = await client.command({ kind: "attackSharkReadRelease" });
  assert.equal(update.attackSharkRelease?.length, 128);
  assert.equal(update.vendorStatus?.attackshark?.countsPerMm, 100);
});

test("Attack Shark firmware without settings support still returns its status", async () => {
  const { client, reports } = attackSharkFake(2902, 0x02ff);
  const update = await client.command({ kind: "refresh" });
  assert.deepEqual(Object.keys(update), ["vendorStatus"]);
  assert.equal(update.vendorStatus?.name, "Attack Shark X68 HE");
  assert.equal(update.vendorStatus?.attackshark, null);
  const note = update.vendorStatus?.ui?.statusNote;
  assert.equal(note, "OpenMouse can't change this keyboard's settings on firmware 2.ff yet.");
  await assert.rejects(client.command({ kind: "attackSharkSetActuation", count: 100 }), { message: note });
  assert.ok(reports.every((frame) => frame[0] === 0x8f));
});

test("Attack Shark travel converts at the scale of the connected keyboard", () => {
  const r82 = { model: "r82he", countsPerMm: 200, minCount: 20, maxCount: 660 } as const;
  const x68 = { model: "x68he", countsPerMm: 100, minCount: 10, maxCount: 330 } as const;
  assert.deepEqual([1, 20, 301, 660].map((count) => attackSharkMm(count, r82)), ["0.005", "0.100", "1.505", "3.300"]);
  assert.deepEqual([1, 10, 151, 330].map((count) => attackSharkMm(count, x68)), ["0.01", "0.10", "1.51", "3.30"]);
  assert.deepEqual([0.1, 1.505, 3.3].map((mm) => attackSharkCount(mm, r82)), [20, 301, 660]);
  assert.deepEqual([0.1, 1.51, 3.3].map((mm) => attackSharkCount(mm, x68)), [10, 151, 330]);
  for (const mm of [0, 0.095, 1.502, 3.305, NaN, Infinity]) assert.equal(attackSharkCount(mm, r82), null);
  for (const mm of [0, 0.09, 1.505, 3.31, NaN, Infinity]) assert.equal(attackSharkCount(mm, x68), null);
});

test("Attack Shark range and identity texts take their values from the keyboard", async () => {
  await ensureLocale("es");
  await ensureLocale("de");
  const range = { min: "0.10", max: "3.30", step: "0.01" };
  for (const locale of ["en", "de"] as const) {
    assert.equal(tp(locale, "kb.r82ActuationRange", range), "Supported range: 0.10 to 3.30 mm in 0.01 mm steps.");
    assert.equal(tp(locale, "kb.r82IdentityNote", { name: "Attack Shark X68 HE" }), "Attack Shark X68 HE on its wired USB settings interface.");
  }
  assert.equal(tp("es", "kb.r82ActuationRange", { min: "0,10", max: "3,30", step: "0,01" }), "Rango: 0,10 a 3,30 mm en pasos de 0,01 mm.");
  assert.equal(tp("es", "kb.r82IdentityNote", { name: "Attack Shark X68 HE" }), "Attack Shark X68 HE conectado por el puerto USB de configuración.");
});
