import { M484HidClient } from "@openmouse/keyboard-protocol/drivers/m484/hid";
import type { KeyboardClient } from "./keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "./keyboard-workspace.ts";
import type { KeyboardIdentityView } from "./types.ts";

export class M484KeyboardClient implements KeyboardClient {
  readonly family = "m484";
  readonly brand = "M484";
  readonly name = "M484";
  readonly device: HIDDevice;
  private readonly client: M484HidClient;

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

  recoveredWorkspace(): Partial<KeyboardWorkspace> | null {
    return this.faulted ? { vendorStatus: null } : null;
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    if (command.kind !== "refresh") throw new Error("This M484 keyboard session supports configuration reads.");
    return { vendorStatus: await this.client.readStatus() };
  }
}
