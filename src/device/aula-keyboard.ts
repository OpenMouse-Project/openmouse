import {
  AulaF99ProHidClient,
  AulaHfdKeyboardHidClient,
  AulaKeyboardHidClient,
} from "@openmouse/keyboard-protocol/drivers/aula/hid";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import {
  AULA_HERO_68_XS_KEYS,
  AULA_HFD_CUSTOM_LIGHTING_MODE,
  type AulaF99ProState,
  type AulaHfdKeyboardState,
  type AulaHfdProduct,
  type AulaLightingState,
  type AulaProduct,
} from "@openmouse/keyboard-protocol/aula";
import type { AulaHfdWorkspace, AulaWorkspace } from "./aula-workspace.ts";
import type { KeyboardClient } from "./keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "./keyboard-workspace.ts";
import type { KeyboardIdentityView } from "./types.ts";

const ALL_KEY_IDS = AULA_HERO_68_XS_KEYS.map((key) => key.keyId);
const CUSTOM_EFFECT = 19;

function mergeByKeyId<T extends { keyId: number }>(existing: readonly T[], updates: readonly T[]): T[] {
  const map = new Map<number, T>();
  for (const item of existing) map.set(item.keyId, item);
  for (const item of updates) map.set(item.keyId, item);
  return [...map.values()];
}

/**
 * Panel-side wrapper around the AULA Bytech V3 driver for USB and the 8K receiver.
 * Every write is confirmed by the driver's independent read-back.
 */
export class AulaKeyboardClient implements KeyboardClient {
  readonly family = "aula";
  readonly brand = "AULA";
  readonly device: HIDDevice;
  faulted = false;
  private readonly client: AulaKeyboardHidClient;
  private readonly product: AulaProduct | undefined;
  private status: KeyboardStatus | null = null;
  private current: AulaWorkspace | null = null;
  private pendingRecovery: Partial<KeyboardWorkspace> | null = null;

  constructor(device: HIDDevice) {
    this.device = device;
    this.client = new AulaKeyboardHidClient(device);
    this.product = AulaKeyboardHidClient.productFor(device);
  }

  /** Partial state confirmed on the keyboard when a multi-step command fails part-way. */
  recoveredWorkspace(): Partial<KeyboardWorkspace> | null {
    const recovered = this.pendingRecovery;
    this.pendingRecovery = null;
    return recovered;
  }

  get name(): string {
    return this.product?.name ?? (this.device.productName || "AULA keyboard");
  }

  static isSupported(device: HIDDevice): boolean {
    return AulaKeyboardHidClient.isSupported(device);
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
    if (!product) throw new Error("This is not a supported AULA keyboard.");
    return this.guard(async () => {
      switch (command.kind) {
        case "refresh":
          return { aula: await this.readFullWorkspace(product, this.current?.keymapLayer ?? 0) };
        case "aulaPolling": {
          const hz = await this.client.setPollingRate(command.hz);
          return { aula: this.patchState({ pollingRateHz: hz }) };
        }
        case "aulaProfile": {
          const layer = this.current?.keymapLayer ?? 0;
          await this.client.setActiveProfile(command.profile);
          this.status = null;
          this.current = null;
          this.pendingRecovery = { aula: undefined };
          const workspace = await this.readFullWorkspace(product, layer);
          this.pendingRecovery = null;
          return { aula: workspace };
        }
        case "aulaSystem": {
          const prev = this.current;
          if (!prev) throw new Error("Read the keyboard before changing it.");
          const mode = await this.client.setSystemMode(command.mode);
          const system = mode === "macOS" ? 1 : 0;
          const layer = prev.keymapLayer;
          this.current = null;
          this.pendingRecovery = { aula: undefined };
          const keymap = await this.client.readKeymap(layer, system, ALL_KEY_IDS);
          this.pendingRecovery = null;
          const next: AulaWorkspace = { ...prev, state: { ...prev.state, systemMode: mode }, keymap };
          this.current = next;
          return { aula: next };
        }
        case "aulaLighting": {
          const confirmed = await this.client.setLighting(command.zone, command.state);
          return {
            aula: this.patchState(
              command.zone === "main" ? { mainLighting: confirmed } : { sideLighting: confirmed },
            ),
          };
        }
        case "aulaTravel": {
          const system = this.systemCode();
          const confirmed = await this.client.setKeyTravel(0, system, command.entries);
          return { aula: this.patch({ travel: mergeByKeyId(this.current?.travel ?? [], confirmed) }) };
        }
        case "aulaRapidTrigger": {
          const system = this.systemCode();
          const confirmed = await this.client.setRapidTrigger(0, system, command.entries);
          return { aula: this.patch({ rapidTrigger: mergeByKeyId(this.current?.rapidTrigger ?? [], confirmed) }) };
        }
        case "aulaDeadzone": {
          const confirmed = await this.client.setDeadzone(command.entries);
          return { aula: this.patch({ deadzone: mergeByKeyId(this.current?.deadzone ?? [], confirmed) }) };
        }
        case "aulaKeymapLayer": {
          const system = this.systemCode();
          const keymap = await this.client.readKeymap(command.layer, system, ALL_KEY_IDS);
          return { aula: this.patch({ keymapLayer: command.layer, keymap }) };
        }
        case "aulaKeymap": {
          const system = this.systemCode();
          const confirmed = await this.client.setKeymap(command.layer, system, command.entries);
          const sameLayer = this.current?.keymapLayer === command.layer;
          const keymap = sameLayer
            ? mergeByKeyId(this.current?.keymap ?? [], confirmed)
            : await this.client.readKeymap(command.layer, system, ALL_KEY_IDS);
          return {
            aula: this.patch({
              keymapLayer: command.layer,
              keymap,
            }),
          };
        }
        case "aulaPerKeyRgb": {
          const confirmed = await this.client.setPerKeyRgb(command.entries);
          const perKeyRgb = mergeByKeyId(this.current?.perKeyRgb ?? [], confirmed);
          const withRgb = this.patch({ perKeyRgb });
          this.pendingRecovery = { aula: withRgb };
          let mainLighting: AulaLightingState | null = withRgb.state.mainLighting;
          if (!mainLighting) {
            const fresh = await this.client.readStatus();
            mainLighting = fresh.aula?.mainLighting ?? null;
          }
          if (!mainLighting) {
            throw new Error("Per-key colors were saved, but the keyboard did not report its lighting mode. Refresh or retry to switch to Custom lighting.");
          }
          if (mainLighting.mode !== CUSTOM_EFFECT) {
            mainLighting = await this.client.setLighting("main", { ...mainLighting, mode: CUSTOM_EFFECT });
          }
          this.pendingRecovery = null;
          return {
            aula: this.patch({
              perKeyRgb,
              state: { ...this.current!.state, mainLighting },
            }),
          };
        }
        default:
          throw new Error("This command is not available on AULA keyboards.");
      }
    });
  }

  private systemCode(): number {
    return this.current?.state.systemMode === "macOS" ? 1 : 0;
  }

  private async readFullWorkspace(product: AulaProduct, layer: number): Promise<AulaWorkspace> {
    const status = this.status ?? await this.client.readStatus();
    this.status = null;
    const state = status.aula;
    if (!state) throw new Error("The keyboard returned no AULA state.");
    const system = state.systemMode === "macOS" ? 1 : 0;
    const [travel, rapidTrigger, deadzone, keymap, perKeyRgb] = await Promise.all([
      this.client.readKeyTravel(0, system, ALL_KEY_IDS),
      this.client.readRapidTrigger(0, system, ALL_KEY_IDS),
      this.client.readDeadzone(ALL_KEY_IDS),
      this.client.readKeymap(layer, system, ALL_KEY_IDS),
      this.client.readPerKeyRgb(ALL_KEY_IDS),
    ]);
    return {
      product,
      state,
      connectionType: status.connectionType,
      connectionDetail: status.connectionDetail,
      activeProfile: status.activeProfile,
      profileCount: status.profileCount ?? 3,
      travel,
      rapidTrigger,
      deadzone,
      keymapLayer: layer,
      keymap,
      perKeyRgb,
    };
  }

  private patch(update: Partial<AulaWorkspace>): AulaWorkspace {
    if (!this.current) throw new Error("Read the keyboard before changing it.");
    this.current = { ...this.current, ...update };
    return this.current;
  }

  private patchState(update: Partial<AulaWorkspace["state"]>): AulaWorkspace {
    if (!this.current) throw new Error("Read the keyboard before changing it.");
    this.current = { ...this.current, state: { ...this.current.state, ...update } };
    return this.current;
  }

  private async guard<T>(run: () => Promise<T>): Promise<T> {
    try {
      const result = await run();
      if (result && typeof result === "object" && "aula" in result && result.aula) {
        this.current = result.aula as AulaWorkspace;
      }
      return result;
    } catch (error) {
      if (!(error instanceof RangeError)) this.faulted = true;
      throw error;
    }
  }
}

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
    if (command.kind === "refresh") {
      return this.guard(async () => {
        const aulaHfd = await this.readFullWorkspace(product, this.current?.keymapLayer ?? "main");
        this.current = aulaHfd;
        return { aulaHfd };
      });
    }
    const prev = this.requireCurrent();
    return this.guard(async () => {
      switch (command.kind) {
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
          return {
            aulaHfd: this.patch(
              command.layer === "main"
                ? { keymapLayer: "main", keymap, mainKeymap: keymap }
                : { keymapLayer: "fn", keymap },
            ),
          };
        }
        case "aulaHfdKeymap": {
          const keymap = await this.client.setKeyMatrix(command.bindings, command.layer);
          return {
            aulaHfd: this.patch(
              command.layer === "main"
                ? { keymapLayer: "main", keymap, mainKeymap: keymap }
                : { keymapLayer: "fn", keymap },
            ),
          };
        }
        case "aulaHfdSocdPair": {
          const mainKeymap = await this.client.setSocdPair(command.pair);
          return {
            aulaHfd: this.patch(
              prev.keymapLayer === "main"
                ? { keymap: mainKeymap, mainKeymap }
                : { mainKeymap },
            ),
          };
        }
        case "aulaHfdClearSocd": {
          const mainKeymap = await this.client.clearSocd();
          return {
            aulaHfd: this.patch(
              prev.keymapLayer === "main"
                ? { keymap: mainKeymap, mainKeymap }
                : { mainKeymap },
            ),
          };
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
    const mainKeymap = await this.client.readKeyMatrix("main");
    const keymap = layer === "main" ? mainKeymap : await this.client.readKeyMatrix("fn");
    const customLed = await this.client.readCustomLed();
    return {
      product,
      state,
      connectionType: status.connectionType,
      connectionDetail: status.connectionDetail,
      magneticRt,
      keymapLayer: layer,
      keymap,
      mainKeymap,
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
      return await run();
    } catch (error) {
      if (!(error instanceof RangeError)) this.faulted = true;
      throw error;
    }
  }
}
