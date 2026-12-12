import type { FirmwareManifestEntry } from "./firmware-updates";
import type { ControlSnapshot } from "./types";

/**
 * Factory values read back from a ROG Harpe Ace Mini (wired 0x1B63 and Omni
 * 0x1B65). Page resets are scoped to this model: another ASUS mouse may ship
 * with different defaults, and writing these would silently change its setup.
 */
export const HARPE_ACE_MINI_LIGHTING_DEFAULTS: Record<number, { mode: string; color?: string; brightness: number }> = {
  1: { mode: "Cycling", brightness: 50 },
  2: { mode: "Breathing single", color: "#ff00ff", brightness: 50 },
  3: { mode: "Static", color: "#0000ff", brightness: 50 },
  4: { mode: "Breathing single", color: "#00ff00", brightness: 50 },
  5: { mode: "Reactive", color: "#ffff00", brightness: 50 },
};

/** Profile stage table: 400 / 800 / 1600 / 3200 DPI. */
export const HARPE_ACE_MINI_DPI_STAGES: readonly number[] = [400, 800, 1600, 3200];
/** Gear Link's performance reset also moves the active stage to this slot (1600 DPI). */
export const HARPE_ACE_MINI_ACTIVE_DPI_STAGE = 2;
/** Built-in rechargeable cell; the firmware readback can report 0 (dry cells). */
export const HARPE_ACE_MINI_BATTERY_TYPE: 0 | 1 = 1;
export const HARPE_ACE_MINI_POLLING_HZ = 1000;
export const HARPE_ACE_MINI_SLEEP_MINUTES = 3;
export const HARPE_ACE_MINI_LOW_BATTERY = 20;

/**
 * Firmware baseline confirmed in the Gear Link web driver on 2026-12-02
 * (current and latest both 1.00.15). OpenMouse can read the installed mouse
 * version from `12 00` but cannot flash; the card links to ASUS support so the
 * user updates in Armoury Crate / Gear Link. Bump this when ASUS ships a newer
 * mouse firmware.
 *
 * Shaped as a manifest entry so the shared firmware card reads it through the
 * same matcher as every generated entry instead of a fork-only code path.
 */
export const HARPE_ACE_MINI_FIRMWARE: FirmwareManifestEntry = {
  id: "asus-rog-harpe-ace-mini-mouse",
  brand: "ASUS",
  nameMatch: ["ROG Harpe Ace Mini"],
  firmwareName: "Mouse",
  latestVersion: "1.00.15",
  required: false,
  downloadUrl: "https://www.asus.com/wa/supportonly/rog%20harpe%20ace%20mini/helpdesk_download/",
  releaseNotes: "1.00.15 confirmed latest in the Gear Link web driver on 2026-12-02. Update in Armoury Crate or Gear Link; OpenMouse cannot flash firmware.",
};

export function isHarpeAceMini(snapshot: ControlSnapshot): boolean {
  const key = (snapshot.activeDeviceRecordKey ?? snapshot.activeDeviceKey ?? "").toLowerCase();
  // Bridge keys use hex ids; WebHID keys use decimal (0x1B63/0x1B65 = 7011/7013).
  return /harpe ace mini/i.test(snapshot.status?.name ?? "") || /0b051b6[35]|:701[13]:/.test(key);
}
