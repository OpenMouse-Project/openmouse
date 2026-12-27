import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import { M484_MODELS, M484_TRIGGER_MODE, decodeM484Capabilities, decodeM484Lighting,
  encodeM484Request, parseM484ManagedKeymap, validateM484ManagedFn, validateM484ManagedInstallation,
  planM484KeyUpdate, planM484LightingUpdate, parseM484SettingsBackup, matchesM484BackupIdentity, type M484Configuration } from "@openmouse/keyboard-protocol/redragon";
import type { KeyboardClient } from "../keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "../keyboard-workspace.ts";
import type { KeyboardIdentityView } from "../types.ts";

const model = M484_MODELS[0];
const identity = { board: model.board, hardwareCode: model.hardwareCode, deviceClass: model.deviceClass,
  makerCode: model.makerCode, product: model.product, firmware: model.writeFirmware, build: model.writeBuild };
const capabilities = ["keySettings", "lighting", "pollingRate", "antiShake", "travel", "rawHall", "calibration", "restore", "keymap"] as const;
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
  readonly family = "redragon";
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
    const m484 = { identity, model, configuration: this.configuration, writable: true, catalogued: true, capabilities };
    const status: KeyboardStatus = {
      brand: this.brand, name: this.name, connectionType: "Wired", connectionDetail: "Preview",
      firmware: [identity.firmware, identity.build], firmwareVersion: identity.firmware,
      serial: null, layout: "ANSI", activeProfile: null, profileCount: null, profileNames: [], ui: { family: "redragon" },
      m484,
    };
    return { vendorStatus: status, m484AntiShake: this.antiShake };
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    const config = this.configuration;
    switch (command.kind) {
      case "refresh": break;
      case "m484Polling": this.configuration = { ...config, pollingRateHz: command.hz }; break;
      case "m484AntiShake": this.antiShake = command.value; break;
      case "m484KeySettings":
        this.configuration = { ...config, keys: config.keys.map(key => command.indices.includes(key.index)
          ? { ...planM484KeyUpdate(key, command.patch, config.travelLimits), index: key.index } : key) };
        break;
      case "m484Lighting": {
        const { expected } = planM484LightingUpdate(identity, config.lighting.raw, config.lightingModes, command.patch);
        this.configuration = { ...config, lighting: lighting(expected) };
        break;
      }
      case "m484RestoreSettings": {
        const backup = parseM484SettingsBackup(command.backup);
        if (!matchesM484BackupIdentity(backup, identity)
          || backup.keys.length !== config.keys.length
          || config.keys.some(key => !backup.keys.some(record => record.index === key.index))) {
          throw new Error("The backup does not match the preview keyboard.");
        }
        this.configuration = { ...config, keys: backup.keys, pollingRateHz: backup.pollingRateHz, lighting: lighting(backup.lighting) };
        break;
      }
      case "m484ManagedKeymap": {
        const image = parseM484ManagedKeymap(command.image, identity);
        validateM484ManagedFn(image, config.fnMask);
        validateM484ManagedInstallation(image);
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
