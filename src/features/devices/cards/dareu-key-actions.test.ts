import assert from "node:assert/strict";
import test from "node:test";
import { DAREU_EK75_KEYS } from "@openmouse/keyboard-protocol/dareu";
import {
  DAREU_KEY_EXTRA_ACTIONS,
  DAREU_KEY_MOUSE_BUTTONS,
  DAREU_LED_EFFECT_ACTION,
  dareuBindingLabel,
  dareuMacroBinding,
  dareuMacroCount,
  dareuMacroMode,
  debounceMacroEvents,
  hidUsageToWinVk,
  textToMacroEvents,
  vietnameseToTelex,
} from "./dareu-key-actions.ts";

test("a key's mouse buttons are numbered one to five like the factory Fn layer", () => {
  assert.deepEqual(DAREU_KEY_MOUSE_BUTTONS.map((button) => button.data[0]), [1, 2, 3, 4, 5]);
  const fnLabel = (id: number): string => {
    const key = DAREU_EK75_KEYS.find((entry) => entry.id === id)!;
    return dareuBindingLabel(key.defaultFnLayerId, key.defaultFnLayerData);
  };
  assert.deepEqual([80, 81, 82, 83].map(fnLabel), ["Left Click", "Right Click", "Mouse Forward", "Mouse Back"]);
  assert.equal(fnLabel(13), "Windows / Mac");
});

test("a macro is put on a key with the function numbers DareU's own page uses", () => {
  assert.deepEqual(dareuMacroBinding(30, 0, 1), [12, [30, 0, 1, 0, 0]]);
  assert.deepEqual(dareuMacroBinding(30, 0, 300), [12, [30, 1, 44, 0, 0]]);
  assert.deepEqual(dareuMacroBinding(30, 1, 5), [13, [30, 0, 0, 0, 0]]);
  assert.deepEqual(dareuMacroBinding(30, 2, 5), [14, [30, 0, 0, 0, 0]]);
  assert.deepEqual([7, 12, 13, 14, 15].map(dareuMacroMode), [null, 0, 1, 2, null]);
  assert.equal(dareuMacroCount(dareuMacroBinding(30, 0, 300)[1]), 300);
  assert.equal(dareuBindingLabel(12, [3, 0, 1, 0, 0]), "Macro #3");
  assert.doesNotMatch(dareuBindingLabel(7, [130, 0, 0, 0, 0]), /Macro/);
});

test("the extra actions carry the names of what the key really does and never the factory reset", () => {
  const label = (id: number): string | undefined => DAREU_KEY_EXTRA_ACTIONS.find((action) => action.functionId === id)?.label;
  assert.equal(label(46), "Show battery level");
  assert.equal(label(53), "LED Effect");
  assert.equal(label(54), "LED Brightness");
  assert.equal(label(44), undefined);
  assert.equal(dareuBindingLabel(...DAREU_LED_EFFECT_ACTION), "LED Effect");
});

test("textToMacroEvents converts Vietnamese to Telex and enforces anti-bounce delays", () => {
  assert.equal(vietnameseToTelex("Xin chào"), "Xin chaof");
  const events = textToMacroEvents("ll", 5);
  const delays = events.filter((e) => e.kind === "delay").map((e) => e.ms);
  assert.ok(delays.every((ms) => ms >= 12));
  assert.ok(delays.includes(20));
});

test("debounceMacroEvents removes chattered duplicates and clamps short delays", () => {
  const cleaned = debounceMacroEvents([
    { kind: "keyDown", usage: 0x04 },
    { kind: "keyDown", usage: 0x04 },
    { kind: "delay", ms: 3 },
    { kind: "keyUp", usage: 0x04 },
    { kind: "keyUp", usage: 0x04 },
  ]);
  assert.deepEqual(cleaned, [
    { kind: "keyDown", usage: 0x04 },
    { kind: "delay", ms: 15 },
    { kind: "keyUp", usage: 0x04 },
  ]);
});

test("hidUsageToWinVk maps standard keys like F12 and A", () => {
  assert.equal(hidUsageToWinVk(0x45), 0x7b);
  assert.equal(hidUsageToWinVk(0x04), 0x41);
  assert.equal(hidUsageToWinVk(0), null);
});
