import assert from "node:assert/strict";
import test from "node:test";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import { checkWrite, liveTarget, readUnavailable, targetChanged, workspaceDevice } from "./workspace-feedback.ts";
import type { PendingChange } from "./pending-changes.ts";
import { valueSummary } from "../features/devices/workspace/value-summary.ts";

const change = (key: string) => ({ key, preview() {} }) as PendingChange;

test("the exact X3 driver gets the workspace, and only a new settings read can confirm a write", () => {
  const x3 = { name: "Attack Shark X3", brand: "Attack Shark", ui: { family: "attackshark", valuesVerified: true },
    dpiStages: [800, 1600], activeDpiStage: 0, dpiStageColors: ["#00FF00"], pollingRateHz: 500,
    debounceMs: 6, deepSleepMinutes: 10, buttonMappings: { Back: "Macro", Middle: "Mute" } } as MouseStatus;
  assert.equal(readUnavailable(x3, { results: [], uncertain: ["polling-rate"] }, "polling-rate"), true);
  assert.equal(workspaceDevice(x3), "attack-shark-x3");
  assert.equal(workspaceDevice({ ...x3, name: "Attack Shark X3 Pro" }), null);
  assert.equal(workspaceDevice({ ...x3, name: "Attack Shark X6" }), null);
  assert.equal(workspaceDevice({ ...x3, ui: { family: "attackshark", settingsReady: false } }), "attack-shark-x3");
  assert.equal(targetChanged([{ ...change("debounce"), liveTarget: liveTarget(x3) }], { ...x3, name: "Attack Shark R1" }), true);
  for (const key of ["polling-rate", "dpi-stage-count", "dpi-stage-0", "dpi-stage-color-0", "dpi-active-stage", "debounce", "deep-sleep", "button-Middle"]) {
    assert.equal(checkWrite(change(key), x3, x3), "sent", key);
    assert.equal(checkWrite(change(key), x3, x3, true), "confirmed", key);
    assert.equal(checkWrite(change(key), x3, { ...x3, ui: { ...x3.ui, valuesVerified: false } }, true), "sent", key);
    assert.ok(valueSummary("en", key, { status: x3 }), key);
  }
  assert.equal(checkWrite(change("button-Back"), x3, x3, true), "sent");
  assert.equal(checkWrite(change("dpi-stage-1"), x3, { ...x3, dpiStages: [800, 1200] }, true), "different");
  assert.equal(checkWrite(change("dpi-stage-1"), x3, { ...x3, dpiStages: [800] }, true), "sent");
});

test("X3 receipts identify generic DPI values and each lift-off level", () => {
  for (const liftOffDistance of ["Low", "Medium", "High"] as const) {
    const status = { dpi: 1200, liftOffDistance } as MouseStatus;
    assert.equal(valueSummary("en", "dpi", { status }), "1200 DPI");
    assert.equal(valueSummary("en", "lift-off-distance", { status }), liftOffDistance);
  }
});
