/**
 * Compares the three cross-profile actions with Gear Link's own traffic.
 *
 * The fixture was extracted from a USBPcap capture of Gear Link on the ROG Omni
 * receiver (report id 3), so any accidental change to what OpenMouse writes
 * shows up as a frame-sequence diff. Reads are ignored: Gear Link re-reads the
 * profile before each field, while the client keeps its status snapshot.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { beforeEach } from "node:test";

import { AsusHidClient } from "@openmouse/protocol/drivers/asus/hid";

import { copyAsusProfile, factoryResetAsusProfiles, resetActiveAsusProfile } from "../src/device/asus-profile-ops.ts";
import { resetDeviceRecordsForTests } from "../src/device/write-only-records.ts";
import { HarpeAceMiniSimulator } from "./helpers/harpe-ace-mini-simulator.ts";
import { installMemoryStorage } from "./helpers/memory-storage.ts";

const storage = installMemoryStorage();
const DEVICE_KEY = "dev-1";
const official = JSON.parse(
  readFileSync(new URL("./fixtures/harpe-official-ops.json", import.meta.url), "utf8"),
) as { copy: string[]; resetActive: string[]; factoryReset: string[] };

function connect(): { sim: HarpeAceMiniSimulator; client: AsusHidClient } {
  const sim = new HarpeAceMiniSimulator();
  return { sim, client: new AsusHidClient(sim as unknown as HIDDevice) };
}

function hex(bytes: ArrayLike<number>): string {
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join(" ");
}

/** Every `50`/`51` write the client sent, as 16-byte frame text. */
function writes(sim: HarpeAceMiniSimulator): string[] {
  return sim.frames
    .filter((frame) => frame.direction === "out")
    .map((frame) => Array.from(frame.bytes).slice(0, 16))
    .filter((bytes) => bytes[0] === 0x50 || bytes[0] === 0x51)
    .map((bytes) => hex(bytes));
}

/** Drops saves; copy also drops button writes because Gear Link copies none. */
function comparable(frames: string[], keepButtons = false): string[] {
  return frames.filter(
    (frame) => !frame.startsWith("50 03") && (keepButtons || !frame.startsWith("51 21")),
  );
}

beforeEach(() => {
  storage.clear();
  resetDeviceRecordsForTests();
});

test("profile copy writes the same frames as Gear Link", async () => {
  const { sim, client } = connect();
  // Match the captured mouse: defaults with angle snapping off and Gear Link's
  // per-stage DPI colours.
  const source = sim.profiles[0];
  source.angleSnapping = false;
  source.dpiColors = [[0xff, 0x00, 0x00], [0xff, 0x00, 0xff], [0x00, 0x00, 0xff], [0x00, 0xff, 0x00]];
  source.lighting = { mode: 0x02, brightness: 50, red: 0x00, green: 0x00, blue: 0x00 };

  const result = await copyAsusProfile({ client, deviceKey: DEVICE_KEY, legacyDeviceKey: DEVICE_KEY }, 3);

  assert.equal(result.ok, true);
  assert.deepEqual(comparable(writes(sim)), comparable(official.copy));
});

test("resetting the active profile writes the same frames as Gear Link", async () => {
  const { sim, client } = connect();
  const active = sim.profiles[0];
  active.dpiStages = [400, 800, 1600, 3200];
  active.activeDpiStage = 2;
  active.rateIndex = 3;
  active.angleSnapping = false;
  active.angleTuning = 0;
  active.liftOff = "Low";
  active.lighting = { mode: 0x02, brightness: 50, red: 0x00, green: 0x00, blue: 0x00 };

  await resetActiveAsusProfile({ client, deviceKey: DEVICE_KEY, legacyDeviceKey: DEVICE_KEY });

  // Gear Link resets seven buttons; OpenMouse appends the bottom DPI switch so
  // the global reset also clears the extension mapping. Compare the official
  // seven on their own and assert the fork-only extra frame separately.
  const actual = writes(sim);
  const dpiReset = "51 21 00 00 e6 01 e6 01";
  assert.equal(actual.filter((frame) => frame.startsWith(dpiReset)).length, 1);
  assert.deepEqual(
    comparable(actual.filter((frame) => !frame.startsWith(dpiReset)), true),
    comparable(official.resetActive, true),
  );
});

test("reset all profiles writes the same frames as Gear Link, including both saves", async () => {
  const { sim, client } = connect();

  await factoryResetAsusProfiles({ client, deviceKeys: [DEVICE_KEY] });

  assert.deepEqual(writes(sim), official.factoryReset);
});
