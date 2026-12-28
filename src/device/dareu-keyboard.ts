import { DAREU_EK75_BACKLIGHT_EFFECT_IDS, DAREU_EK75_KEYS } from "./dareu-ek75-layout.ts";
import type { KeyboardClient } from "./keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "./keyboard-workspace.ts";
import type { KeyboardIdentityView, KeyboardPollingView } from "./types.ts";

export const DAREU_VENDOR_ID = 0x260d;
export const DAREU_EK75_PRO_USB_PID = 0x0046;
export const DAREU_EK75_PRO_DONGLE_PID = 0x0042;
export const DAREU_CONFIG_USAGE_PAGE = 0x000c;
export const DAREU_CONFIG_USAGE = 0x0001;

const REPORT_SIZE = 64;
const GET_CMD = 0x80;
const SET_CMD = 0x00;

const DATA_INDEX = {
  HDR_STATUS: 0,
  HDR_SIZE: 1,
  HDR_CLASS: 2,
  HDR_COMMAND: 3,
  HDR_PROFILE: 4,
  PAYLOAD_BASE: 6,
} as const;

const CMD_CLASS = {
  DEVICE: 0,
  KEY: 1,
  LIGHTING: 3,
  PROFILE: 5,
  MACRO: 6,
  POWER: 7,
} as const;

const DEV_CMD = {
  FW_VER: 0,
  SN: 2,
  POLLING_PERIOD: 4,
} as const;

const KEY_CMD = {
  ASSIGN: 3,
  WIN_LOCK_MAC_STATUS: 6,
  BULK_ASSIGN: 8,
} as const;

const LED_CMD = {
  ATTRIBUTE: 1,
  EFFECT: 2,
  BRIGHTNESS: 3,
} as const;

const PROFILE_CMD = {
  ACTIVE: 3,
  RESET: 5,
} as const;

const MACRO_CMD = {
  ID_LIST: 1,
  CREATE: 2,
  DELETE: 3,
  NAME: 4,
  MEMORY: 5,
} as const;

const POWER_CMD = {
  BAT_STATUS: 0,
  TIME_2_SLEEP: 2,
} as const;

export const DAREU_POLLING_RATES: readonly (readonly [id: number, hz: number])[] = [
  [8, 125],
  [4, 250],
  [2, 500],
  [1, 1000],
];

export const DAREU_BRIGHTNESS_LEVELS = [0, 70, 120, 190, 255] as const;

export const DAREU_LIGHT_EFFECTS: readonly { id: number; name: string }[] = [
  { id: 0, name: "Off" },
  { id: 1, name: "Static" },
  { id: 2, name: "Breathing" },
  { id: 3, name: "Neon" },
  { id: 4, name: "Reactive" },
  { id: 5, name: "Wave" },
  { id: 6, name: "Raindrop" },
  { id: 7, name: "Gather" },
  { id: 8, name: "Ripple" },
  { id: 9, name: "Running Light" },
  { id: 10, name: "Rotate" },
  { id: 11, name: "Starlit" },
  { id: 12, name: "Heatup" },
  { id: 19, name: "Lap" },
  { id: 20, name: "Rainbow Wave" },
  { id: 21, name: "Light Wave" },
  { id: 22, name: "Steady Stream" },
  { id: 23, name: "Start Up" },
  { id: 24, name: "Area Reactive" },
  { id: 25, name: "Line Reactive" },
  { id: 26, name: "Waterfall" },
  { id: 27, name: "Scanning" },
  { id: 28, name: "Heartbeat" },
  { id: 29, name: "Fluxay" },
  { id: 30, name: "Heart Breath" },
  { id: 31, name: "Moon Breath" },
  { id: 32, name: "Star Breath" },
];

export interface DareuKeyBinding {
  keyId: number;
  layer: 0 | 1;
  functionId: number;
  data: [number, number, number, number, number];
}

export interface DareuLedRegionState {
  regionId: number;
  effect: number;
  flag: number;
  speed: number;
  brightness: number;
  color: [number, number, number];
  colorList: [number, number, number][];
  effectList: number[];
}

export type DareuMacroEvent =
  | { kind: "keyDown"; usage: number }
  | { kind: "keyUp"; usage: number }
  | { kind: "mouse"; mask: number }
  | { kind: "delay"; ms: number }
  | { kind: "raw"; bytes: number[]; unknownLength?: boolean };

export interface DareuMacroInfo {
  id: number;
  name: string;
  nameKnown?: boolean;
  sizeBytes: number;
  events: DareuMacroEvent[];
}

export function encodeDareuMacroEvents(events: readonly DareuMacroEvent[]): Uint8Array {
  const bytes: number[] = [];
  for (const ev of events) {
    if (ev.kind === "keyDown") {
      bytes.push(4, ev.usage & 0xff);
    } else if (ev.kind === "keyUp") {
      bytes.push(5, ev.usage & 0xff);
    } else if (ev.kind === "mouse") {
      bytes.push(1, ev.mask & 0xff);
    } else if (ev.kind === "delay") {
      const ms = Math.max(1, Math.min(0xffffff, Math.round(ev.ms)));
      if (ms <= 255) {
        bytes.push(10, ms);
      } else if (ms <= 0xffff) {
        bytes.push(11, (ms >> 8) & 0xff, ms & 0xff);
      } else {
        bytes.push(12, (ms >> 16) & 0xff, (ms >> 8) & 0xff, ms & 0xff);
      }
    } else if (ev.kind === "raw") {
      bytes.push(...ev.bytes.map((b) => b & 0xff));
    }
  }
  return new Uint8Array(bytes);
}

export function decodeDareuMacroEvents(raw: Uint8Array): DareuMacroEvent[] {
  const events: DareuMacroEvent[] = [];
  let i = 0;
  while (i < raw.length) {
    const t = raw[i]!;
    if (t === 0 || t === 254) break;
    if (t === 1 && i + 1 < raw.length) {
      events.push({ kind: "mouse", mask: raw[i + 1]! });
      i += 2;
    } else if (t === 4 && i + 1 < raw.length) {
      events.push({ kind: "keyDown", usage: raw[i + 1]! });
      i += 2;
    } else if (t === 5 && i + 1 < raw.length) {
      events.push({ kind: "keyUp", usage: raw[i + 1]! });
      i += 2;
    } else if (t === 10 && i + 1 < raw.length) {
      events.push({ kind: "delay", ms: raw[i + 1]! });
      i += 2;
    } else if (t === 11 && i + 2 < raw.length) {
      events.push({ kind: "delay", ms: (raw[i + 1]! << 8) | raw[i + 2]! });
      i += 3;
    } else if (t === 12 && i + 3 < raw.length) {
      events.push({ kind: "delay", ms: (raw[i + 1]! << 16) | (raw[i + 2]! << 8) | raw[i + 3]! });
      i += 4;
    } else if ((t === 2 || t === 6 || t === 7 || t === 15 || t === 16) && i + 1 < raw.length) {
      events.push({ kind: "raw", bytes: Array.from(raw.subarray(i, i + 2)) });
      i += 2;
    } else if ((t === 8 || t === 9) && i + 2 < raw.length) {
      events.push({ kind: "raw", bytes: Array.from(raw.subarray(i, i + 3)) });
      i += 3;
    } else if ((t === 3 || t === 13) && i + 4 < raw.length) {
      events.push({ kind: "raw", bytes: Array.from(raw.subarray(i, i + 5)) });
      i += 5;
    } else if (t === 14 && i + 5 < raw.length) {
      events.push({ kind: "raw", bytes: Array.from(raw.subarray(i, i + 6)) });
      i += 6;
    } else {
      events.push({ kind: "raw", bytes: Array.from(raw.subarray(i)), unknownLength: true });
      break;
    }
  }
  return events;
}

export interface DareuWorkspace {
  profileId: number;
  pollingRateHz: number | null;
  winMacMode: 0 | 1 | null;
  connectionMode: "usb" | "2.4g";
  battery: {
    status: number;
    level: number;
    maxLevel: number;
    critical: number;
  } | null;
  sleep: {
    enabled: boolean;
    seconds: number;
  } | null;
  regions: DareuLedRegionState[];
  keymapLayer0: Record<number, DareuKeyBinding>;
  keymapLayer1: Record<number, DareuKeyBinding>;
  macros: DareuMacroInfo[];
  macrosStale?: boolean;
}

export type DareuKeyboardCommand =
  | { kind: "dareuSetProfile"; profileId: number }
  | { kind: "dareuResetProfile"; profileId: number }
  | { kind: "dareuSetPollingRate"; hz: number }
  | { kind: "dareuSetSleep"; enabled: boolean; seconds: number }
  | { kind: "dareuReadMacros" }
  | { kind: "dareuCreateMacro"; id: number; name: string }
  | { kind: "dareuRenameMacro"; id: number; name: string }
  | { kind: "dareuSaveMacroData"; id: number; events: readonly DareuMacroEvent[] }
  | { kind: "dareuDeleteMacro"; id: number }
  | {
      kind: "dareuSetLighting";
      regionId: number;
      effect: number;
      flag: number;
      speed: number;
      brightness: number;
      color?: readonly [number, number, number];
      colorList?: readonly (readonly [number, number, number])[];
      syncToMain?: boolean;
    }
  | { kind: "dareuReadKeymap"; layer: 0 | 1 }
  | {
      kind: "dareuSetKey";
      keyId: number;
      layer: 0 | 1;
      functionId: number;
      data: readonly [number, number, number, number, number];
    };

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hasDareuConfigCollection(collections: readonly HIDCollectionInfo[]): boolean {
  return collections.some((collection) => {
    const matchesPage = collection.usagePage === DAREU_CONFIG_USAGE_PAGE && collection.usage === DAREU_CONFIG_USAGE;
    if (matchesPage) {
      const hasFeature = (collection.featureReports?.length ?? 0) > 0;
      const hasInput = (collection.inputReports?.length ?? 0) > 0;
      // On Windows EK75 PRO, mi_03 has featureReports and no inputReports, whereas mi_02&col02 has inputReports and no featureReports.
      if (hasFeature || !hasInput) return true;
    }
    return collection.children ? hasDareuConfigCollection(collection.children) : false;
  });
}

function decodeFirmwareVersion(raw: Uint8Array): string {
  const major = raw[DATA_INDEX.PAYLOAD_BASE] ?? 0;
  const minor = raw[DATA_INDEX.PAYLOAD_BASE + 1] ?? 0;
  const patch = raw[DATA_INDEX.PAYLOAD_BASE + 2] ?? 0;
  return `v${major}.${minor}.${patch}`;
}

function decodeSerial(raw: Uint8Array): string | null {
  const slice = raw.subarray(DATA_INDEX.PAYLOAD_BASE, DATA_INDEX.PAYLOAD_BASE + 16);
  if (slice.every((b) => b === 0) || slice.every((b) => b === 0xff)) return null;
  const ascii = Array.from(slice)
    .filter((b) => b >= 0x20 && b <= 0x7e)
    .map((b) => String.fromCharCode(b))
    .join("");
  if (ascii.length >= 8) return ascii;
  return Array.from(slice, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export class DareuKeyboardClient implements KeyboardClient {
  readonly family = "dareu" as const;
  readonly brand = "Dareu";
  readonly device: HIDDevice;
  private targetId: number;
  private activeProfileId = 1;
  private identityConfirmed = false;
  private lastWorkspace: DareuWorkspace | null = null;
  private txChain: Promise<unknown> = Promise.resolve();
  private closed = false;

  constructor(device: HIDDevice) {
    this.device = device;
    this.targetId = device.productId === DAREU_EK75_PRO_DONGLE_PID ? 0x10 : 0x00;
  }

  static isSupported(device: HIDDevice): boolean {
    if (device.vendorId !== DAREU_VENDOR_ID) return false;
    if (device.productId !== DAREU_EK75_PRO_USB_PID && device.productId !== DAREU_EK75_PRO_DONGLE_PID) return false;
    return hasDareuConfigCollection(device.collections);
  }

  get name(): string {
    return this.identityConfirmed ? "Dareu EK75 PRO" : (this.device.productName || "Dareu EK75 PRO");
  }

  async open(): Promise<void> {
    this.closed = false;
    if (!this.device.opened) await this.device.open();
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.device.opened) await this.device.close();
  }

  private transact(
    hdrSize: number,
    cmdClass: number,
    cmd: number,
    profileId = 0,
    payload: readonly number[] = [],
  ): Promise<Uint8Array> {
    const run = () => this.transactUnlocked(hdrSize, cmdClass, cmd, profileId, payload);
    const next = this.txChain.then(run, run);
    this.txChain = next.catch(() => undefined);
    return next;
  }

  private async transactUnlocked(
    hdrSize: number,
    cmdClass: number,
    cmd: number,
    profileId = 0,
    payload: readonly number[] = [],
  ): Promise<Uint8Array> {
    if (this.closed) {
      throw new Error("Dareu HID device was closed.");
    }
    if (!this.device.opened) await this.device.open();
    const pkt = new Uint8Array(REPORT_SIZE).fill(0);
    pkt[DATA_INDEX.HDR_STATUS] = this.targetId;
    pkt[DATA_INDEX.HDR_SIZE] = hdrSize;
    pkt[DATA_INDEX.HDR_CLASS] = cmdClass;
    pkt[DATA_INDEX.HDR_COMMAND] = cmd;
    pkt[DATA_INDEX.HDR_PROFILE] = profileId;
    for (let i = 0; i < payload.length && DATA_INDEX.PAYLOAD_BASE + i < REPORT_SIZE; i++) {
      pkt[DATA_INDEX.PAYLOAD_BASE + i] = payload[i] & 0xff;
    }

    await this.device.sendFeatureReport(0, pkt);
    const isBulk = cmdClass === CMD_CLASS.KEY && (cmd & 0x7f) === KEY_CMD.BULK_ASSIGN;
    if (this.targetId !== 0) {
      await wait((cmd & GET_CMD) === 0 ? 100 : isBulk ? 80 : 50);
    } else {
      await wait(6);
    }

    const pollMs = this.targetId !== 0 ? 15 : 4;
    const maxRetries = isBulk ? 45 : 30;
    for (let retry = 0; retry < maxRetries; retry++) {
      await wait(pollMs);
      const view = await this.device.receiveFeatureReport(0);
      const buf = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
      // Exact tgdevice.js CommandProcess normalization: strip report-id byte when 65 bytes or 64 bytes with low nibble 0.
      const raw =
        buf.byteLength === 65
          ? buf.slice(1)
          : (buf[DATA_INDEX.HDR_STATUS] & 0x0f) !== 0
            ? buf
            : buf.slice(1);
      if (
        (raw[DATA_INDEX.HDR_STATUS] & 0x0f) === 2 &&
        raw[DATA_INDEX.HDR_CLASS] === cmdClass &&
        (raw[DATA_INDEX.HDR_COMMAND] & 0x7f) === (cmd & 0x7f)
      ) {
        return raw;
      }
    }
    throw new Error(`Dareu HID command 0x${cmdClass.toString(16)}/0x${cmd.toString(16)} timed out.`);
  }

  async readIdentity(): Promise<KeyboardIdentityView> {
    let fwRaw: Uint8Array;
    try {
      fwRaw = await this.transact(3, CMD_CLASS.DEVICE, DEV_CMD.FW_VER | GET_CMD);
    } catch (err) {
      if (this.targetId !== 0) {
        this.targetId = 0;
        fwRaw = await this.transact(3, CMD_CLASS.DEVICE, DEV_CMD.FW_VER | GET_CMD);
      } else {
        throw err;
      }
    }
    const snRaw = await this.transact(3, CMD_CLASS.DEVICE, DEV_CMD.SN | GET_CMD).catch(() => null);
    this.identityConfirmed = true;
    return {
      brand: "Dareu",
      name: "Dareu EK75 PRO",
      boardId: null,
      capabilities: null,
      firmwareVersion: decodeFirmwareVersion(fwRaw),
      appVersion: null,
      pcbVersion: null,
      serial: snRaw ? decodeSerial(snRaw) : null,
    };
  }

  async readPolling(): Promise<KeyboardPollingView> {
    const raw = await this.transact(2, CMD_CLASS.DEVICE, DEV_CMD.POLLING_PERIOD | GET_CMD, this.activeProfileId);
    const rateId = raw[DATA_INDEX.PAYLOAD_BASE + 1] ?? 1;
    const match = DAREU_POLLING_RATES.find(([id]) => id === rateId);
    return { currentHz: match ? match[1] : null, supportedHz: DAREU_POLLING_RATES.map(([, hz]) => hz) };
  }

  async setPollingRate(hz: number): Promise<KeyboardPollingView> {
    const match = DAREU_POLLING_RATES.find(([, rate]) => rate === hz);
    if (!match) throw new RangeError(`Unsupported Dareu polling rate: ${hz} Hz`);
    await this.transact(2, CMD_CLASS.DEVICE, DEV_CMD.POLLING_PERIOD | SET_CMD, this.activeProfileId, [0, match[0]]);
    return this.readPolling();
  }

  private async readRegionAttribute(regionId: number): Promise<number[]> {
    const raw = await this.transact(1, CMD_CLASS.LIGHTING, LED_CMD.ATTRIBUTE | GET_CMD, 0, [regionId]).catch(() => null);
    if (!raw) return [];
    const count = raw[DATA_INDEX.PAYLOAD_BASE + 5] ?? 0;
    const ids: number[] = [];
    for (let i = 0; i < count && DATA_INDEX.PAYLOAD_BASE + 6 + i < raw.length; i++) {
      const id = raw[DATA_INDEX.PAYLOAD_BASE + 6 + i]!;
      // tgdevice.js filters out custom frame slots 13..18
      if (id < 13 || id > 18) ids.push(id);
    }
    return ids;
  }

  private async readRegion(regionId: number): Promise<DareuLedRegionState> {
    const attrIds = await this.readRegionAttribute(regionId);
    const effRaw = await this.transact(1, CMD_CLASS.LIGHTING, LED_CMD.EFFECT | GET_CMD, this.activeProfileId, [regionId]);
    const briRaw = await this.transact(2, CMD_CLASS.LIGHTING, LED_CMD.BRIGHTNESS | GET_CMD, this.activeProfileId, [regionId]);
    const colorCount = effRaw[DATA_INDEX.PAYLOAD_BASE + 4] ?? 0;
    const colorList: [number, number, number][] = [];
    for (let i = 0; i < colorCount && DATA_INDEX.PAYLOAD_BASE + 5 + 3 * i + 2 < effRaw.length; i++) {
      colorList.push([
        effRaw[DATA_INDEX.PAYLOAD_BASE + 5 + 3 * i] ?? 255,
        effRaw[DATA_INDEX.PAYLOAD_BASE + 5 + 3 * i + 1] ?? 255,
        effRaw[DATA_INDEX.PAYLOAD_BASE + 5 + 3 * i + 2] ?? 255,
      ]);
    }
    const effectList = attrIds.length
      ? attrIds
      : regionId === 1
        ? [...DAREU_EK75_BACKLIGHT_EFFECT_IDS]
        : DAREU_LIGHT_EFFECTS.map((e) => e.id);
    return {
      regionId,
      effect: effRaw[DATA_INDEX.PAYLOAD_BASE + 1] ?? 1,
      flag: effRaw[DATA_INDEX.PAYLOAD_BASE + 2] ?? 0,
      speed: effRaw[DATA_INDEX.PAYLOAD_BASE + 3] ?? 0,
      color: colorList[0] ?? [255, 255, 255],
      colorList,
      brightness: briRaw[DATA_INDEX.PAYLOAD_BASE + 1] ?? 120,
      effectList,
    };
  }

  private async readWinMacMode(): Promise<0 | 1 | null> {
    const raw = await this.transact(2, CMD_CLASS.KEY, KEY_CMD.WIN_LOCK_MAC_STATUS | GET_CMD, this.activeProfileId).catch(() => null);
    if (!raw) return null;
    const mode = raw[DATA_INDEX.PAYLOAD_BASE + 1];
    return mode === 1 ? 1 : 0;
  }

  private async readSingleKey(keyId: number, layer: 0 | 1): Promise<DareuKeyBinding> {
    const raw = await this.transact(
      8,
      CMD_CLASS.KEY,
      KEY_CMD.ASSIGN | GET_CMD,
      this.activeProfileId,
      [keyId, layer, 0, 0, 0, 0, 0, 0],
    );
    return {
      keyId,
      layer,
      functionId: raw[DATA_INDEX.PAYLOAD_BASE + 2] ?? 0,
      data: [
        raw[DATA_INDEX.PAYLOAD_BASE + 3] ?? 0,
        raw[DATA_INDEX.PAYLOAD_BASE + 4] ?? 0,
        raw[DATA_INDEX.PAYLOAD_BASE + 5] ?? 0,
        raw[DATA_INDEX.PAYLOAD_BASE + 6] ?? 0,
        raw[DATA_INDEX.PAYLOAD_BASE + 7] ?? 0,
      ],
    };
  }

  private async readKeymap(layer: 0 | 1): Promise<Record<number, DareuKeyBinding>> {
    const map: Record<number, DareuKeyBinding> = {};
    const ids = DAREU_EK75_KEYS.map((k) => k.id);
    const chunkSize = this.targetId !== 0 ? 4 : 7;

    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      const payload: number[] = [chunk.length];
      for (const keyId of chunk) {
        payload.push(keyId, layer, 0, 0, 0, 0, 0, 0);
      }

      let raw: Uint8Array | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          raw = await this.transact(
            8 * chunk.length + 1,
            CMD_CLASS.KEY,
            KEY_CMD.BULK_ASSIGN | GET_CMD,
            this.activeProfileId,
            payload,
          );
          break;
        } catch {
          await wait(120);
        }
      }

      if (raw) {
        for (let j = 0; j < chunk.length; j++) {
          const base = DATA_INDEX.PAYLOAD_BASE + 8 * j;
          map[chunk[j]!] = {
            keyId: chunk[j]!,
            layer,
            functionId: raw[base + 3] ?? 0,
            data: [
              raw[base + 4] ?? 0,
              raw[base + 5] ?? 0,
              raw[base + 6] ?? 0,
              raw[base + 7] ?? 0,
              raw[base + 8] ?? 0,
            ],
          };
        }
      } else {
        // Fallback to single-key GET (0x1/0x83) if bulk GET (0x1/0x88) timed out over 2.4G RF.
        for (const keyId of chunk) {
          try {
            map[keyId] = await this.readSingleKey(keyId, layer);
          } catch {
            // Keep key unset so UI falls back to factory default instead of failing the entire map.
          }
        }
      }
    }
    return map;
  }

  private async setKeyAssign(
    keyId: number,
    layer: 0 | 1,
    functionId: number,
    data: readonly [number, number, number, number, number],
  ): Promise<void> {
    await this.transact(8, CMD_CLASS.KEY, KEY_CMD.ASSIGN | SET_CMD, this.activeProfileId, [
      keyId,
      layer,
      functionId,
      data[0],
      data[1],
      data[2],
      data[3],
      data[4],
    ]);
  }

  private async readWorkspace(): Promise<DareuWorkspace> {
    const profRaw = await this.transact(0, CMD_CLASS.PROFILE, PROFILE_CMD.ACTIVE | GET_CMD);
    const profileId = profRaw[DATA_INDEX.HDR_PROFILE] ?? 0;
    if (profileId <= 0) {
      throw new Error("Dareu keyboard returned an invalid active profile ID.");
    }
    this.activeProfileId = profileId;
    const polling = await this.readPolling().catch(() => ({ currentHz: null, supportedHz: [] }));
    const winMacMode = await this.readWinMacMode();
    const batRaw = await this.transact(3, CMD_CLASS.POWER, POWER_CMD.BAT_STATUS | GET_CMD).catch(() => null);
    const sleepRaw = await this.transact(3, CMD_CLASS.POWER, POWER_CMD.TIME_2_SLEEP | GET_CMD, this.activeProfileId).catch(() => null);
    const r1 = await this.readRegion(1).catch(() => null);
    const r4 = await this.readRegion(4).catch(() => null);

    const regions: DareuLedRegionState[] = [];
    if (r1) regions.push(r1);
    if (r4) regions.push(r4);

    const ws: DareuWorkspace = {
      profileId: this.activeProfileId,
      pollingRateHz: polling.currentHz,
      winMacMode,
      connectionMode: this.targetId !== 0 ? "2.4g" : "usb",
      battery: batRaw
        ? {
            status: batRaw[DATA_INDEX.PAYLOAD_BASE] ?? 0,
            level: batRaw[DATA_INDEX.PAYLOAD_BASE + 1] ?? 0,
            maxLevel: batRaw[DATA_INDEX.PAYLOAD_BASE + 2] ?? 100,
            critical: batRaw[DATA_INDEX.PAYLOAD_BASE + 3] ?? 0,
          }
        : null,
      sleep: sleepRaw
        ? {
            enabled: (sleepRaw[DATA_INDEX.PAYLOAD_BASE] ?? 0) !== 0,
            seconds: ((sleepRaw[DATA_INDEX.PAYLOAD_BASE + 1] ?? 0) << 8) | (sleepRaw[DATA_INDEX.PAYLOAD_BASE + 2] ?? 0),
          }
        : null,
      regions,
      keymapLayer0: this.lastWorkspace?.profileId === this.activeProfileId ? this.lastWorkspace.keymapLayer0 : {},
      keymapLayer1: this.lastWorkspace?.profileId === this.activeProfileId ? this.lastWorkspace.keymapLayer1 : {},
      macros: this.lastWorkspace?.macros ?? [],
      macrosStale: this.lastWorkspace?.macrosStale,
    };
    this.lastWorkspace = ws;
    return ws;
  }

  private async getMultiPacket(
    profileId: number,
    cmdClass: number,
    cmd: number,
    prefix: readonly number[],
    lenBytes: 1 | 2,
  ): Promise<Uint8Array> {
    const query = await this.transact(1, cmdClass, cmd | GET_CMD, profileId, prefix);
    const base = DATA_INDEX.PAYLOAD_BASE + prefix.length;
    const total =
      lenBytes === 1
        ? (query[base] ?? 0)
        : ((query[base] ?? 0) << 8) | (query[base + 1] ?? 0);
    const out = new Uint8Array(total);
    let offset = 0;
    while (offset < total) {
      const chunk = Math.min(48, total - offset);
      const header =
        lenBytes === 1
          ? [total & 0xff, offset & 0xff]
          : [(total >> 8) & 0xff, total & 0xff, (offset >> 8) & 0xff, offset & 0xff];
      const payload = [...prefix, ...header];
      const raw = await this.transact(chunk + prefix.length + 2 * lenBytes, cmdClass, cmd | GET_CMD, profileId, payload);
      const dataStart = DATA_INDEX.PAYLOAD_BASE + prefix.length + 2 * lenBytes;
      for (let i = 0; i < chunk; i++) {
        out[offset + i] = raw[dataStart + i] ?? 0;
      }
      offset += chunk;
    }
    return out;
  }

  private async setMultiPacket(
    profileId: number,
    cmdClass: number,
    cmd: number,
    prefix: readonly number[],
    data: Uint8Array,
    lenBytes: 1 | 2,
  ): Promise<void> {
    const total = data.length;
    let offset = 0;
    while (offset < total) {
      const chunk = Math.min(48, total - offset);
      const header =
        lenBytes === 1
          ? [total & 0xff, offset & 0xff]
          : [(total >> 8) & 0xff, total & 0xff, (offset >> 8) & 0xff, offset & 0xff];
      const payload: number[] = [...prefix, ...header];
      for (let i = 0; i < chunk; i++) {
        payload.push(data[offset + i] ?? 0);
      }
      await this.transact(chunk + prefix.length + 2 * lenBytes, cmdClass, cmd | SET_CMD, profileId, payload);
      offset += chunk;
    }
  }

  private async readMacros(): Promise<DareuMacroInfo[]> {
    const idsRaw = await this.getMultiPacket(0, CMD_CLASS.MACRO, MACRO_CMD.ID_LIST, [], 1);
    const ids = Array.from(idsRaw).filter((id) => id !== 0);
    const list: DareuMacroInfo[] = [];
    for (const id of ids) {
      let decoded = "";
      try {
        const nameBytes = await this.getMultiPacket(0, CMD_CLASS.MACRO, MACRO_CMD.NAME, [id], 1);
        decoded = nameBytes.length ? new TextDecoder().decode(nameBytes).replace(/\0+$/g, "").trim() : "";
      } catch {
        decoded = "";
      }
      const memBytes = await this.getMultiPacket(0, CMD_CLASS.MACRO, MACRO_CMD.MEMORY, [id], 2);
      list.push({
        id,
        name: decoded || `Macro ${id}`,
        nameKnown: decoded.length > 0,
        sizeBytes: memBytes.length,
        events: decodeDareuMacroEvents(memBytes),
      });
    }
    return list;
  }

  private async writeLightingRegion(
    regionId: number,
    effect: number,
    flag: number,
    speed: number,
    brightness: number,
    colorList: readonly (readonly [number, number, number])[],
  ): Promise<void> {
    const payload: number[] = [regionId, effect, flag, speed, colorList.length];
    for (const c of colorList) {
      payload.push(c[0], c[1], c[2]);
    }
    await this.transact(5 + 3 * colorList.length, CMD_CLASS.LIGHTING, LED_CMD.EFFECT | SET_CMD, this.activeProfileId, payload);
    await this.transact(2, CMD_CLASS.LIGHTING, LED_CMD.BRIGHTNESS | SET_CMD, this.activeProfileId, [
      regionId,
      brightness,
    ]);
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    if (command.kind === "refresh") {
      return { dareu: await this.readWorkspace() };
    }
    if (command.kind === "dareuSetProfile") {
      await this.transact(0, CMD_CLASS.PROFILE, PROFILE_CMD.ACTIVE | SET_CMD, command.profileId);
      this.activeProfileId = command.profileId;
      await wait(this.targetId !== 0 ? 600 : 150);
      if (this.lastWorkspace) {
        this.lastWorkspace = { ...this.lastWorkspace, keymapLayer0: {}, keymapLayer1: {} };
      }
      return { dareu: await this.readWorkspace() };
    }
    if (command.kind === "dareuResetProfile") {
      await this.transact(0, CMD_CLASS.PROFILE, PROFILE_CMD.RESET | SET_CMD, command.profileId);
      await wait(this.targetId !== 0 ? 600 : 200);
      if (this.lastWorkspace) {
        this.lastWorkspace = { ...this.lastWorkspace, keymapLayer0: {}, keymapLayer1: {} };
      }
      return { dareu: await this.readWorkspace() };
    }
    if (command.kind === "dareuSetPollingRate") {
      await this.setPollingRate(command.hz);
      return { dareu: await this.readWorkspace() };
    }
    if (command.kind === "dareuSetSleep") {
      const sec = Math.max(0, Math.min(65535, Math.round(command.seconds)));
      await this.transact(3, CMD_CLASS.POWER, POWER_CMD.TIME_2_SLEEP | SET_CMD, this.activeProfileId, [
        command.enabled ? 1 : 0,
        (sec >> 8) & 0xff,
        sec & 0xff,
      ]);
      return { dareu: await this.readWorkspace() };
    }
    if (command.kind === "dareuSetLighting") {
      const colorList: readonly (readonly [number, number, number])[] =
        command.colorList !== undefined
          ? command.colorList
          : command.color
            ? [command.color]
            : [];
      await this.writeLightingRegion(
        command.regionId,
        command.effect,
        command.flag,
        command.speed,
        command.brightness,
        colorList,
      );
      if (command.syncToMain && command.regionId !== 1) {
        await this.writeLightingRegion(1, command.effect, command.flag, command.speed, command.brightness, colorList);
      }
      return { dareu: await this.readWorkspace() };
    }
    if (command.kind === "dareuReadKeymap") {
      const base = this.lastWorkspace ?? (await this.readWorkspace());
      const map = await this.readKeymap(command.layer);
      const next: DareuWorkspace =
        command.layer === 0 ? { ...base, keymapLayer0: map } : { ...base, keymapLayer1: map };
      this.lastWorkspace = next;
      return { dareu: next };
    }
    if (command.kind === "dareuSetKey") {
      await this.setKeyAssign(command.keyId, command.layer, command.functionId, command.data);
      const base = this.lastWorkspace ?? (await this.readWorkspace());
      const binding: DareuKeyBinding = {
        keyId: command.keyId,
        layer: command.layer,
        functionId: command.functionId,
        data: [...command.data] as [number, number, number, number, number],
      };
      const next: DareuWorkspace =
        command.layer === 0
          ? { ...base, keymapLayer0: { ...base.keymapLayer0, [command.keyId]: binding } }
          : { ...base, keymapLayer1: { ...base.keymapLayer1, [command.keyId]: binding } };
      this.lastWorkspace = next;
      return { dareu: next };
    }
    if (command.kind === "dareuReadMacros") {
      const base = this.lastWorkspace ?? (await this.readWorkspace());
      const macros = await this.readMacros();
      const next: DareuWorkspace = { ...base, macros, macrosStale: false };
      this.lastWorkspace = next;
      return { dareu: next };
    }
    if (command.kind === "dareuCreateMacro") {
      const base = this.lastWorkspace ?? (await this.readWorkspace());
      const id = Math.max(1, Math.min(255, Math.round(command.id)));
      // Allocate initial macro buffer (256 bytes) so subsequent saves fit cleanly in onboard flash.
      await this.transact(3, CMD_CLASS.MACRO, MACRO_CMD.CREATE | SET_CMD, 0, [id, 0x01, 0x00]);
      const encoded = new TextEncoder().encode(command.name.trim() || `Macro ${id}`);
      let nameError: unknown = null;
      if (encoded.length > 0) {
        try {
          await this.setMultiPacket(0, CMD_CLASS.MACRO, MACRO_CMD.NAME, [id], encoded, 1);
        } catch (err) {
          nameError = err;
        }
      }
      const macros = await this.readMacros().catch(() => null);
      if (macros) {
        const next: DareuWorkspace = { ...base, macros, macrosStale: false };
        this.lastWorkspace = next;
        if (nameError) throw nameError;
        return { dareu: next };
      }
      if (nameError) throw nameError;
      return { dareu: base };
    }
    if (command.kind === "dareuRenameMacro") {
      const base = this.lastWorkspace ?? (await this.readWorkspace());
      const cleanName = command.name.trim() || `Macro ${command.id}`;
      const encoded = new TextEncoder().encode(cleanName);
      await this.setMultiPacket(0, CMD_CLASS.MACRO, MACRO_CMD.NAME, [command.id], encoded, 1);
      const macros = await this.readMacros();
      // Keep UI updated even if firmware ignores name read-back.
      const patched = macros.map((m) => (m.id === command.id ? { ...m, name: cleanName, nameKnown: true } : m));
      const next: DareuWorkspace = { ...base, macros: patched, macrosStale: false };
      this.lastWorkspace = next;
      return { dareu: next };
    }
    if (command.kind === "dareuSaveMacroData") {
      const base = this.lastWorkspace ?? (await this.readWorkspace());
      const encoded = encodeDareuMacroEvents(command.events);
      if (encoded.length > 0xffff) {
        throw new RangeError(`Dareu macro payload too large (${encoded.length} bytes; max 65535).`);
      }
      const existing = base.macros.find((m) => m.id === command.id);
      const allocLen = Math.max(encoded.length, 1);
      // Recreate slot with exact payload length so firmware allocates enough flash for MCO_CMD_MEMORY.
      await this.transact(0, CMD_CLASS.MACRO, MACRO_CMD.DELETE | SET_CMD, 0, [command.id]).catch(() => undefined);
      try {
        await this.transact(3, CMD_CLASS.MACRO, MACRO_CMD.CREATE | SET_CMD, 0, [
          command.id,
          (allocLen >> 8) & 0xff,
          allocLen & 0xff,
        ]);
        if (existing?.name && existing.nameKnown !== false) {
          const nameBytes = new TextEncoder().encode(existing.name);
          await this.setMultiPacket(0, CMD_CLASS.MACRO, MACRO_CMD.NAME, [command.id], nameBytes, 1);
        }
        if (encoded.length > 0) {
          await this.setMultiPacket(0, CMD_CLASS.MACRO, MACRO_CMD.MEMORY, [command.id], encoded, 2);
        }
      } catch (err) {
        if (this.lastWorkspace) {
          this.lastWorkspace = {
            ...this.lastWorkspace,
            macros: this.lastWorkspace.macros.filter((m) => m.id !== command.id),
            macrosStale: true,
          };
        }
        throw err;
      }
      const macros = await this.readMacros();
      const next: DareuWorkspace = { ...base, macros, macrosStale: false };
      this.lastWorkspace = next;
      return { dareu: next };
    }
    if (command.kind === "dareuDeleteMacro") {
      const base = this.lastWorkspace ?? (await this.readWorkspace());
      await this.transact(0, CMD_CLASS.MACRO, MACRO_CMD.DELETE | SET_CMD, 0, [command.id]);
      const macros = await this.readMacros();
      const next: DareuWorkspace = { ...base, macros, macrosStale: false };
      this.lastWorkspace = next;
      return { dareu: next };
    }
    throw new Error("This command is not supported by the Dareu EK75 PRO.");
  }
}
