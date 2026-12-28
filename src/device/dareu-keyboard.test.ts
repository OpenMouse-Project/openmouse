import assert from "node:assert/strict";
import test from "node:test";
import {
  DAREU_CONFIG_USAGE,
  DAREU_CONFIG_USAGE_PAGE,
  DAREU_EK75_PRO_DONGLE_PID,
  DAREU_EK75_PRO_USB_PID,
  DAREU_VENDOR_ID,
  DareuKeyboardClient,
  decodeDareuMacroEvents,
  encodeDareuMacroEvents,
} from "./dareu-keyboard.ts";
import { createKeyboardClient } from "./device-clients.ts";
import { HID_FILTERS } from "./hid-filters.ts";

function makeMockDevice(opts: {
  productId?: number;
  hasFeature?: boolean;
  hasInput?: boolean;
  activeProfile?: () => number;
  answers?: () => boolean;
} = {}): HIDDevice & { sent: Uint8Array[] } {
  const sent: Uint8Array[] = [];
  let lastCmdClass = 0;
  let lastCmd = 0;
  let lastProfile = 1;
  let lastRegion = 1;

  const dev = {
    vendorId: DAREU_VENDOR_ID,
    productId: opts.productId ?? DAREU_EK75_PRO_USB_PID,
    productName: "EK75 PRO",
    opened: false,
    collections: [
      {
        usagePage: DAREU_CONFIG_USAGE_PAGE,
        usage: DAREU_CONFIG_USAGE,
        featureReports: opts.hasFeature === false ? [] : [{ reportId: 0, items: [] }],
        inputReports: opts.hasInput ? [{ reportId: 2, items: [] }] : [],
        outputReports: [],
        children: [],
      },
    ],
    sent,
    async open() { this.opened = true; },
    async close() { this.opened = false; },
    async sendFeatureReport(_reportId: number, data: BufferSource) {
      const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array((data as ArrayBufferView).buffer);
      sent.push(bytes);
      lastCmdClass = bytes[2];
      lastCmd = bytes[3];
      lastProfile = bytes[4];
      lastRegion = bytes[6];
    },
    async receiveFeatureReport() {
      const rx = new Uint8Array(64).fill(0);
      if (opts.answers?.() === false) {
        rx[0] = 0x03;
        return new DataView(rx.buffer);
      }
      rx[0] = 0x02;
      rx[2] = lastCmdClass;
      rx[3] = lastCmd;
      rx[4] = lastProfile;
      if (lastCmdClass === 0 && lastCmd === 0x80) {
        rx[6] = 1; rx[7] = 0; rx[8] = 6; // v1.0.6
      } else if (lastCmdClass === 0 && lastCmd === 0x82) {
        const sn = "025B0D2A0F150C1A";
        for (let i = 0; i < sn.length; i++) rx[6 + i] = sn.charCodeAt(i);
      } else if (lastCmdClass === 0 && lastCmd === 0x84) {
        rx[6] = 0; rx[7] = 1; // 1000 Hz
      } else if (lastCmdClass === 5 && lastCmd === 0x83) {
        rx[4] = opts.activeProfile?.() ?? 1;
      } else if (lastCmdClass === 7 && lastCmd === 0x80) {
        rx[6] = 1; rx[7] = 100; rx[8] = 100; rx[9] = 0; // Battery 100%
      } else if (lastCmdClass === 7 && lastCmd === 0x82) {
        rx[6] = 1; rx[7] = 0x00; rx[8] = 0xb4; // 180s
      } else if (lastCmdClass === 3 && lastCmd === 0x82) {
        rx[6] = lastRegion; rx[7] = 1; rx[8] = 0; rx[9] = 0; rx[10] = 1;
        rx[11] = 255; rx[12] = 255; rx[13] = 255;
      } else if (lastCmdClass === 3 && lastCmd === 0x83) {
        rx[6] = lastRegion; rx[7] = 120;
      }
      return new DataView(rx.buffer);
    },
  };
  return dev as unknown as HIDDevice & { sent: Uint8Array[] };
}

test("HID_FILTERS includes Dareu EK75 PRO USB and 2.4G dongle", () => {
  assert.ok(HID_FILTERS.some((f) => f.vendorId === DAREU_VENDOR_ID && f.productId === DAREU_EK75_PRO_USB_PID));
  assert.ok(HID_FILTERS.some((f) => f.vendorId === DAREU_VENDOR_ID && f.productId === DAREU_EK75_PRO_DONGLE_PID));
});

test("DareuKeyboardClient rejects input-only consumer collection and accepts feature collection", () => {
  const inputOnly = makeMockDevice({ hasFeature: false, hasInput: true });
  assert.equal(DareuKeyboardClient.isSupported(inputOnly), false);
  assert.equal(createKeyboardClient(inputOnly), null);

  const configDev = makeMockDevice({ hasFeature: true, hasInput: false });
  assert.equal(DareuKeyboardClient.isSupported(configDev), true);
  assert.ok(createKeyboardClient(configDev) instanceof DareuKeyboardClient);
});

test("DareuKeyboardClient reads identity and refreshes workspace", async () => {
  const dev = makeMockDevice();
  const client = new DareuKeyboardClient(dev);
  const id = await client.readIdentity();
  assert.equal(id.brand, "Dareu");
  assert.equal(id.name, "Dareu EK75 PRO");
  assert.equal(id.firmwareVersion, "v1.0.6");
  assert.equal(id.serial, "025B0D2A0F150C1A");

  const ws = await client.command({ kind: "refresh" });
  assert.equal(ws.dareu?.profileId, 1);
  assert.equal(ws.dareu?.pollingRateHz, 1000);
  assert.equal(ws.dareu?.battery?.level, 100);
  assert.equal(ws.dareu?.sleep?.enabled, true);
  assert.equal(ws.dareu?.sleep?.seconds, 180);
  assert.equal(ws.dareu?.regions.length, 2);
  assert.equal(ws.dareu?.regions[0]?.brightness, 120);
});

test("DareuKeyboardClient sends SET commands for lighting and sleep", async () => {
  const dev = makeMockDevice();
  const client = new DareuKeyboardClient(dev);
  await client.command({ kind: "refresh" });
  await client.command({
    kind: "dareuSetLighting",
    regionId: 1,
    effect: 2,
    flag: 0,
    speed: 3,
    brightness: 190,
    color: [255, 0, 128],
  });
  const effWrite = dev.sent.find((p) => p[2] === 3 && p[3] === 2);
  const briWrite = dev.sent.find((p) => p[2] === 3 && p[3] === 3);
  assert.ok(effWrite);
  assert.equal(effWrite[6], 1);
  assert.equal(effWrite[7], 2);
  assert.equal(effWrite[9], 3);
  assert.equal(effWrite[11], 255);
  assert.equal(effWrite[12], 0);
  assert.equal(effWrite[13], 128);
  assert.ok(briWrite);
  assert.equal(briWrite[7], 190);
});

test("Dareu macro encoder/decoder round-trips key, mouse, and 1/2-byte delays", () => {
  const sample = [
    { kind: "keyDown" as const, usage: 0x04 },
    { kind: "delay" as const, ms: 30 },
    { kind: "keyUp" as const, usage: 0x04 },
    { kind: "delay" as const, ms: 500 },
    { kind: "mouse" as const, mask: 1 },
    { kind: "delay" as const, ms: 15 },
    { kind: "mouse" as const, mask: 0 },
  ];
  const encoded = encodeDareuMacroEvents(sample);
  assert.deepEqual([...encoded], [4, 0x04, 10, 30, 5, 0x04, 11, 0x01, 0xf4, 1, 1, 10, 15, 1, 0]);
  assert.deepEqual(decodeDareuMacroEvents(encoded), sample);
});

const lighting = { kind: "dareuSetLighting" as const, regionId: 1, effect: 2, flag: 0, speed: 3, brightness: 190 };

test("a setting works again after a refresh the keyboard did not answer", async () => {
  let answers = true;
  const client = new DareuKeyboardClient(makeMockDevice({ answers: () => answers }));
  await client.command({ kind: "refresh" });
  answers = false;
  await assert.rejects(client.command({ kind: "refresh" }));
  answers = true;
  const ws = await client.command(lighting);
  assert.equal(ws.dareu?.profileId, 1);
});

test("nothing is written when another profile turns out to be active", async () => {
  let answers = true;
  let profile = 1;
  const dev = makeMockDevice({ answers: () => answers, activeProfile: () => profile });
  const client = new DareuKeyboardClient(dev);
  await client.command({ kind: "refresh" });
  answers = false;
  await assert.rejects(client.command({ kind: "refresh" }));
  answers = true;
  profile = 2;
  dev.sent.length = 0;
  await assert.rejects(client.command(lighting), /Profile 2 is active/);
  assert.equal(dev.sent.some((packet) => packet[2] === 3 && (packet[3] === 2 || packet[3] === 3)), false);
  assert.equal(client.recoveredWorkspace()?.dareu?.profileId, 2);
  assert.equal(client.recoveredWorkspace(), null);
  await client.command(lighting);
  assert.equal(dev.sent.find((packet) => packet[2] === 3 && packet[3] === 2)?.[4], 2);
});

test("an unanswered key map read keeps the loaded keys", async () => {
  const client = new DareuKeyboardClient(makeMockDevice());
  await client.command({ kind: "refresh" });
  await client.command({ kind: "dareuSetKey", keyId: 61, layer: 0, functionId: 6, data: [0, 5, 0, 0, 0] });
  (client as unknown as { inner: { readKeymap(): Promise<object> } }).inner.readKeymap = async () => ({});
  await assert.rejects(client.command({ kind: "dareuReadKeymap", layer: 0 }), /did not answer/);
  const ws = await client.command(lighting);
  assert.deepEqual(ws.dareu?.keymapLayer0[61]?.data, [0, 5, 0, 0, 0]);
});
