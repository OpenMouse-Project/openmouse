import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import { AsusHidClient } from "@openmouse/protocol/drivers/asus/hid";

import {
  copyAsusProfile,
  factoryResetAsusProfiles,
  resetActiveAsusProfile,
  type AsusProfileOpsClient,
} from "../src/device/asus-profile-ops.ts";
import {
  ASUS_BUTTON_STORAGE_KEY,
  CALIBRATION_STORAGE_KEY,
  LIGHTING_EFFECT_STORAGE_KEY,
  LIGHTING_SYNC_STORAGE_KEY,
  bindingRecordKey,
  calibrationRecordKey,
  lightingEffectRecordKey,
  readBindingRecord,
  readCalibrationRecord,
  readLightingEffectRecord,
  readLightingSyncRecord,
  resetDeviceRecordsForTests,
  writeBindingRecord,
  writeCalibrationRecord,
  writeLightingEffectRecord,
  writeLightingSyncRecord,
} from "../src/device/write-only-records.ts";
import { HarpeAceMiniSimulator } from "./helpers/harpe-ace-mini-simulator.ts";
import { installMemoryStorage } from "./helpers/memory-storage.ts";

const storage = installMemoryStorage();
const DEVICE_KEY = "dev-1";
const NAME = "ROG Harpe Ace Mini";
const BUTTONS = ["left", "right", "wheel", "back", "forward", "wheelUp", "wheelDown", "dpiSwitch"] as const;

function connect(sim = new HarpeAceMiniSimulator()): { sim: HarpeAceMiniSimulator; client: AsusHidClient } {
  return { sim, client: new AsusHidClient(sim as unknown as HIDDevice) };
}

function context(client: AsusHidClient, legacyDeviceKey = DEVICE_KEY) {
  return { client, deviceKey: DEVICE_KEY, legacyDeviceKey };
}

beforeEach(() => {
  storage.clear();
  resetDeviceRecordsForTests();
});

/* ---------------------------------------------------------
 * COPY
 * --------------------------------------------------------- */

test("copies the active profile's values, buttons and lighting onto the target", async () => {
  const { sim, client } = connect();
  const source = sim.profiles[0];
  source.dpiStages = [600, 1200, 2400, 4800];
  source.activeDpiStage = 1;
  source.rateIndex = 1;
  source.angleSnapping = false;
  source.angleTuning = -7;
  source.liftOff = "High";
  source.power = { sleepCode: 4, lowBatteryWarning: 30, batteryType: 1, fullChargeEffect: false };
  source.lighting = { mode: 0x00, brightness: 25, red: 0x12, green: 0x34, blue: 0x56 };

  writeBindingRecord(bindingRecordKey(DEVICE_KEY, NAME, 1), {
    right: { type: "mouse", action: "back" },
    forward: { type: "keyboard", usage: 0x04 },
  });
  writeLightingEffectRecord(lightingEffectRecordKey(DEVICE_KEY, "Scroll wheel", 1), {
    mode: "Static",
    color: "#123456",
    color2: null,
    speed: null,
    brightness: 25,
  });

  const result = await copyAsusProfile(context(client), 3);

  assert.deepEqual(result, { ok: true, from: 1, to: 3, syncEnabled: false });

  const target = sim.profiles[2];
  assert.deepEqual(target.dpiStages, [600, 1200, 2400, 4800]);
  assert.equal(target.activeDpiStage, 1);
  assert.equal(target.rateIndex, 1);
  assert.equal(target.angleSnapping, false);
  assert.equal(target.angleTuning, -7);
  assert.equal(target.liftOff, "High");
  assert.deepEqual(target.power, source.power);
  assert.deepEqual(target.lighting, source.lighting);
  assert.equal(sim.activeProfile, 0, "the mouse goes back to the source profile");

  // Button records follow the copy, and the writes reached the device.
  const targetBindings = readBindingRecord([bindingRecordKey(DEVICE_KEY, NAME, 3)], [...BUTTONS]);
  assert.deepEqual(targetBindings, {
    right: { type: "mouse", action: "back" },
    forward: { type: "keyboard", usage: 0x04 },
  });
  assert.equal(target.buttons.get(0x01f1), 0x01e4);
  assert.equal(target.buttons.get(0x01e5), 0x0004);

  const targetEffect = readLightingEffectRecord(lightingEffectRecordKey(DEVICE_KEY, "Scroll wheel", 3));
  assert.deepEqual(targetEffect, {
    mode: "Static",
    color: "#123456",
    color2: null,
    speed: null,
    brightness: 25,
  });

  // One switch to the target, one back; nothing is re-sent twice.
  assert.equal(sim.requests(0x50, 0x02).length, 2);
  assert.equal(sim.requests(0x50, 0x03).length, 15, "one save per write, no duplicates");
  const settingWrites = sim.requests(0x51, 0x31);
  const fieldWrites = (index: number): number => settingWrites.filter((bytes) => bytes[2] === index).length;
  assert.equal([0, 1, 2, 3].reduce((sum, stage) => sum + fieldWrites(stage), 0), 4, "one DPI write per stage");
  assert.equal(fieldWrites(0x09), 1, "one active-stage write");
  assert.equal(fieldWrites(4), 1, "one polling write");
  assert.equal(fieldWrites(6), 1, "one angle-snapping write");
  assert.equal(fieldWrites(0x0b), 1, "one angle-tuning write");
  const liftWrites = sim.requests(0x51, 0x35, 0xff, 0x00, 0xff);
  assert.equal(liftWrites.length, 1, "one lift-off write");
  assert.equal(liftWrites[0][5], 1, "lift-off is written as High");
  assert.equal(sim.requests(0x51, 0x37).length, 1, "one power block write");
  assert.equal(sim.requests(0x51, 0x28).length, 1, "one lighting write for the single zone");
  assert.equal(sim.requests(0x51, 0x42).length, 1, "the onboard effect is handed back from Aura Sync first");
  assert.equal(sim.requests(0x51, 0x21).length, 2, "only the two remapped buttons are written");
});

test("copy refuses the active profile or a target outside the profile count", async () => {
  const { sim, client } = connect();
  assert.deepEqual(await copyAsusProfile(context(client), 1), { ok: false, reason: "invalid-target" });
  assert.deepEqual(await copyAsusProfile(context(client), 6), { ok: false, reason: "invalid-target" });
  assert.equal(sim.requests(0x50, 0x02).length, 0, "nothing was switched");
});

test("copy leaves lighting and its records alone while Aura Sync owns the LEDs", async () => {
  const { sim, client } = connect();
  writeLightingSyncRecord(DEVICE_KEY, true);
  writeLightingEffectRecord(lightingEffectRecordKey(DEVICE_KEY, "Scroll wheel", 1), {
    mode: "Static",
    color: "#123456",
    color2: null,
    speed: null,
    brightness: 25,
  });

  const result = await copyAsusProfile(context(client), 2);

  assert.deepEqual(result, { ok: true, from: 1, to: 2, syncEnabled: true });
  assert.equal(sim.requests(0x51, 0x28).length, 0, "no lighting write");
  assert.equal(readLightingEffectRecord(lightingEffectRecordKey(DEVICE_KEY, "Scroll wheel", 2)), null);
  // Only the lighting is skipped: the rest of the copy still reaches the mouse.
  assert.ok(sim.requests(0x51, 0x31).length > 0, "DPI/settings are still written");
  assert.equal(sim.requests(0x50, 0x02).length, 2, "the profile switch still happens");
});

test("copy clears a target button record when the source has none", async () => {
  const { sim, client } = connect();
  writeBindingRecord(bindingRecordKey(DEVICE_KEY, NAME, 2), { right: { type: "disabled" } });

  const result = await copyAsusProfile(context(client), 2);

  assert.equal(result.ok, true);
  assert.equal(readBindingRecord([bindingRecordKey(DEVICE_KEY, NAME, 2)], [...BUTTONS]).right, undefined);
  // The device must not keep a binding the UI no longer shows.
  assert.equal(sim.requests(0x51, 0x21).length, 1, "the stale target binding is reset");
  assert.equal(sim.profiles[1].buttons.get(0x01f1), 0x01f1, "right click is back to its default");
});

test("copy returns to the source profile when a write fails midway", async () => {
  const { sim, client } = connect();
  const original = client.setLighting.bind(client);
  client.setLighting = async () => {
    throw new Error("lighting failed");
  };

  try {
    await assert.rejects(copyAsusProfile(context(client), 3), /lighting failed/);
  } finally {
    client.setLighting = original;
  }

  assert.equal(sim.activeProfile, 0, "the mouse is switched back to the source");
});

/* ---------------------------------------------------------
 * RESET THE ACTIVE PROFILE
 * --------------------------------------------------------- */

test("reset returns the active profile to the Harpe Ace Mini factory values", async () => {
  const { sim, client } = connect();
  sim.activeProfile = 2;
  const profile = sim.profiles[2];
  profile.dpiStages = [600, 1200, 2400, 4800];
  profile.activeDpiStage = 0;
  profile.rateIndex = 1;
  profile.angleSnapping = true;
  profile.angleTuning = -7;
  profile.liftOff = "High";
  profile.power = { sleepCode: 0, lowBatteryWarning: 10, batteryType: 1, fullChargeEffect: false };
  profile.lighting = { mode: 0x04, brightness: 100, red: 0xff, green: 0xff, blue: 0xff };

  const result = await resetActiveAsusProfile(context(client));

  assert.deepEqual(result, { ok: true, profile: 3, syncEnabled: false });

  assert.deepEqual(profile.dpiStages, [400, 800, 1600, 3200]);
  assert.equal(profile.activeDpiStage, 2);
  assert.equal(profile.rateIndex, 3);
  assert.equal(profile.angleSnapping, false);
  assert.equal(profile.angleTuning, 0);
  assert.equal(profile.liftOff, "Low");
  assert.deepEqual(profile.power, { sleepCode: 2, lowBatteryWarning: 20, batteryType: 1, fullChargeEffect: true });
  // Profile 3's out-of-box effect is static blue at 50%.
  assert.deepEqual(profile.lighting, { mode: 0x00, brightness: 50, red: 0x00, green: 0x00, blue: 0xff });

  // The power block is written with Gear Link's whole-config layout.
  const powerWrite = sim.requests(0x51, 0x37).at(-1)!;
  assert.deepEqual(powerWrite.slice(0, 9), [0x51, 0x37, 0x00, 0x00, 0x02, 0x00, 20, 1, 1]);
  assert.equal(sim.requests(0x51, 0x42).length, 1, "Aura Sync is turned off before the onboard effect");

  // Every button goes back to its own factory action.
  assert.equal(sim.requests(0x51, 0x21).length, BUTTONS.length);

  const bindings = readBindingRecord([bindingRecordKey(DEVICE_KEY, NAME, 3)], [...BUTTONS]);
  for (const button of BUTTONS) assert.deepEqual(bindings[button], { type: "default" });

  assert.deepEqual(readLightingEffectRecord(lightingEffectRecordKey(DEVICE_KEY, "Scroll wheel", 3)), {
    mode: "Static",
    color: "#0000ff",
    color2: null,
    speed: null,
    brightness: 50,
  });
});

test("reset only rewrites the values that differ from the factory defaults", async () => {
  const { sim, client } = connect();
  sim.profiles[0].dpiStages[0] = 600;

  await resetActiveAsusProfile(context(client));

  const settingWrites = sim.requests(0x51, 0x31);
  const fieldWrites = (index: number): number => settingWrites.filter((bytes) => bytes[2] === index).length;
  assert.equal(fieldWrites(0), 1, "only the edited stage is written");
  assert.equal(fieldWrites(1) + fieldWrites(2) + fieldWrites(3), 0);
  assert.equal(fieldWrites(0x09), 0, "the active stage is already the default");
  assert.equal(fieldWrites(4), 0, "polling is already 1000 Hz");
  assert.equal(fieldWrites(0x0b), 0, "angle tuning is already 0");
  assert.equal(sim.requests(0x51, 0x35, 0xff, 0x00, 0xff).length, 0, "lift-off is already Low");
  assert.equal(sim.requests(0x51, 0x37).length, 1, "Gear Link always rewrites the power block");
});

test("reset refuses when the mouse reports no active profile", async () => {
  const statusless = {
    readStatus: async () => ({ name: NAME, activeProfile: null }),
  } as unknown as AsusProfileOpsClient;

  assert.deepEqual(await resetActiveAsusProfile({ client: statusless, deviceKey: DEVICE_KEY, legacyDeviceKey: DEVICE_KEY }), {
    ok: false,
    reason: "invalid-target",
  });
});

test("reset leaves lighting and its records alone while Aura Sync owns the LEDs", async () => {
  const { sim, client } = connect();
  sim.activeProfile = 1;
  writeLightingSyncRecord(DEVICE_KEY, true);

  const result = await resetActiveAsusProfile(context(client));

  assert.equal(result.ok, true);
  assert.equal(result.ok && result.syncEnabled, true);
  assert.equal(sim.requests(0x51, 0x28).length, 0);
  assert.equal(readLightingEffectRecord(lightingEffectRecordKey(DEVICE_KEY, "Scroll wheel", 2)), null);
  // Only lighting is skipped; the other resets still reach the device.
  assert.equal(sim.requests(0x51, 0x37).length, 1, "the power block is still reset");
  assert.equal(sim.requests(0x51, 0x21).length, BUTTONS.length, "buttons are still reset");
});

test("factory reset drops the session's Aura Sync state", async () => {
  const { client } = connect();
  await client.setLightingSync(true);

  await factoryResetAsusProfiles({ client, deviceKeys: [DEVICE_KEY] });

  const status = await client.readStatus();
  assert.equal(status.lighting?.sync, false, "the mouse is back on its onboard effects");
});

/* ---------------------------------------------------------
 * FACTORY RESET
 * --------------------------------------------------------- */

test("factory reset restores the mouse and drops this browser's records", async () => {
  const { sim, client } = connect();
  sim.profiles[1].dpiStages = [600, 1200, 2400, 4800];
  writeBindingRecord(bindingRecordKey(DEVICE_KEY, NAME, 1), { right: { type: "disabled" } });
  writeBindingRecord(bindingRecordKey("legacy", NAME, 2), { forward: { type: "disabled" } });
  writeCalibrationRecord(calibrationRecordKey(DEVICE_KEY, NAME), { result: "ok", at: "2026-01-01T00:00:00.000Z" });
  writeLightingSyncRecord(DEVICE_KEY, true);
  writeLightingEffectRecord(lightingEffectRecordKey(DEVICE_KEY, "Scroll wheel", 1), {
    mode: "Static",
    color: "#123456",
    color2: null,
    speed: null,
    brightness: 25,
  });

  const result = await factoryResetAsusProfiles({ client, deviceKeys: [DEVICE_KEY, "legacy"] });

  assert.deepEqual(result, { deviceKeys: [DEVICE_KEY, "legacy"] });
  assert.deepEqual(sim.profiles[1].dpiStages, [400, 800, 1600, 3200], "the device is back to factory");
  assert.equal(sim.activeProfile, 0);

  assert.equal(sim.requests(0x50, 0x04).length, 1);
  assert.equal(sim.requests(0x51, 0x36).length, 1);
  assert.equal(sim.requests(0x50, 0x03).length, 2, "Gear Link saves twice after the reset sweep");

  for (const key of [DEVICE_KEY, "legacy"]) {
    for (const profile of [1, 2]) {
      assert.equal(readBindingRecord([bindingRecordKey(key, NAME, profile)], [...BUTTONS]).right, undefined);
    }
    assert.equal(readCalibrationRecord(calibrationRecordKey(key, NAME)), null);
    assert.equal(readLightingSyncRecord(key), null);
  }
  assert.equal(readLightingEffectRecord(lightingEffectRecordKey(DEVICE_KEY, "Scroll wheel", 1)), null);
  assert.deepEqual(
    JSON.parse(storage.getItem(ASUS_BUTTON_STORAGE_KEY) ?? "{}"),
    {},
    "the whole button record store is empty",
  );
  assert.deepEqual(JSON.parse(storage.getItem(LIGHTING_EFFECT_STORAGE_KEY) ?? "{}"), {});
  assert.deepEqual(JSON.parse(storage.getItem(CALIBRATION_STORAGE_KEY) ?? "{}"), {});
  assert.deepEqual(JSON.parse(storage.getItem(LIGHTING_SYNC_STORAGE_KEY) ?? "{}"), {});
});

/* ---------------------------------------------------------
 * FRAME RECORDER
 * --------------------------------------------------------- */

test("the simulator records every request and reply in order", async () => {
  const { sim, client } = connect();
  await copyAsusProfile(context(client), 2);

  const out = sim.frames.filter((frame) => frame.direction === "out");
  const input = sim.frames.filter((frame) => frame.direction === "in");
  assert.ok(out.length > 0 && input.length > 0);
  assert.equal(out[0].bytes[0], 0x12, "the copy starts with a status read");
  assert.equal(out.length, input.length, "every request was answered");
  assert.deepEqual(
    sim.frames.map((frame) => frame.seq),
    sim.frames.map((_, index) => index + 1),
  );
  assert.ok(out.every((frame) => frame.bytes.length === 64));
});
