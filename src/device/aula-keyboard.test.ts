import assert from "node:assert/strict";
import test from "node:test";
import {
  AULA_COMMAND,
  AULA_CONFIG_USAGE,
  AULA_CONFIG_USAGE_PAGE,
  AULA_HERO_68_XS_RECEIVER_PID,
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
  AULA_INFO_PARAM,
  AULA_PARAM,
  AULA_REPORT_ID,
  AULA_VENDOR_ID,
  aulaV3Checksum,
  decodeAulaReport09,
  encodeAulaAck,
  fragmentAulaPacket,
} from "@openmouse/keyboard-protocol/aula";
import { AulaHfdKeyboardClient, AulaKeyboardClient } from "./aula-keyboard.ts";
import { createKeyboardClient, createSupportedClient, isKeyboardClient, listLogicalDevices } from "./device-clients.ts";
import { HID_FILTERS } from "./hid-filters.ts";
import { availableKeyboardWorkspaceTabs } from "../features/devices/workspace-tabs.ts";

function buildReplyBody(options: {
  cmd: number;
  param?: number;
  pages?: number;
  page?: number;
  len?: number;
  data?: readonly number[];
}): Uint8Array {
  const body = new Uint8Array(63);
  body[0] = options.cmd & 0xff;
  body[1] = (options.param ?? 0) & 0xff;
  body[3] = (options.pages ?? 1) & 0xff;
  body[4] = (options.page ?? 0) & 0xff;
  const data = options.data ?? [];
  body[5] = (options.len ?? data.length) & 0xff;
  for (let i = 0; i < data.length; i += 1) body[6 + i] = data[i]! & 0xff;
  body[62] = aulaV3Checksum(body);
  return body;
}

function fakeAulaDevice(options?: {
  failCmd?: (cmd: number, param: number) => boolean;
}): HIDDevice {
  const listeners = new Set<(event: HIDInputReportEvent) => void>();
  let rxChunks: Uint8Array[] = [];
  let devSeq = 1;
  let pollingCode = 0x00;
  let activeProfile = 0;
  let systemMode = 0;
  let mainLight = [0x11, 0x07, 0xff, 0x00, 0x00, 0x0c, 0x02];
  const sideLight = [0x01, 0x07, 0x00, 0x00, 0x00, 0x02, 0x01];
  const travel = new Map<number, number>([[0x0001, 200]]);
  const rt = new Map<number, [number, number, number]>([[0x0001, [0, 0, 0]]]);
  const dz = new Map<number, [number, number, number]>([[0x0001, [26, 25, 0]]]);
  const keymap = new Map<number, number>([[0x0001, 0x29]]);
  const keyRgb = new Map<number, [number, number, number]>([[0x0001, [0, 0, 0]]]);

  const emitRaw = (frame: Uint8Array) => {
    const event = {
      reportId: AULA_REPORT_ID,
      data: new DataView(frame.buffer, frame.byteOffset, frame.byteLength),
    } as unknown as HIDInputReportEvent;
    for (const listener of listeners) listener(event);
  };

  const sendBody = (body: Uint8Array) => {
    const { fragments, nextSeq } = fragmentAulaPacket(body, devSeq);
    devSeq = nextSeq;
    for (const fragment of fragments) queueMicrotask(() => emitRaw(fragment.frame));
  };

  const handle = (body: Uint8Array) => {
    const cmd = body[0]!;
    const param = body[1]!;
    const pages = body[3]!;
    const page = body[4]!;
    const len = body[5]!;
    const payload = body.subarray(6, 6 + len);
    if (options?.failCmd?.(cmd, param)) return;

    if (cmd === AULA_COMMAND.readInfo) {
      if (param === AULA_INFO_PARAM.modelId) return sendBody(buildReplyBody({ cmd, param, data: [0x12, 0x00, 0x00, 0x00, 0x00, 0x10] }));
      if (param === AULA_INFO_PARAM.firmwareVersion) return sendBody(buildReplyBody({ cmd, param, data: [0x17, 0x01] }));
      if (param === AULA_INFO_PARAM.macroCapacity) return sendBody(buildReplyBody({ cmd, param, len: 0, data: [0, 0, 0x10, 0] }));
      if (param === AULA_INFO_PARAM.advancedKeyCaps) return sendBody(buildReplyBody({ cmd, param, len: 0, data: [1, 0x7f] }));
      if (param === AULA_INFO_PARAM.minRtUm || param === AULA_INFO_PARAM.travelStepUm) return sendBody(buildReplyBody({ cmd, param, len: 0, data: [5] }));
      return sendBody(buildReplyBody({ cmd, param, len: 0, data: [] }));
    }
    if (cmd === AULA_COMMAND.readBattery) return sendBody(buildReplyBody({ cmd, param, data: [0x2b, 0x00] }));
    if (cmd === AULA_COMMAND.readProfile) return sendBody(buildReplyBody({ cmd, param, len: 0, data: [activeProfile] }));
    if (cmd === AULA_COMMAND.writeProfile) {
      activeProfile = payload[0]!;
      return sendBody(buildReplyBody({ cmd, param, data: [activeProfile] }));
    }
    if (cmd === AULA_COMMAND.readParam) {
      if (param === AULA_PARAM.pollingRate) return sendBody(buildReplyBody({ cmd, param, data: [pollingCode] }));
      if (param === AULA_PARAM.systemMode) return sendBody(buildReplyBody({ cmd, param, data: [systemMode] }));
      if (param === AULA_PARAM.mainLighting) return sendBody(buildReplyBody({ cmd, param, data: mainLight }));
      if (param === AULA_PARAM.sideLighting) return sendBody(buildReplyBody({ cmd, param, data: sideLight }));
      if (param === AULA_PARAM.sleepTimeout) return sendBody(buildReplyBody({ cmd, param, data: [0x00, 0x78] }));
      return sendBody(buildReplyBody({ cmd, param, data: [0] }));
    }
    if (cmd === AULA_COMMAND.writeParam) {
      if (param === AULA_PARAM.pollingRate) pollingCode = payload[0]!;
      if (param === AULA_PARAM.systemMode) systemMode = payload[0]!;
      if (param === AULA_PARAM.mainLighting) mainLight = [...payload];
      return sendBody(buildReplyBody({ cmd, param, data: [...payload] }));
    }
    if (cmd === AULA_COMMAND.readTravel) {
      const out: number[] = [];
      for (let i = 0; i + 2 <= payload.length; i += 2) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        const um = travel.get(id) ?? 200;
        out.push(payload[i]!, payload[i + 1]!, (um >> 8) & 0xff, um & 0xff, 0);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: out }));
    }
    if (cmd === AULA_COMMAND.writeTravel) {
      for (let i = 0; i + 5 <= payload.length; i += 5) {
        travel.set((payload[i]! << 8) | payload[i + 1]!, (payload[i + 2]! << 8) | payload[i + 3]!);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: [...payload] }));
    }
    if (cmd === AULA_COMMAND.readRapidTrigger) {
      const out: number[] = [];
      for (let i = 0; i + 2 <= payload.length; i += 2) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        const [en, p, r] = rt.get(id) ?? [0, 0, 0];
        out.push(payload[i]!, payload[i + 1]!, en, (p >> 8) & 0xff, p & 0xff, (r >> 8) & 0xff, r & 0xff, 0);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: out }));
    }
    if (cmd === AULA_COMMAND.writeRapidTrigger) {
      for (let i = 0; i + 8 <= payload.length; i += 8) {
        rt.set((payload[i]! << 8) | payload[i + 1]!, [payload[i + 2]!, (payload[i + 3]! << 8) | payload[i + 4]!, (payload[i + 5]! << 8) | payload[i + 6]!]);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: [...payload] }));
    }
    if (cmd === AULA_COMMAND.readDeadzone) {
      const out: number[] = [];
      for (let i = 0; i + 2 <= payload.length; i += 2) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        const [t, b, en] = dz.get(id) ?? [26, 25, 0];
        out.push(payload[i]!, payload[i + 1]!, (t >> 8) & 0xff, t & 0xff, (b >> 8) & 0xff, b & 0xff, 0, en);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: out }));
    }
    if (cmd === AULA_COMMAND.writeDeadzone) {
      for (let i = 0; i + 8 <= payload.length; i += 8) {
        dz.set((payload[i]! << 8) | payload[i + 1]!, [(payload[i + 2]! << 8) | payload[i + 3]!, (payload[i + 4]! << 8) | payload[i + 5]!, payload[i + 7]!]);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: [...payload] }));
    }
    if (cmd === AULA_COMMAND.readKeymap) {
      const out: number[] = [];
      for (let i = 0; i + 2 <= payload.length; i += 2) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        const kc = keymap.get(id) ?? 0x29;
        out.push(payload[i]!, payload[i + 1]!, (kc >>> 24) & 0xff, (kc >>> 16) & 0xff, (kc >>> 8) & 0xff, kc & 0xff);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: out }));
    }
    if (cmd === AULA_COMMAND.writeKeymap) {
      for (let i = 0; i + 6 <= payload.length; i += 6) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        const kc = ((payload[i + 2]! << 24) | (payload[i + 3]! << 16) | (payload[i + 4]! << 8) | payload[i + 5]!) >>> 0;
        keymap.set(id, kc);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: [...payload] }));
    }
    if (cmd === AULA_COMMAND.readKeyRgb) {
      const out: number[] = [];
      for (let i = 0; i + 2 <= payload.length; i += 2) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        const [r, g, b] = keyRgb.get(id) ?? [0, 0, 0];
        out.push(payload[i]!, payload[i + 1]!, r, g, b);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: out }));
    }
    if (cmd === AULA_COMMAND.writeKeyRgb) {
      for (let i = 0; i + 5 <= payload.length; i += 5) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        keyRgb.set(id, [payload[i + 2]!, payload[i + 3]!, payload[i + 4]!]);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: [...payload] }));
    }
  };

  return {
    vendorId: AULA_VENDOR_ID,
    productId: AULA_HERO_68_XS_RECEIVER_PID,
    productName: "Beiying Tech 8K Wireless Receiver",
    opened: false,
    collections: [{
      usagePage: AULA_CONFIG_USAGE_PAGE,
      usage: AULA_CONFIG_USAGE,
      inputReports: [],
      outputReports: [],
      featureReports: [],
      children: [],
    }],
    async open() { this.opened = true; },
    async close() { this.opened = false; },
    addEventListener(type: string, listener: (event: HIDInputReportEvent) => void) {
      if (type === "inputreport") listeners.add(listener);
    },
    removeEventListener(type: string, listener: (event: HIDInputReportEvent) => void) {
      if (type === "inputreport") listeners.delete(listener);
    },
    async sendReport(_reportId: number, data: BufferSource) {
      const frame = decodeAulaReport09(new Uint8Array(data as ArrayBuffer));
      if (!frame || frame.kind !== "data") return;
      queueMicrotask(() => emitRaw(encodeAulaAck(frame.seq, frame.total, frame.index)));
      if (frame.index === 1) rxChunks = [frame.data];
      else rxChunks.push(frame.data);
      if (frame.index === frame.total) {
        const total = rxChunks.reduce((sum, c) => sum + c.length, 0);
        const full = new Uint8Array(total);
        let offset = 0;
        for (const c of rxChunks) { full.set(c, offset); offset += c.length; }
        rxChunks = [];
        queueMicrotask(() => handle(full.subarray(1)));
      }
    },
  } as unknown as HIDDevice;
}

test("AULA HERO 68 XS 8K receiver routes to AulaKeyboardClient instead of VIA", async () => {
  const config = fakeAulaDevice();
  const boot = {
    vendorId: AULA_VENDOR_ID,
    productId: AULA_HERO_68_XS_RECEIVER_PID,
    productName: "Beiying Tech 8K Wireless Receiver",
    opened: false,
    collections: [{ usagePage: 0x0001, usage: 0x0006, inputReports: [], outputReports: [], featureReports: [], children: [] }],
  } as unknown as HIDDevice;

  const client = createKeyboardClient(config);
  assert.ok(client instanceof AulaKeyboardClient);
  assert.equal(client.family, "aula");
  assert.equal(isKeyboardClient(client), true);
  assert.equal(await createSupportedClient(config), null);
  assert.equal(createKeyboardClient(boot), null);
  assert.deepEqual(await listLogicalDevices([boot, config]), [config]);
  assert.ok(HID_FILTERS.some((f) => f.vendorId === AULA_VENDOR_ID && f.productId === AULA_HERO_68_XS_RECEIVER_PID));
});

test("AulaKeyboardClient reads workspace and applies verified commands", async () => {
  const client = new AulaKeyboardClient(fakeAulaDevice());
  const id = await client.readIdentity();
  assert.equal(id.brand, "AULA");
  assert.equal(id.firmwareVersion, "V1.170");
  assert.equal(id.boardId, null);

  const initial = await client.command({ kind: "refresh" });
  assert.equal(initial.aula?.state.modelId, "120000000010");
  assert.equal(initial.aula?.connectionType, "Wireless");
  assert.equal(initial.aula?.connectionDetail, "2.4 GHz 8K receiver");
  assert.equal(initial.aula?.state.pollingRateHz, 1000);
  assert.equal(initial.aula?.travel.length, 68);

  const polled = await client.command({ kind: "aulaPolling", hz: 8000 });
  assert.equal(polled.aula?.state.pollingRateHz, 8000);

  const prof = await client.command({ kind: "aulaProfile", profile: 1 });
  assert.equal(prof.aula?.activeProfile, 1);

  const sys = await client.command({ kind: "aulaSystem", mode: "macOS" });
  assert.equal(sys.aula?.state.systemMode, "macOS");

  const lit = await client.command({
    kind: "aulaLighting",
    zone: "main",
    state: { mode: 1, colorful: false, r: 0, g: 255, b: 0, brightness: 15, speed: 2 },
  });
  assert.equal(lit.aula?.state.mainLighting?.mode, 1);
  assert.equal(lit.aula?.state.mainLighting?.g, 255);

  const moved = await client.command({ kind: "aulaTravel", entries: [{ keyId: 0x0001, travelUm: 250 }] });
  assert.equal(moved.aula?.travel.find((e) => e.keyId === 0x0001)?.travelUm, 250);

  const layer1 = await client.command({ kind: "aulaKeymapLayer", layer: 1 });
  assert.equal(layer1.aula?.keymapLayer, 1);

  const remapped = await client.command({ kind: "aulaKeymap", layer: 1, entries: [{ keyId: 0x0001, keycode: 0x0000004b }] });
  assert.equal(remapped.aula?.keymap.find((e) => e.keyId === 0x0001)?.keycode, 0x0000004b);

  const painted = await client.command({ kind: "aulaPerKeyRgb", entries: [{ keyId: 0x0001, r: 0, g: 128, b: 255 }] });
  assert.equal(painted.aula?.perKeyRgb.find((e) => e.keyId === 0x0001)?.b, 255);
  assert.equal(painted.aula?.state.mainLighting?.mode, 19);

  await client.close();
});

test("AulaKeyboardClient recovers partial state on multi-step failures", async () => {
  // 1. Profile switch confirms, then reload fails -> invalidates old workspace.
  let failReadProfile = false;
  const c1 = new AulaKeyboardClient(fakeAulaDevice({
    failCmd: (cmd, param) => failReadProfile && cmd === AULA_COMMAND.readInfo && param === AULA_INFO_PARAM.modelId,
  }));
  await c1.readIdentity();
  await c1.command({ kind: "refresh" });
  failReadProfile = true;
  await assert.rejects(() => c1.command({ kind: "aulaProfile", profile: 1 }));
  assert.equal(c1.faulted, true);
  assert.deepEqual(c1.recoveredWorkspace(), { aula: undefined });
  assert.equal(c1.recoveredWorkspace(), null);
  await c1.close();

  // 2. OS mode switch confirms, then keymap read fails -> invalidates old workspace.
  let failKeymap = false;
  const c2 = new AulaKeyboardClient(fakeAulaDevice({
    failCmd: (cmd) => failKeymap && cmd === AULA_COMMAND.readKeymap,
  }));
  await c2.readIdentity();
  await c2.command({ kind: "refresh" });
  failKeymap = true;
  await assert.rejects(() => c2.command({ kind: "aulaSystem", mode: "macOS" }));
  assert.equal(c2.faulted, true);
  assert.deepEqual(c2.recoveredWorkspace(), { aula: undefined });
  await c2.close();

  // 3. Per-key RGB confirms, then switching main lighting mode fails -> retains confirmed perKeyRgb.
  let failLighting = false;
  const c3 = new AulaKeyboardClient(fakeAulaDevice({
    failCmd: (cmd, param) => failLighting && cmd === AULA_COMMAND.writeParam && param === AULA_PARAM.mainLighting,
  }));
  await c3.readIdentity();
  await c3.command({ kind: "refresh" });
  failLighting = true;
  await assert.rejects(() => c3.command({ kind: "aulaPerKeyRgb", entries: [{ keyId: 0x0001, r: 10, g: 20, b: 30 }] }));
  assert.equal(c3.faulted, true);
  const recovered = c3.recoveredWorkspace();
  assert.equal(recovered?.aula?.perKeyRgb.find((e) => e.keyId === 0x0001)?.b, 30);
  await c3.close();
});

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
  assert.deepEqual(availableKeyboardWorkspaceTabs("aula-hfd"), ["overview", "performance", "buttons", "lighting", "advanced"]);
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

test("the picker does not offer the AULA F75 cable id while the app has no F75 client", () => {
  assert.equal(HID_FILTERS.some(({ vendorId, productId }) => vendorId === 0x258a && productId === 0x010c), false);
  assert.equal(HID_FILTERS.some(({ vendorId, productId }) => vendorId === 0x3554 && productId === 0xfa09), true);
});
