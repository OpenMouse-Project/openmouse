/**
 * A firmware stand-in for the ROG Harpe Ace Mini (0x1B63) that keeps all five
 * onboard profiles as separate state, so the cross-profile actions can be
 * exercised without hardware.
 *
 * The wire layout mirrors `mouse-protocol/src/asus/index.ts`: four DPI stages
 * with X/Y reads, one "Scroll wheel" RGB zone, and Gear Link's power block.
 * The five profiles ship identical settings and differ only in lighting, as
 * the real mouse does out of the box. Every request and reply is kept in
 * `frames` so a scenario can assert the exact command sequence.
 */
import { ASUS_MICE, ASUS_REPORT_SIZE } from "../../../mouse-protocol/dist/asus/index.js";
export type SimDirection = "out" | "in";

export type SimFrame = {
  seq: number;
  direction: SimDirection;
  reportId: number;
  bytes: number[];
};

export type SimPower = {
  /** Gear Link's idle-time code: 0..4 for 1/2/3/5/10 minutes, 0xff for never. */
  sleepCode: number;
  lowBatteryWarning: number;
  batteryType: number;
  fullChargeEffect: boolean;
};

export type SimLighting = {
  mode: number;
  brightness: number;
  red: number;
  green: number;
  blue: number;
};

export type SimProfile = {
  dpiStages: number[];
  activeDpiStage: number;
  rateIndex: number;
  debounceRaw: number;
  angleSnapping: boolean;
  angleTuning: number;
  liftOff: "Low" | "High";
  power: SimPower;
  lighting: SimLighting;
  /** Wire button id -> wire action code. */
  buttons: Map<number, number>;
  dpiColors: number[][];
};

const STAGES = 4;
const STEP_DPI = 50;
const FIELD_RATE = 0;
const FIELD_DEBOUNCE = 1;
const FIELD_SNAPPING = 2;
const FIELDS_OFFSET = 4 + STAGES * 2;
const ANGLE_OFFSET = FIELDS_OFFSET + 6;
/** "Scroll wheel" is wire zone 1. */
const ZONE_ID = 1;
/** 1000 Hz in the polling table. */
export const RATE_INDEX_1000 = 3;

/** The out-of-box lighting of profiles 1-5; everything else starts identical. */
const FACTORY_LIGHTING: readonly SimLighting[] = [
  { mode: 0x02, brightness: 50, red: 0xff, green: 0x00, blue: 0x00 },
  { mode: 0x01, brightness: 50, red: 0xff, green: 0x00, blue: 0xff },
  { mode: 0x00, brightness: 50, red: 0x00, green: 0x00, blue: 0xff },
  { mode: 0x01, brightness: 50, red: 0x00, green: 0xff, blue: 0x00 },
  { mode: 0x04, brightness: 50, red: 0xff, green: 0xff, blue: 0x00 },
];

function encodeDpi(dpi: number): number {
  return dpi / STEP_DPI - 1;
}

function decodeDpi(raw: number): number {
  return (raw + 1) * STEP_DPI;
}

function cloneLighting(lighting: SimLighting): SimLighting {
  return { ...lighting };
}

export class HarpeAceMiniSimulator {
  readonly vendorId = 0x0b05;
  readonly productId = 0x1b63;
  readonly productName = "ROG Harpe Ace Mini";
  opened = false;
  collections = [{
    usagePage: 0xff01,
    usage: 0x0001,
    children: [],
    featureReports: [],
    inputReports: [{ reportId: 0, items: [] }],
    outputReports: [{ reportId: 0, items: [] }],
  }];

  /** 0-based index of the onboard profile the mouse is currently on. */
  activeProfile = 0;
  batteryPercent = 80;
  voltageMv = 4100;
  charging = false;
  readonly profiles: SimProfile[];
  readonly frames: SimFrame[] = [];

  private listeners = new Set<(event: HIDInputReportEvent) => void>();
  private nextSeq = 1;

  constructor() {
    if (!ASUS_MICE.has(this.productId)) {
      throw new Error(`The protocol build has no model for 0x${this.productId.toString(16)}.`);
    }
    this.profiles = Array.from({ length: 5 }, (_, index) => this.factoryProfile(index));
  }

  get active(): SimProfile {
    return this.profiles[this.activeProfile];
  }

  async open(): Promise<void> {
    this.opened = true;
  }

  async close(): Promise<void> {
    this.opened = false;
  }

  addEventListener(type: string, listener: (event: HIDInputReportEvent) => void): void {
    if (type === "inputreport") this.listeners.add(listener);
  }

  removeEventListener(type: string, listener: (event: HIDInputReportEvent) => void): void {
    if (type === "inputreport") this.listeners.delete(listener);
  }

  async sendReport(reportId: number, data: BufferSource): Promise<void> {
    const request = new Uint8Array(data as ArrayBuffer);
    this.record("out", reportId, request);
    const reply = this.reply(request);
    if (!reply) return;
    this.record("in", reportId, reply);
    queueMicrotask(() => {
      for (const listener of this.listeners) {
        listener({ reportId, data: new DataView(reply.buffer) } as HIDInputReportEvent);
      }
    });
  }

  /** Requests whose first bytes match `prefix`, as byte arrays. */
  requests(...prefix: number[]): number[][] {
    return this.frames
      .filter((frame) => frame.direction === "out" && prefix.every((byte, i) => frame.bytes[i] === byte))
      .map((frame) => frame.bytes);
  }

  /** Reply frames whose first bytes match `prefix`, as byte arrays. */
  replies(...prefix: number[]): number[][] {
    return this.frames
      .filter((frame) => frame.direction === "in" && prefix.every((byte, i) => frame.bytes[i] === byte))
      .map((frame) => frame.bytes);
  }

  /** What `50 04` leaves behind: every profile back to its out-of-box values. */
  resetAllProfiles(): void {
    for (let index = 0; index < this.profiles.length; index += 1) {
      this.profiles[index] = this.factoryProfile(index);
    }
    this.activeProfile = 0;
  }

  private factoryProfile(index: number): SimProfile {
    return {
      dpiStages: [400, 800, 1600, 3200],
      activeDpiStage: 2,
      rateIndex: RATE_INDEX_1000,
      debounceRaw: 7,
      angleSnapping: false,
      angleTuning: 0,
      liftOff: "Low",
      power: { sleepCode: 2, lowBatteryWarning: 20, batteryType: 1, fullChargeEffect: true },
      lighting: cloneLighting(FACTORY_LIGHTING[index] ?? FACTORY_LIGHTING[0]),
      buttons: new Map(),
      dpiColors: Array.from({ length: STAGES }, () => [0x11, 0x22, 0x33]),
    };
  }

  private record(direction: SimDirection, reportId: number, bytes: Uint8Array): void {
    this.frames.push({ seq: this.nextSeq, direction, reportId, bytes: [...bytes] });
    this.nextSeq += 1;
  }

  /** Builds the reply for one request; `null` when the command has no answer. */
  private reply(p: Uint8Array): Uint8Array | null {
    const r = new Uint8Array(ASUS_REPORT_SIZE);
    r.set(p.subarray(0, 3));
    const profile = this.active;
    const command = (p[0] << 8) | p[1];

    if (command === 0x1204 && p[2] === 0x00) {
      // X/Y models leave the plain block's DPI empty so only 12 04 02 supplies it.
      r[FIELDS_OFFSET + FIELD_RATE * 2] = profile.rateIndex;
      r[FIELDS_OFFSET + FIELD_DEBOUNCE * 2] = profile.debounceRaw;
      r[FIELDS_OFFSET + FIELD_SNAPPING * 2] = profile.angleSnapping ? 0x01 : 0x00;
      r.set([profile.angleTuning & 0xff, (profile.angleTuning >> 8) & 0xff], ANGLE_OFFSET);
    } else if (command === 0x1204 && p[2] === 0x02) {
      profile.dpiStages.forEach((dpi, index) => {
        const raw = encodeDpi(dpi);
        r.set([raw & 0xff, raw >> 8, raw & 0xff, raw >> 8], 4 + index * 4);
      });
    } else if (command === 0x1204 && p[2] === 0x03) {
      profile.dpiColors.forEach((color, index) => r.set(color, 4 + index * 3));
    } else if (command === 0x1200) {
      r[10] = this.activeProfile;
      r[11] = profile.activeDpiStage + 1;
    } else if (command === 0x1203) {
      const { mode, brightness, red, green, blue } = profile.lighting;
      r.set([mode, brightness, red, green, blue], 4);
    } else if (command === 0x1206) {
      r[7] = profile.liftOff === "High" ? 1 : 0;
    } else if (command === 0x1207) {
      r[4] = this.batteryPercent;
      r[5] = profile.power.sleepCode;
      r[6] = profile.power.lowBatteryWarning;
      r.set([this.voltageMv & 0xff, this.voltageMv >> 8], 7);
      r[9] = this.charging ? 1 : 0;
      r[10] = profile.power.batteryType;
      r[11] = profile.power.fullChargeEffect ? 1 : 0;
    } else if (command === 0x5002) {
      this.activeProfile = p[2];
    } else if (command === 0x5003) {
      // Save: every write is already persisted in memory.
    } else if (command === 0x5004) {
      this.resetAllProfiles();
    } else if (command === 0x5136) {
      // Restore preset surface; no per-profile data changes.
    } else if (command === 0x5131) {
      this.applySettingWrite(profile, p);
    } else if (command === 0x5128) {
      profile.lighting = {
        mode: p[4],
        brightness: p[5],
        red: p[6],
        green: p[7],
        blue: p[8],
      };
    } else if (command === 0x5121) {
      const button = p[4] | (p[5] << 8);
      profile.buttons.set(button, p[6] | (p[7] << 8));
      r.set(p.subarray(0, 8));
    } else if (command === 0x5137) {
      profile.power = {
        sleepCode: p[4],
        lowBatteryWarning: p[6],
        batteryType: p[7],
        fullChargeEffect: p[8] === 1,
      };
    } else if (command === 0x5135) {
      if (p[2] === 0x01) {
        r.set(p.subarray(0, 5));
        r.set([0x00, 0x01, 0xb0, 0x00, 0x04], 5);
      } else {
        profile.liftOff = p[5] === 1 ? "High" : "Low";
      }
    } else if (command === 0x5142) {
      // Aura Sync hand-over: session state the firmware never reports back.
    }

    return r;
  }

  private applySettingWrite(profile: SimProfile, p: Uint8Array): void {
    if (p[2] < STAGES) {
      profile.dpiStages[p[2]] = decodeDpi(p[4] | (p[5] << 8));
      profile.dpiColors[p[2]] = [p[6], p[7], p[8]];
      return;
    }

    if (p[2] === 0x09) {
      profile.activeDpiStage = p[4] - 1;
      return;
    }

    if (p[2] === 0x0b) {
      profile.angleTuning = ((p[4] | (p[5] << 8)) << 16) >> 16;
      return;
    }

    const field = p[2] - STAGES;
    if (field === FIELD_RATE) profile.rateIndex = p[4];
    if (field === FIELD_DEBOUNCE) profile.debounceRaw = p[4];
    if (field === FIELD_SNAPPING) profile.angleSnapping = p[4] === 0x01;
  }
}
