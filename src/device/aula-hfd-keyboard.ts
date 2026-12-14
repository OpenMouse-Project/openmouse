import { AulaHfdKeyboardHidClient } from "@openmouse/keyboard-protocol/drivers/aula-hfd/hid";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import {
  AULA_HFD_CUSTOM_LIGHTING_MODE,
  type AulaHfdKeyboardState,
  type AulaHfdProduct,
} from "@openmouse/keyboard-protocol/aula-hfd";
import type { AulaHfdWorkspace } from "./aula-hfd-workspace.ts";
import type { KeyboardClient } from "./keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "./keyboard-workspace.ts";
import type { KeyboardIdentityView } from "./types.ts";

/**
 * Panel-side wrapper around the AULA / SONiX HFD (`0xAA`/`0x55`) WebHID driver
 * (AULA MINI60HE MAX over USB wired `0x0C45:0x80A1` or 2.4 GHz receiver `0x0C45:0xFEFC`).
 * Every write is confirmed by the driver's independent read-back.
 */
export class AulaHfdKeyboardClient implements KeyboardClient {
  readonly family = "aula-hfd";
  readonly brand = "AULA";
  readonly device: HIDDevice;
  faulted = false;
  private readonly client: AulaHfdKeyboardHidClient;
  private readonly product: AulaHfdProduct | undefined;
  private status: KeyboardStatus | null = null;
  private current: AulaHfdWorkspace | null = null;

  constructor(device: HIDDevice) {
    this.device = device;
    this.client = new AulaHfdKeyboardHidClient(device);
    this.product = AulaHfdKeyboardHidClient.productFor(device);
  }

  get name(): string {
    return this.product?.name ?? (this.device.productName || "AULA MINI60HE MAX");
  }

  static isSupported(device: HIDDevice): boolean {
    return AulaHfdKeyboardHidClient.isSupported(device);
  }

  open(): Promise<void> { return this.client.open(); }
  close(): Promise<void> { return this.client.close(); }

  async readIdentity(): Promise<KeyboardIdentityView> {
    const status = await this.guard(() => this.client.readStatus());
    this.status = status;
    return {
      brand: status.brand,
      name: status.name,
      boardId: null,
      capabilities: null,
      firmwareVersion: status.firmwareVersion,
      appVersion: null,
      pcbVersion: null,
      serial: status.serial,
    };
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    const product = this.product;
    if (!product) throw new Error("This is not a supported AULA HFD keyboard.");
    return this.guard(async () => {
      switch (command.kind) {
        case "refresh":
          return { aulaHfd: await this.readFullWorkspace(product, this.current?.keymapLayer ?? "main") };
        case "aulaHfdPolling": {
          const hz = await this.client.setPollingRate(command.hz);
          return { aulaHfd: this.patchState({ gameMode: { ...this.requireCurrent().state.gameMode, pollingRateHz: hz } }) };
        }
        case "aulaHfdGameMode": {
          const gameMode = await this.client.setGameMode(command.patch);
          return { aulaHfd: this.patchState({ gameMode }) };
        }
        case "aulaHfdLighting": {
          const lighting = await this.client.setLighting(command.patch);
          return { aulaHfd: this.patchState({ lighting }) };
        }
        case "aulaHfdCustomLed": {
          const customLed = await this.client.setCustomLed(command.entries, command.lightingPatch);
          const prevLight = this.requireCurrent().state.lighting;
          return {
            aulaHfd: this.patch({
              customLed,
              state: {
                ...this.requireCurrent().state,
                lighting: {
                  ...prevLight,
                  ...(command.lightingPatch ?? {}),
                  mode: AULA_HFD_CUSTOM_LIGHTING_MODE,
                },
              },
            }),
          };
        }
        case "aulaHfdMagneticRt": {
          const magneticRt = await this.client.setMagneticRt(command.updates);
          return { aulaHfd: this.patch({ magneticRt }) };
        }
        case "aulaHfdKeymapLayer": {
          const keymap = await this.client.readKeyMatrix(command.layer);
          return { aulaHfd: this.patch({ keymapLayer: command.layer, keymap }) };
        }
        case "aulaHfdKeymap": {
          const keymap = await this.client.setKeyMatrix(command.bindings, command.layer);
          return { aulaHfd: this.patch({ keymapLayer: command.layer, keymap }) };
        }
        case "aulaHfdSocdPair": {
          const keymap = await this.client.setSocdPair(command.pair);
          return { aulaHfd: this.patch({ keymapLayer: "main", keymap }) };
        }
        case "aulaHfdClearSocd": {
          const keymap = await this.client.clearSocd();
          return { aulaHfd: this.patch({ keymapLayer: "main", keymap }) };
        }
        default:
          throw new Error("This command is not available on AULA HFD keyboards.");
      }
    });
  }

  private async readFullWorkspace(product: AulaHfdProduct, layer: "main" | "fn"): Promise<AulaHfdWorkspace> {
    const status = this.status ?? await this.client.readStatus();
    this.status = null;
    const state = status.aulaHfd;
    if (!state) throw new Error("The keyboard returned no AULA HFD state.");
    const magneticRt = await this.client.readMagneticRt();
    const keymap = await this.client.readKeyMatrix(layer);
    const customLed = await this.client.readCustomLed();
    return {
      product,
      state,
      connectionType: status.connectionType,
      connectionDetail: status.connectionDetail,
      magneticRt,
      keymapLayer: layer,
      keymap,
      customLed,
    };
  }

  private requireCurrent(): AulaHfdWorkspace {
    if (!this.current) throw new Error("Read the keyboard before changing it.");
    return this.current;
  }

  private patch(update: Partial<AulaHfdWorkspace>): AulaHfdWorkspace {
    const next = { ...this.requireCurrent(), ...update };
    this.current = next;
    return next;
  }

  private patchState(update: Partial<AulaHfdKeyboardState>): AulaHfdWorkspace {
    const prev = this.requireCurrent();
    const next = { ...prev, state: { ...prev.state, ...update } };
    this.current = next;
    return next;
  }

  private async guard<T>(run: () => Promise<T>): Promise<T> {
    try {
      const result = await run();
      if (result && typeof result === "object" && "aulaHfd" in result && result.aulaHfd) {
        this.current = result.aulaHfd as AulaHfdWorkspace;
      }
      return result;
    } catch (error) {
      if (!(error instanceof RangeError)) this.faulted = true;
      throw error;
    }
  }
}
