import assert from "node:assert/strict";
import test from "node:test";

import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import { changedFields, draftProfileSnapshot, editableProfileFields, matchingProfileFields, mergeSnapshots, pickSnapshot, sanitizeSnapshot, snapshotDiff, snapshotKey } from "./game-profile-snapshot.ts";

function status(overrides: Partial<MouseStatus> = {}): MouseStatus {
  return {
    brand: "Logitech",
    name: "PRO X SUPERLIGHT 2c",
    batteryPercent: 41,
    batteryState: "Discharging",
    dpi: 800,
    pollingRateHz: 1000,
    liftOffDistance: "High",
    gamingSurfaceMode: "Off",
    lightforceSwitchMode: "Optical",
    firmware: [],
    ...overrides,
  };
}

test("the diff keeps only game-profile fields that changed", () => {
  const before = status();
  const after = status({ dpi: 1600, lightforceSwitchMode: "Hybrid", batteryPercent: 40 });
  assert.deepEqual(snapshotDiff(before, after), { dpi: 1600, lightforceSwitchMode: "Hybrid" });
});

test("tracking trajectory is part of a game profile", () => {
  const before = status({ trackingTrajectory: "Smooth" });
  const after = status({ trackingTrajectory: "Stable" });
  assert.deepEqual(snapshotDiff(before, after), { trackingTrajectory: "Stable" });
  assert.deepEqual(pickSnapshot(before, { trackingTrajectory: "Stable" }), { trackingTrajectory: "Smooth" });
  assert.deepEqual(sanitizeSnapshot({ trackingTrajectory: "Stable" }), { trackingTrajectory: "Stable" });
  assert.deepEqual(editableProfileFields(before, after), ["trackingTrajectory"]);
  assert.deepEqual(draftProfileSnapshot(before, after, ["trackingTrajectory"]), { trackingTrajectory: "Stable" });
});

test("nested values are compared by content", () => {
  const before = status({ dpiStages: [400, 800] });
  assert.deepEqual(snapshotDiff(before, status({ dpiStages: [400, 800] })), {});
  assert.deepEqual(snapshotDiff(before, status({ dpiStages: [400, 1600] })), { dpiStages: [400, 1600] });
});

test("picking the prior values covers exactly the fields the profile sets", () => {
  const live = status({ dpi: 800, gamingSurfaceMode: "Auto" });
  assert.deepEqual(pickSnapshot(live, { dpi: 1600, gamingSurfaceMode: "On" }), { dpi: 800, gamingSurfaceMode: "Auto" });
});

test("changedFields reports fields outside the game-profile list too", () => {
  assert.deepEqual(changedFields(status(), status({ friendlyName: "Mine" })), ["friendlyName"]);
});

test("stored snapshots lose fields this build cannot apply", () => {
  assert.deepEqual(sanitizeSnapshot({ dpi: 1600, friendlyName: "x", unknown: 1 }), { dpi: 1600 });
  assert.deepEqual(sanitizeSnapshot(null), {});
  assert.deepEqual(sanitizeSnapshot([1]), {});
});

test("HITS tuning is part of a game profile", () => {
  const tuning = (actuation: number): MouseStatus["analogButtonTuning"] => ({
    maxActuation: 10,
    maxRapidTrigger: 10,
    maxHaptics: 10,
    buttons: [
      { actuation, rapidTrigger: 2, haptics: 3, rapidTriggerEnabled: true },
      { actuation: 4, rapidTrigger: 2, haptics: 3, rapidTriggerEnabled: false },
    ],
  });
  const before = status({ analogButtonTuning: tuning(4) });
  const after = status({ analogButtonTuning: tuning(7) });
  assert.deepEqual(editableProfileFields(before, after), ["analogButtonTuning"]);
  assert.deepEqual(snapshotDiff(before, after), { analogButtonTuning: tuning(7) });
  assert.deepEqual(sanitizeSnapshot({ analogButtonTuning: tuning(7) }), { analogButtonTuning: tuning(7) });
});

test("side button assignments are part of a game profile", () => {
  const before = status({ hostButtons: {} });
  const after = status({ hostButtons: { 16: { key: 0x68, modifiers: 0 }, 8: { key: 0x04, modifiers: 3 } } });
  assert.deepEqual(editableProfileFields(before, after), ["hostButtons"]);
  assert.deepEqual(snapshotDiff(before, after), { hostButtons: after.hostButtons });
  assert.deepEqual(pickSnapshot(before, { hostButtons: after.hostButtons }), { hostButtons: {} }, "the prior is no assignments");
  assert.deepEqual(sanitizeSnapshot({ hostButtons: after.hostButtons }), { hostButtons: after.hostButtons });
});

test("Host bunny hop is part of a game profile", () => {
  const before = status({ hostBunnyHopMs: 0 });
  const after = status({ hostBunnyHopMs: 100 });
  assert.deepEqual(editableProfileFields(before, after), ["hostBunnyHopMs"]);
  assert.deepEqual(snapshotDiff(before, after), { hostBunnyHopMs: 100 });
  assert.deepEqual(pickSnapshot(before, { hostBunnyHopMs: 100 }), { hostBunnyHopMs: 0 });
  assert.deepEqual(sanitizeSnapshot({ hostBunnyHopMs: 100 }), { hostBunnyHopMs: 100 });
});

test("the comparison key ignores field order", () => {
  assert.equal(snapshotKey({ dpi: 800, pollingRateHz: 1000 }), snapshotKey({ pollingRateHz: 1000, dpi: 800 }));
  assert.notEqual(snapshotKey({ dpi: 800 }), snapshotKey({ dpi: 1600 }));
});

test("LunaFury edits save and restore only the individual controls changed", () => {
  const before = status({ brand: "LunaFury", lunafury: {
    lightningMode: 0, leftDebounceMs: 0, rightDebounceMs: 3, middleDebounceMs: 8,
    wheelGuard: { enabled: false, windowMs: 0 },
  } });
  const after = structuredClone(before);
  after.lunafury!.middleDebounceMs = 1;
  after.lunafury!.wheelGuard = { enabled: true, windowMs: 100 };
  const saved = snapshotDiff(before, after);
  assert.deepEqual(saved, { lunafury: { middleDebounceMs: 1, wheelGuard: { enabled: true, windowMs: 100 } } });
  assert.deepEqual(pickSnapshot(before, saved), { lunafury: { middleDebounceMs: 8, wheelGuard: { enabled: false, windowMs: 0 } } });
  after.lunafury!.wheelGuard!.windowMs = 200;
  assert.equal(saved.lunafury!.wheelGuard!.windowMs, 100, "snapshots must not alias the device or preview");
});

test("LunaFury drafts retain explicitly touched baseline values without capturing peers", () => {
  const before = status({ lunafury: { lightningMode: 0, leftDebounceMs: 0, middleDebounceMs: 8 } });
  const preview = structuredClone(before);
  preview.lunafury!.leftDebounceMs = 1;
  assert.deepEqual(editableProfileFields(before, preview), ["lunafury.leftDebounceMs"]);
  assert.deepEqual(matchingProfileFields(before, { lunafury: { lightningMode: 0, middleDebounceMs: 10 } }), ["lunafury.lightningMode"]);
  assert.deepEqual(draftProfileSnapshot(before, preview, ["lunafury.lightningMode", "lunafury.unknown"]), {
    lunafury: { leftDebounceMs: 1, lightningMode: 0 },
  });
  preview.lunafury!.leftDebounceMs = 0;
  assert.deepEqual(draftProfileSnapshot(before, preview, ["lunafury.leftDebounceMs"]), { lunafury: { leftDebounceMs: 0 } });
  assert.equal(editableProfileFields(before, { ...preview, friendlyName: "not restorable" }), null);
});

test("a bunny hop time that was never set is given back as off after the game", () => {
  const status = { name: "PRO X2 SUPERSTRIKE", hostBunnyHopMs: undefined } as unknown as Parameters<typeof pickSnapshot>[0];
  assert.deepEqual(pickSnapshot(status, { hostBunnyHopMs: 200 }), { hostBunnyHopMs: 0 });
  assert.deepEqual(pickSnapshot({ ...status, hostBunnyHopMs: 150 }, { hostBunnyHopMs: 200 }), { hostBunnyHopMs: 150 });
  assert.deepEqual(pickSnapshot(status, { angleSnapping: true }), {});
});

test("unsupported LunaFury fields are not captured for restoration", () => {
  const live = status({ lunafury: { middleDebounceMs: 5 } });
  assert.deepEqual(pickSnapshot(live, { lunafury: { lightningMode: 1, middleDebounceMs: 20 } }), {
    lunafury: { middleDebounceMs: 5 },
  });
  assert.deepEqual(pickSnapshot(status(), { lunafury: { lightningMode: 1 } }), {});
});

test("imported LunaFury snapshots are validated and canonically compared", () => {
  assert.deepEqual(sanitizeSnapshot({ dpi: 1600, lunafury: {
    lightningMode: 4, leftDebounceMs: 0, rightDebounceMs: -1, middleDebounceMs: 0,
    wheelGuard: { enabled: true, windowMs: 21 }, unknown: 1,
  } }), { dpi: 1600, lunafury: { leftDebounceMs: 0 } });
  assert.deepEqual(sanitizeSnapshot({ lunafury: {} }), {});
  assert.equal(snapshotKey({ lunafury: { leftDebounceMs: 0, lightningMode: 1 } }),
    snapshotKey({ lunafury: { lightningMode: 1, leftDebounceMs: 0 } }));
  assert.notEqual(snapshotKey({ lunafury: { lightningMode: 0 } }), snapshotKey({ lunafury: { lightningMode: 1 } }));
});

test("switching Games profiles restores previous controls and retains every original value", () => {
  const original = status({ lunafury: { lightningMode: 0, leftDebounceMs: 3, middleDebounceMs: 8 } });
  const first = { lunafury: { lightningMode: 1 as const, leftDebounceMs: 0 } };
  const firstPrior = pickSnapshot(original, first);
  const afterFirst = status({ lunafury: { ...original.lunafury, ...first.lunafury } });
  const second = { lunafury: { middleDebounceMs: 20, leftDebounceMs: 10 } };
  const allPrior = mergeSnapshots(pickSnapshot(afterFirst, second), firstPrior);
  assert.deepEqual(allPrior, { lunafury: { lightningMode: 0, leftDebounceMs: 3, middleDebounceMs: 8 } });
  assert.deepEqual(mergeSnapshots(firstPrior, second), {
    lunafury: { lightningMode: 0, leftDebounceMs: 10, middleDebounceMs: 20 },
  }, "settings omitted by the next game go back to their originals");
  assert.deepEqual(firstPrior, { lunafury: { lightningMode: 0, leftDebounceMs: 3 } });
  assert.deepEqual(mergeSnapshots({ dpi: 800 }, { pollingRateHz: 2000, dpi: 1600 }), { dpi: 1600, pollingRateHz: 2000 });
});

test("a profile keeps a report rate for each connection and restores only the one in use", () => {
  const wired = status({ connectionType: "Wired", pollingRateHz: 1000, pollingRateWiredHz: 1000 });
  const edited = { ...wired, pollingRateWirelessHz: 8000, pollingRateWiredHz: 2000 };
  const profile = snapshotDiff(wired, edited);
  assert.deepEqual(profile, { pollingRateWirelessHz: 8000, pollingRateWiredHz: 2000 });
  assert.deepEqual(pickSnapshot(wired, profile), { pollingRateWiredHz: 1000 }, "only the connection in use has a value to put back");
});

test("X3 game profiles store and restore deep sleep in minutes independently of normal sleep", () => {
  const before = status({ brand: "Attack Shark", name: "Attack Shark X3", deepSleepMinutes: 30, sleepTimeout: 300 });
  const after = { ...before, deepSleepMinutes: 15 };
  assert.deepEqual(editableProfileFields(before, after), ["deepSleepMinutes"]);
  const draft = draftProfileSnapshot(before, after, ["deepSleepMinutes"]);
  assert.deepEqual(draft, { deepSleepMinutes: 15 });
  assert.deepEqual(pickSnapshot(before, draft), { deepSleepMinutes: 30 });
  assert.deepEqual(sanitizeSnapshot(draft), draft);
  for (const value of [0, 61, 1.5, "30"]) assert.deepEqual(sanitizeSnapshot({ deepSleepMinutes: value }), {});
});
