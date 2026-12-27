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

const R82_COUNTS_PER_MM = 200;

type AttackSharkStatus = KeyboardStatus & { attackshark?: { countsPerMm: number } | null };

/** The HID implementation stays lazy and exposes identity plus actuation controls. */
export class AttackSharkR82KeyboardClient implements KeyboardClient {
  readonly family = "attackshark-r82" as const;
  readonly brand = "Attack Shark";
  readonly device: HIDDevice;
  private identityConfirmed = false;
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

  get name(): string { return this.identityConfirmed ? "Attack Shark R82 HE" : (this.device.productName || "R82 HE keyboard"); }

  private driver() {
    this.loaded ??= import("@openmouse/keyboard-protocol/drivers/attackshark/hid")
      .then(({ AttackSharkR82HEKeyboardHidClient }) => new AttackSharkR82HEKeyboardHidClient(this.device));
    return this.loaded;
  }

  async open(): Promise<void> { await (await this.driver()).open(); }
  async close(): Promise<void> { if (this.loaded) await (await this.loaded).close(); }

  async readIdentity(): Promise<KeyboardIdentityView> {
    const status = await (await this.driver()).readStatus();
    this.identityConfirmed = true;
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
    const vendorStatus: AttackSharkStatus = await driver.readStatus();
    if (vendorStatus.attackshark && vendorStatus.attackshark.countsPerMm !== R82_COUNTS_PER_MM) {
      throw new Error(`OpenMouse can't read or change the settings of the ${vendorStatus.name} yet.`);
    }
    if (command.kind === "refresh") {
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
      return { attackSharkRelease: await driver.readReleaseTravel(), attackSharkReleaseReadFailed: false };
    }
    if (command.kind === "attackSharkSetActuation") {
      if (!Number.isInteger(command.count) || command.count < 20 || command.count > 660) {
        throw new RangeError("R82 HE actuation must be between 0.100 and 3.300 mm in 0.005 mm steps.");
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
    throw new Error("This command is not supported by the Attack Shark R82 HE yet.");
  }
}
