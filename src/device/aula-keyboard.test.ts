import assert from "node:assert/strict";
import test from "node:test";
import {
  AULA_COMMAND,
  AULA_CONFIG_USAGE,
  AULA_CONFIG_USAGE_PAGE,
  AULA_HERO_68_XS_RECEIVER_PID,
  AULA_INFO_PARAM,
  AULA_PARAM,
  AULA_REPORT_ID,
  AULA_VENDOR_ID,
  aulaV3Checksum,
  decodeAulaReport09,
  encodeAulaAck,
  fragmentAulaPacket,
} from "@openmouse/keyboard-protocol/aula";
import { AulaKeyboardClient } from "./aula-keyboard.ts";
import { createKeyboardClient, createSupportedClient, isKeyboardClient, listLogicalDevices } from "./device-clients.ts";
import { HID_FILTERS } from "./hid-filters.ts";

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
