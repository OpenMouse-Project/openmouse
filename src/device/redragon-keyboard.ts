import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import type { M484KeyPatch, M484LightingPatch, M484SettingsBackup, M484TravelSample, M484ManagedKeymap, M484RawHallRow, M484CalibrationReport, M484Configuration } from "@openmouse/keyboard-protocol/redragon";
import { RedragonM484HidClient } from "@openmouse/keyboard-protocol/drivers/redragon/hid";
import type { KeyboardClient } from "./keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "./keyboard-workspace.ts";
import { m484Can } from "../features/devices/cards/m484-access.ts";
import type { KeyboardIdentityView } from "./types.ts";

export interface M484CalibrationOutcome {
  outcome: "finished" | "stopped" | "failed";
  configurationBefore: M484Configuration;
  configurationAfter: M484Configuration;
  antiShakeBefore: number;
  antiShakeAfter: number;
}

export type M484Command =
  | { kind: "m484KeySettings"; indices: readonly number[]; patch: M484KeyPatch }
  | { kind: "m484Polling"; hz: number }
  | { kind: "m484AntiShake"; value: number }
  | { kind: "m484Lighting"; patch: M484LightingPatch }
  | { kind: "m484RestoreSettings"; backup: M484SettingsBackup }
  | { kind: "m484ManagedKeymap"; image: M484ManagedKeymap; authorization: "replace-both-maps-and-banks" | "replace-with-experimental-rapid-switch" }
  | { kind: "m484CalibrateAll"; authorization: "experimental-all-key-calibration"; signal: AbortSignal;
      listener: (report: M484CalibrationReport) => void; onResult: (result: M484CalibrationOutcome) => void }
  | { kind: "m484RawHall"; signal: AbortSignal; listener: (row: M484RawHallRow) => void }
  | { kind: "m484Travel"; indices: readonly number[]; signal: AbortSignal; listener: (sample: M484TravelSample) => void };

export class RedragonKeyboardClient implements KeyboardClient {
  readonly family = "redragon";
  readonly brand = "Redragon";
  readonly name = "Redragon keyboard";
  readonly device: HIDDevice;
  private readonly client: RedragonM484HidClient;
  private status: KeyboardStatus | null = null;
  private antiShake: number | null = null;

  constructor(device: HIDDevice) {
    this.device = device;
    this.client = new RedragonM484HidClient(device);
  }

  static isSupported(device: HIDDevice): boolean { return RedragonM484HidClient.isCandidate(device); }
  get faulted(): boolean { return this.client.faulted; }
  open(): Promise<void> { return this.client.open(); }
  close(): Promise<void> { return this.client.close(); }

  async readIdentity(): Promise<KeyboardIdentityView> {
    const { identity, model } = await this.client.readIdentity();
    return {
      brand: model.brand, name: model.name, boardId: null, firmwareVersion: identity.firmware,
      capabilities: null, appVersion: null, pcbVersion: null, serial: null,
    };
  }

  recoveredWorkspace(): Partial<KeyboardWorkspace> {
    return { vendorStatus: this.faulted ? null : this.status, m484AntiShake: this.faulted ? null : this.antiShake };
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    if (command.kind === "refresh") {
      this.antiShake = null;
      this.status = await this.client.readStatus();
      if (this.status.m484?.catalogued) this.antiShake = await this.client.readAntiShake();
      return { vendorStatus: this.status, m484AntiShake: this.antiShake };
    }
    if (command.kind === "m484CalibrateAll") {
      if (!m484Can(this.status?.m484, "calibration")) throw new Error("M484 calibration requires the verified firmware.");
      try {
        const configurationBefore = await this.client.readConfiguration();
        const antiShakeBefore = await this.client.readAntiShake();
        const outcome = await this.client.calibrateAll(command.authorization, command.signal, command.listener);
        this.status = await this.client.readStatus();
        const configurationAfter = this.status.m484!.configuration;
        const antiShakeAfter = await this.client.readAntiShake();
        this.antiShake = antiShakeAfter;
        command.onResult({ outcome, configurationBefore, configurationAfter, antiShakeBefore, antiShakeAfter });
        return { vendorStatus: this.status, m484AntiShake: this.antiShake };
      } catch (error) {
        this.antiShake = null;
        this.status = this.client.faulted ? null : await this.client.readStatus().catch(() => null);
        throw error;
      }
    }
    if (command.kind === "m484RawHall") {
      await this.client.monitorRawHall(command.signal, command.listener);
      return {};
    }
    if (command.kind === "m484Travel") {
      await this.client.monitorTravel(command.indices, command.signal, command.listener);
      return {};
    }
    if (command.kind !== "m484KeySettings" && command.kind !== "m484Lighting" && command.kind !== "m484Polling"
      && command.kind !== "m484RestoreSettings" && command.kind !== "m484ManagedKeymap" && command.kind !== "m484AntiShake") {
      throw new Error("This command is not supported by the M484 keyboard.");
    }
    const status = this.status;
    const state = status?.m484;
    const needed = ({ m484KeySettings: "keySettings", m484Lighting: "lighting", m484Polling: "pollingRate",
      m484RestoreSettings: "restore", m484ManagedKeymap: "keymap", m484AntiShake: "antiShake" } as const)[command.kind];
    if (!status || !state || !m484Can(state, needed)) throw new Error("M484 writes require a verified firmware and current configuration.");

    let configuration = state.configuration;
    try {
      if (command.kind === "m484AntiShake") {
        this.antiShake = await this.client.setAntiShake(command.value);
        return { m484AntiShake: this.antiShake };
      } else if (command.kind === "m484KeySettings") {
        const settings = await this.client.updateKeysSettings(command.indices, command.patch);
        const replacements = new Map(settings.map(key => [key.index, key]));
        configuration = { ...configuration, keys: configuration.keys.map(key => replacements.get(key.index) ?? key) };
      } else if (command.kind === "m484Polling") {
        configuration = { ...configuration, pollingRateHz: await this.client.setPollingRate(command.hz) };
      } else if (command.kind === "m484Lighting") {
        const lighting = await this.client.updateLighting(command.patch);
        configuration = { ...configuration, lighting };
      } else if (command.kind === "m484ManagedKeymap") {
        configuration = (await this.client.applyManagedKeymap(command.image, command.authorization)).configuration;
      } else {
        configuration = await this.client.restoreSettings(command.backup);
      }
    } catch (error) {
      this.status = this.client.faulted ? null : await this.client.readStatus().catch(() => null);
      this.antiShake = this.status?.m484?.catalogued
        ? await this.client.readAntiShake().catch(() => null) : null;
      if (this.client.faulted) this.status = null;
      throw error;
    }
    this.status = { ...status, m484: { ...state, configuration } };
    return { vendorStatus: this.status };
  }
}
