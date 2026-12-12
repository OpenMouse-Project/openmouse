import { AttackSharkK85KeyboardHidClient } from "@openmouse/keyboard-protocol/drivers/attackshark/k85-hid";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import type { WuquePerformanceBlock } from "@openmouse/keyboard-protocol/wuque";
import type { KeyboardClient } from "./keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "./keyboard-workspace.ts";
import { emptyAttackSharkWorkspace, type AttackSharkWorkspace } from "./attackshark-workspace.ts";
import { K85_LAYOUT_ROWS, k85PositionForSlot, k85SlotForPosition } from "./attackshark-layout.ts";
import type {
  KeyboardIdentityView,
  KeyboardTriggerKey,
  KeyboardTriggerPatch,
  KeyboardTriggerSettings,
} from "./types.ts";

/** Readable labels for the HID usages the K85 keymap reports. */
export function attackSharkKeyLabel(usage: number): string {
  if (usage >= 0x04 && usage <= 0x1d) return String.fromCharCode(65 + usage - 0x04);
  if (usage >= 0x1e && usage <= 0x26) return String(usage - 0x1d);
  if (usage === 0x27) return "0";
  const names: Record<number, string> = {
    0x28: "Enter", 0x29: "Esc", 0x2a: "Backspace", 0x2b: "Tab", 0x2c: "Space", 0x2d: "-", 0x2e: "=",
    0x2f: "[", 0x30: "]", 0x31: "\\", 0x33: ";", 0x34: "'", 0x35: "`", 0x36: ",", 0x37: ".", 0x38: "/",
    0x39: "Caps Lock", 0x49: "Insert", 0x4a: "Home", 0x4b: "Page Up", 0x4c: "Delete", 0x4d: "End",
    0x4e: "Page Down", 0x4f: "Right", 0x50: "Left", 0x51: "Down", 0x52: "Up", 0x53: "Num Lock",
    0xe0: "LCtrl", 0xe1: "LShift", 0xe2: "LAlt", 0xe3: "LGui", 0xe4: "RCtrl", 0xe5: "RShift",
    0xe6: "RAlt", 0xe7: "RGui",
  };
  return names[usage] ?? `0x${usage.toString(16).padStart(2, "0")}`;
}

/**
 * OpenMouse wrapper around the Attack Shark K85 YC3121 driver.
 *
 * Positions come from the factory physical layout in
 * `attackshark-layout.ts`: the trigger panel labels the physical key while
 * the current keymap entry supplies its assigned usage.
 */
export class AttackSharkKeyboardClient implements KeyboardClient {
  readonly family = "attackshark";
  readonly brand = "Attack Shark";
  readonly device: HIDDevice;
  faulted = false;
  private readonly client: AttackSharkK85KeyboardHidClient;
  private status: KeyboardStatus | null = null;
  private current: AttackSharkWorkspace = emptyAttackSharkWorkspace();

  constructor(device: HIDDevice) {
    this.device = device;
    this.client = new AttackSharkK85KeyboardHidClient(device);
  }

  get name(): string {
    return this.status?.name ?? (this.device.productName || "Attack Shark K85");
  }

  static isSupported(device: HIDDevice): boolean {
    return AttackSharkK85KeyboardHidClient.isSupported(device);
  }

  open(): Promise<void> { return this.client.open(); }
  close(): Promise<void> { return this.client.close(); }

  async readIdentity(): Promise<KeyboardIdentityView> {
    return this.guard(async () => {
      const status = await this.client.readStatus();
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
    });
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    return this.guard(async () => {
      switch (command.kind) {
        case "refresh": {
          this.current = { ...this.current, lighting: await this.client.readLighting() };
          return { attackshark: this.current };
        }
        case "attacksharkLightingRead": {
          this.current = { ...this.current, lighting: await this.client.readLighting() };
          return { attackshark: this.current };
        }
        case "attacksharkLighting": {
          this.current = { ...this.current, lighting: await this.client.writeLighting(command.lighting) };
          return { attackshark: this.current };
        }
        case "attacksharkMacroRead": {
          const data = Array.from(await this.client.readMacroRaw(command.slot));
          this.current = { ...this.current, macro: { slot: command.slot, data } };
          return { attackshark: this.current };
        }
        case "attacksharkMacroWrite": {
          if (command.data.length > 256) throw new RangeError("Attack Shark K85 macros are at most 256 bytes.");
          const data = Array.from(await this.client.writeMacroRaw(command.slot, Uint8Array.from(command.data)));
          this.current = { ...this.current, macro: { slot: command.slot, data } };
          return { attackshark: this.current };
        }
        case "attacksharkCalibrationRead": {
          this.current = { ...this.current, calibration: await this.client.readCalibration() };
          return { attackshark: this.current };
        }
        case "attacksharkCalibration": {
          await this.client.setCalibration(command.active);
          return {};
        }
        default:
          throw new Error("This command is not available on Attack Shark keyboards.");
      }
    });
  }

  async readTrigger(): Promise<{ matrix: readonly (readonly number[])[]; keys: KeyboardTriggerKey[] }> {
    return this.guard(async () => {
      const keymap = await this.client.readKeymap(0);
      const travel = await this.client.readTravelMm();
      const lift = await this.client.readLiftTravelMm();
      const rtPress = await this.client.readRapidTriggerPressMm();
      const rtRelease = await this.client.readRapidTriggerReleaseMm();
      const deadzone = await this.client.readDeadzoneMm();
      const modes = await this.client.readMagnetismModes();
      const matrix = K85_LAYOUT_ROWS.map((row) => Array<number>(row.length).fill(0));
      const keys: KeyboardTriggerKey[] = [];
      for (let slot = 0; slot < keymap.length; slot += 1) {
        const position = k85PositionForSlot(slot);
        if (!position) continue;
        const entry = keymap[slot]!;
        matrix[position.row]![position.col] = entry.usage;
        const mode = modes[slot];
        const dead = deadzone[slot] ?? 0;
        const performance: WuquePerformanceBlock = {
          mode: mode?.raw ?? 0,
          normalPressMm: travel[slot] ?? 0,
          normalReleaseMm: lift[slot] ?? 0,
          rtFirstTouchMm: 0,
          rtPressMm: rtPress[slot] ?? 0,
          rtReleaseMm: rtRelease[slot] ?? 0,
          pressDeadStrokeMm: dead,
          releaseDeadStrokeMm: dead,
          axis: 0,
          calibrate: 0,
          axisV2Id: 0,
          axisRangeMax: 0,
          axisCoefficient: 0,
        };
        keys.push({
          row: position.row,
          col: position.col,
          keycode: entry.usage,
          keycodeName: position.name,
          travelMm: travel[slot] ?? 0,
          rtFirstTouchMm: 0,
          rapidTriggerPressMm: rtPress[slot] ?? 0,
          rapidTriggerReleaseMm: rtRelease[slot] ?? 0,
          deadBandPressMm: dead,
          deadBandReleaseMm: dead,
          performance,
        });
      }
      return { matrix, keys };
    });
  }

  async writeTrigger(row: number, col: number, patch: KeyboardTriggerPatch): Promise<KeyboardTriggerSettings> {
    return this.guard(async () => {
      const slot = Number.isInteger(row) && Number.isInteger(col) ? k85SlotForPosition(row, col) : null;
      if (slot === null) throw new RangeError("Attack Shark K85 key position is out of range.");
      const deadPress = patch.deadBandPressMm;
      const deadRelease = patch.deadBandReleaseMm;
      if (deadPress !== undefined && deadRelease !== undefined && Math.abs(deadPress - deadRelease) > 1e-9) {
        throw new RangeError("The Attack Shark K85 has one shared dead zone; press and release must match.");
      }
      let rapidTriggerTouched = false;
      if (patch.travelMm !== undefined) await this.client.writeTravelMm(slot, patch.travelMm);
      if (patch.rapidTriggerPressMm !== undefined) {
        await this.client.writeRapidTriggerPressMm(slot, patch.rapidTriggerPressMm);
        rapidTriggerTouched = true;
      }
      if (patch.rapidTriggerReleaseMm !== undefined) {
        await this.client.writeRapidTriggerReleaseMm(slot, patch.rapidTriggerReleaseMm);
        rapidTriggerTouched = true;
      }
      const deadzone = deadPress ?? deadRelease;
      if (deadzone !== undefined) await this.client.writeDeadzoneMm(slot, deadzone);
      if (rapidTriggerTouched) {
        const mode = (await this.client.readMagnetismModes())[slot];
        if (mode && !mode.fire) await this.client.writeMagnetismSlot(7, slot, mode.raw | 0x80);
      }
      const travel = await this.client.readTravelMm();
      const rtPress = await this.client.readRapidTriggerPressMm();
      const rtRelease = await this.client.readRapidTriggerReleaseMm();
      const deadzoneValues = await this.client.readDeadzoneMm();
      return {
        travelMm: travel[slot] ?? 0,
        rtFirstTouchMm: 0,
        rapidTriggerPressMm: rtPress[slot] ?? 0,
        rapidTriggerReleaseMm: rtRelease[slot] ?? 0,
        deadBandPressMm: deadzoneValues[slot] ?? 0,
        deadBandReleaseMm: deadzoneValues[slot] ?? 0,
      };
    });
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
