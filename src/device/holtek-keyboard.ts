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
        const state = await this.client.readState();
        this.latestState = state;
        return { holtek: state };
      }
      case "holtekLed": {
        await this.client.setLed(command.led);
        const state = await this.client.readState();
        this.latestState = state;
        return { holtek: state };
      }
      case "holtekFactoryReset": {
        await this.client.factoryReset();
        const state = await this.client.readState();
        this.latestState = state;
        return { holtek: state };
      }
      default:
        return this.latestState ? { holtek: this.latestState } : {};
    }
  }
}
