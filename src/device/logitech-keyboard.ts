import { LogitechKeyboardHidClient, type LogitechKeyboardReceiverEndpoint } from "@openmouse/keyboard-protocol/drivers/logitech/hid";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import { logitechRgbMode, type LogitechDisableKey, type LogitechAnimation, type LogitechOnboardMemory, type LogitechOnboardProfileChanges, type LogitechRgbColor, type LogitechStartupLighting, type LogitechRgbMode, type LogitechRgbTarget, type LogitechRgbTimers, type LogitechRgbWaveDirection } from "@openmouse/keyboard-protocol/logitech";
import type { KeyboardClient } from "./keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "./keyboard-workspace.ts";
import type { KeyboardIdentityView, KeyboardPollingView } from "./types.ts";
import { rememberedLogitechSettings, rememberLogitechSetting } from "./logitech-keyboard-memory.ts";

/** A keyboard may still be waking when it reports the reconnection. */
const REAPPLY_RETRY_MS = 1_000;

export type LogitechKeyboardCommand =
  | { kind: "logitechRefresh" }
  | { kind: "logitechPolling"; hz: number }
  | { kind: "logitechBrightness"; value: number }
  | { kind: "logitechRapidTrigger"; enabled: boolean }
  | { kind: "logitechKeyPriority"; enabled: boolean }
  | { kind: "logitechFnInversion"; enabled: boolean }
  | { kind: "logitechDisabledKeys"; keys: readonly LogitechDisableKey[] }
  | { kind: "logitechGesture"; gesture: number; enabled: boolean }
  | { kind: "logitechPointerSpeed"; value: number }
  | { kind: "logitechRgbEffect"; mode: LogitechRgbMode; cluster?: number; target?: LogitechRgbTarget; color?: LogitechRgbColor; intensity?: number; periodMs?: number; direction?: LogitechRgbWaveDirection }
  | { kind: "logitechZoneColors"; colors: readonly (LogitechRgbColor & { zone: number })[] }
  | { kind: "logitechLiveZones"; colors: readonly (LogitechRgbColor & { zone: number })[]; wake: boolean }
  | { kind: "logitechRgbTimers"; timers: LogitechRgbTimers }
  | { kind: "logitechStartupLighting"; settings: LogitechStartupLighting }
  | { kind: "logitechGameModeKeys"; disabled: readonly number[] }
  | { kind: "logitechOnboardRead" }
  | { kind: "logitechOnboardAnimationSave"; slot: 0 | 1; expectedName: string | null; animation: LogitechAnimation }
  | { kind: "logitechOnboardActivate"; slot: number }
  | { kind: "logitechOnboardLeave" }
  | { kind: "logitechOnboardSave"; slot: number; revision: number; changes: LogitechOnboardProfileChanges }
  | { kind: "logitechSolidColor"; red: number; green: number; blue: number };


/** Keyboard-only HID++ adapter. Unreadable and unadvertised controls remain unavailable. */
export class LogitechKeyboardClient implements KeyboardClient {
  readonly family = "logitech";
  readonly brand = "Logitech";
  readonly device: HIDDevice;
  private readonly client: LogitechKeyboardHidClient;
  private initialStatus: KeyboardStatus | null = null;
  private onboard: LogitechOnboardMemory | null = null;

  constructor(device: HIDDevice, endpoint?: LogitechKeyboardReceiverEndpoint) {
    this.device = device;
    this.client = new LogitechKeyboardHidClient(device, endpoint);
  }

  get name(): string { return this.device.productName || "Logitech keyboard"; }
  static isSupported(device: HIDDevice): boolean { return LogitechKeyboardHidClient.isSupported(device); }
  open(): Promise<void> { return this.client.open(); }
  close(): Promise<void> {
    this.initialStatus = null;
    return this.client.close();
  }
  watchBrightness(listener: (value: number) => void): () => void {
    return this.client.watchBrightness(listener);
  }

  /**
   * Follow the keyboard's wireless link, as the shared receiver does for
   * LIGHTSPEED mice: `listener(false)` when it switches off or leaves range,
   * `listener(true)` when it is back. Before reporting it back, settings the
   * keyboard forgot are written again from memory (the K400 Plus keeps only
   * gesture 34 when switched off); the same happens once on connect, reported
   * as online only if anything was written. The host then reads its status.
   */
  watchLink(listener: (online: boolean) => void): () => void {
    let stopped = false;
    let generation = 0;
    const reapply = async (live: () => boolean): Promise<boolean> => {
      const progress = { written: false };
      try {
        await this.reapplyRemembered(live, progress);
      } catch {
        await new Promise(resolve => setTimeout(resolve, REAPPLY_RETRY_MS));
        if (live()) await this.reapplyRemembered(live, progress).catch(() => undefined);
      }
      return progress.written;
    };
    const online = (always: boolean): void => {
      const run = ++generation;
      void reapply(() => !stopped && run === generation).then((written) => {
        if (stopped || run !== generation || (!written && !always)) return;
        this.initialStatus = null;
        listener(true);
      });
    };
    const stop = this.client.watchLink((up) => {
      if (stopped) return;
      if (up) {
        online(true);
        return;
      }
      generation += 1;
      this.initialStatus = null;
      listener(false);
    });
    online(false);
    return () => {
      stopped = true;
      stop();
    };
  }

  /** Write each remembered setting that differs from what the keyboard reports, noting in `progress` whether any was written. */
  private async reapplyRemembered(live: () => boolean, progress: { written: boolean }): Promise<void> {
    const check = (): void => { if (!live()) throw new Error("Keyboard link watch stopped."); };
    check();
    const state = (await this.client.readStatus()).logitech;
    if (!state) return;
    check();
    const saved = rememberedLogitechSettings(state.productId);
    let incomplete = false;
    if (saved.fnInversion !== undefined && state.fnInversion == null) incomplete = true;
    if (saved.disabledKeys && !state.disabledKeys) incomplete = true;
    if (saved.pointerSpeed !== undefined && !state.touchpad?.pointerSpeed) incomplete = true;
    if (Object.keys(saved.gestures ?? {}).length && !state.touchpad) incomplete = true;
    if (saved.fnInversion !== undefined && state.fnInversion != null && state.fnInversion !== saved.fnInversion) {
      check();
      await this.client.setFnInversion(saved.fnInversion);
      progress.written = true;
    }
    if (saved.disabledKeys && state.disabledKeys) {
      const supported = state.disabledKeys.supported;
      const wanted = saved.disabledKeys.filter(key => supported.includes(key));
      const current = state.disabledKeys.disabled;
      if (wanted.length !== current.length || wanted.some(key => !current.includes(key))) {
        check();
        await this.client.setDisabledKeys(wanted);
        progress.written = true;
      }
    }
    for (const [id, enabled] of Object.entries(saved.gestures ?? {})) {
      const gesture = state.touchpad?.gestures.find(entry => entry.id === Number(id) && entry.canEnable);
      if (gesture && gesture.enabled !== enabled) {
        check();
        await this.client.setGesture(gesture.id, enabled);
        progress.written = true;
      }
    }
    const speed = state.touchpad?.pointerSpeed;
    if (saved.pointerSpeed !== undefined && speed && speed.value !== saved.pointerSpeed
      && saved.pointerSpeed >= speed.min && saved.pointerSpeed <= speed.max) {
      check();
      await this.client.setPointerSpeed(saved.pointerSpeed);
      progress.written = true;
    }
    if (incomplete) throw new Error("A remembered Logitech keyboard setting could not be read.");
  }

  async readIdentity(): Promise<KeyboardIdentityView> {
    const status = await this.client.readStatus();
    this.initialStatus = status;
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

  async readPolling(): Promise<KeyboardPollingView> {
    const status = this.initialStatus ?? await this.client.readStatus();
    const state = status.logitech;
    return { currentHz: state?.pollingRateHz ?? null, supportedHz: [...(state?.supportedPollingRates ?? [])] };
  }

  async setPollingRate(hz: number): Promise<KeyboardPollingView> {
    const state = (this.initialStatus ?? await this.client.readStatus()).logitech;
    if (!state?.supportedPollingRates.includes(hz) || state.pollingRateHz === null) {
      throw new Error("This Logitech keyboard did not advertise the requested polling rate.");
    }
    await this.client.setPollingRate(hz);
    this.initialStatus = null;
    return this.readPolling();
  }

  recoveredWorkspace(): Partial<KeyboardWorkspace> | null {
    return this.onboard ? { logitechOnboard: this.onboard } : null;
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    if (command.kind === "logitechRefresh") {
      this.initialStatus = null;
      return { vendorStatus: await this.client.readStatus({ refreshFeatures: true }) };
    }
    if (command.kind === "refresh") {
      const status = this.initialStatus ?? await this.client.readStatus();
      this.initialStatus = null;
      return { vendorStatus: status };
    }
    if (!command.kind.startsWith("logitech")) throw new Error("Unsupported Logitech keyboard command.");
    // The workspace command union narrows to LogitechKeyboardCommand after the brand guard.
    const action = command as LogitechKeyboardCommand;
    if (action.kind === "logitechLiveZones") {
      await this.client.updateZoneColors(action.colors, action.wake);
      return {};
    }
    if (action.kind === "logitechOnboardRead") {
      this.onboard = await this.client.readOnboardMemory();
      return { logitechOnboard: this.onboard };
    }
    if (action.kind === "logitechOnboardAnimationSave") {
      const current = this.onboard ?? await this.client.readOnboardMemory();
      const animations = await this.client.saveOnboardAnimation(action.slot, action.expectedName, action.animation);
      this.onboard = { ...current, animations };
      return { logitechOnboard: this.onboard };
    }
    if (action.kind === "logitechOnboardSave" || action.kind === "logitechOnboardActivate" || action.kind === "logitechOnboardLeave") {
      const current = this.onboard ?? await this.client.readOnboardMemory();
      if (action.kind === "logitechOnboardSave") {
        const saved = await this.client.saveOnboardProfile(action.slot, action.revision, action.changes);
        this.onboard = { ...current, profiles: current.profiles.map(profile => profile.slot === saved.slot ? saved : profile) };
        const verified = await this.client.readOnboardMemory();
        this.onboard = verified;
        if (verified.profiles.find(profile => profile.slot === saved.slot)?.revision !== saved.revision) {
          throw new Error("The keyboard did not retain the saved profile.");
        }
        if (verified.enabled && verified.activeSlot === saved.slot) {
          try {
            const mode = await this.client.activateOnboardProfile(saved.slot);
            this.onboard = { ...verified, ...mode };
          } catch (error) {
            throw new Error("The profile was saved to the keyboard. Activate the slot again to apply the changes.", { cause: error });
          }
        }
      } else {
        const mode = action.kind === "logitechOnboardActivate" ? await this.client.activateOnboardProfile(action.slot) : await this.client.leaveOnboardMemory();
        this.onboard = { ...current, ...mode };
      }
      return { logitechOnboard: this.onboard };
    }
    const vendorStatus = this.initialStatus ?? await this.client.readStatus();
    const state = vendorStatus.logitech;
    if (!state) throw new Error("The Logitech keyboard did not report its capabilities.");
    switch (action.kind) {
      case "logitechGameModeKeys": {
        const gameMode = await this.client.setGameModeDisabledKeys(action.disabled);
        this.initialStatus = null;
        return { vendorStatus: { ...vendorStatus, logitech: { ...state, gameMode } } };
      }
      case "logitechPolling":
        if (state.pollingRateHz === null || !state.supportedPollingRates.includes(action.hz)) throw new Error("Polling rate is not available on this keyboard.");
        await this.client.setPollingRate(action.hz);
        break;
      case "logitechBrightness":
        if (!state.brightness) throw new Error("Brightness is not available on this keyboard.");
        await this.client.setBrightness(action.value);
        break;
      case "logitechRapidTrigger":
        if (state.analog?.rapidTrigger === null || state.analog?.rapidTrigger === undefined) throw new Error("Rapid trigger is not available on this keyboard.");
        await this.client.setAnalogRapidTrigger(action.enabled);
        break;
      case "logitechKeyPriority":
        if (state.analog?.keyPriority === null || state.analog?.keyPriority === undefined) throw new Error("Key priority is not available on this keyboard.");
        await this.client.setAnalogKeyPriority(action.enabled);
        break;
      case "logitechFnInversion":
        if (state.fnInversion === null || state.fnInversion === undefined) throw new Error("Fn inversion is not available on this keyboard.");
        await this.client.setFnInversion(action.enabled);
        rememberLogitechSetting(state.productId, { fnInversion: action.enabled });
        break;
      case "logitechDisabledKeys":
        if (!state.disabledKeys) throw new Error("Disabling keys is not available on this keyboard.");
        await this.client.setDisabledKeys(action.keys);
        rememberLogitechSetting(state.productId, { disabledKeys: [...action.keys] });
        break;
      case "logitechGesture":
        if (!state.touchpad?.gestures.some(gesture => gesture.id === action.gesture && gesture.canEnable)) {
          throw new Error("That touchpad gesture cannot be changed on this keyboard.");
        }
        await this.client.setGesture(action.gesture, action.enabled);
        rememberLogitechSetting(state.productId, { gestures: { [action.gesture]: action.enabled } });
        break;
      case "logitechPointerSpeed":
        if (!state.touchpad?.pointerSpeed) throw new Error("Pointer speed is not available on this keyboard.");
        await this.client.setPointerSpeed(action.value);
        rememberLogitechSetting(state.productId, { pointerSpeed: action.value });
        break;
      case "logitechRgbEffect": {
        const clusters = state.lighting?.rgbZones.filter(zone => action.cluster === undefined || zone.index === action.cluster);
        if (!clusters?.length || !clusters.every(zone => zone.effects.some(effect => logitechRgbMode(effect.id) === action.mode))) {
          throw new Error("The RGB effect is not advertised by every selected keyboard cluster.");
        }
        if (action.target === "idle" && !state.lighting?.timers) throw new Error("The keyboard did not report inactivity settings.");
        if (action.cluster === undefined && action.target === undefined && action.color === undefined && action.intensity === undefined && action.periodMs === undefined && action.direction === undefined) {
          await this.client.setRgbEffect(action.mode);
        } else {
          await this.client.setRgbEffect(action.mode, action.color, action.periodMs, {
            cluster: action.cluster, target: action.target,
            ...(action.intensity === undefined ? {} : { intensity: action.intensity }),
            ...(action.direction === undefined ? {} : { direction: action.direction }),
          });
        }
        break;
      }
      case "logitechStartupLighting":
        if (!state.lighting?.startup) throw new Error("The keyboard did not report two-color startup lighting.");
        await this.client.setStartupLighting(action.settings);
        break;
      case "logitechZoneColors":
        if (!state.lighting?.zones.length) throw new Error("Per-key lighting is not available on this keyboard.");
        await this.client.setZoneColors(action.colors);
        break;
      case "logitechRgbTimers":
        if (!state.lighting?.timers) throw new Error("The keyboard did not report inactivity settings.");
        await this.client.setRgbTimers(action.timers);
        break;
      case "logitechSolidColor":
        if (!state.lighting?.zones.length) throw new Error("Per-key lighting is not available on this keyboard.");
        // 0x8081 acknowledges the frame, but does not expose the current colour.
        await this.client.setSolidColor(action.red, action.green, action.blue);
        break;
    }
    this.initialStatus = null;
    return { vendorStatus: await this.client.readStatus() };
  }
}
