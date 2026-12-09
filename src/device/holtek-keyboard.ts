import { HoltekKeyboardHidClient } from "@openmouse/keyboard-protocol/drivers/holtek/hid";
import type { HoltekKeyboardState, HoltekLedSettings } from "@openmouse/keyboard-protocol/holtek";
import type { KeyboardClient } from "./keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "./keyboard-workspace.ts";
import type { KeyboardIdentityView } from "./types.ts";

export type HoltekKeyboardCommand =
  | { kind: "holtekProfile"; profile: number }
  | { kind: "holtekLed"; led: HoltekLedSettings }
  | { kind: "holtekFactoryReset" };

export interface HoltekSender {
  readonly name: string;
  open(): Promise<void>;
  close(): Promise<void>;
  readState(): Promise<HoltekKeyboardState>;
  setProfile(profileIndex: number): Promise<void>;
  setLed(led: HoltekLedSettings): Promise<void>;
  factoryReset(): Promise<void>;
}

export class HoltekKeyboardClient implements KeyboardClient {
  readonly family = "holtek";
  readonly brand = "Cosmic Byte";
  readonly device: HIDDevice;
  private readonly client: HoltekSender;
  private latestState: HoltekKeyboardState | null = null;
  private identityStatePending = false;
  private pendingRecovery: Partial<KeyboardWorkspace> | null = null;

  constructor(device: HIDDevice, client: HoltekSender = new HoltekKeyboardHidClient(device)) {
    this.device = device;
    this.client = client;
  }

  static isSupported(device: HIDDevice): boolean {
    return HoltekKeyboardHidClient.isSupported(device);
  }

  get name(): string {
    return this.client.name;
  }

  open(): Promise<void> {
    return this.client.open();
  }

  close(): Promise<void> {
    return this.client.close();
  }

  async readIdentity(): Promise<KeyboardIdentityView> {
    const state = await this.client.readState();
    this.latestState = state;
    this.identityStatePending = true;
    return {
      brand: this.brand,
      name: this.name,
      boardId: null,
      capabilities: null,
      firmwareVersion: state.firmware.version,
      appVersion: null,
      pcbVersion: state.firmware.layoutMode === 1 ? "ISO" : "ANSI",
      serial: null,
    };
  }

  recoveredWorkspace(): Partial<KeyboardWorkspace> | null {
    const recovered = this.pendingRecovery;
    this.pendingRecovery = null;
    return recovered;
  }

  private async readAfterWrite(): Promise<Partial<KeyboardWorkspace>> {
    try {
      const state = await this.client.readState();
      this.latestState = state;
      return { holtek: state };
    } catch (error) {
      this.latestState = null;
      this.pendingRecovery = { holtek: undefined };
      throw error;
    }
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    switch (command.kind) {
      case "refresh": {
        if (this.identityStatePending && this.latestState) {
          this.identityStatePending = false;
          return { holtek: this.latestState };
        }
        const state = await this.client.readState();
        this.latestState = state;
        return { holtek: state };
      }
      case "holtekProfile": {
        await this.client.setProfile(command.profile);
        return await this.readAfterWrite();
      }
      case "holtekLed": {
        await this.client.setLed(command.led);
        return await this.readAfterWrite();
      }
      case "holtekFactoryReset": {
        await this.client.factoryReset();
        return await this.readAfterWrite();
      }
      default:
        return this.latestState ? { holtek: this.latestState } : {};
    }
  }
}
