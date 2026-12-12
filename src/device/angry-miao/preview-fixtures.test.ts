import assert from "node:assert/strict";
import test from "node:test";
import { ANGRY_MIAO_FIXTURES } from "./preview-fixtures.ts";
import { PREVIEW_FIXTURES } from "../preview/preview-fixtures.ts";
import { familyOf, traitsFor } from "../traits.ts";
import { cardAvailability } from "../../features/devices/cards/availability.ts";
import type { ControlSnapshot } from "../types.ts";

function cardsFor(key: keyof typeof ANGRY_MIAO_FIXTURES): ReturnType<typeof cardAvailability> {
  const status = ANGRY_MIAO_FIXTURES[key].status;
  return cardAvailability({
    status,
    traits: traitsFor(status),
    settingsPending: status.ui?.settingsReady === false,
  } as ControlSnapshot);
}

test("every Angry Miao fixture is reachable from the preview table", () => {
  for (const [key, fixture] of Object.entries(ANGRY_MIAO_FIXTURES)) {
    assert.equal(PREVIEW_FIXTURES[key as keyof typeof ANGRY_MIAO_FIXTURES], fixture);
    assert.equal(familyOf(fixture.status), "angry-miao");
    assert.equal(fixture.status.connectionDetail, "2.4 GHz");
  }
});

test("the Infinity .100 fixture matches the AM30 driver on its receiver", () => {
  const { status } = ANGRY_MIAO_FIXTURES["angry-miao-infinity-100"];
  assert.equal(status.name, "Angry Miao Infinity .100");
  assert.equal(status.dpiStages?.length, status.ui?.dpiStageEditor?.maxStages);
  assert.equal(status.dpiStageColors?.length, status.dpiStages?.length);
  assert.equal(status.dpi, status.dpiStages?.[status.activeDpiStage ?? 0]);
  assert.deepEqual(status.lightingZones?.map((zone) => zone.zone), ["Mouse", "Receiver"]);
  assert.deepEqual(status.spareBattery, { percent: 99, state: "Charging" });
  // Without a profile read the driver reports neither profiles nor a button map.
  assert.equal(status.profileCount, undefined);
  assert.equal(status.buttonMappings, undefined);
});

test("the Infinity .100 fixture opens its own cards and no duplicate light", () => {
  const has = cardsFor("angry-miao-infinity-100");
  assert.equal(has.lighting, true);
  assert.equal(has.lightingAdvanced, false);
  assert.equal(has.debounce, true);
  assert.equal(has.sleep, true);
  assert.equal(has.onboardProfiles, false);
  assert.equal(has.buttonMapping, false);
});

test("the .97 and .100R2 fixtures carry the read-only driver's shape", () => {
  for (const [key, name] of [
    ["angry-miao-infinity-97", "Angry Miao Infinity .97"],
    ["angry-miao-infinity-100r2", "Angry Miao Infinity .100R2"],
  ] as const) {
    const { status } = ANGRY_MIAO_FIXTURES[key];
    assert.equal(status.name, name);
    assert.equal(status.ui?.settingsReady, false);
    assert.equal(status.ui?.valuesVerified, true);
    assert.equal(status.ui?.pollingReadOnly, true);
    // The read-only status drops every editor and the lights.
    assert.equal(status.ui?.dpiStageEditor, undefined);
    assert.equal(status.lighting, undefined);
    assert.equal(status.lightingZones, undefined);
    assert.equal(status.buttonOptions, undefined);
    assert.deepEqual(status.firmware, []);
  }
});

test("the .100R2 fixture names its two extra buttons the way its driver does", () => {
  const { status } = ANGRY_MIAO_FIXTURES["angry-miao-infinity-100r2"];
  assert.deepEqual(Object.keys(status.buttonMappings ?? {}).slice(-2), ["Custom 1", "Custom 2"]);
});
