import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import {
  ASUS_BUTTON_STORAGE_KEY,
  CALIBRATION_STORAGE_KEY,
  bindingRecordKey,
  calibrationRecordKey,
  deleteCalibrationRecord,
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
} from "./write-only-records.ts";

const stored = new Map<string, string>();
let blocked = false;

Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (blocked) throw new Error("storage blocked");
      stored.set(key, value);
    },
  },
});

beforeEach(() => {
  stored.clear();
  blocked = false;
  resetDeviceRecordsForTests();
});

const BUTTONS = ["right", "wheel", "back", "forward", "wheelUp", "wheelDown", "dpiSwitch"] as const;
const MOUSE = "ROG Harpe Ace Mini";
const AT = "2026-11-30T10:00:00.000Z";

test("a calibration record survives a reload and only belongs to its device", () => {
  const first = calibrationRecordKey("bridge:hid-0b051b63-aaaaaaaa", MOUSE);
  const second = calibrationRecordKey("bridge:hid-0b051b63-bbbbbbbb", MOUSE);

  writeCalibrationRecord(first, { result: "01 02 03", at: AT });
  resetDeviceRecordsForTests();

  assert.deepEqual(readCalibrationRecord(first), { result: "01 02 03", at: AT });
  assert.equal(readCalibrationRecord(second), null);
});

test("deleting a calibration record clears storage and the session cache", () => {
  const key = calibrationRecordKey("bridge:hid-0b051b63-aaaaaaaa", MOUSE);
  writeCalibrationRecord(key, { result: "01 02 03", at: AT });
  assert.deepEqual(readCalibrationRecord(key), { result: "01 02 03", at: AT });

  deleteCalibrationRecord(key);
  assert.equal(readCalibrationRecord(key), null);
  resetDeviceRecordsForTests();
  assert.equal(readCalibrationRecord(key), null);
});

test("button bindings round trip and stay apart for two identical mice", () => {
  const first = bindingRecordKey("bridge:hid-0b051b63-aaaaaaaa", MOUSE);
  const second = bindingRecordKey("bridge:hid-0b051b63-bbbbbbbb", MOUSE);
  const bindings = {
    back: { type: "mouse" as const, action: "dpiSwitch" as const },
    forward: { type: "keyboard" as const, usage: 0x04 },
  };

  writeBindingRecord(first, bindings);
  resetDeviceRecordsForTests();

  assert.deepEqual(readBindingRecord(first, BUTTONS), bindings);
  assert.deepEqual(readBindingRecord(second, BUTTONS), {});
});

test("the last visible lighting effect round trips and stays apart per profile", () => {
  const device = "bridge:hid-0b051b63-aaaaaaaa";
  const profileOne = lightingEffectRecordKey(device, "Scroll wheel", 0);
  const profileTwo = lightingEffectRecordKey(device, "Scroll wheel", 1);
  const effect = { mode: "Breathing single", color: "#ff00ff", color2: null, speed: null, brightness: 50 };

  writeLightingEffectRecord(profileOne, effect);
  resetDeviceRecordsForTests();

  assert.deepEqual(readLightingEffectRecord(profileOne), effect);
  assert.equal(readLightingEffectRecord(profileTwo), null);
});

test("an Off lighting record is not restorable, and corrupt payloads read as empty", () => {
  const key = lightingEffectRecordKey("bridge:hid-0b051b63-aaaaaaaa", "Scroll wheel", 0);
  stored.set("openmouse-lighting-effect-v1", JSON.stringify({
    [key]: { mode: "Off", color: "#000000", color2: null, speed: null, brightness: 0 },
  }));
  assert.equal(readLightingEffectRecord(key), null);

  stored.set("openmouse-lighting-effect-v1", JSON.stringify({ [key]: "Static" }));
  resetDeviceRecordsForTests();
  assert.equal(readLightingEffectRecord(key), null);
});

test("the cross-device sync choice is remembered per device", () => {
  const first = "bridge:hid-0b051b63-aaaaaaaa";
  const second = "bridge:hid-0b051b63-bbbbbbbb";

  writeLightingSyncRecord(first, true);
  resetDeviceRecordsForTests();

  assert.equal(readLightingSyncRecord(first), true);
  assert.equal(readLightingSyncRecord(second), null);
});

test("button bindings stay apart per onboard profile", () => {
  const device = "bridge:hid-0b051b63-aaaaaaaa";
  const profileOne = bindingRecordKey(device, MOUSE, 0);
  const profileTwo = bindingRecordKey(device, MOUSE, 1);

  writeBindingRecord(profileOne, { back: { type: "mouse", action: "dpiSwitch" } });
  writeBindingRecord(profileTwo, { back: { type: "multimedia", action: "volumeUp" } });
  resetDeviceRecordsForTests();

  assert.deepEqual(readBindingRecord(profileOne, BUTTONS), { back: { type: "mouse", action: "dpiSwitch" } });
  assert.deepEqual(readBindingRecord(profileTwo, BUTTONS), { back: { type: "multimedia", action: "volumeUp" } });
  // A record written before profiles were split has no suffix and is still
  // readable; the card only offers it as a fallback for profile 1.
  const beforeSplit = bindingRecordKey(device, MOUSE);
  writeBindingRecord(beforeSplit, { forward: { type: "disabled" } });
  resetDeviceRecordsForTests();
  assert.deepEqual(readBindingRecord(beforeSplit, BUTTONS), { forward: { type: "disabled" } });
  // A profile's own record wins over the pre-split one when both are offered.
  assert.deepEqual(readBindingRecord([profileTwo, beforeSplit], BUTTONS), {
    back: { type: "multimedia", action: "volumeUp" },
  });
});

test("a missing or corrupt store reads as no record", () => {
  const key = calibrationRecordKey("bridge:hid-0b051b63-aaaaaaaa", MOUSE);
  assert.equal(readCalibrationRecord(key), null);

  stored.set(CALIBRATION_STORAGE_KEY, "{not json");
  assert.equal(readCalibrationRecord(key), null);

  stored.set(CALIBRATION_STORAGE_KEY, JSON.stringify({ [key]: { result: "01", at: "not a date" } }));
  assert.equal(readCalibrationRecord(key), null);
});

test("only valid button actions are kept from a stored record", () => {
  const key = bindingRecordKey("bridge:hid-0b051b63-aaaaaaaa", MOUSE);
  stored.set(ASUS_BUTTON_STORAGE_KEY, JSON.stringify({
    [key]: {
      back: { type: "mouse", action: "dpiSwitch" },
      forward: { type: "keyboard", usage: 0x04 },
      wheel: { type: "keyboard", usage: 0x200 },
      right: { type: "macro", action: "nope" },
      wheelUp: "not an action",
      wheelDown: { type: "multimedia", action: "volumeUp" },
    },
  }));

  assert.deepEqual(readBindingRecord(key, BUTTONS), {
    back: { type: "mouse", action: "dpiSwitch" },
    forward: { type: "keyboard", usage: 0x04 },
    wheelDown: { type: "multimedia", action: "volumeUp" },
  });
});

test("blocked storage still serves the record for this session", () => {
  const key = bindingRecordKey("bridge:hid-0b051b63-aaaaaaaa", MOUSE);
  blocked = true;

  writeBindingRecord(key, { back: { type: "disabled" } });
  assert.deepEqual(readBindingRecord(key, BUTTONS), { back: { type: "disabled" } });

  resetDeviceRecordsForTests();
  assert.deepEqual(readBindingRecord(key, BUTTONS), {});
});

test("a record saved under the old identity key is still read", () => {
  const stable = calibrationRecordKey("bridge:hid-0b051b63-aaaaaaaa", MOUSE);
  const legacy = calibrationRecordKey(`${0x0b05}:${0x1b63}:${MOUSE}`, MOUSE);
  const old = { result: "0a 0b 0c", at: AT };

  writeCalibrationRecord(legacy, old);
  resetDeviceRecordsForTests();

  assert.deepEqual(readCalibrationRecord([stable, legacy]), old);
  // A write under the stable key wins over the legacy record from then on.
  const next = { result: "0d 0e 0f", at: AT };
  writeCalibrationRecord(stable, next);
  assert.deepEqual(readCalibrationRecord([stable, legacy]), next);
});

test("button records saved under the old identity key are still read", () => {
  const stable = bindingRecordKey("bridge:hid-0b051b63-aaaaaaaa", MOUSE);
  const legacy = bindingRecordKey(`${0x0b05}:${0x1b63}:${MOUSE}`, MOUSE);
  const old = { back: { type: "disabled" as const } };

  writeBindingRecord(legacy, old);
  resetDeviceRecordsForTests();

  assert.deepEqual(readBindingRecord([stable, legacy], BUTTONS), old);
  // An empty stable-key entry does not hide the legacy record.
  stored.set(ASUS_BUTTON_STORAGE_KEY, JSON.stringify({
    [stable]: {},
    [legacy]: old,
  }));
  resetDeviceRecordsForTests();
  assert.deepEqual(readBindingRecord([stable, legacy], BUTTONS), old);
});

test("the same key under calibration and buttons never mix", () => {
  const key = calibrationRecordKey("bridge:hid-0b051b63-aaaaaaaa", MOUSE);
  writeCalibrationRecord(key, { result: "01 02 03", at: AT });
  writeBindingRecord(key, { back: { type: "disabled" } });
  resetDeviceRecordsForTests();

  assert.deepEqual(readCalibrationRecord(key), { result: "01 02 03", at: AT });
  assert.deepEqual(readBindingRecord(key, BUTTONS), { back: { type: "disabled" } });
});
