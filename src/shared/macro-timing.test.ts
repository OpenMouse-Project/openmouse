import assert from "node:assert/strict";
import test from "node:test";
import { appendTimedMacroEvent } from "./macro-timing.ts";

test("macro capture stores each elapsed interval on the previous event without mutating drafts", () => {
  const press = { usage: 4, pressed: true, delayMs: 0 };
  const release = { usage: 4, pressed: false, delayMs: 0 };
  const first = appendTimedMacroEvent([], press, 100);
  const second = appendTimedMacroEvent(first, release, 12.6);
  assert.deepEqual(first, [press]);
  assert.deepEqual(second, [{ ...press, delayMs: 13 }, release]);
  assert.equal(press.delayMs, 0);
});

test("macro capture clamps the delay word and leaves the final event at zero", () => {
  const first = [{ code: 4, down: true, kind: "key", delayMs: 1 }];
  const release = { code: 4, down: false, kind: "key", delayMs: 99 };
  for (const [gap, expected] of [[-5, 0], [100000, 65535], [0, 0]] as const) {
    const result = appendTimedMacroEvent(first, release, gap);
    assert.deepEqual(result, [{ ...first[0], delayMs: expected }, { ...release, delayMs: 0 }]);
  }
  assert.equal(appendTimedMacroEvent(first, release, null)[0]?.delayMs, 1);
});
