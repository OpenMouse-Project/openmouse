import assert from "node:assert/strict";
import test from "node:test";
import { HARPE_ACE_MINI_FIRMWARE } from "./asus-model.ts";
import { describeFirmware, getDfuInfo, type FirmwareDeviceRef, type FirmwareManifest } from "./firmware-updates.ts";

/** The shape the shared card builds from the connected device. */
function device(firmware: string[], name = "ROG Harpe Ace Mini"): FirmwareDeviceRef {
  return { brand: "ASUS", name, modelId: null, firmware, interfaceId: null };
}

/** Only the fork's entry: the point is that it matches on its own. */
const manifest: FirmwareManifest = {
  manifestVersion: 0,
  updatedAt: "",
  source: "local",
  devices: [HARPE_ACE_MINI_FIRMWARE],
};

test("the ASUS entry matches the mouse firmware element without a depot", () => {
  const info = getDfuInfo(device(["Mouse 1.00.15"]), manifest);
  assert.equal(info?.currentVersion, "1.00.15");
  assert.equal(info?.latestVersion, "1.00.15");
  assert.equal(info?.dfuAvailable, false);
  assert.equal(info?.downloadUrl, HARPE_ACE_MINI_FIRMWARE.downloadUrl);
  assert.equal(info?.entityName, "Mouse");
});

test("an older installed version reads as an available update", () => {
  const info = getDfuInfo(device(["Mouse 1.00.10"]), manifest);
  assert.equal(info?.currentVersion, "1.00.10");
  assert.equal(info?.dfuAvailable, true);
});

test("the entry stays inert on an ASUS mouse it was not captured from", () => {
  assert.equal(getDfuInfo(device(["Mouse 1.00.15"], "ROG Gladius II"), manifest), null);
  assert.equal(getDfuInfo(device(["Mouse 1.00.15"], "ROG Harpe Ace Aim Lab Edition"), manifest), null);
});

test("a device with no mouse element gets no row info", () => {
  assert.equal(getDfuInfo(device(["Receiver 7.00.08"]), manifest), null);
});

test("describeFirmware keeps the single mouse row the card renders", () => {
  const rows = describeFirmware(device(["Mouse 1.00.15"]), manifest);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].device, "mouse");
  assert.equal(rows[0].info?.latestVersion, "1.00.15");
});
