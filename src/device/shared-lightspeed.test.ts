import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";

import { createKeyboardClient, createSupportedClient, listLogicalDevices } from "./device-clients.ts";
import {
  closeSharedLightspeedReceivers,
  forgetSharedLightspeedInterface,
  onSharedLightspeedChange,
  retrySharedLightspeedDevice,
  SharedLightspeedDevice,
} from "./shared-lightspeed.ts";
import { rememberMouseReceiver } from "./mouse-receivers.ts";
import { loadKeyboardFrameRules, shownTraffic } from "./keyboard-diagnostics.ts";

const mouse = { wpid: 0x4099, usb: 0xc095, kind: 2, name: "G502 X PLUS", battery: 62, online: true };
const keyboard = { wpid: 0x40b6, usb: 0xc357, kind: 1, name: "G915 X LIGHTSPEED TKL", battery: 78, online: true };
const unknown = { wpid: 0x4040, usb: 0x2222, kind: 1, name: "Unsupported keyboard", battery: 51, online: true };
type Peripheral = typeof mouse & { dpi?: number; rgb?: number[] };

class FakeLightspeed extends EventTarget implements HIDDevice {
  vendorId = 0x046d;
  productId = 0xc547;
  productName = "USB Receiver";
  opened = false;
  opens = 0;
  closes = 0;
  pairingSilent = false;
  openMouseTransport?: "bridge";
  key?: string;
  collections = [{
    usagePage: 0xff00, usage: 1, children: [],
    inputReports: [], outputReports: [{ reportId: 0x10, items: [] }, { reportId: 0x11, items: [] }], featureReports: [],
  }];
  sent: Array<{ id: number; body: Uint8Array }> = [];
  reportTarget: ((id: number, header: number[], params: number[]) => void) | null = null;

  readonly slots: Record<number, Peripheral>;

  constructor(slots: Record<number, Peripheral>) { super(); this.slots = slots; }
  async open() { this.opens += 1; this.opened = true; }
  async close() { this.closes += 1; this.opened = false; }
  async sendFeatureReport(): Promise<never> { throw new Error("unexpected report"); }
  async receiveFeatureReport(): Promise<never> { throw new Error("unexpected report"); }

  emitReport(id: number, header: number[], params: number[]) {
    if (this.reportTarget && id === 0x11) return this.reportTarget(id, header, params);
    const bytes = new Uint8Array(id === 0x10 ? 6 : 19);
    bytes.set([...header, ...params].slice(0, bytes.length));
    this.dispatchEvent(Object.assign(new Event("inputreport"), { device: this, reportId: id, data: new DataView(bytes.buffer) }));
  }

  link(index: number, online: boolean) {
    const slot = this.slots[index];
    slot.online = online;
    this.emitReport(0x10, [index, 0x41, 0x11], [slot.kind | (online ? 0xa0 : 0x60), slot.wpid & 255, slot.wpid >> 8]);
  }

  async sendReport(id: number, data: Uint8Array) {
    this.sent.push({ id, body: data.slice() });
    const [index, feature, address, high, low] = data;
    if (index === 0xff && feature === 0x83 && address === 0xb5) {
      if (this.pairingSilent) return;
      const paired = this.slots[high - 0x1f];
      if (!paired) this.emitReport(0x10, [index, 0x8f, feature], [address, 2]);
      else this.emitReport(0x11, [index, feature, address], [high, 0, 0, paired.wpid >> 8, paired.wpid & 255, 0, 0, paired.kind]);
      return;
    }
    const slot = this.slots[index];
    if (!slot?.online) {
      this.emitReport(0x10, [index, 0x8f, feature], [address, 8]);
      return;
    }
    const fn = address >> 4;
    let payload: number[] = [];
    if (feature === 0) {
      const root: Record<number, number> = {
        0x0003: 2, 0x0005: 3, 0x1004: 5,
        ...(slot.kind === 2 ? { 0x2201: 7 } : { 0x8040: 0x0e, 0x8081: 0x12 }),
      };
      payload = [root[(high << 8) | low] ?? 0];
    } else if (feature === 2 && fn === 0) {
      payload = [0, 0, 0, 0, 0, 0, 0x0c, slot.wpid >> 8, slot.wpid & 255, slot.usb >> 8, slot.usb & 255, 0, 0, 0, 0];
    } else if (feature === 3) {
      payload = fn === 0 ? [slot.name.length] : [...Buffer.from(slot.name)].slice(high, high + 16);
    } else if (feature === 5) {
      payload = fn === 0 ? [0x0f, 0x02] : [slot.battery, 4, 0];
    } else if (feature === 7) {
      if (fn === 3) slot.dpi = (low << 8) | data[5];
      const dpi = slot.dpi ?? 800;
      payload = fn === 2 ? [0, dpi >> 8, dpi & 255, 3, 32] : [0, 1, 144, 3, 32, 6, 64, 0, 0];
    } else if (feature === 0x12) {
      if (fn === 0) payload = [0, 0, low === 0 ? 2 : 0];
      if (fn === 6) {
        slot.rgb = Array.from(data.subarray(3, 6));
        payload = Array.from(data.subarray(3, 7));
      }
    } else if (feature === 0x0e) {
      payload = fn === 0 ? [0, 100, 4, 0x03, 0, 0, 0] : [0, 50];
    }
    this.emitReport(payload.length > 3 ? 0x11 : 0x10, [index, feature, address], payload);
  }
}

function logical(devices: HIDDevice[]): Promise<SharedLightspeedDevice[]> {
  return listLogicalDevices(devices).then(entries => entries.filter(entry => entry instanceof SharedLightspeedDevice));
}

for (const reversed of [false, true]) {
  test(`C547 creates independent mouse and keyboard clients${reversed ? " with slots reversed" : ""}`, async (t) => {
    t.after(closeSharedLightspeedReceivers);
    const physical = new FakeLightspeed(reversed ? { 1: { ...keyboard }, 2: { ...mouse } } : { 1: { ...mouse }, 2: { ...keyboard } });
    const consumer = new FakeLightspeed({});
    consumer.collections[0] = { ...consumer.collections[0], usagePage: 0x0c, outputReports: [] };
    rememberMouseReceiver(physical);
    const entries = await logical([consumer, physical]);
    const mouseDevice = entries.find(entry => entry.kind === "mouse")!;
    const keyboardDevice = entries.find(entry => entry.kind === "keyboard")!;
    assert.equal(entries.length, 2);
    assert.deepEqual([mouseDevice.slot, keyboardDevice.slot], reversed ? [2, 1] : [1, 2]);
    assert.notEqual(mouseDevice.listIndex, keyboardDevice.listIndex);
    assert.notEqual(mouseDevice.storageKey, keyboardDevice.storageKey);
    assert.deepEqual(await logical([physical, consumer]), entries);
    assert.equal(physical.opens, 1);
    assert.equal(consumer.opens, 0);
    t.after(() => { onSharedLightspeedChange(() => undefined); });

    const mouseClient = await createSupportedClient(mouseDevice);
    const keyboardClient = createKeyboardClient(keyboardDevice);
    assert.ok(mouseClient);
    assert.ok(keyboardClient?.watchBrightness);
    assert.equal(await createSupportedClient(keyboardDevice), null);
    assert.equal(createKeyboardClient(mouseDevice), null);

    const [mouseStatus, keyboardStatus] = await Promise.all([mouseClient.readStatus(), keyboardClient.readIdentity()]);
    assert.equal(mouseStatus.name, mouse.name);
    assert.equal(mouseStatus.dpi, 800);
    assert.equal(mouseStatus.batteryPercent, mouse.battery);
    assert.equal(keyboardStatus.name, keyboard.name);
    const workspace = await keyboardClient.command({ kind: "refresh" });
    assert.equal(workspace.vendorStatus?.logitech?.battery?.percent, keyboard.battery);
    const brightness: number[] = [];
    keyboardClient.watchBrightness(value => brightness.push(value));
    physical.emitReport(0x11, [mouseDevice.slot, 0x0e, 0x00], [0, 100]);
    physical.emitReport(0x11, [keyboardDevice.slot, 0x0d, 0x00], [0, 25]);
    physical.emitReport(0x11, [keyboardDevice.slot, 0x0e, 0x00], [0, 13]);
    assert.deepEqual(brightness, [13]);

    await Promise.all([
      keyboardClient.command({ kind: "logitechSolidColor", red: 12, green: 34, blue: 56 }),
      mouseClient.setDpi(1600),
    ]);
    assert.deepEqual(physical.slots[keyboardDevice.slot].rgb, [12, 34, 56]);
    assert.equal(physical.slots[mouseDevice.slot].dpi, 1600);
    assert.equal(physical.slots[mouseDevice.slot].rgb, undefined);
    assert.equal(physical.slots[keyboardDevice.slot].dpi, undefined);
    const writes = physical.sent.filter(({ body }) =>
      (body[1] === 7 && body[2] >> 4 === 3) || (body[1] === 0x12 && body[2] >> 4 >= 6),
    );
    assert.deepEqual(writes.map(({ body }) => [body[0], body[1]]).sort(), [
      [mouseDevice.slot, 7], [keyboardDevice.slot, 0x12], [keyboardDevice.slot, 0x12],
    ].sort());

    await keyboardClient.close();
    physical.emitReport(0x11, [keyboardDevice.slot, 0x0e, 0x00], [0, 50]);
    assert.deepEqual(brightness, [13]);
    assert.equal((await mouseClient.readStatus()).dpi, 1600);
    assert.equal(physical.closes, 0);
    await mouseClient.close();
  });
}

test("C547 distinguishes an offline paired keyboard from unsupported and empty slots and reuses its identity", async (t) => {
  t.after(closeSharedLightspeedReceivers);
  const changes = new EventTarget();
  onSharedLightspeedChange(() => changes.dispatchEvent(new Event("change")));
  t.after(() => { onSharedLightspeedChange(() => undefined); });
  const receiver = new FakeLightspeed({ 1: { ...mouse }, 2: { ...keyboard, online: false }, 4: { ...unknown } });
  const [mouseDevice, keyboardDevice] = await logical([receiver]);
  assert.equal(mouseDevice.isOnline, true);
  assert.equal(keyboardDevice.isOnline, false);
  assert.equal((await logical([receiver])).length, 2);
  assert.equal(await retrySharedLightspeedDevice(keyboardDevice), false);

  const changed = once(changes, "change");
  receiver.link(2, true);
  await changed;
  assert.equal(keyboardDevice.isOnline, true);
  assert.deepEqual(await logical([receiver]), [mouseDevice, keyboardDevice]);

  receiver.link(1, false);
  assert.equal(mouseDevice.isOnline, false);
  assert.equal(keyboardDevice.isOnline, true);
  assert.equal((await createKeyboardClient(keyboardDevice)?.readIdentity())?.name, keyboard.name);
  assert.equal(receiver.opens, 1);
});

test("C547 keeps a single device and distinguishes identical WebHID receivers and Bridge handles", async (t) => {
  t.after(closeSharedLightspeedReceivers);
  const one = new FakeLightspeed({ 1: { ...mouse } });
  const two = new FakeLightspeed({ 1: { ...mouse } });
  const three = Object.assign(new FakeLightspeed({ 1: { ...mouse } }), {
    openMouseTransport: "bridge" as const, key: "hid-046dc547-11111111",
  });
  const four = Object.assign(new FakeLightspeed({ 1: { ...mouse } }), {
    openMouseTransport: "bridge" as const, key: "hid-046dc547-22222222",
  });
  const all = await logical([one, two, three, four]);
  assert.equal(all.length, 4);
  assert.equal(new Set(all.map(device => device.storageKey)).size, 4);
  assert.equal(new Set(all.map(device => device.listIndex)).size, 4);
  assert.equal(all.filter(device => device.openMouseTransport === "bridge").length, 2);

  const [oldOne] = all;
  assert.equal(forgetSharedLightspeedInterface(one), true);
  const replacement = new FakeLightspeed({ 1: { ...mouse } });
  const [newOne] = await logical([replacement, two, three, four]);
  assert.equal(newOne.storageKey, oldOne.storageKey);
  assert.notEqual(newOne.listIndex, oldOne.listIndex);
  assert.equal(two.closes, 0);
});

test("C547 shares split short and long interfaces and leaves the direct USB keyboard on its driver", async (t) => {
  t.after(closeSharedLightspeedReceivers);
  const slots = { 2: { ...keyboard } };
  const short = new FakeLightspeed(slots);
  const long = new FakeLightspeed(slots);
  short.collections[0].outputReports = [{ reportId: 0x10, items: [] }];
  long.collections[0].usage = 2;
  long.collections[0].outputReports = [{ reportId: 0x11, items: [] }];
  short.reportTarget = (id, header, params) => {
    if (id === 0x11) long.emitReport(id, header, params);
  };
  const direct = new FakeLightspeed({ 0xff: { ...keyboard } });
  direct.productId = 0xc357;
  direct.productName = keyboard.name;
  const entries = await listLogicalDevices([short, direct, long]);
  assert.equal(entries.length, 2);
  assert.ok(entries.includes(direct));
  const shared = entries.find(entry => entry instanceof SharedLightspeedDevice);
  assert.ok(shared);
  const wireless = createKeyboardClient(shared);
  const wired = createKeyboardClient(direct);
  assert.equal((await wireless?.readIdentity())?.name, keyboard.name);
  assert.equal((await wired?.readIdentity())?.name, keyboard.name);
  assert.ok(short.sent.every(({ id }) => id === 0x10));
  assert.ok(long.sent.every(({ id }) => id === 0x11));
  assert.ok(direct.sent.every(({ body }) => body[0] === 0xff));
  await wireless?.close();
  await wired?.close();
});

test("C547 retires the old logical slot when the short interface is authorized later", async (t) => {
  t.after(closeSharedLightspeedReceivers);
  const slots = { 2: { ...keyboard } };
  const short = new FakeLightspeed(slots);
  const long = new FakeLightspeed(slots);
  short.collections[0].outputReports = [{ reportId: 0x10, items: [] }];
  long.collections[0].usage = 2;
  long.collections[0].outputReports = [{ reportId: 0x11, items: [] }];
  const [before] = await logical([long]);
  assert.ok(before?.isOnline);
  const removed: SharedLightspeedDevice[] = [];
  onSharedLightspeedChange((device, retired) => { if (retired) removed.push(device); });
  t.after(() => { onSharedLightspeedChange(() => undefined); });
  short.reportTarget = (id, header, params) => { if (id === 0x11) long.emitReport(id, header, params); };
  const [after] = await logical([long, short]);
  assert.ok(after?.isOnline);
  assert.notEqual(after, before);
  assert.equal(after.storageKey, before.storageKey);
  assert.deepEqual(removed, [before]);
  assert.equal(forgetSharedLightspeedInterface(short), true);
});

test("C547 removes a previously listed keyboard after an unsupported device replaces it", async (t) => {
  t.after(closeSharedLightspeedReceivers);
  const receiver = new FakeLightspeed({ 2: { ...keyboard } });
  const [before] = await logical([receiver]);
  assert.ok(before?.isOnline);
  receiver.slots[2] = { ...unknown };
  assert.equal(await retrySharedLightspeedDevice(before), false);
  assert.deepEqual(await logical([receiver]), []);
});

for (const pairingSilent of [false, true]) {
  test(`a mouse file hides an unsupported keyboard${pairingSilent ? " when the receiver does not name its kind" : ""}`, async (t) => {
    t.after(closeSharedLightspeedReceivers);
    const receiver = Object.assign(new FakeLightspeed({ 1: { ...mouse }, 2: { ...unknown } }), { pairingSilent });
    assert.deepEqual((await logical([receiver])).map(({ slot, kind }) => [slot, kind]), [[1, "mouse"]]);
    await loadKeyboardFrameRules();
    const { rows, text } = shownTraffic([1, 2].map((slot) => ({
      dir: "IN", reportId: 0x11, bytes: Uint8Array.from([slot, 2, 0, 2, 0x4b, 0x42, 0x37, 0x91]),
      ms: 0, at: slot, error: null, device: receiver, keyboard: null, repeated: false,
    })), null);
    assert.deepEqual(rows.map((row) => "label" in row ? row.label : text(row)), [
      "01 02 00 02 4B 42 37 91", "[8B hidden]",
    ]);
  });
}
