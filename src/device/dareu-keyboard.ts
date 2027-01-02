/**
 * Thin web adapter for the Dareu EK75 PRO.
 *
 * The protocol codec, layout data, and HID driver live in
 * `@openmouse/keyboard-protocol/dareu` and
 * `@openmouse/keyboard-protocol/drivers/dareu/hid`.
 */
import {
  DAREU_POLLING_MAP,
  type DareuKeyBinding,
  type DareuMacroEvent,
  type DareuWorkspace,
} from "@openmouse/keyboard-protocol/dareu";
import { DareuKeyboardHidClient } from "@openmouse/keyboard-protocol/drivers/dareu/hid";
import type { KeyboardClient } from "./keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "./keyboard-workspace.ts";
import type { KeyboardIdentityView, KeyboardPollingView } from "./types.ts";

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export {
  DAREU_BRIGHTNESS_LEVELS,
  DAREU_CONFIG_USAGE,
  DAREU_CONFIG_USAGE_PAGE,
  DAREU_EK75_PRO_DONGLE_PID,
  DAREU_EK75_PRO_USB_PID,
  DAREU_LIGHT_EFFECTS,
  DAREU_POLLING_MAP,
  DAREU_VENDOR_ID,
  decodeDareuMacroEvents,
  encodeDareuMacroEvents,
  type DareuKeyBinding,
  type DareuLedRegionState,
  type DareuMacroEvent,
  type DareuMacroInfo,
  type DareuWorkspace,
} from "@openmouse/keyboard-protocol/dareu";

export const DAREU_POLLING_RATES = DAREU_POLLING_MAP;

export type DareuKeyboardCommand =
  | { kind: "dareuPollStatus" }
  | { kind: "dareuSetProfile"; profileId: number }
  | { kind: "dareuResetProfile"; profileId: number }
  | { kind: "dareuSetPollingRate"; hz: number }
  | { kind: "dareuSetSleep"; enabled: boolean; seconds: number }
  | { kind: "dareuReadMacros" }
  | { kind: "dareuCreateMacro"; id: number; name: string }
  | { kind: "dareuRenameMacro"; id: number; name: string }
  | { kind: "dareuSaveMacroData"; id: number; events: readonly DareuMacroEvent[] }
  | { kind: "dareuDeleteMacro"; id: number }
  | { kind: "dareuRestorePerKeyLighting" }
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
    }
  | {
      kind: "dareuSetPerKeyFrame";
      rows: readonly (readonly [number, number, number])[][];
    };

export class DareuKeyboardClient implements KeyboardClient {
  readonly family = "dareu" as const;
  readonly brand = "Dareu";
  readonly device: HIDDevice;
  private readonly inner: DareuKeyboardHidClient;
  private lastWorkspace: DareuWorkspace | null = null;
  private streamingEffectActive = false;
  private lastPerKeyRows: Uint8Array[] | null = null;
  private savedRegion1BeforeStream: {
    effect: number;
    flag: number;
    speed: number;
    brightness: number;
    colorList: readonly (readonly [number, number, number])[];
  } | null = null;
  private profileUnconfirmed = false;
  private recovered: DareuWorkspace | null = null;

  constructor(device: HIDDevice) {
    this.device = device;
    this.inner = new DareuKeyboardHidClient(device);
  }

  static isSupported(device: HIDDevice): boolean {
    return DareuKeyboardHidClient.isSupported(device);
  }

  get name(): string {
    return this.inner.name;
  }

  async open(): Promise<void> {
    await this.inner.open();
  }

  async close(): Promise<void> {
    this.lastWorkspace = null;
    this.recovered = null;
    this.profileUnconfirmed = false;
    await this.inner.close();
  }

  async readIdentity(): Promise<KeyboardIdentityView> {
    const id = await this.inner.readIdentity();
    return {
      brand: id.brand,
      name: id.name,
      boardId: null,
      capabilities: null,
      firmwareVersion: id.firmwareVersion,
      appVersion: null,
      pcbVersion: null,
      serial: id.serial,
    };
  }

  async readPolling(): Promise<KeyboardPollingView> {
    await this.confirmProfile();
    return this.inner.readPolling();
  }

  async setPollingRate(hz: number): Promise<KeyboardPollingView> {
    await this.confirmProfile();
    await this.inner.setPollingRate(hz);
    return this.inner.readPolling();
  }

  private async refreshWorkspace(): Promise<DareuWorkspace> {
    this.profileUnconfirmed = true;
    const ws = await this.inner.readWorkspace();
    this.profileUnconfirmed = false;
    const keepKeymaps = this.lastWorkspace?.profileId === ws.profileId;
    const merged: DareuWorkspace = keepKeymaps
      ? {
          ...ws,
          keymapLayer0: this.lastWorkspace!.keymapLayer0,
          keymapLayer1: this.lastWorkspace!.keymapLayer1,
        }
      : ws;
    this.lastWorkspace = merged;
    return merged;
  }

  private async confirmProfile(): Promise<DareuWorkspace> {
    const known = this.lastWorkspace;
    if (known && !this.profileUnconfirmed) return known;
    const ws = await this.refreshWorkspace();
    if (known && known.profileId !== ws.profileId) {
      this.recovered = ws;
      throw new Error(`Profile ${ws.profileId} is active on the keyboard. Check its settings and try again.`);
    }
    return ws;
  }

  recoveredWorkspace(): Partial<KeyboardWorkspace> | null {
    const dareu = this.recovered;
    this.recovered = null;
    return dareu ? { dareu } : null;
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    if (command.kind === "refresh") {
      this.streamingEffectActive = false;
      this.lastPerKeyRows = null;
      return { dareu: await this.refreshWorkspace() };
    }
    if (command.kind === "dareuPollStatus") {
      if (this.streamingEffectActive) return {};
      return { dareu: await this.refreshWorkspace() };
    }
    if (command.kind === "dareuSetProfile") {
      this.streamingEffectActive = false;
      this.lastPerKeyRows = null;
      this.savedRegion1BeforeStream = null;
      this.profileUnconfirmed = true;
      const ws = await this.inner.setActiveProfile(command.profileId - 1);
      this.profileUnconfirmed = false;
      this.lastWorkspace = ws;
      return { dareu: ws };
    }
    if (command.kind === "dareuResetProfile") {
      this.streamingEffectActive = false;
      this.lastPerKeyRows = null;
      this.savedRegion1BeforeStream = null;
      this.profileUnconfirmed = true;
      if (this.lastWorkspace?.profileId === command.profileId) {
        this.lastWorkspace = { ...this.lastWorkspace, keymapLayer0: {}, keymapLayer1: {} };
      }
      const ws = await this.inner.resetProfile(command.profileId - 1);
      this.profileUnconfirmed = false;
      this.lastWorkspace = ws;
      return { dareu: ws };
    }
    if (command.kind === "dareuSetPollingRate") {
      await this.confirmProfile();
      await this.inner.setPollingRate(command.hz);
      return { dareu: await this.refreshWorkspace() };
    }
    if (command.kind === "dareuSetSleep") {
      await this.confirmProfile();
      await this.inner.setSleep(command.enabled, command.seconds);
      return { dareu: await this.refreshWorkspace() };
    }
    if (command.kind === "dareuSetLighting") {
      this.streamingEffectActive = false;
      this.lastPerKeyRows = null;
      this.savedRegion1BeforeStream = null;
      await this.confirmProfile();
      const colorList: readonly (readonly [number, number, number])[] =
        command.colorList !== undefined
          ? command.colorList
          : command.color
            ? [command.color]
            : [];
      await this.writeLightingWithRetry(
        command.regionId,
        command.effect,
        command.flag,
        command.speed,
        command.brightness,
        colorList,
      );
      if (command.syncToMain && command.regionId !== 1) {
        await wait(60);
        await this.writeLightingWithRetry(1, command.effect, command.flag, command.speed, command.brightness, colorList);
      }
      return { dareu: await this.refreshWorkspace() };
    }
    if (command.kind === "dareuReadKeymap") {
      const base = await this.confirmProfile();
      const map = await this.inner.readKeymap(command.layer);
      if (Object.keys(map).length === 0) {
        throw new Error("The keyboard did not answer. Press a key to wake it, then read again.");
      }
      const next: DareuWorkspace =
        command.layer === 0 ? { ...base, keymapLayer0: map } : { ...base, keymapLayer1: map };
      this.lastWorkspace = next;
      return { dareu: next };
    }
    if (command.kind === "dareuSetKey") {
      const base = await this.confirmProfile();
      await this.inner.setKeyAssign(command.keyId, command.layer, command.functionId, command.data);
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
      const base = this.lastWorkspace ?? (await this.refreshWorkspace());
      const macros = await this.inner.readMacros();
      const next: DareuWorkspace = { ...base, macros, macrosStale: false };
      this.lastWorkspace = next;
      return { dareu: next };
    }
    if (command.kind === "dareuCreateMacro") {
      const base = this.lastWorkspace ?? (await this.refreshWorkspace());
      await this.inner.createMacro(command.id, command.name);
      const macros = await this.inner.saveMacroData(command.id, []);
      const next: DareuWorkspace = { ...base, macros, macrosStale: false };
      this.lastWorkspace = next;
      return { dareu: next };
    }
    if (command.kind === "dareuRenameMacro") {
      const base = this.lastWorkspace ?? (await this.refreshWorkspace());
      const macros = await this.inner.renameMacro(command.id, command.name);
      const next: DareuWorkspace = { ...base, macros, macrosStale: false };
      this.lastWorkspace = next;
      return { dareu: next };
    }
    if (command.kind === "dareuSaveMacroData") {
      const base = this.lastWorkspace ?? (await this.refreshWorkspace());
      const macros = await this.inner.saveMacroData(command.id, command.events);
      const next: DareuWorkspace = { ...base, macros, macrosStale: false };
      this.lastWorkspace = next;
      return { dareu: next };
    }
    if (command.kind === "dareuDeleteMacro") {
      const base = this.lastWorkspace ?? (await this.refreshWorkspace());
      try {
        await this.inner.saveMacroData(command.id, []);
      } catch {
        // Ignore if slot has no writable payload before delete.
      }
      const macros = await this.inner.deleteMacro(command.id);
      const next: DareuWorkspace = { ...base, macros, macrosStale: false };
      this.lastWorkspace = next;
      return { dareu: next };
    }
    if (command.kind === "dareuSetPerKeyFrame") {
      await this.sendPerKeyFrame(command.rows);
      return {};
    }
    if (command.kind === "dareuRestorePerKeyLighting") {
      this.streamingEffectActive = false;
      this.lastPerKeyRows = null;
      const saved = this.savedRegion1BeforeStream;
      if (saved) {
        await this.confirmProfile();
        await this.writeLightingWithRetry(
          1,
          saved.effect,
          saved.flag,
          saved.speed,
          saved.brightness,
          saved.colorList,
        );
        this.savedRegion1BeforeStream = null;
        return { dareu: await this.refreshWorkspace() };
      }
      return {};
    }
    this.streamingEffectActive = false;
    throw new Error("This command is not supported by the Dareu EK75 PRO.");
  }

  private async sendPerKeyFrame(rows: readonly (readonly [number, number, number])[][]): Promise<void> {
    if (!this.device.opened) await this.device.open();
    const isDongle = this.device.productId === 0x0042;
    const target = isDongle ? 0x10 : 0x00;
    const profileId = this.lastWorkspace?.profileId ?? 1;

    if (!this.streamingEffectActive) {
      if (!this.savedRegion1BeforeStream) {
        const reg1 = this.lastWorkspace?.regions.find((r) => r.regionId === 1);
        if (reg1) {
          this.savedRegion1BeforeStream = {
            effect: reg1.effect,
            flag: reg1.flag,
            speed: reg1.speed,
            brightness: reg1.brightness,
            colorList: reg1.colorList.length ? reg1.colorList : [],
          };
        }
      }
      // Ensure Region 1 hardware brightness is at 255 (100%) before entering Effect 18
      const briPkt = new Uint8Array(64).fill(0);
      briPkt[0] = target;
      briPkt[1] = 2;
      briPkt[2] = 3;
      briPkt[3] = 0x03;
      briPkt[4] = profileId;
      briPkt[6] = 1;
      briPkt[7] = 255;
      await this.device.sendFeatureReport(0, briPkt);
      await wait(isDongle ? 50 : 8);
      for (let i = 0; i < 10; i++) {
        await wait(isDongle ? 10 : 4);
        const rx = await this.device.receiveFeatureReport(0);
        let buf = new Uint8Array(rx.buffer, rx.byteOffset, rx.byteLength);
        if (buf.length >= 65) buf = buf.slice(1, 65);
        if ((buf[0]! & 0x0f) === 2 && buf[2] === 3 && (buf[3]! & 0x7f) === 3) break;
      }

      // Switch Region 1 to Effect 18 (StreamingFrame, RAM-only)
      const effPkt = new Uint8Array(64).fill(0);
      effPkt[0] = target;
      effPkt[1] = 5;
      effPkt[2] = 3;
      effPkt[3] = 0x02;
      effPkt[4] = profileId;
      effPkt[6] = 1;
      effPkt[7] = 18;
      effPkt[9] = 1;
      await this.device.sendFeatureReport(0, effPkt);
      await wait(isDongle ? 100 : 8);
      for (let i = 0; i < 25; i++) {
        await wait(isDongle ? 15 : 5);
        const rx = await this.device.receiveFeatureReport(0);
        let buf = new Uint8Array(rx.buffer, rx.byteOffset, rx.byteLength);
        if (buf.length >= 65) buf = buf.slice(1, 65);
        if ((buf[0]! & 0x0f) === 2 && buf[2] === 3 && (buf[3]! & 0x7f) === 2) break;
      }
      this.streamingEffectActive = true;
    }

    // Stream changed row packets (set-only, no receiveFeatureReport)
    const nextCache: Uint8Array[] = [];
    for (let r = 0; r < Math.min(6, rows.length); r++) {
      const row = rows[r] ?? [];
      const rgbBytes = new Uint8Array(45);
      for (let c = 0; c < 15; c++) {
        const [cr, cg, cb] = row[c] ?? [0, 0, 0];
        rgbBytes[3 * c] = cr & 0xff;
        rgbBytes[3 * c + 1] = cg & 0xff;
        rgbBytes[3 * c + 2] = cb & 0xff;
      }
      nextCache.push(rgbBytes);
      const prev = this.lastPerKeyRows?.[r];
      let same = prev !== undefined && prev.length === 45;
      if (same && prev) {
        for (let i = 0; i < 45; i++) {
          if (prev[i] !== rgbBytes[i]) {
            same = false;
            break;
          }
        }
      }
      if (same) continue;

      const pkt = new Uint8Array(64).fill(0);
      pkt[0] = target;
      pkt[1] = 6 + 3 * 15;
      pkt[2] = 3;
      pkt[3] = 0x04;
      pkt[4] = profileId;
      pkt[6] = 1;
      pkt[7] = r === 5 ? 0x81 : 0x01;
      pkt[8] = r;
      pkt[9] = 0;
      pkt[10] = 14;
      pkt.set(rgbBytes, 11);
      await this.device.sendFeatureReport(0, pkt);
      if (isDongle) await wait(5);
    }
    this.lastPerKeyRows = nextCache;
  }

  private async writeLightingWithRetry(
    regionId: number,
    effect: number,
    flag: number,
    speed: number,
    brightness: number,
    colorList: readonly (readonly [number, number, number])[],
  ): Promise<void> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await this.inner.writeLightingRegion(regionId, effect, flag, speed, brightness, colorList);
        return;
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : String(error);
        if (!message.includes("did not answer command") || attempt === 2) {
          throw error;
        }
        await wait(120 * (attempt + 1));
      }
    }
    throw lastError;
  }
}
