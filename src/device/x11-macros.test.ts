import assert from "node:assert/strict";
import { test } from "node:test";
import {
  X11_MACRO_LIMIT, finishX11MacroRecording, recordX11MacroEvent, startX11MacroRecording,
  x11AssignableButtons, x11MacroBalanced, x11MacroMouseUsage, x11MacroUnits,
} from "./x11-macros.ts";

test("X11 recording fits a long release at capacity and refuses additional presses", () => {
  const session = startX11MacroRecording();
  session.units = X11_MACRO_LIMIT - 2;
  assert.equal(recordX11MacroEvent(session, 4, true, 0), true);
  assert.equal(recordX11MacroEvent(session, 5, true, 10), false);
  assert.equal(session.shortenedRelease, false);
  assert.equal(recordX11MacroEvent(session, 4, false, 2_000), true);
  assert.equal(session.shortenedRelease, true);
  const steps = finishX11MacroRecording(session);
  assert.equal(x11MacroUnits(steps), 2);
  assert.equal(x11MacroBalanced(steps), true);
});

test("X11 recording releases held mouse and keyboard inputs when it stops", () => {
  const session = startX11MacroRecording();
  const forward = x11MacroMouseUsage(4)!;
  recordX11MacroEvent(session, forward, true, 0);
  recordX11MacroEvent(session, 4, true, 2_035);
  const steps = finishX11MacroRecording(session);
  assert.equal(forward, 0xf5);
  assert.equal(steps[1].delayMs, 2040);
  assert.equal(x11MacroUnits(steps), 5);
  assert.deepEqual(steps.slice(2).map(({ usage, down }) => [usage, down]), [[0xf5, false], [4, false]]);
  assert.equal(x11MacroBalanced(steps), true);
  assert.equal(x11MacroBalanced(steps.slice(1)), false);
});

test("macro and shortcut targets skip protected, unknown and read-only buttons", () => {
  const buttonMappings = { Left: "Left Click", Forward: "Custom (read-only)", Middle: "Unknown", DPI: "DPI Cycle" };
  assert.deepEqual(x11AssignableButtons({ buttonMappings, fixedButtons: ["Forward"] }), ["DPI"]);
  assert.deepEqual(x11AssignableButtons(null), []);
});
