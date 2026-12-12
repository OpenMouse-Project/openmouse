import assert from "node:assert/strict";
import test from "node:test";

import {
  ASUS_KEYBOARD_HEIGHT,
  ASUS_KEYBOARD_KEYS,
  ASUS_KEYBOARD_LAYOUTS,
  ASUS_KEYBOARD_WIDTH,
  legendFor,
} from "./keyboard-layout.ts";
import { isAsusKeyboardUsage } from "../../../../device/asus-keyboard-usage.ts";

test("the US ANSI board has the expected 104 keys within the HID usage range", () => {
  assert.equal(ASUS_KEYBOARD_KEYS.length, 104);
  assert.equal(ASUS_KEYBOARD_WIDTH, 22.5);
  assert.equal(ASUS_KEYBOARD_HEIGHT, 6.25);
  for (const key of ASUS_KEYBOARD_KEYS) {
    assert.ok(key.usage >= 0x04 && key.usage <= 0xff, `usage ${key.usage} out of range`);
    assert.ok(isAsusKeyboardUsage(key.usage));
    assert.ok(key.w > 0 && key.x >= 0 && key.y >= 0, `${key.legend} has bad geometry`);
  }
});

test("every key usage is unique", () => {
  const usages = new Set(ASUS_KEYBOARD_KEYS.map((key) => key.usage));
  assert.equal(usages.size, ASUS_KEYBOARD_KEYS.length);
});

test("the selector offers US plus layouts that only relabel keys on the board", () => {
  const onBoard = new Set(ASUS_KEYBOARD_KEYS.map((key) => key.usage));
  assert.deepEqual(ASUS_KEYBOARD_LAYOUTS.map((layout) => layout.id), ["us", "de", "fr"]);
  assert.equal(ASUS_KEYBOARD_LAYOUTS[0]?.legends, undefined, "US is the base layout");
  for (const layout of ASUS_KEYBOARD_LAYOUTS) {
    for (const usage of Object.keys(layout.legends ?? {}).map(Number)) {
      assert.ok(onBoard.has(usage), `${layout.id} relabels ${usage}, which is not on the board`);
    }
  }
});

test("German and French relabel the keys their layouts actually move", () => {
  const byUsage = new Map(ASUS_KEYBOARD_KEYS.map((key) => [key.usage, key]));
  const de = ASUS_KEYBOARD_LAYOUTS.find((layout) => layout.id === "de")!;
  const fr = ASUS_KEYBOARD_LAYOUTS.find((layout) => layout.id === "fr")!;
  assert.equal(legendFor(de, byUsage.get(0x1c)!), "Z");
  assert.equal(legendFor(de, byUsage.get(0x1d)!), "Y");
  assert.equal(legendFor(fr, byUsage.get(0x14)!), "A");
  assert.equal(legendFor(fr, byUsage.get(0x04)!), "Q");
  // Unlisted keys keep the US legend.
  assert.equal(legendFor(fr, byUsage.get(0x08)!), "E");
});
