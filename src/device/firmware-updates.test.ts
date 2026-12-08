import assert from "node:assert/strict";
import test from "node:test";

import {
  compareVersions,
  currentFirmwareVersion,
  describeFirmware,
  describeFirmwareEntities,
  extractVersionToken,
  firmwareCheckOutcome,
  getDfuInfo,
  matchManifestEntry,
  type FirmwareDeviceRef,
  type FirmwareManifest,
  type FirmwareRow,
} from "./firmware-updates.ts";

const manifest: FirmwareManifest = {
  manifestVersion: 1,
  updatedAt: "2026-10-01T00:00:00.000Z",
  source: "test",
  devices: [
    {
      id: "logitech-pro-x-superlight-2",
      brand: "Logitech",
      nameMatch: ["PRO X SUPERLIGHT 2"],
      latestVersion: "27.1.2",
      downloadUrl: "https://www.logitechg.com/software/ghub",
    },
    {
      id: "logitech-g502-x",
      brand: "Logitech",
      nameMatch: ["G502 X"],
      latestVersion: "4.2.1",
      required: true,
    },
  ],
};

function device(overrides: Partial<FirmwareDeviceRef> = {}): FirmwareDeviceRef {
  return {
    brand: "Logitech",
    name: "PRO X SUPERLIGHT 2",
    modelId: null,
    firmware: ["Mouse v27.0.0"],
    interfaceId: null,
    ...overrides,
  };
}

test("extractVersionToken finds the dotted token inside driver strings", () => {
  assert.equal(extractVersionToken("Mouse v27.1.2"), "27.1.2");
  assert.equal(extractVersionToken("MPM 39.00.B0004"), "39.00");
  assert.equal(extractVersionToken("  "), null);
});

test("compareVersions compares numerically, not lexicographically", () => {
  assert.equal(compareVersions("27.0.0", "27.1.2"), -1);
  assert.equal(compareVersions("27.1.2", "27.1.2"), 0);
  assert.equal(compareVersions("9.10.0", "9.9.0"), 1);
  assert.equal(compareVersions("4.2", "4.2.1"), -1);
});

test("currentFirmwareVersion uses the first readable entry", () => {
  assert.equal(currentFirmwareVersion(["Mouse v27.0.0", "BL2 73.00.B0011"]), "27.0.0");
  assert.equal(currentFirmwareVersion([]), null);
});

test("matchManifestEntry matches on brand plus name substring", () => {
  assert.equal(matchManifestEntry(device(), manifest)?.id, "logitech-pro-x-superlight-2");
  assert.equal(matchManifestEntry(device({ brand: "Razer" }), manifest), null);
  assert.equal(matchManifestEntry(device({ name: "Unknown Mouse 123" }), manifest), null);
});

test("getDfuInfo reports available only when behind latest", () => {
  const behind = getDfuInfo(device(), manifest);
  assert.equal(behind?.dfuAvailable, true);
  assert.equal(behind?.dfuRequired, false);
  assert.equal(behind?.latestVersion, "27.1.2");

  const current = getDfuInfo(device({ firmware: ["Mouse v27.1.2"] }), manifest);
  assert.equal(current?.dfuAvailable, false);

  const required = getDfuInfo(
    device({ name: "G502 X", firmware: ["v1.0.0"] }),
    manifest,
  );
  assert.equal(required?.dfuAvailable, true);
  assert.equal(required?.dfuRequired, true);
});

test("getDfuInfo is null when unknown (no entry or no version)", () => {
  assert.equal(getDfuInfo(device({ name: "Unknown Mouse 123" }), manifest), null);
  assert.equal(getDfuInfo(device({ firmware: [] }), manifest), null);
});

const entityManifest: FirmwareManifest = {
  manifestVersion: 1,
  updatedAt: "2026-10-01T00:00:00.000Z",
  source: "test",
  devices: [
    {
      id: "logitech-g502-mpm",
      brand: "Logitech",
      nameMatch: ["G502"],
      firmwareName: "MPM",
      latestVersion: "39.00",
    },
  ],
};

test("entity entries compare only their own firmware element", () => {
  const behind = getDfuInfo(
    device({ name: "G502 X", firmware: ["OTHER 50.00", "MPM 38.00"] }),
    entityManifest,
  );
  assert.equal(behind?.dfuAvailable, true);
  assert.equal(behind?.entityName, "MPM");
  assert.equal(behind?.currentVersion, "38.00");

  const current = getDfuInfo(
    device({ name: "G502 X", firmware: ["OTHER 50.00", "MPM 39.00"] }),
    entityManifest,
  );
  assert.equal(current?.dfuAvailable, false);
  assert.equal(current?.currentVersion, "39.00");
});

test("entity entries never act as device-level fallbacks", () => {
  assert.equal(matchManifestEntry(device({ name: "G502 X" }), entityManifest), null);
});

test("describeFirmwareEntities reports each element separately", () => {
  const infos = describeFirmwareEntities(
    device({ name: "G502 X", firmware: ["OTHER 50.00", "MPM 38.00"] }),
    entityManifest,
  );
  assert.equal(infos.length, 2);
  assert.equal(infos[0]?.available, null);
  assert.equal(infos[0]?.entryId, null);
  assert.equal(infos[1]?.available, true);
  assert.equal(infos[1]?.latestVersion, "39.00");
});

test("interfaceId entries match exactly, names do not matter", () => {
  const m = {
    manifestVersion: 3,
    updatedAt: "2026-10-09T00:00:00.000Z",
    source: "test",
    devices: [
      { id: "g502@25.1.18", interfaceIds: ["046d_c094"], latestVersion: "25.1.18" },
    ],
  } as unknown as import("./firmware-updates.ts").FirmwareManifest;
  const hit = getDfuInfo(device({ name: "Totally Different Name", firmware: ["FW 24.0.0"], interfaceId: "046d_c094" }), m);
  assert.equal(hit?.dfuAvailable, true);
  assert.equal(hit?.latestVersion, "25.1.18");
  const miss = getDfuInfo(device({ name: "G502 X", firmware: ["FW 24.0.0"], interfaceId: "046d_ffff" }), m);
  assert.equal(miss, null);
});

test("matcherless entries never match anything", () => {
  const m = {
    manifestVersion: 3,
    updatedAt: "2026-10-09T00:00:00.000Z",
    source: "test",
    devices: [{ id: "empty", latestVersion: "1.0.0" }],
  } as unknown as import("./firmware-updates.ts").FirmwareManifest;
  assert.equal(getDfuInfo(device(), m), null);
});

test("receiver entries match by interfaceId without brand or names", () => {
  const m = {
    manifestVersion: 3,
    updatedAt: "2026-10-09T00:00:00.000Z",
    source: "test",
    devices: [
      { id: "recv", interfaceIds: ["046d_c54d", "046d_ab24"], latestVersion: "14.4.20", required: true },
    ],
  } as unknown as import("./firmware-updates.ts").FirmwareManifest;
  const ref = { brand: "Logitech", name: "PRO X SUPERLIGHT 2c", firmware: ["Receiver 14.3.19"], interfaceId: "046d_c54d" };
  const hit = getDfuInfo(ref, m);
  assert.equal(hit?.dfuAvailable, true);
  assert.equal(hit?.dfuRequired, true);
  const current = getDfuInfo({ ...ref, firmware: ["Receiver 14.4.20"] }, m);
  assert.equal(current?.dfuAvailable, false);
});

test("starlight X entity entries compare per element without a download", () => {
  const m = {
    manifestVersion: 3,
    updatedAt: "2026-10-10T00:00:00.000Z",
    source: "test",
    devices: [
      {
        id: "finalmouse-starlight-x-mouse",
        brand: "Finalmouse",
        nameMatch: ["Starlight X"],
        interfaceIds: ["361d_0300", "361d_0301"],
        firmwareName: "Mouse",
        latestVersion: "8.0.3",
        required: false,
      },
    ],
  } as unknown as import("./firmware-updates.ts").FirmwareManifest;
  const ref = {
    brand: "Finalmouse",
    name: "Finalmouse Starlight X",
    modelId: null,
    firmware: ["Mouse 8.0.2", "Dongle RF 8.0.3", "Dongle USB 8.0.3"],
    interfaceId: "361d_0300",
  };
  const behind = getDfuInfo(ref, m);
  assert.equal(behind?.dfuAvailable, true);
  assert.equal(behind?.entityName, "Mouse");
  assert.equal(behind?.currentVersion, "8.0.2");
  assert.equal(behind?.downloadUrl, undefined);
  const current = getDfuInfo({ ...ref, firmware: ["Mouse 8.0.3", "Dongle RF 8.0.3", "Dongle USB 8.0.3"] }, m);
  assert.equal(current?.dfuAvailable, false);
});

test("8BitDo Retro R8 compares mouse and receiver versions by name", () => {
  const entry = (firmwareName: string, latestVersion: string) => ({
    id: `8bitdo-retro-r8-${firmwareName.toLowerCase()}`,
    brand: "8BitDo",
    nameMatch: ["Retro R8"],
    firmwareName,
    latestVersion,
    required: false,
    downloadUrl: "https://support.8bitdo.com/",
  });
  const m = {
    manifestVersion: 3,
    updatedAt: "2026-12-01T00:00:00.000Z",
    source: "test",
    devices: [entry("Mouse", "11.03"), entry("Receiver", "10.14")],
  } as unknown as import("./firmware-updates.ts").FirmwareManifest;
  const ref = {
    brand: "8BitDo",
    name: "8BitDo Retro R8 Mouse (N Edition)",
    modelId: null,
    firmware: ["Mouse 11.03", "Receiver 10.14"],
  };
  const current = getDfuInfo(ref, m);
  assert.equal(current?.dfuAvailable, false);
  assert.equal(current?.entityName, "Mouse");
  const receiverBehind = getDfuInfo({ ...ref, firmware: ["Mouse 11.03", "Receiver 10.13"] }, m);
  assert.equal(receiverBehind?.dfuAvailable, true);
  assert.equal(receiverBehind?.entityName, "Receiver");
  assert.equal(receiverBehind?.downloadUrl, "https://support.8bitdo.com/");
  const other = getDfuInfo({ ...ref, brand: "Logitech", name: "Logitech Retro R8" }, m);
  assert.equal(other, null);
});

test("Cooler Master MM711 entry matches by interfaceId and compares version", () => {
  const m = {
    manifestVersion: 3,
    updatedAt: "2026-10-10T00:00:00.000Z",
    source: "test",
    devices: [
      {
        id: "coolermaster-mm711",
        brand: "Cooler Master",
        nameMatch: ["MM711"],
        interfaceIds: ["2516_0101"],
        latestVersion: "1.05.00",
        required: false,
        downloadUrl: "https://masterplus.coolermaster.com/",
        releaseNotes: "Firmware 1.05.00 is the latest stable release for MM711 via MasterPlus+.",
      },
    ],
  } as unknown as import("./firmware-updates.ts").FirmwareManifest;
  const ref = {
    brand: "Cooler Master",
    name: "Cooler Master MM711",
    modelId: null,
    firmware: ["1.04.00"],
    interfaceId: "2516_0101",
  };
  const behind = getDfuInfo(ref, m);
  assert.equal(behind?.dfuAvailable, true);
  assert.equal(behind?.currentVersion, "1.04.00");
  assert.equal(behind?.latestVersion, "1.05.00");
  assert.equal(behind?.downloadUrl, "https://masterplus.coolermaster.com/");

  const current = getDfuInfo({ ...ref, firmware: ["1.05.00"] }, m);
  assert.equal(current?.dfuAvailable, false);
});

const coded: FirmwareManifest = {
  manifestVersion: 3,
  updatedAt: "2026-12-05T00:00:00.000Z",
  source: "test",
  devices: [
    { id: "main", interfaceIds: ["1234_0001"], firmwareName: "Main", versionNames: { "0x0002": "2.0", "0x0003": "3.0" }, latestVersion: "3.0" },
    { id: "radio", interfaceIds: ["1234_0001"], firmwareName: "Radio", versionNames: { "0x10": "1.0" }, latestVersion: "1.0" },
    {
      id: "mouse",
      interfaceIds: ["1234_0001"],
      packageOf: { device: "mouse", parts: ["Main", "Radio"], versions: { "2.0,1.0": "1.1", "3.0,1.0": "1.2" } },
      latestVersion: "1.2",
    },
  ],
};
const codedRef = (firmware: string[]): FirmwareDeviceRef => ({ brand: "Any", name: "Any", firmware, interfaceId: "1234_0001" });

test("versionNames turns a raw code into the vendor's version", () => {
  const [main] = describeFirmwareEntities(codedRef(["Main 0x0002"]), coded);
  assert.equal(main?.version, "2.0");
  assert.equal(main?.available, true);
  assert.equal(describeFirmwareEntities(codedRef(["Main 0x0009"]), coded)[0]?.version, null);
});

test("describeFirmware names a package from the versions of all its parts", () => {
  const [row] = describeFirmware(codedRef(["Main 0x0002", "Radio 0x10"]), coded);
  assert.equal(row?.info?.currentVersion, "1.1");
  assert.equal(row?.info?.dfuAvailable, true);
  assert.deepEqual(row?.parts, [{ element: "Main 0x0002", name: "Main", version: "2.0" }, { element: "Radio 0x10", name: "Radio", version: "1.0" }]);

  const [partial] = describeFirmware(codedRef(["Main 0x0003"]), coded);
  assert.equal(partial?.info, null);
  assert.equal(partial?.parts.length, 1);

  // A missing part leaves the package version unknown, but a part behind its own latest is still an update.
  const [partialBehind] = describeFirmware(codedRef(["Main 0x0002"]), coded);
  assert.equal(partialBehind?.info?.currentVersion, null);
  assert.equal(partialBehind?.info?.latestVersion, "1.2");
  assert.equal(partialBehind?.info?.dfuAvailable, true);
});

test("package entries are never a device-level match", () => {
  assert.equal(matchManifestEntry(codedRef(["Main 0x0002"]), coded), null);
});

test("describeFirmware gives a device without packages its getDfuInfo row", () => {
  const ref = device();
  assert.deepEqual(describeFirmware(ref, manifest), [{
    device: "mouse",
    info: getDfuInfo(ref, manifest),
    parts: ref.firmware.map((element) => ({ element, name: null, version: null })),
  }]);
});

test("firmwareCheckOutcome: behind wins, current needs every row known", () => {
  const row = (dfuAvailable: boolean | null): FirmwareRow => ({
    device: "mouse",
    info: dfuAvailable === null ? null : { currentVersion: "1.0", latestVersion: "1.1", dfuAvailable, dfuRequired: false },
    parts: [],
  });
  assert.equal(firmwareCheckOutcome([row(false), row(true)]), "available");
  assert.equal(firmwareCheckOutcome([row(true), row(null)]), "available");
  assert.equal(firmwareCheckOutcome([row(false), row(false)]), "current");
  assert.equal(firmwareCheckOutcome([row(false), row(null)]), "unknown");
  assert.equal(firmwareCheckOutcome([]), "unknown");
});
