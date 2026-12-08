import assert from "node:assert/strict";
import test from "node:test";
import { AttackSharkKeyboardClient, attackSharkKeyLabel } from "./attackshark-keyboard.ts";
import { createKeyboardClient, isKeyboardClient } from "./device-clients.ts";

class FakeK85 {
  vendorId = 0x3151;
  productId = 0x4015;
  productName = "Gaming Keyboard";
  opened = false;
  collections = [{ usagePage: 0xffff, usage: 0x0002, inputReports: [], outputReports: [], featureReports: [{ reportId: 0, items: [{ reportSize: 8, reportCount: 64 }] }], children: [] }];
  sent: Uint8Array[] = [];
  columns: Record<number, number[]> = {
    0: Array.from({ length: 128 }, () => 4),
    1: Array.from({ length: 128 }, () => 4),
    2: Array.from({ length: 128 }, () => 0),
    3: Array.from({ length: 128 }, () => 4),
    6: Array.from({ length: 128 }, () => 36),
    7: Array.from({ length: 128 }, () => 0),
  };
  lighting = [0x87, 1, 5, 4, 0x08, 0xfa, 0xff, 0xfa];
  macro = new Uint8Array(256);
  calibrationValues = Array.from({ length: 128 }, (_, index) => 100 + index);
  calibrationMaximums = Array.from({ length: 128 }, (_, index) => 400 + index);

  async open() { this.opened = true; }
  async close() { this.opened = false; }

  async sendFeatureReport(reportId: number, data: BufferSource) {
    assert.equal(reportId, 0);
    const frame = Uint8Array.from(data as Uint8Array);
    this.sent.push(frame);
    if (frame[0] === 0x65) {
      const subop = frame[1] ?? 0;
      const slot = frame[3] ?? 0;
      const column = this.columns[subop] ?? (this.columns[subop] = Array.from({ length: 128 }, () => 0));
      column[slot] = frame[8] ?? 0;
    }
    if (frame[0] === 0x07) this.lighting = [0x87, ...frame.slice(1, 8)];
    if (frame[0] === 0x16) {
      const first = (frame[2] ?? 0) * 56;
      for (let index = 0; index < 56; index += 1) this.macro[first + index] = frame[8 + index] ?? 0;
    }
  }

  async receiveFeatureReport() {
    const request = this.sent.at(-1) ?? new Uint8Array(64);
    const reply = new Uint8Array(64);
    switch (request[0]) {
      case 0x8f: reply.set([0x8f, 0xba, 0x05]); break;
      case 0x80: reply.set([0x80, 0x01, 0x02]); break;
      case 0x85: reply.set([0x85, 0]); break;
      case 0xe5: {
        const column = this.columns[request[1] ?? 0] ?? [];
        const first = (request[3] ?? 0) * 64;
        for (let index = 0; index < 64; index += 1) reply[index] = column[first + index] ?? 0;
        break;
      }
      case 0x89: {
        const first = (request[2] ?? 0) * 64;
        for (let index = 0; index < 64; index += 1) {
          const slot = Math.floor((first + index) / 4);
          reply[index] = (first + index) % 4 === 2 ? slot + 4 : 0;
        }
        break;
      }
      case 0x87: reply.set(this.lighting); break;
      case 0x8b: {
        const first = (request[2] ?? 0) * 64;
        reply.set(this.macro.slice(first, first + 64));
        break;
      }
      case 0x9c:
      case 0x9e: {
        const source = request[0] === 0x9e ? this.calibrationMaximums : this.calibrationValues;
        const first = (request[1] ?? 0) * 32;
        for (let index = 0; index < 32; index += 1) {
          const value = source[first + index] ?? 0;
          reply[index * 2] = value & 0xff;
          reply[index * 2 + 1] = value >> 8;
        }
        break;
      }
    }
    return new DataView(reply.buffer);
  }

  get hid(): HIDDevice { return this as unknown as HIDDevice; }
}

test("the K85 is a keyboard client and exposes its identity", async () => {
  const fake = new FakeK85();
  const client = createKeyboardClient(fake.hid);
  assert.ok(client instanceof AttackSharkKeyboardClient);
  assert.equal(isKeyboardClient(client), true);
  assert.equal(client.family, "attackshark");
  const identity = await client.readIdentity();
  assert.equal(identity.brand, "Attack Shark");
  assert.equal(identity.name, "Attack Shark K85");
  assert.equal(identity.firmwareVersion, "2.01");
});

test("the K85 trigger view follows the physical keyboard rows", async () => {
  const fake = new FakeK85();
  const client = new AttackSharkKeyboardClient(fake.hid);
  const trigger = await client.readTrigger();
  assert.equal(trigger.matrix.length, 7);
  assert.equal(trigger.keys.length, 85);
  assert.equal(trigger.keys[0]?.keycodeName, "Esc");
  assert.equal(trigger.keys[0]?.travelMm, 0.5);
  assert.equal(trigger.keys[0]?.deadBandPressMm, 0.3);
  const a = trigger.keys.find((key) => key.keycodeName === "A");
  assert.ok(a);
  assert.equal(a?.row, 3);
  assert.equal(a?.col, 1);
});

test("a K85 travel edit writes the physical key's slot and returns the read-back value", async () => {
  const fake = new FakeK85();
  const client = new AttackSharkKeyboardClient(fake.hid);
  const trigger = await client.readTrigger();
  const a = trigger.keys.find((key) => key.keycodeName === "A")!;
  const settings = await client.writeTrigger(a.row, a.col, { travelMm: 1.5 });
  assert.equal(settings.travelMm, 1.5);
  const write = fake.sent.filter((frame) => frame[0] === 0x65).at(-1)!;
  assert.equal(write[3], 9);
  assert.equal(write[4], 1);
  assert.equal(write[8], 14);
});

test("a conflicting press and release dead zone is rejected before writing", async () => {
  const fake = new FakeK85();
  const client = new AttackSharkKeyboardClient(fake.hid);
  const trigger = await client.readTrigger();
  const key = trigger.keys[0]!;
  await assert.rejects(
    client.writeTrigger(key.row, key.col, { travelMm: 1.5, deadBandPressMm: 0.3, deadBandReleaseMm: 0.5 }),
    /one shared dead zone/,
  );
  assert.equal(fake.sent.some((frame) => frame[0] === 0x65), false);
});

test("lighting reads and writes flow through the workspace", async () => {
  const fake = new FakeK85();
  const client = new AttackSharkKeyboardClient(fake.hid);
  const read = await client.command({ kind: "attacksharkLightingRead" });
  assert.equal(read.attackshark?.lighting?.effect, 1);
  const written = await client.command({
    kind: "attacksharkLighting",
    lighting: { effect: 2, brightness: 4, speed: 1, option: 0, dazzle: false, rgb: { r: 1, g: 2, b: 3 } },
  });
  assert.equal(written.attackshark?.lighting?.effect, 2);
  assert.equal(written.attackshark?.lighting?.brightness, 4);
  assert.deepEqual(written.attackshark?.lighting?.rgb, { r: 1, g: 2, b: 3 });
});

test("macro and calibration commands expose the raw buffers", async () => {
  const fake = new FakeK85();
  const client = new AttackSharkKeyboardClient(fake.hid);
  const macro = await client.command({ kind: "attacksharkMacroWrite", slot: 2, data: [1, 2, 3, 4] });
  assert.equal(macro.attackshark?.macro?.slot, 2);
  assert.deepEqual(macro.attackshark?.macro?.data.slice(0, 4), [1, 2, 3, 4]);
  const read = await client.command({ kind: "attacksharkMacroRead", slot: 2 });
  assert.deepEqual(read.attackshark?.macro?.data.slice(0, 4), [1, 2, 3, 4]);
  const calibration = await client.command({ kind: "attacksharkCalibrationRead" });
  assert.equal(calibration.attackshark?.calibration?.values.length, 128);
  assert.equal(calibration.attackshark?.calibration?.maximums[127], 527);
});

test("HID usage labels cover letters, digits and named keys", () => {
  assert.equal(attackSharkKeyLabel(0x04), "A");
  assert.equal(attackSharkKeyLabel(0x1d), "Z");
  assert.equal(attackSharkKeyLabel(0x1e), "1");
  assert.equal(attackSharkKeyLabel(0x2c), "Space");
  assert.equal(attackSharkKeyLabel(0xe1), "LShift");
  assert.equal(attackSharkKeyLabel(0x99), "0x99");
});
