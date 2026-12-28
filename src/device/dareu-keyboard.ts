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

export class DareuKeyboardClient implements KeyboardClient {
  readonly family = "dareu" as const;
  readonly brand = "Dareu";
  readonly device: HIDDevice;
  private readonly inner: DareuKeyboardHidClient;
  private lastWorkspace: DareuWorkspace | null = null;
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
      return { dareu: await this.refreshWorkspace() };
    }
    if (command.kind === "dareuSetProfile") {
      this.profileUnconfirmed = true;
      const ws = await this.inner.setActiveProfile(command.profileId - 1);
      this.profileUnconfirmed = false;
      this.lastWorkspace = ws;
      return { dareu: ws };
    }
    if (command.kind === "dareuResetProfile") {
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
      await this.confirmProfile();
      const colorList: readonly (readonly [number, number, number])[] =
        command.colorList !== undefined
          ? command.colorList
          : command.color
            ? [command.color]
            : [];
      await this.inner.writeLightingRegion(
        command.regionId,
        command.effect,
        command.flag,
        command.speed,
        command.brightness,
        colorList,
      );
      if (command.syncToMain && command.regionId !== 1) {
        await this.inner.writeLightingRegion(1, command.effect, command.flag, command.speed, command.brightness, colorList);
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
      const macros = await this.inner.createMacro(command.id, command.name);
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
      const macros = await this.inner.deleteMacro(command.id);
      const next: DareuWorkspace = { ...base, macros, macrosStale: false };
      this.lastWorkspace = next;
      return { dareu: next };
    }
    throw new Error("This command is not supported by the Dareu EK75 PRO.");
  }
}
