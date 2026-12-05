import assert from "node:assert/strict";
import test from "node:test";

import { diffStatus } from "./status-notifications.ts";

const device = {};

test("the first sample only sets the baseline", () => {
  const result = diffStatus(null, device, { dpi: 1600, batteryPercent: 90 });
  assert.deepEqual(result.events, []);
  assert.deepEqual(result.state, { device, dpi: 1600, batteryPercent: 90 });
});

test("a different device restarts the baseline", () => {
  const previous = { device, dpi: 1600, batteryPercent: 90 };
  const result = diffStatus(previous, {}, { dpi: 800, batteryPercent: 80 });
  assert.deepEqual(result.events, []);
  assert.notEqual(result.state.device, device);
});

test("a DPI change reports both values", () => {
  const previous = { device, dpi: 1600, batteryPercent: null };
  const result = diffStatus(previous, device, { dpi: 800, batteryPercent: null });
  assert.deepEqual(result.events, [{ kind: "dpi", from: 1600, to: 800 }]);
});

test("an unchanged or unreadable DPI reports nothing", () => {
  const previous = { device, dpi: 1600, batteryPercent: null };
  assert.deepEqual(diffStatus(previous, device, { dpi: 1600, batteryPercent: null }).events, []);
  assert.deepEqual(diffStatus({ ...previous, dpi: 0 }, device, { dpi: 0, batteryPercent: null }).events, []);
});

test("battery crosses the low and critical thresholds once per crossing", () => {
  const baseline = { device, dpi: 1600, batteryPercent: 25 };
  const low = diffStatus(baseline, device, { dpi: 1600, batteryPercent: 18 });
  assert.deepEqual(low.events, [{ kind: "battery-low", percent: 18 }]);
  const steady = diffStatus(low.state, device, { dpi: 1600, batteryPercent: 18 });
  assert.deepEqual(steady.events, []);
  const critical = diffStatus(steady.state, device, { dpi: 1600, batteryPercent: 8 });
  assert.deepEqual(critical.events, [{ kind: "battery-critical", percent: 8 }]);
});

test("a jump past both thresholds only reports the critical level", () => {
  const result = diffStatus(
    { device, dpi: 1600, batteryPercent: 25 },
    device,
    { dpi: 1600, batteryPercent: 8 },
  );
  assert.deepEqual(result.events, [{ kind: "battery-critical", percent: 8 }]);
});

test("charging back up re-arms the thresholds", () => {
  const charged = diffStatus(
    { device, dpi: 1600, batteryPercent: 8 },
    device,
    { dpi: 1600, batteryPercent: 30 },
  );
  assert.deepEqual(charged.events, []);
  const drained = diffStatus(charged.state, device, { dpi: 1600, batteryPercent: 18 });
  assert.deepEqual(drained.events, [{ kind: "battery-low", percent: 18 }]);
});

test("unknown battery percentages report nothing", () => {
  assert.deepEqual(
    diffStatus({ device, dpi: 1600, batteryPercent: null }, device, { dpi: 1600, batteryPercent: 10 }).events,
    [],
  );
});
