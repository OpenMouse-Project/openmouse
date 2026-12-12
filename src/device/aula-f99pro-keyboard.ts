import { AulaF99ProHidClient } from "@openmouse/keyboard-protocol/drivers/aula-f99pro/hid";
import type { AulaF99ProLightingPatch, AulaF99ProState } from "@openmouse/keyboard-protocol/aula-f99pro";
import type { KeyboardClient } from "./keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "./keyboard-workspace.ts";
import type { KeyboardIdentityView } from "./types.ts";

export type AulaF99ProKeyboardCommand =
  | ({ kind: "aulaF99ProLighting" } & AulaF99ProLightingPatch);

export class AulaF99ProKeyboardClient implements KeyboardClient {
  readonly family = "aula-f99pro";
  readonly brand = "AULA";
  readonly device: HIDDevice;
  private readonly client: AulaF99ProHidClient;
  private current: AulaF99ProState | null = null;
  private identityStatePending = false;

  constructor(device: HIDDevice) {
    this.device = device;
    this.client = new AulaF99ProHidClient(device);
  }

  static isSupported(device: HIDDevice): boolean {
    return AulaF99ProHidClient.isSupported(device);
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
    this.current = state;
    this.identityStatePending = true;
    return {
      brand: this.brand,
      name: this.name,
      boardId: null,
      capabilities: null,
      firmwareVersion: null,
      appVersion: null,
      pcbVersion: null,
      serial: null,
    };
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    if (command.kind === "refresh") {
      if (this.identityStatePending && this.current) {
        this.identityStatePending = false;
        return { aulaF99Pro: this.current };
      }
      this.current = await this.client.readState();
      return { aulaF99Pro: this.current };
    }
    if (command.kind === "aulaF99ProLighting") {
      this.current = await this.client.setLighting({ effect: command.effect, brightness: command.brightness, speed: command.speed });
      return { aulaF99Pro: this.current };
    }
    return this.current ? { aulaF99Pro: this.current } : {};
  }
}
