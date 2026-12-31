import assert from "node:assert/strict";
import test from "node:test";

import {
  crosscheckSupportedDevices,
} from "./supported-devices-crosscheck.ts";
import type { HardwareDeviceInfo } from "./hardware-test-report.ts";

function device(overrides: Partial<HardwareDeviceInfo> = {}): HardwareDeviceInfo {
  return {
    present: true,
    brand: null,
    name: null,
    vendorId: null,
    productId: null,
    productName: null,
    transport: "webhid",
    connectionType: "Wireless 2.4 GHz",
    pollingRateHz: null,
    supportedPollingRates: null,
    dpi: null,
    dpiStages: null,
    activeDpiStage: null,
    batteryPercent: null,
    batteryState: null,
    firmware: null,
    liftOffDistance: null,
    driverFamily: null,
    deviceMode: null,
    ...overrides,
  };
}

test("crosscheckSupportedDevices is skipped without a connected device", () => {
  const result = crosscheckSupportedDevices(device({ present: false }), "pass");
  assert.equal(result.listed, false);
  assert.equal(result.matchedBy, null);
  assert.match(result.detail, /no device connected/);
});

test("pid match on a supported row reports no update needed", () => {
  const result = crosscheckSupportedDevices(
    device({ brand: "Logitech", name: "G502 HERO", vendorId: 0x046d, productId: 0xc08b }),
    "pass",
  );
  assert.equal(result.listed, true);
  assert.equal(result.matchedBy, "pid");
  assert.equal(result.status, "supported");
  assert.match(result.detail, /already listed as Supported/);
  assert.doesNotMatch(result.detail, /moving it to Supported/);
});

test("pid matches prefer the row whose brand matches the device", () => {
  // Both Incott rows share the 0x522c product id; the brand match wins even
  // though the other row sorts first in the table.
  const result = crosscheckSupportedDevices(
    device({ brand: "Incott", name: "G23 V2", productId: 0x522c }),
    "pass",
  );
  assert.equal(result.listed, true);
  assert.equal(result.matchedBy, "pid");
  assert.equal(result.status, "supported");
  assert.equal(result.pageModel, "G23 V2 (SE / Pro)");
});

test("Attack Shark X11 resolves to its own bridge row despite sharing PIDs with the Delux M800 Mini", () => {
  // mouse-protocol #161: 0x1d57:0xfa60 is shared by the X11 (model id 0x55)
  // and the Delux M800 Mini. The brand match must win over the supported
  // Delux row so the report does not claim the X11 is already Supported.
  const result = crosscheckSupportedDevices(
    device({ brand: "Attack Shark", name: "Attack Shark X11", vendorId: 0x1d57, productId: 0xfa60 }),
    "fail",
  );
  assert.equal(result.listed, true);
  assert.equal(result.matchedBy, "pid");
  assert.equal(result.status, "bridge");
  assert.equal(result.label, "Needs Bridge");
  assert.equal(result.pageModel, "X11");
});

test("Delux M800 Mini still resolves to its supported row on the shared PIDs", () => {
  const result = crosscheckSupportedDevices(
    device({ brand: "Delux", name: "M800 Mini", vendorId: 0x1d57, productId: 0xfa60 }),
    "pass",
  );
  assert.equal(result.listed, true);
  assert.equal(result.matchedBy, "pid");
  assert.equal(result.status, "supported");
  assert.equal(result.pageModel, "M800 Mini");
  for (const productId of [0xfa7e, 0xfab0]) {
    const m719 = crosscheckSupportedDevices(
      device({ brand: "Redragon", name: "Redragon M719RGB-PRO", vendorId: 0x25a7, productId }),
      "pass",
    );
    assert.equal(m719.listed, true);
    assert.equal(m719.matchedBy, "pid");
    assert.equal(m719.status, "supported");
    assert.equal(m719.pageModel, "M719 Invader Pro");
  }
  const x13 = crosscheckSupportedDevices(
    device({ brand: "Redgear", name: "Redgear X13 Pro", vendorId: 0x1b80, productId: 0xb412 }),
    "pass",
  );
  assert.equal(x13.listed, true);
  assert.equal(x13.matchedBy, "pid");
  assert.equal(x13.status, "supported");
  assert.equal(x13.pageModel, "X13 Pro");
  const in9 = crosscheckSupportedDevices(
    device({ brand: "INPHIC", name: "INPHIC IN9", vendorId: 0x248a, productId: 0x5b2f }),
    "pass",
  );
  assert.equal(in9.listed, true);
  assert.equal(in9.matchedBy, "pid");
  assert.equal(in9.status, "supported");
  assert.equal(in9.pageModel, "IN9");
  // The original Sora shares the IN9's receiver id; the brand tells them apart.
  const sora = crosscheckSupportedDevices(
    device({ brand: "Ninjutso", name: "Ninjutso Sora", vendorId: 0x248a, productId: 0x5b2f }),
    "pass",
  );
  assert.equal(sora.matchedBy, "pid");
  assert.equal(sora.pageModel, "Sora");
});

test("a mouse behind a shared Logi Bolt receiver resolves by name, not to a sibling", () => {
  const lift = crosscheckSupportedDevices(
    device({ brand: "Logitech", name: "LIFT VERTICAL ERGONOMIC MOUSE", vendorId: 0x046d, productId: 0xc548 }),
    "pass",
  );
  assert.equal(lift.pageModel, "Lift Vertical");
  const anywhere = crosscheckSupportedDevices(
    device({ brand: "Logitech", name: "MX Anywhere 3S", vendorId: 0x046d, productId: 0xc548 }),
    "pass",
  );
  assert.equal(anywhere.matchedBy, "pid");
  assert.equal(anywhere.pageModel, "MX Anywhere 3S");
});

test("M2-NEX resolves by product name since its row pins no PIDs", () => {
  const result = crosscheckSupportedDevices(
    device({ brand: "Noir Gear", name: "M2-NEX", vendorId: 0xa8a4, productId: null }),
    "pass",
  );
  assert.equal(result.listed, true);
  assert.equal(result.matchedBy, "name");
  assert.equal(result.status, "supported");
  assert.equal(result.pageModel, "M2-NEX");
  assert.match(result.detail, /already listed as Supported/);
});

test("M2-NEX reporting PID 0x2255 routes to the shared K-snake X11 row", () => {
  // 0x2255 is shared by the X11 and Shadow X Pro. The Noir M2-NEX
  // row matches by product name. PID wins when the device reports it.
  const result = crosscheckSupportedDevices(
    device({ brand: "Noir Gear", name: "M2-NEX", vendorId: 0xa8a4, productId: 0x2255 }),
    "pass",
  );
  assert.equal(result.listed, true);
  assert.equal(result.matchedBy, "pid");
  assert.equal(result.status, "supported");
  assert.equal(result.pageModel, "X11");
});

test("NOIR E1 reporting PID 0x2255 follows the shared PID to K-snake X11", () => {
  const result = crosscheckSupportedDevices(
    device({ brand: "Noir Gear", name: "NOIR E1", vendorId: 0xa8a4, productId: 0x2255 }),
    "pass",
  );
  assert.equal(result.listed, true);
  assert.equal(result.matchedBy, "pid");
  assert.equal(result.status, "supported");
  assert.equal(result.pageModel, "X11");
});

test("NOIR E1 has no row since upstream removed it", () => {
  const result = crosscheckSupportedDevices(
    device({ brand: "Noir Gear", name: "NOIR E1", vendorId: 0xa8a4, productId: null }),
    "pass",
  );
  assert.equal(result.listed, false);
  assert.equal(result.matchedBy, null);
  assert.match(result.detail, /not listed on the supported-devices page/);
});

test("brand+model name match on a likely row with a passing run qualifies for Supported", () => {
  const result = crosscheckSupportedDevices(
    device({ brand: "ATK", name: "F1 Ultimate" }),
    "pass",
  );
  assert.equal(result.listed, true);
  assert.equal(result.matchedBy, "name");
  assert.equal(result.status, "likely");
  assert.equal(result.label, "Test Needed");
  assert.equal(result.pageModel, "F1 Ultimate");
  assert.match(result.detail, /listed as Test Needed/);
  assert.match(result.detail, /supports moving it to Supported/);
});

test("name match finds the exact model over a longer partial sibling", () => {
  const result = crosscheckSupportedDevices(
    device({ brand: "ATK", name: "F1 Ultimate 2.0" }),
    "pass",
  );
  assert.equal(result.pageModel, "F1 Ultimate 2.0");
  assert.equal(result.status, "likely");
});

test("a non-passing run on a non-supported row keeps the status as-is", () => {
  for (const verdict of ["fail", "incomplete"] as const) {
    const result = crosscheckSupportedDevices(device({ brand: "ATK", name: "F1 Ultimate" }), verdict);
    assert.equal(result.listed, true);
    assert.match(result.detail, /listed as Test Needed/);
    assert.match(result.detail, /keep the status as-is/);
    assert.doesNotMatch(result.detail, /moving it to Supported/);
  }
});

test("an unknown device is reported as not listed", () => {
  const result = crosscheckSupportedDevices(
    device({ brand: "Mystery", name: "Quantum 9000", productId: 0xdead }),
    "pass",
  );
  assert.equal(result.listed, false);
  assert.equal(result.matchedBy, null);
  assert.equal(result.status, null);
  assert.match(result.detail, /not listed on the supported-devices page/);
});

test("statuses other than supported and likely phrase the page row", () => {
  const quickwin = crosscheckSupportedDevices(device({ brand: "Lamzu", name: "Thorn" }), "pass");
  assert.equal(quickwin.status, "quickwin");
  assert.equal(quickwin.label, "Quick Win");
  assert.match(quickwin.detail, /supports moving it to Supported/);

  const bridge = crosscheckSupportedDevices(device({ brand: "Attack Shark", name: "X3" }), "fail");
  assert.equal(bridge.status, "bridge");
  assert.equal(bridge.label, "Needs Bridge");
  assert.match(bridge.detail, /listed as Needs Bridge/);
  assert.match(bridge.detail, /keep the status as-is/);
});

test("detail stays within a single embed field", () => {
  const result = crosscheckSupportedDevices(device({ brand: "ATK", name: "F1 Ultimate" }), "pass");
  assert.ok(result.detail.length <= 300);
});

test("the selected EvoFox model disambiguates the shared X11 receiver", () => {
  const result = crosscheckSupportedDevices(
    device({ brand: "Amkette", name: "EvoFox Shadow X Pro", vendorId: 0xa8a5, productId: 0x2255 }),
    "pass",
  );
  assert.equal(result.pageModel, "Shadow X Pro");
  assert.equal(result.status, "supported");
});
