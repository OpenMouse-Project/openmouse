import {
  ATTACK_SHARK_R82_HE_CONFIG_USAGE,
  ATTACK_SHARK_R82_HE_CONFIG_USAGE_PAGE,
  ATTACK_SHARK_R82_HE_PRODUCT_ID,
  ATTACK_SHARK_VENDOR_ID,
} from "@openmouse/keyboard-protocol/attackshark";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import type { KeyboardClient } from "./keyboard-client.ts";
import type { KeyboardCommand, KeyboardWorkspace } from "./keyboard-workspace.ts";
import type { KeyboardIdentityView } from "./types.ts";

export type AttackSharkTravelScale = NonNullable<KeyboardStatus["attackshark"]>;

export function attackSharkMm(count: number, { countsPerMm }: AttackSharkTravelScale): string {
  return (count / countsPerMm).toFixed(countsPerMm > 100 ? 3 : 2);
}

export function attackSharkCount(mm: number, { countsPerMm, minCount, maxCount }: AttackSharkTravelScale): number | null {
  const count = Math.round(mm * countsPerMm);
  if (!Number.isInteger(count) || count < minCount || count > maxCount) return null;
  return Math.abs(count / countsPerMm - mm) > 0.000001 ? null : count;
}

/** The HID implementation stays lazy and exposes identity plus actuation controls. */
export class AttackSharkR82KeyboardClient implements KeyboardClient {
  readonly family = "attackshark-r82" as const;
  readonly brand = "Attack Shark";
  readonly device: HIDDevice;
  private status: KeyboardStatus | null = null;
  private loaded: Promise<import("@openmouse/keyboard-protocol/drivers/attackshark/hid").AttackSharkR82HEKeyboardHidClient> | null = null;

  constructor(device: HIDDevice) { this.device = device; }

  static isSupported(device: HIDDevice): boolean {
    return device.vendorId === ATTACK_SHARK_VENDOR_ID
      && device.productId === ATTACK_SHARK_R82_HE_PRODUCT_ID
      && this.hasConfigCollection(device.collections);
  }

  private static hasConfigCollection(collections: readonly HIDCollectionInfo[]): boolean {
    return collections.some((collection) =>
      (collection.usagePage === ATTACK_SHARK_R82_HE_CONFIG_USAGE_PAGE && collection.usage === ATTACK_SHARK_R82_HE_CONFIG_USAGE)
      || this.hasConfigCollection(collection.children));
  }

  get name(): string { return this.status?.name ?? (this.device.productName || "Attack Shark keyboard"); }

  private driver() {
    this.loaded ??= import("@openmouse/keyboard-protocol/drivers/attackshark/hid")
      .then(({ AttackSharkR82HEKeyboardHidClient }) => new AttackSharkR82HEKeyboardHidClient(this.device));
    return this.loaded;
  }

  async open(): Promise<void> { await (await this.driver()).open(); }
  async close(): Promise<void> { if (this.loaded) await (await this.loaded).close(); }

  private async readStatus(): Promise<KeyboardStatus> {
    this.status = await (await this.driver()).readStatus();
    return this.status;
  }

  async readIdentity(): Promise<KeyboardIdentityView> {
    const status = await this.readStatus();
    return {
      brand: status.brand,
      name: status.name,
      boardId: null,
      capabilities: null,
      firmwareVersion: status.firmwareVersion,
      appVersion: null,
      pcbVersion: null,
      serial: null,
    };
  }

  async command(command: KeyboardCommand): Promise<Partial<KeyboardWorkspace>> {
    const driver = await this.driver();
    if (command.kind === "refresh") {
      const vendorStatus = await this.readStatus();
      if (!vendorStatus.attackshark) return { vendorStatus };
      const attackSharkActuation = await driver.readActuationTravel();
      try {
        const attackSharkRelease = await driver.readReleaseTravel();
        return { vendorStatus, attackSharkActuation, attackSharkRelease, attackSharkReleaseReadFailed: false };
      } catch {
        return { vendorStatus, attackSharkActuation, attackSharkRelease: null, attackSharkReleaseReadFailed: true };
      }
    }
    if (command.kind === "attackSharkReadKeymap") {
      const platform = navigator.userAgent.match(/Android/i) ? 2
        : navigator.userAgent.match(/iPhone|iPad|iPod/i) ? 3
          : navigator.userAgent.match(/Mac/i) ? 1 : 0;
      return { attackSharkKeymap: await driver.readKeymap(platform) };
    }
    if (command.kind === "attackSharkReadRelease") {
      const vendorStatus = this.status ?? await this.readStatus();
      return { vendorStatus, attackSharkRelease: await driver.readReleaseTravel(), attackSharkReleaseReadFailed: false };
    }
    if (command.kind === "attackSharkSetActuation") {
      const { attackshark: scale, ui } = this.status ?? await this.readStatus();
      if (!scale) throw new Error(ui?.statusNote);
      if (!Number.isInteger(command.count) || command.count < scale.minCount || command.count > scale.maxCount) {
        throw new RangeError(`Actuation must be between ${attackSharkMm(scale.minCount, scale)} and ${attackSharkMm(scale.maxCount, scale)} mm in ${attackSharkMm(1, scale)} mm steps.`);
      }
      const attackSharkActuation = await driver.writeActuationTravel(Array.from({ length: 128 }, () => command.count));
      return { attackSharkActuation };
    }
    if (command.kind === "attackSharkSetKeyActuation") {
      const attackSharkActuation = await driver.writeActuationSlot(command.slot, command.count);
      return { attackSharkActuation };
    }
    if (command.kind === "attackSharkSetKeyRelease") {
      const attackSharkRelease = await driver.writeReleaseSlot(command.slot, command.count);
      return { attackSharkRelease, attackSharkReleaseReadFailed: false };
    }
    throw new Error(`This command is not supported by the ${this.name} yet.`);
  }
}
