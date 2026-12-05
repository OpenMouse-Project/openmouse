import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import type { M484KeyPatch, M484TravelSample } from "@openmouse/keyboard-protocol/m484";
import { M484HidClient } from "@openmouse/keyboard-protocol/drivers/m484/hid";
import type { KeyboardClient } from "./keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "./keyboard-workspace.ts";
import type { KeyboardIdentityView } from "./types.ts";

export type M484Command =
  | { kind: "m484KeySettings"; index: number; patch: M484KeyPatch }
  | { kind: "m484Brightness"; brightness: number }
  | { kind: "m484Travel"; index: number; signal: AbortSignal; listener: (sample: M484TravelSample) => void };

export class M484KeyboardClient implements KeyboardClient {
  readonly family = "m484";
  readonly brand = "M484";
  readonly name = "M484";
  readonly device: HIDDevice;
  private readonly client: M484HidClient;
  private status: KeyboardStatus | null = null;

  constructor(device: HIDDevice) {
    this.device = device;
    this.client = new M484HidClient(device);
  }

  static isSupported(device: HIDDevice): boolean { return M484HidClient.isCandidate(device); }
  get faulted(): boolean { return this.client.faulted; }
  open(): Promise<void> { return this.client.open(); }
  close(): Promise<void> { return this.client.close(); }

  async readIdentity(): Promise<KeyboardIdentityView> {
    const { identity, model } = await this.client.readIdentity();
    return {
      brand: "Redragon", name: model.name, boardId: null, firmwareVersion: identity.firmware,
      capabilities: null, appVersion: null, pcbVersion: null, serial: null,
    };
  }

  recoveredWorkspace(): Partial<KeyboardWorkspace> {
    return { vendorStatus: this.faulted ? null : this.status };
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    if (command.kind === "refresh") {
      this.status = await this.client.readStatus();
      return { vendorStatus: this.status };
    }
    if (command.kind === "m484Travel") {
      await this.client.monitorTravel(command.index, command.signal, command.listener);
      return {};
    }
    if (command.kind !== "m484KeySettings" && command.kind !== "m484Brightness") {
      throw new Error("This command is not supported by the M484 keyboard.");
    }
    const status = this.status;
    const state = status?.m484;
    if (!status || !state?.writable) throw new Error("M484 writes require a verified firmware and current configuration.");

    let configuration = state.configuration;
    try {
      if (command.kind === "m484KeySettings") {
        const { index, patch } = command;
        const settings = await this.client.updateKeySettings(index, patch);
        configuration = { ...configuration, keys: configuration.keys.map(key => key.index === index ? { index, ...settings } : key) };
      } else {
        const lighting = await this.client.setLightingBrightness(command.brightness);
        configuration = { ...configuration, lighting };
      }
    } catch (error) {
      this.status = this.client.faulted ? null : await this.client.readStatus().catch(() => null);
      throw error;
    }
    this.status = { ...status, m484: { ...state, configuration } };
    return { vendorStatus: this.status };
  }
}
