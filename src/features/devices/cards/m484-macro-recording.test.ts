import assert from "node:assert/strict";
import { test } from "node:test";
import { type M484MacroEvent } from "@openmouse/keyboard-protocol/redragon";
import { appendM484RecordedEvent, finishM484Recording } from "./m484-macro-recording.ts";

test("M484 recording reserves releases and accepts 31 complete taps", () => {
  let events: M484MacroEvent[] = [];
  for (let i = 0; i < 30; i++) {
    events = appendM484RecordedEvent(events, 4, true, 10);
    events = appendM484RecordedEvent(events, 4, false, 10);
  }
  const pressed = appendM484RecordedEvent(events, 4, true, 10);
  assert.equal(pressed.length, 61);
  assert.equal(appendM484RecordedEvent(pressed, 5, true, 10), pressed);
  assert.equal(appendM484RecordedEvent(pressed, 5, false, 10), pressed);
  assert.equal(appendM484RecordedEvent(pressed, 4, true, 10), pressed);
  const done = appendM484RecordedEvent(pressed, 4, false, 20);
  assert.equal(done.length, 62);
  assert.equal(done[60]?.delayMs, 20);
  assert.equal(appendM484RecordedEvent(done, 4, true, 10), done);
});

test("M484 recording closes held keys on stop, including Escape", () => {
  let events: M484MacroEvent[] = [];
  events = appendM484RecordedEvent(events, 0x29, true, null);
  events = appendM484RecordedEvent(events, 4, true, 40);
  const done = finishM484Recording(events, 25);
  assert.deepEqual(done, [
    { usage: 0x29, pressed: true, delayMs: 40 },
    { usage: 4, pressed: true, delayMs: 25 },
    { usage: 0x29, pressed: false, delayMs: 0 },
    { usage: 4, pressed: false, delayMs: 0 },
  ]);
  assert.equal(finishM484Recording(done, 50), done);
});
