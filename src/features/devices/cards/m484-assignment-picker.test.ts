import test from "node:test";
import assert from "node:assert/strict";
import { groupM484Assignments, m484AssignmentCategory, type M484AssignmentOption } from "./m484-assignment-picker.ts";

const options: M484AssignmentOption[] = [
  { value: "a", label: "A", action: { kind: "keyboard", usage: 4 } },
  { value: "a", label: "A", action: { kind: "keyboard", usage: 4 } },
  { value: "f13", label: "F13", action: { kind: "keyboard", usage: 0x68 } },
  { value: "vol", label: "Volume down", action: { kind: "media", code: 0x11 } },
  { value: "mouse", label: "Mouse left", action: { kind: "mouse", button: 1 } },
  { value: "right", label: "Mouse right", action: { kind: "mouse", button: 2 } },
  { value: "middle", label: "Mouse 3 (Middle click)", action: { kind: "mouse", button: 4 } },
  { value: "mouse4", label: "Mouse 4", action: { kind: "mouse", button: 8 } },
  { value: "mouse5", label: "Mouse 5", action: { kind: "mouse", button: 16 } },
  { value: "disabled", label: "Disabled", action: { kind: "disabled" } },
  { value: "up", label: "Scroll up", action: { kind: "wheel", direction: 1 } },
  { value: "down", label: "Scroll down", action: { kind: "wheel", direction: -1 } },
];

test("M484 ordinary picker groups keyboard and media outputs by HID usage", () => {
  assert.equal(m484AssignmentCategory({ kind: "keyboard", usage: 0xe1 }), "modifiers");
  assert.equal(m484AssignmentCategory({ kind: "keyboard", usage: 0x52 }), "navigation");
  assert.deepEqual(groupM484Assignments(options, "letters", "").map(g => g.entries.map(o => o.value)), [["a"]]);
  assert.deepEqual(groupM484Assignments(options, "function", "").map(g => g.entries.map(o => o.value)), [["f13"]]);
});

test("M484 picker searches all five mouse buttons, wheel and disabled output", () => {
  assert.deepEqual(groupM484Assignments(options, "letters", "DOWN volume").map(g => g.entries.map(o => o.value)), [["vol"]]);
  assert.deepEqual(groupM484Assignments(options, "letters", "mouse").map(g => g.entries.map(o => o.value)), [["mouse", "right", "middle", "mouse4", "mouse5"]]);
  assert.deepEqual(groupM484Assignments(options, "mouse", "").map(g => g.entries.map(o => o.value)), [["mouse", "right", "middle", "mouse4", "mouse5", "up", "down"]]);
  assert.deepEqual(groupM484Assignments(options, "letters", "scroll down").map(g => g.entries.map(o => o.value)), [["down"]]);
  assert.equal(m484AssignmentCategory({ kind: "mouse", button: 4 }), "mouse");
  assert.equal(m484AssignmentCategory({ kind: "disabled" }), "other");
  assert.deepEqual(groupM484Assignments(options, "letters", "disabled").map(g => g.entries.map(o => o.value)), [["disabled"]]);
});
