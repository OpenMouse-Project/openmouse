import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import type { M484KeyPatch, M484LightingPatch, M484SettingsBackup, M484TravelSample, M484ManagedKeymap, M484CalibrationReport, M484Configuration, M484DeadZoneProbe } from "@openmouse/keyboard-protocol/m484";
import { M484HidClient } from "@openmouse/keyboard-protocol/drivers/m484/hid";
import type { KeyboardClient } from "./keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "./keyboard-workspace.ts";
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
  | { kind: "m484Lighting"; patch: M484LightingPatch }
  | { kind: "m484RestoreSettings"; backup: M484SettingsBackup }
  | { kind: "m484ManagedKeymap"; image: M484ManagedKeymap; authorization: "replace-both-maps-and-banks" | "replace-with-experimental-rapid-switch" }
  | { kind: "m484AntiShakeRead" }
  | { kind: "m484AntiShakeWrite"; value: number; authorization: "experimental-anti-shake" }
  | { kind: "m484ProbeDeadZones"; authorization: "experimental-dead-zone-query"; onResult: (result: M484DeadZoneProbe) => void }
  | { kind: "m484CalibrateAll"; authorization: "experimental-all-key-calibration"; signal: AbortSignal;
      listener: (report: M484CalibrationReport) => void; onResult: (result: M484CalibrationOutcome) => void }
  | { kind: "m484Travel"; indices: readonly number[]; signal: AbortSignal; listener: (sample: M484TravelSample) => void };

export class M484KeyboardClient implements KeyboardClient {
  readonly family = "m484";
  readonly brand = "M484";
  readonly name = "M484";
  readonly device: HIDDevice;
  private readonly client: M484HidClient;
  private status: KeyboardStatus | null = null;
  private antiShake: number | null = null;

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
    return { vendorStatus: this.faulted ? null : this.status, m484AntiShake: this.antiShake };
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    if (command.kind === "refresh") {
      this.status = await this.client.readStatus();
      this.antiShake = null;
      return { vendorStatus: this.status, m484AntiShake: null };
    }
    if (command.kind === "m484Travel") {
      await this.client.monitorTravel(command.indices, command.signal, command.listener);
      return {};
    }
    if (command.kind === "m484ProbeDeadZones") {
      if (!this.status?.m484?.writable) throw new Error("M484 probe requires the verified firmware.");
      try {
        const result = await this.client.probeDeadZones(command.authorization);
        if (!result.readableSettingsUnchanged) {
          this.status = await this.client.readStatus();
          this.antiShake = await this.client.readAntiShake();
        }
        command.onResult(result);
        return { vendorStatus: this.status, m484AntiShake: this.antiShake };
      } catch (error) {
        this.antiShake = null;
        this.status = this.client.faulted ? null : await this.client.readStatus().catch(() => null);
        throw error;
      }
    }
    if (command.kind === "m484CalibrateAll") {
      if (!this.status?.m484?.writable) throw new Error("M484 calibration requires the verified firmware.");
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
    if (command.kind !== "m484KeySettings" && command.kind !== "m484Lighting" && command.kind !== "m484Polling"
      && command.kind !== "m484RestoreSettings" && command.kind !== "m484ManagedKeymap"
      && command.kind !== "m484AntiShakeRead" && command.kind !== "m484AntiShakeWrite") {
      throw new Error("This command is not supported by the M484 keyboard.");
    }
    const status = this.status;
    const state = status?.m484;
    if (!status || !state?.writable) throw new Error("M484 writes require a verified firmware and current configuration.");

    let configuration = state.configuration;
    try {
      if (command.kind === "m484AntiShakeRead" || command.kind === "m484AntiShakeWrite") {
        this.antiShake = command.kind === "m484AntiShakeRead" ? await this.client.readAntiShake()
          : await this.client.setAntiShake(command.value, command.authorization);
        return { m484AntiShake: this.antiShake };
      }
      if (command.kind === "m484KeySettings") {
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
      this.antiShake = null;
      this.status = this.client.faulted ? null : await this.client.readStatus().catch(() => null);
      throw error;
    }
    this.status = { ...status, m484: { ...state, configuration } };
    return { vendorStatus: this.status };
  }
}
