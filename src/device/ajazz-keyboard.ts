import { AjazzAk820ProHidClient } from "@openmouse/keyboard-protocol/drivers/ajazz/hid";
import type {
  AjazzAk820ProLighting,
  AjazzAk820ProState,
  AjazzKeyBinding,
  AjazzMacroDef,
  AjazzScreenFrame,
  AjazzSystemSettings,
} from "@openmouse/keyboard-protocol/ajazz";
import { recordBatterySample } from "../features/devices/battery-history.ts";
import type { KeyboardClient } from "./keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "./keyboard-workspace.ts";
import type { KeyboardIdentityView } from "./types.ts";

const STORAGE_KEY = "openmouse-ajazz-ak820-pro-state-v1";
export const AJAZZ_BATTERY_NAME = "AJAZZ AK820 Pro";

interface PersistedAjazzState {
  lighting?: AjazzAk820ProLighting;
  perKeyColors?: Record<number, string>;
  keymapNormal?: Record<number, AjazzKeyBinding>;
  keymapFn?: Record<number, AjazzKeyBinding>;
  macros?: AjazzMacroDef[];
  system?: AjazzSystemSettings;
}

function loadPersistedState(): PersistedAjazzState | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed as PersistedAjazzState : null;
  } catch {
    return null;
  }
}

function savePersistedState(state: AjazzAk820ProState, invalidated: ReadonlySet<keyof PersistedAjazzState>): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const payload: PersistedAjazzState = {};
    if (!invalidated.has("lighting")) payload.lighting = state.lighting;
    if (!invalidated.has("perKeyColors")) payload.perKeyColors = state.perKeyColors;
    if (!invalidated.has("keymapNormal")) payload.keymapNormal = state.keymapNormal;
    if (!invalidated.has("keymapFn")) payload.keymapFn = state.keymapFn;
    if (!invalidated.has("macros")) payload.macros = state.macros;
    if (!invalidated.has("system")) payload.system = state.system;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

function recordBattery(state: AjazzAk820ProState): void {
  if (state.batteryPercent === null || typeof window === "undefined" || !window.localStorage) return;
  recordBatterySample(window.localStorage, AJAZZ_BATTERY_NAME, state.batteryPercent, "discharging");
}

function clearPersistedKeys(keys: readonly (keyof PersistedAjazzState)[]): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const saved = loadPersistedState();
    if (!saved) return;
    for (const key of keys) delete saved[key];
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

function mergePersisted(base: AjazzAk820ProState): AjazzAk820ProState {
  const saved = loadPersistedState();
  if (!saved) return base;
  const system = saved.system ? { ...base.system, ...saved.system } : base.system;
  return {
    ...base,
    lighting: saved.lighting ? { ...base.lighting, ...saved.lighting } : base.lighting,
    perKeyColors: saved.perKeyColors ? { ...saved.perKeyColors } : base.perKeyColors,
    keymapNormal: saved.keymapNormal ? { ...saved.keymapNormal } : base.keymapNormal,
    keymapFn: saved.keymapFn ? { ...saved.keymapFn } : base.keymapFn,
    macros: Array.isArray(saved.macros) ? saved.macros : base.macros,
    system,
    sleepTimer: system.sleep,
  };
}

export type AjazzKeyboardCommand =
  | { kind: "ajazzLighting"; lighting: AjazzAk820ProLighting }
  | { kind: "ajazzPerKeyColors"; colors: Record<number, string> }
  | { kind: "ajazzKeymapAndMacros"; normal: Record<number, AjazzKeyBinding>; fn: Record<number, AjazzKeyBinding>; macros: AjazzMacroDef[] }
  | { kind: "ajazzSleep"; timer: number }
  | { kind: "ajazzSystem"; settings: AjazzSystemSettings }
  | { kind: "ajazzSyncClock" }
  | { kind: "ajazzUploadScreen"; frames: AjazzScreenFrame[]; screenDevice: HIDDevice };

export interface AjazzSender {
  readonly name: string;
  open(): Promise<void>;
  close(): Promise<void>;
  readState(): Promise<AjazzAk820ProState>;
  setLighting(lighting: AjazzAk820ProLighting): Promise<AjazzAk820ProLighting>;
  setPerKeyColors(colors: Readonly<Record<number, string>>): Promise<Record<number, string>>;
  setKeymapAndMacros(
    normalBindings: Readonly<Record<number, AjazzKeyBinding>>,
    fnBindings: Readonly<Record<number, AjazzKeyBinding>>,
    macros: readonly AjazzMacroDef[],
  ): Promise<void>;
  setSleepTimer(timer: number): Promise<number>;
  setSystemSettings(settings: AjazzSystemSettings): Promise<AjazzSystemSettings>;
  syncClock(date?: Date): Promise<void>;
  uploadScreen(frames: readonly AjazzScreenFrame[], screenDevice: HIDDevice): Promise<void>;
}

export class AjazzKeyboardClient implements KeyboardClient {
  readonly family = "ajazz";
  readonly brand = "AJAZZ";
  readonly device: HIDDevice;
  private readonly client: AjazzSender;
  private latestState: AjazzAk820ProState | null = null;
  private identityStatePending = false;
  private readonly invalidated = new Set<keyof PersistedAjazzState>();

  private invalidate(...keys: (keyof PersistedAjazzState)[]): void {
    for (const key of keys) this.invalidated.add(key);
    clearPersistedKeys(keys);
    this.latestState = null;
    this.identityStatePending = false;
  }

  constructor(device: HIDDevice, client: AjazzSender = new AjazzAk820ProHidClient(device)) {
    this.device = device;
    this.client = client;
  }

  static isSupported(device: HIDDevice): boolean {
    return AjazzAk820ProHidClient.isSupported(device);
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
    const state = mergePersisted(await this.client.readState());
    recordBattery(state);
    this.latestState = state;
    this.identityStatePending = true;
    const transportName = state.transport === "wireless" ? "2.4 GHz" : "USB";
    return {
      brand: this.brand,
      name: this.name,
      boardId: null,
      capabilities: null,
      firmwareVersion: transportName,
      appVersion: null,
      pcbVersion: "75% (80-key)",
      serial: null,
    };
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    switch (command.kind) {
      case "refresh": {
        if (this.identityStatePending && this.latestState) {
          this.identityStatePending = false;
          return { ajazz: this.latestState };
        }
        const fresh = await this.client.readState();
        recordBattery(fresh);
        const state = this.latestState
          ? { ...this.latestState, batteryPercent: fresh.batteryPercent, transport: fresh.transport }
          : mergePersisted(fresh);
        this.latestState = state;
        return { ajazz: state };
      }
      case "ajazzLighting": {
        const lighting = await this.client.setLighting(command.lighting);
        const base = this.latestState ?? mergePersisted(await this.client.readState());
        const state = { ...base, lighting };
        this.invalidated.delete("lighting");
        this.latestState = state;
        savePersistedState(state, this.invalidated);
        return { ajazz: state };
      }
      case "ajazzPerKeyColors": {
        const base = this.latestState ?? mergePersisted(await this.client.readState());
        try {
          const syncedLighting = await this.client.setLighting({ ...base.lighting, effect: 0x80 });
          const perKeyColors = await this.client.setPerKeyColors(command.colors);
          const state = { ...base, perKeyColors, lighting: syncedLighting };
          this.invalidated.delete("lighting");
          this.invalidated.delete("perKeyColors");
          this.latestState = state;
          savePersistedState(state, this.invalidated);
          return { ajazz: state };
        } catch (err) {
          this.invalidate("lighting", "perKeyColors");
          throw err;
        }
      }
      case "ajazzKeymapAndMacros": {
        const base = this.latestState ?? mergePersisted(await this.client.readState());
        try {
          await this.client.setKeymapAndMacros(command.normal, command.fn, command.macros);
          const state = { ...base, keymapNormal: command.normal, keymapFn: command.fn, macros: command.macros };
          this.invalidated.delete("keymapNormal");
          this.invalidated.delete("keymapFn");
          this.invalidated.delete("macros");
          this.latestState = state;
          savePersistedState(state, this.invalidated);
          return { ajazz: state };
        } catch (err) {
          if (!(err instanceof RangeError)) this.invalidate("keymapNormal", "keymapFn", "macros");
          throw err;
        }
      }
      case "ajazzSleep": {
        const sleepTimer = await this.client.setSleepTimer(command.timer);
        const base = this.latestState ?? mergePersisted(await this.client.readState());
        const state = { ...base, sleepTimer, system: { ...base.system, sleep: sleepTimer } };
        this.invalidated.delete("system");
        this.latestState = state;
        savePersistedState(state, this.invalidated);
        return { ajazz: state };
      }
      case "ajazzSystem": {
        const system = await this.client.setSystemSettings(command.settings);
        const base = this.latestState ?? mergePersisted(await this.client.readState());
        const state = { ...base, system, sleepTimer: system.sleep };
        this.invalidated.delete("system");
        this.latestState = state;
        savePersistedState(state, this.invalidated);
        return { ajazz: state };
      }
      case "ajazzSyncClock": {
        await this.client.syncClock(new Date());
        return this.latestState ? { ajazz: this.latestState } : {};
      }
      case "ajazzUploadScreen": {
        await this.client.uploadScreen(command.frames, command.screenDevice);
        return this.latestState ? { ajazz: this.latestState } : {};
      }
      default:
        return this.latestState ? { ajazz: this.latestState } : {};
    }
  }
}
