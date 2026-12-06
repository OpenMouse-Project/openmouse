import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import { M484_MODELS, M484_TRIGGER_MODE, decodeM484Capabilities, decodeM484Lighting,
  encodeM484Request, parseM484ManagedKeymap, validateM484ManagedFn, hasM484ManagedRapidSwitch,
  m484LightingEffectControls, type M484Configuration } from "@openmouse/keyboard-protocol/m484";
import type { KeyboardClient } from "../keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "../keyboard-workspace.ts";
import type { KeyboardIdentityView } from "../types.ts";

const model = M484_MODELS[0];
const identity = { board: model.board, hardwareCode: model.hardwareCode, deviceClass: model.deviceClass,
  makerCode: model.makerCode, product: model.product, firmware: model.writeFirmware, build: model.writeBuild };
const lighting = (raw: readonly number[]) => decodeM484Lighting(encodeM484Request([7, 0, 0, 0, 12, ...raw]))!;
const initialConfiguration = (): M484Configuration => ({
  capabilities: decodeM484Capabilities(encodeM484Request([1, 0, 0, 0, 6, 0, 2, 1, 0, 100]))!,
  lighting: lighting([2, 3, 2, 0, 200, 160, 0, 0, 0, 0, 1, 0]),
  lightingModes: { effects: [...model.verifiedLightingEffects], maxSpeed: 4, maxBrightness: 4 },
  sideLighting: null, fnMask: [121], travelLimits: { maximumSteps: 40, stepMm: 0.1, minimumReportedSteps: null },
  pollingRateHz: 8000,
  keys: model.layout.keys.filter(key => key.shape === "key").map(key => {
    const gaming = ["W", "A", "S", "D"].includes(key.label);
    return { index: key.index, mode: gaming ? M484_TRIGGER_MODE.independent : M484_TRIGGER_MODE.off,
      actuationSteps: gaming ? 1 : 15, secondaryActuationSteps: gaming ? 1 : 15, rapidPressSteps: 1, rapidReleaseSteps: 2 };
  }),
});

/** Synthetic UI fixture only. Never opens a HID handle or reports hardware evidence. */
export class M484PreviewClient implements KeyboardClient {
  readonly family = "m484";
  readonly brand = "Redragon";
  readonly name = "Redragon K721WRB (preview data)";
  readonly device = { vendorId: 0x0416, productId: 0x7372, productName: this.name, collections: [] } as unknown as HIDDevice;
  private configuration = initialConfiguration();
  private antiShake = 3;

  async open(): Promise<void> {}
  async close(): Promise<void> {}
  async readIdentity(): Promise<KeyboardIdentityView> {
    return { name: this.name, brand: this.brand, boardId: null, capabilities: null,
      firmwareVersion: identity.firmware, appVersion: null, pcbVersion: null, serial: null };
  }

  private workspace(): Partial<KeyboardWorkspace> {
    const status: KeyboardStatus = {
      brand: this.brand, name: this.name, connectionType: "Wired", connectionDetail: "Preview",
      firmware: [identity.firmware, identity.build], firmwareVersion: identity.firmware,
      serial: null, layout: "ANSI", activeProfile: null, profileCount: null, profileNames: [], ui: { family: "m484" },
      m484: { identity, model, configuration: this.configuration, writable: true },
    };
    return { vendorStatus: status, m484AntiShake: this.antiShake };
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    const config = this.configuration;
    switch (command.kind) {
      case "refresh": break;
      case "m484Polling": this.configuration = { ...config, pollingRateHz: command.hz }; break;
      case "m484AntiShake": this.antiShake = command.value; break;
      case "m484KeySettings": {
        const patch = command.patch;
        this.configuration = { ...config, keys: config.keys.map(key => {
          if (!command.indices.includes(key.index)) return key;
          const mode = patch.rapidTrigger === false ? M484_TRIGGER_MODE.off
            : patch.rapidLinked !== undefined ? (patch.rapidLinked ? M484_TRIGGER_MODE.linked : M484_TRIGGER_MODE.independent)
            : patch.rapidTrigger && key.mode === M484_TRIGGER_MODE.off ? M484_TRIGGER_MODE.independent : key.mode;
          const press = patch.rapidPressSteps ?? (mode === M484_TRIGGER_MODE.linked ? patch.rapidReleaseSteps : undefined) ?? key.rapidPressSteps;
          return { ...key, mode, actuationSteps: patch.actuationSteps ?? key.actuationSteps,
            secondaryActuationSteps: patch.actuationSteps ?? key.secondaryActuationSteps,
            rapidPressSteps: press, rapidReleaseSteps: mode === M484_TRIGGER_MODE.linked ? press : patch.rapidReleaseSteps ?? key.rapidReleaseSteps };
        }) };
        break;
      }
      case "m484Lighting": {
        const patch = command.patch, raw = [...config.lighting.raw];
        const effect = patch.effect ?? config.lighting.effect;
        raw[0] = effect;
        if (patch.brightness !== undefined) raw[1] = patch.brightness;
        if (patch.speed !== undefined) raw[2] = patch.speed;
        if (patch.foreground) raw.splice(3, 3, patch.foreground.r, patch.foreground.g, patch.foreground.b);
        if (patch.background) raw.splice(6, 3, patch.background.r, patch.background.g, patch.background.b);
        const directions = m484LightingEffectControls(effect).directions as readonly number[];
        raw[9] = patch.direction ?? (directions.includes(raw[9]!) ? raw[9]! : directions[0] ?? 0);
        if (patch.multicolor !== undefined) raw[10] = Number(patch.multicolor);
        if (patch.enabled !== undefined) raw[11] = patch.enabled ? 0 : 1;
        this.configuration = { ...config, lighting: lighting(raw) };
        break;
      }
      case "m484RestoreSettings":
        this.configuration = { ...config, keys: command.backup.keys, pollingRateHz: command.backup.pollingRateHz, lighting: lighting(command.backup.lighting) };
        break;
      case "m484ManagedKeymap": {
        const image = parseM484ManagedKeymap(command.image, identity);
        validateM484ManagedFn(image, config.fnMask);
        if (hasM484ManagedRapidSwitch(image)) throw new Error("Rapid Switch is unavailable on the reference preview.");
        break;
      }
      case "m484Travel":
        await this.stream(command.signal, tick => {
          for (const index of command.indices) command.listener({ index, row: Math.floor(index / 22), column: index % 22,
            steps: Math.round(20 * (1 - Math.cos(tick / 5))) });
        });
        break;
      case "m484RawHall":
        await this.stream(command.signal, tick => {
          for (let row = 0; row < 6; row++) command.listener({ row, samples: Uint16Array.from({ length: 22 },
            (_, col) => 1000 + col * 3 + Math.round(300 * (1 - Math.cos(tick / 5)))) });
        });
        break;
      case "m484CalibrateAll": {
        const indices = config.keys.map(key => key.index);
        await this.stream(command.signal, tick => {
          command.listener({ kind: "progress", indices: indices.slice(0, tick * 8) });
        }, Math.ceil(indices.length / 8));
        if (!command.signal.aborted) command.listener({ kind: "finished" });
        command.onResult({ outcome: command.signal.aborted ? "stopped" : "finished", configurationBefore: config,
          configurationAfter: config, antiShakeBefore: this.antiShake, antiShakeAfter: this.antiShake });
        break;
      }
      default: throw new Error("This command is not supported in the M484 preview.");
    }
    return this.workspace();
  }

  private stream(signal: AbortSignal, sample: (tick: number) => void, limit = Infinity): Promise<void> {
    if (signal.aborted) return Promise.resolve();
    return new Promise(resolve => {
      let tick = 0;
      const stop = () => { clearInterval(timer); signal.removeEventListener("abort", stop); resolve(); };
      const timer = setInterval(() => { sample(++tick); if (tick >= limit) stop(); }, 100);
      signal.addEventListener("abort", stop, { once: true });
    });
  }
}
