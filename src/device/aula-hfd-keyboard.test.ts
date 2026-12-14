import assert from "node:assert/strict";
import test from "node:test";
import {
  AULA_HFD_BLOCK_SIZE,
  AULA_HFD_COMMAND,
  AULA_HFD_CUSTOM_LIGHTING_MODE,
  AULA_HFD_MINI60_HE_MAX_RECEIVER_PID,
  AULA_HFD_MINI60_HE_MAX_USB_PID,
  AULA_HFD_POLLING_RATES,
  AULA_HFD_RECEIVER_REPORT_SIZE,
  AULA_HFD_RECEIVER_USAGE,
  AULA_HFD_RECEIVER_USAGE_PAGE,
  AULA_HFD_RX_MAGIC,
  AULA_HFD_SOCD_MODES,
  AULA_HFD_USB_REPORT_SIZE,
  AULA_HFD_USB_USAGE,
  AULA_HFD_USB_USAGE_PAGE,
  AULA_HFD_VENDOR_ID,
} from "@openmouse/keyboard-protocol/aula-hfd";
import { AulaHfdKeyboardClient } from "./aula-hfd-keyboard.ts";
import { createKeyboardClient, createSupportedClient, isKeyboardClient, listLogicalDevices } from "./device-clients.ts";
import { HID_FILTERS } from "./hid-filters.ts";
import { availableKeyboardWorkspaceTabs } from "../features/devices/workspace-tabs.ts";

function fakeHfdDevice(
  options: { transport: "usb" | "receiver"; failCmd?: number; sentCmds?: number[] } = { transport: "usb" },
) {
  const listeners = new Set<(event: HIDInputReportEvent) => void>();
  const isReceiver = options.transport === "receiver";
  const reportSize = isReceiver ? AULA_HFD_RECEIVER_REPORT_SIZE : AULA_HFD_USB_REPORT_SIZE;
  const maxData = reportSize - 8;
  const pid = isReceiver ? AULA_HFD_MINI60_HE_MAX_RECEIVER_PID : AULA_HFD_MINI60_HE_MAX_USB_PID;

  const deviceInfo = new Uint8Array(AULA_HFD_BLOCK_SIZE.deviceInfo);
  deviceInfo[4] = AULA_HFD_VENDOR_ID & 0xff;
  deviceInfo[5] = (AULA_HFD_VENDOR_ID >> 8) & 0xff;
  deviceInfo[6] = pid & 0xff;
  deviceInfo[7] = (pid >> 8) & 0xff;
  deviceInfo[8] = 0x53; deviceInfo[9] = 0x01; // FW 1.53
  deviceInfo[17] = 88;

  const gameMode = new Uint8Array(AULA_HFD_BLOCK_SIZE.gameMode);
  gameMode[3] = 5;
  gameMode[5] = AULA_HFD_POLLING_RATES.indexOf(8000);
  gameMode[15] = 0x01;

  const lighting = new Uint8Array(AULA_HFD_BLOCK_SIZE.ledEffect);
  lighting[0] = 3;
  lighting[4] = 0xff;
  lighting[9] = 5;
  lighting[10] = 3;
  lighting[14] = 0xaa;
  lighting[15] = 0x55;

  const customLed = new Uint8Array(AULA_HFD_BLOCK_SIZE.customLed);
  const keyMatrix = new Uint8Array(AULA_HFD_BLOCK_SIZE.keyMatrix);
  keyMatrix[0] = 0x0d; keyMatrix[3] = 0x01;
  const fnMatrix = new Uint8Array(AULA_HFD_BLOCK_SIZE.fnMatrix);
  const magneticRt = new Uint8Array(AULA_HFD_BLOCK_SIZE.magneticRt);
  magneticRt[34 * 8] = 5;
  magneticRt[34 * 8 + 2] = 100;

  const readStoreFor = (cmd: number): Uint8Array | null => {
    switch (cmd) {
      case AULA_HFD_COMMAND.getDeviceInfo: return deviceInfo;
      case AULA_HFD_COMMAND.getGameMode: return gameMode;
      case AULA_HFD_COMMAND.getKey: return keyMatrix;
      case AULA_HFD_COMMAND.getLedEffect: return lighting;
      case AULA_HFD_COMMAND.getCustomLed: return customLed;
      case AULA_HFD_COMMAND.getFnKey: return fnMatrix;
      case AULA_HFD_COMMAND.getMagneticRt: return magneticRt;
      default: return null;
    }
  };

  const writeStoreFor = (cmd: number): Uint8Array | null => {
    switch (cmd) {
      case AULA_HFD_COMMAND.setGameMode: return gameMode;
      case AULA_HFD_COMMAND.setKey: return keyMatrix;
      case AULA_HFD_COMMAND.setLedEffect: return lighting;
      case AULA_HFD_COMMAND.setCustomLed: return customLed;
      case AULA_HFD_COMMAND.setFnKey: return fnMatrix;
      case AULA_HFD_COMMAND.setMagneticRt: return magneticRt;
      default: return null;
    }
  };

  const device = {
    vendorId: AULA_HFD_VENDOR_ID,
    productId: pid,
    productName: "AULA MINI60HE MAX",
    opened: false,
    collections: [{
      usagePage: isReceiver ? AULA_HFD_RECEIVER_USAGE_PAGE : AULA_HFD_USB_USAGE_PAGE,
      usage: isReceiver ? AULA_HFD_RECEIVER_USAGE : AULA_HFD_USB_USAGE,
      inputReports: [],
      outputReports: [],
      featureReports: [],
      children: [],
    }],
    async open() { device.opened = true; },
    async close() { device.opened = false; },
    addEventListener(type: string, listener: (event: HIDInputReportEvent) => void) {
      if (type === "inputreport") listeners.add(listener);
    },
    removeEventListener(type: string, listener: (event: HIDInputReportEvent) => void) {
      if (type === "inputreport") listeners.delete(listener);
    },
    async sendReport(_reportId: number, data: BufferSource) {
      const tx = data instanceof Uint8Array
        ? data
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      const cmd = tx[1]!;
      options.sentCmds?.push(cmd);
      if (options.failCmd === cmd) {
        throw new Error(`Injected HID error for 0x${cmd.toString(16)}`);
      }
      const len = tx[2]!;
      const addr = tx[3]! | (tx[4]! << 8);
      const isLast = tx[6]!;

      const ws = writeStoreFor(cmd);
      if (ws) {
        const chunkLen = Math.min(len, maxData, ws.length - addr);
        if (chunkLen > 0) ws.set(tx.subarray(8, 8 + chunkLen), addr);
      }

      const rx = new Uint8Array(reportSize);
      rx[0] = AULA_HFD_RX_MAGIC;
      rx[1] = cmd;
      rx[2] = len;
      rx[3] = addr & 0xff;
      rx[4] = (addr >> 8) & 0xff;
      rx[6] = isLast;
      const rs = readStoreFor(cmd);
      if (rs) {
        const chunkLen = Math.min(len, maxData, rs.length - addr);
        if (chunkLen > 0) rx.set(rs.subarray(addr, addr + chunkLen), 8);
      }
      const view = new DataView(rx.buffer.slice(0));
      const event = { data: view, reportId: 0 } as unknown as HIDInputReportEvent;
      queueMicrotask(() => {
        for (const listener of listeners) listener(event);
      });
    },
  } as unknown as HIDDevice;

  return device;
}

test("AULA MINI60HE MAX USB and 2.4 GHz receiver route to AulaHfdKeyboardClient", async () => {
  for (const transport of ["usb", "receiver"] as const) {
    const config = fakeHfdDevice({ transport });
    const boot = {
      vendorId: AULA_HFD_VENDOR_ID,
      productId: transport === "usb" ? AULA_HFD_MINI60_HE_MAX_USB_PID : AULA_HFD_MINI60_HE_MAX_RECEIVER_PID,
      productName: "AULA MINI60HE MAX",
      opened: false,
      collections: [{ usagePage: 0x0001, usage: 0x0006, inputReports: [], outputReports: [], featureReports: [], children: [] }],
    } as unknown as HIDDevice;

    const client = createKeyboardClient(config);
    assert.ok(client instanceof AulaHfdKeyboardClient);
    assert.equal(client.family, "aula-hfd");
    assert.equal(isKeyboardClient(client), true);
    assert.equal(await createSupportedClient(config), null);
    assert.equal(createKeyboardClient(boot), null);
    assert.deepEqual(await listLogicalDevices([boot, config]), [config]);
  }
  assert.ok(HID_FILTERS.some((f) => f.vendorId === AULA_HFD_VENDOR_ID && f.productId === AULA_HFD_MINI60_HE_MAX_USB_PID));
  assert.ok(HID_FILTERS.some((f) => f.vendorId === AULA_HFD_VENDOR_ID && f.productId === AULA_HFD_MINI60_HE_MAX_RECEIVER_PID));
  assert.deepEqual(availableKeyboardWorkspaceTabs("aula-hfd"), ["overview", "performance", "buttons", "lighting"]);
});

test("AulaHfdKeyboardClient reads workspace and applies verified commands", async () => {
  const client = new AulaHfdKeyboardClient(fakeHfdDevice({ transport: "usb" }));
  const id = await client.readIdentity();
  assert.equal(id.brand, "AULA");
  assert.equal(id.firmwareVersion, "1.53");

  const initial = await client.command({ kind: "refresh" });
  assert.equal(initial.aulaHfd?.state.gameMode.pollingRateHz, 8000);
  assert.equal(initial.aulaHfd?.magneticRt.length, 128);
  assert.equal(initial.aulaHfd?.keymap.length, 128);
  assert.equal(initial.aulaHfd?.mainKeymap.length, 128);

  const polled = await client.command({ kind: "aulaHfdPolling", hz: 4000 });
  assert.equal(polled.aulaHfd?.state.gameMode.pollingRateHz, 4000);

  const gameMode = await client.command({
    kind: "aulaHfdGameMode",
    patch: { systemMode: "macos", disableWinKey: true, sleepMinutes: 15, topDeadzoneMm: 0.15, nkroEnabled: true },
  });
  assert.equal(gameMode.aulaHfd?.state.gameMode.systemMode, "macos");
  assert.equal(gameMode.aulaHfd?.state.gameMode.disableWinKey, true);
  assert.equal(gameMode.aulaHfd?.state.gameMode.sleepMinutes, 15);
  assert.equal(gameMode.aulaHfd?.state.gameMode.topDeadzoneMm, 0.15);

  const lit = await client.command({
    kind: "aulaHfdLighting",
    patch: { mode: 5, brightness: 3, speed: 4, direction: 1, randomColor: false, red: 10, green: 20, blue: 30 },
  });
  assert.equal(lit.aulaHfd?.state.lighting.mode, 5);
  assert.equal(lit.aulaHfd?.state.lighting.brightness, 3);

  const painted = await client.command({
    kind: "aulaHfdCustomLed",
    entries: [{ slot: 49, red: 0, green: 140, blue: 255 }],
  });
  assert.equal(painted.aulaHfd?.customLed[49]?.blue, 255);
  assert.equal(painted.aulaHfd?.state.lighting.mode, AULA_HFD_CUSTOM_LIGHTING_MODE);
  assert.equal(painted.aulaHfd?.state.lighting.brightness, 3);

  const rt = await client.command({
    kind: "aulaHfdMagneticRt",
    updates: [{ slot: 34, actuationMm: 0.25, rapidTriggerEnabled: true, pressRtMm: 0.05, releaseRtMm: 0.05, continuousRt: true }],
  });
  assert.equal(rt.aulaHfd?.magneticRt[34]?.actuationMm, 0.25);
  assert.equal(rt.aulaHfd?.magneticRt[34]?.continuousRt, true);

  const fnLayer = await client.command({ kind: "aulaHfdKeymapLayer", layer: "fn" });
  assert.equal(fnLayer.aulaHfd?.keymapLayer, "fn");

  const remapped = await client.command({
    kind: "aulaHfdKeymap",
    layer: "fn",
    bindings: [{ slot: 17, kind: "keyboard", hidUsage: 0x05, modMask: 0x00 }],
  });
  assert.equal(remapped.aulaHfd?.keymap[17]?.kind, "keyboard");

  const withSocd = await client.command({
    kind: "aulaHfdSocdPair",
    pair: { slot1: 49, slot2: 51, hidKey1: 0x04, hidKey2: 0x07, mode: AULA_HFD_SOCD_MODES.lastInputPriority },
  });
  assert.equal(withSocd.aulaHfd?.keymapLayer, "fn");
  assert.equal(withSocd.aulaHfd?.keymap[17]?.kind, "keyboard");
  assert.equal(withSocd.aulaHfd?.mainKeymap[49]?.kind, "socd");

  const cleared = await client.command({ kind: "aulaHfdClearSocd" });
  assert.equal(cleared.aulaHfd?.keymapLayer, "fn");
  assert.equal(cleared.aulaHfd?.mainKeymap[49]?.kind, "default");

  const mainLayer = await client.command({ kind: "aulaHfdKeymapLayer", layer: "main" });
  assert.equal(mainLayer.aulaHfd?.keymapLayer, "main");
  const mainWithSocd = await client.command({
    kind: "aulaHfdSocdPair",
    pair: { slot1: 49, slot2: 51, hidKey1: 0x04, hidKey2: 0x07, mode: AULA_HFD_SOCD_MODES.lastInputPriority },
  });
  assert.equal(mainWithSocd.aulaHfd?.keymap[49]?.kind, "socd");
  assert.equal(mainWithSocd.aulaHfd?.mainKeymap[49]?.kind, "socd");

  const fnWhileSocd = await client.command({ kind: "aulaHfdKeymapLayer", layer: "fn" });
  assert.equal(fnWhileSocd.aulaHfd?.keymapLayer, "fn");
  assert.equal(fnWhileSocd.aulaHfd?.keymap[17]?.kind, "keyboard");
  assert.equal(fnWhileSocd.aulaHfd?.mainKeymap[49]?.kind, "socd");

  const clearedAgain = await client.command({ kind: "aulaHfdClearSocd" });
  assert.equal(clearedAgain.aulaHfd?.mainKeymap[49]?.kind, "default");

  await client.close();
});

test("AulaHfdKeyboardClient rejects non-refresh commands before initial refresh without sending HID writes or faulting", async () => {
  const sentCmds: number[] = [];
  const client = new AulaHfdKeyboardClient(fakeHfdDevice({ transport: "usb", sentCmds }));
  await client.readIdentity();
  sentCmds.length = 0;

  await assert.rejects(
    () => client.command({ kind: "aulaHfdLighting", patch: { brightness: 1 } }),
    /Read the keyboard before changing it/,
  );
  assert.equal(client.faulted, false);
  assert.deepEqual(sentCmds, []);

  const refreshed = await client.command({ kind: "refresh" });
  assert.equal(refreshed.aulaHfd?.state.lighting.brightness, 5);
  await client.close();
});

test("AulaHfdKeyboardClient keeps RangeError non-faulted and faults on HID transport failure", async () => {
  const client = new AulaHfdKeyboardClient(fakeHfdDevice({ transport: "usb", failCmd: AULA_HFD_COMMAND.setLedEffect }));
  await client.readIdentity();
  await client.command({ kind: "refresh" });

  await assert.rejects(() => client.command({ kind: "aulaHfdGameMode", patch: { sleepMinutes: 99 } }), RangeError);
  assert.equal(client.faulted, false);

  await assert.rejects(() => client.command({ kind: "aulaHfdLighting", patch: { brightness: 2 } }));
  assert.equal(client.faulted, true);

  await client.close();
});
