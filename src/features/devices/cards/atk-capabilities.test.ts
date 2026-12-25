import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ATK_BUTTON_CLASS,
  ATK_R1_MACRO_START_TYPES,
} from "@openmouse/protocol/atk";
import {
  atkDebounceIsRange,
  atkDebounceMinMs,
  atkMacroBindingStartType,
  atkMacroSlotState,
  atkSensorModes,
  atkShowsUnlistedMacro,
  atkVisibleButtons,
} from "./atk-capabilities.ts";

test("sensor modes drop Shard MAX on noAthleticsMax models", () => {
  assert.deepEqual(atkSensorModes(undefined), [0, 1, 2]);
  assert.deepEqual(atkSensorModes({}), [0, 1, 2]);
  assert.deepEqual(atkSensorModes({ noAthleticsMax: true }), [0, 1]);
});

test("debounce slider starts at 1 ms on noZeroKeyDebounce models", () => {
  assert.equal(atkDebounceMinMs(undefined), 0);
  assert.equal(atkDebounceMinMs({}), 0);
  assert.equal(atkDebounceMinMs({ noZeroKeyDebounce: true }), 1);
});

test("button rows drop the bottom row on noBottomButton models", () => {
  const rows = [{ id: "left" }, { id: "right" }, { id: "bottom" }];
  assert.deepEqual(atkVisibleButtons(rows, undefined), rows);
  assert.deepEqual(atkVisibleButtons(rows, {}), rows);
  assert.deepEqual(
    atkVisibleButtons(rows, { noBottomButton: true }),
    [{ id: "left" }, { id: "right" }],
  );
  assert.deepEqual(atkVisibleButtons(undefined, {}), []);
});

test("macro start mode follows the selected button's binding, not the slot's first binding", () => {
  const back = {
    keyClass: ATK_BUTTON_CLASS.macro,
    value1: 2,
    value2: ATK_R1_MACRO_START_TYPES.stopImmediately,
  };
  const forward = {
    keyClass: ATK_BUTTON_CLASS.macro,
    value1: 2,
    value2: ATK_R1_MACRO_START_TYPES.repeatUntilTriggerPress,
  };

  assert.equal(atkMacroBindingStartType(back, 2), ATK_R1_MACRO_START_TYPES.stopImmediately);
  assert.equal(
    atkMacroBindingStartType(forward, 2),
    ATK_R1_MACRO_START_TYPES.repeatUntilTriggerPress,
  );
  assert.equal(
    atkMacroBindingStartType(forward, 3),
    ATK_R1_MACRO_START_TYPES.stopImmediately,
  );
  assert.equal(atkMacroBindingStartType(undefined, 2), ATK_R1_MACRO_START_TYPES.stopImmediately);
});

test("macro slot summaries distinguish unread slots from confirmed-empty slots", () => {
  assert.equal(atkMacroSlotState(undefined), "unread");
  assert.equal(atkMacroSlotState([]), "empty");
  assert.equal(atkMacroSlotState([{ kind: "key-down" }]), "steps");
});

test("the debounce slider is only for drivers that accept every step", () => {
  assert.equal(atkDebounceIsRange(undefined), true);
  assert.equal(atkDebounceIsRange(Array.from({ length: 21 }, (_, ms) => ms)), true);
  assert.equal(atkDebounceIsRange(Array.from({ length: 20 }, (_, index) => index + 1)), true);
  // F1 Pro Max: picking 3 ms on a slider would be rejected by the driver.
  assert.equal(atkDebounceIsRange([0, 1, 2, 4, 8, 15, 20]), false);
});

test("a macro button keeps its own entry when macros cannot be picked", () => {
  // Without it the select falls back to its first option, "Disabled".
  assert.equal(atkShowsUnlistedMacro(ATK_BUTTON_CLASS.macro, false), true);
  assert.equal(atkShowsUnlistedMacro(ATK_BUTTON_CLASS.macro, true), false);
  assert.equal(atkShowsUnlistedMacro(ATK_BUTTON_CLASS.mouse, false), false);
});
