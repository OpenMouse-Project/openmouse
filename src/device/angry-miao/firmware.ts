import type { FirmwareManifestEntry } from "../firmware-updates.ts";

/** Angry Miao's Infinity .100 (AM30) version table, read by scripts/generate-firmware-manifest.mjs. */
export const AM30_VERSION_MAP_URL = "https://ammaster.angrymiao.com/mouse/api/am30/version-map";

/** Every manifest entry made here starts with this id. */
export const AM30_ENTRY_PREFIX = "angry-miao-am30";

/** Cable, receiver and Bluetooth identities of the .100. */
const INTERFACE_IDS = ["3151_402a", "3151_5007", "3151_402c"];

/**
 * The AM30 driver's firmware labels and the vendor's tables for them. The vendor keys its tables by
 * the code in hex without leading zeros, except the RF code, which it keys and shows in decimal.
 */
const PARTS = [
  { firmwareName: "Mouse SoC", table: "soc", latest: "newSoCVersion", digits: 4, decimal: false },
  { firmwareName: "Mouse USB", table: "usb", latest: "newUSBVersion", digits: 4, decimal: false },
  { firmwareName: "Receiver USB", table: "d_usb", latest: "newDUSBVersion", digits: 4, decimal: false },
  { firmwareName: "Receiver RF", table: "d_soc", latest: "newDSOCVersion", digits: 2, decimal: true },
  { firmwareName: "Receiver LED", table: "d_led", latest: "newDLEDVersion", digits: 4, decimal: false },
] as const;

const PACKAGES = [
  { id: "mouse", device: "mouse", parts: ["Mouse USB", "Mouse SoC"], showVer: "mouse", latest: "mouseVersion" },
  { id: "receiver", device: "receiver", parts: ["Receiver USB", "Receiver RF", "Receiver LED"], showVer: "dongle", latest: "dongleVersion" },
] as const;

type Table = Record<string, string>;

function record(value: unknown): Table | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return Object.fromEntries(Object.entries(value).filter((pair): pair is [string, string] => typeof pair[1] === "string"));
}

/** The vendor's key as the driver formats the code, e.g. "318" to "0x0318" and RF "240" to "0xf0". */
function driverCode(key: string, digits: number, decimal: boolean): string | null {
  const value = Number.parseInt(key, decimal ? 10 : 16);
  if (!Number.isFinite(value) || value <= 0) return null;
  return `0x${value.toString(16).padStart(digits, "0")}`;
}

/** Turns the version-map response into ordinary manifest entries: one per part and one per package. */
export function am30ManifestEntries(body: unknown): FirmwareManifestEntry[] {
  const response = (typeof body === "object" && body !== null ? body : {}) as {
    ok?: unknown;
    table?: Record<string, unknown> | null;
    showVer?: Record<string, unknown> | null;
  };
  const tables = response.ok === true && typeof response.table === "object" ? response.table : null;
  if (!tables) throw new Error("no version table in the response");
  const latest = record(tables.new_version) ?? {};
  const showVer = response.showVer ?? {};

  const entries: FirmwareManifestEntry[] = [];
  for (const part of PARTS) {
    const latestVersion = latest[part.latest];
    if (!latestVersion) continue;
    const versionNames: Table = {};
    for (const [key, name] of Object.entries(record(tables[part.table]) ?? {})) {
      const code = driverCode(key, part.digits, part.decimal);
      if (code) versionNames[code] = name;
    }
    entries.push({
      id: `${AM30_ENTRY_PREFIX}-${part.firmwareName.toLowerCase().replace(/ /g, "-")}`,
      brand: "Angry Miao",
      interfaceIds: INTERFACE_IDS,
      firmwareName: part.firmwareName,
      versionNames,
      latestVersion,
    });
  }
  for (const pkg of PACKAGES) {
    const latestVersion = latest[pkg.latest];
    const versions = record(showVer[pkg.showVer]);
    if (!latestVersion || !versions) continue;
    entries.push({
      id: `${AM30_ENTRY_PREFIX}-${pkg.id}`,
      brand: "Angry Miao",
      interfaceIds: INTERFACE_IDS,
      packageOf: { device: pkg.device, parts: [...pkg.parts], versions },
      latestVersion,
    });
  }
  // Throwing lets the generator keep the previous entries instead of writing none.
  if (!entries.some((entry) => entry.packageOf)) throw new Error("the version table has no usable packages");
  return entries;
}
