import assert from "node:assert/strict";
import test from "node:test";
import { am30FirmwareLabels, am30ReceiverFirmwareLabels } from "@openmouse/protocol/angry-miao";
import { am30ManifestEntries } from "./firmware.ts";
import { describeFirmware, type FirmwareManifest } from "../firmware-updates.ts";

// Trimmed from the version-map response of 2026-12-05.
const VERSION_MAP = {
  ok: true,
  table: {
    usb: { "0": "0.0.0", "101": "1.0.3" },
    soc: { "0": "0.0.0", "318": "1.1.1", "321": "1.1.4" },
    d_usb: { "0": "0.0.0", "8": "1.0.7" },
    d_soc: { "0": "0.0.0", "238": "1.0.7", "240": "1.0.8" },
    d_led: { "0": "0.0.0", "109": "1.0.5" },
    new_version: {
      mouseVersion: "1.9", dongleVersion: "1.6", newUSBVersion: "1.0.3", newSoCVersion: "1.1.4",
      newDUSBVersion: "1.0.7", newDSOCVersion: "1.0.8", newDLEDVersion: "1.0.5",
    },
  },
  showVer: {
    mouse: { "1.0.3,1.1.1": "1.6", "1.0.3,1.1.4": "1.9" },
    dongle: { "1.0.7,1.0.7,1.0.5": "1.5", "1.0.7,1.0.8,1.0.5": "1.6" },
  },
};

const manifest: FirmwareManifest = {
  manifestVersion: 3, updatedAt: "2026-12-05T00:00:00.000Z", source: "test", devices: am30ManifestEntries(VERSION_MAP),
};

// The labels the AM30 driver builds from the captured cable and receiver reads.
const CABLE = am30FirmwareLabels(0x0101, 0x0318);
const RECEIVER = am30ReceiverFirmwareLabels(
  Uint8Array.of(0, 0x08, 0x00), Uint8Array.of(0, 0, 0, 0xf0), Uint8Array.of(0, 0x09, 0x01),
);

function rows(firmware: string[], interfaceId = "3151_5007") {
  return describeFirmware({ brand: "Angry Miao", name: "Angry Miao Infinity .100", firmware, interfaceId }, manifest);
}

test("every code the driver reports has the vendor's name", () => {
  const named = rows([...CABLE, ...RECEIVER]).flatMap((row) => row.parts);
  assert.deepEqual(named.map((part) => part.version), ["1.0.3", "1.1.1", "1.0.7", "1.0.8", "1.0.5"]);
});

test("the vendor's zero placeholder is not a version", () => {
  const soc = manifest.devices.find((entry) => entry.firmwareName === "Mouse SoC");
  assert.deepEqual(Object.keys(soc?.versionNames ?? {}), ["0x0318", "0x0321"]);
});

test("the RF code is keyed in decimal by the vendor and in hex by the driver", () => {
  const rf = manifest.devices.find((entry) => entry.firmwareName === "Receiver RF");
  assert.deepEqual(rf?.versionNames, { "0xee": "1.0.7", "0xf0": "1.0.8" });
});

test("the mouse package needs both mouse parts, so only the cable names it", () => {
  const [mouse] = rows(CABLE, "3151_402a");
  assert.equal(mouse?.device, "mouse");
  assert.equal(mouse?.info?.currentVersion, "1.6");
  assert.equal(mouse?.info?.latestVersion, "1.9");
  assert.equal(mouse?.info?.dfuAvailable, true);

  const [overReceiver] = rows(["Mouse SoC 0x0318", ...RECEIVER]);
  assert.deepEqual(overReceiver?.parts, [{ element: "Mouse SoC 0x0318", name: "Mouse SoC", version: "1.1.1" }]);
});

test("a part behind its own latest marks its package for update even when the package is unknown", () => {
  const [behind] = rows(["Mouse SoC 0x0318", ...RECEIVER]);
  assert.equal(behind?.info?.currentVersion, null);
  assert.equal(behind?.info?.latestVersion, "1.9");
  assert.equal(behind?.info?.dfuAvailable, true);

  const [current] = rows(["Mouse SoC 0x0321", ...RECEIVER]);
  assert.equal(current?.info, null);
});

test("the receiver package is compared with the vendor's latest receiver package", () => {
  const receiver = rows(["Mouse SoC 0x0318", ...RECEIVER]).find((row) => row.device === "receiver");
  assert.equal(receiver?.info?.currentVersion, "1.6");
  assert.equal(receiver?.info?.dfuAvailable, false);
});

test("an unlisted code leaves its package unknown", () => {
  const receiver = rows(["Receiver USB 0x0008", "Receiver RF 0xf1", "Receiver LED 0x0109"]).find((row) => row.device === "receiver");
  assert.equal(receiver?.info, null);
  assert.deepEqual(receiver?.parts.map((part) => part.version), ["1.0.7", null, "1.0.5"]);
});

test("another mouse never matches the Angry Miao entries", () => {
  assert.deepEqual(rows(CABLE, "046d_c094"), [{
    device: "mouse",
    info: null,
    parts: CABLE.map((element) => ({ element, name: null, version: null })),
  }]);
});

test("elements outside a package go under the mouse", () => {
  const [mouse, receiver] = rows(["Mouse SoC 0x0318", ...RECEIVER, "PixArt PAW3950"]);
  assert.deepEqual(mouse?.parts.map((part) => part.element), ["Mouse SoC 0x0318", "PixArt PAW3950"]);
  assert.deepEqual(receiver?.parts.map((part) => part.element), RECEIVER);
});

test("another brand on a shared USB id keeps its own entry", () => {
  // 0x3151 is an ODM vendor id: the Ajazz AJ179 PRO uses 3151_402c over Bluetooth too.
  const shared: FirmwareManifest = {
    ...manifest,
    devices: [...manifest.devices, { id: "ajazz-aj179-pro", interfaceIds: ["3151_402c"], latestVersion: "3.01" }],
  };
  const ajazz = describeFirmware({ brand: "Ajazz", name: "Ajazz AJ179 PRO", firmware: ["v3.00"], interfaceId: "3151_402c" }, shared);
  assert.equal(ajazz.length, 1);
  assert.equal(ajazz[0]?.info?.latestVersion, "3.01");
  assert.equal(ajazz[0]?.info?.dfuAvailable, true);

  const angryMiao = describeFirmware({ brand: "Angry Miao", name: "Angry Miao Infinity .100", firmware: RECEIVER, interfaceId: "3151_402c" }, shared);
  assert.equal(angryMiao.find((row) => row.device === "receiver")?.info?.currentVersion, "1.6");
});

test("a response without a table is refused", () => {
  assert.throws(() => am30ManifestEntries({ ok: false }));
  assert.throws(() => am30ManifestEntries("<!doctype html>"));
});

test("a table without usable packages is refused", () => {
  assert.throws(() => am30ManifestEntries({ ok: true, table: {} }));
  assert.throws(() => am30ManifestEntries({ ...VERSION_MAP, showVer: null }));
});
