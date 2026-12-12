import assert from "node:assert/strict";
import test from "node:test";
import { K85_LAYOUT_ROWS, k85MappedKeys, k85PositionForSlot, k85SlotForPosition } from "./attackshark-layout.ts";

test("the K85 factory matrix maps every physical key exactly once", () => {
  const mapped = k85MappedKeys();
  assert.equal(mapped.length, 85);
  assert.equal(mapped.length, K85_LAYOUT_ROWS.reduce((total, row) => total + row.length, 0));
  assert.equal(new Set(mapped.map((key) => key.slot)).size, mapped.length);
  assert.equal(new Set(mapped.map((key) => `${key.position.row}:${key.position.col}`)).size, mapped.length);
});

test("the K85 matrix slots keep their factory key", () => {
  assert.equal(k85PositionForSlot(0)?.name, "Esc");
  assert.equal(k85PositionForSlot(1)?.name, "`");
  assert.equal(k85PositionForSlot(9)?.name, "A");
  assert.equal(k85PositionForSlot(35)?.name, "Fn");
  assert.equal(k85PositionForSlot(47)?.name, "Knob down");
  assert.equal(k85PositionForSlot(6), null);
  // The K85 is an ANSI board; the factory matrix's ISO slot is not presented.
  assert.equal(k85PositionForSlot(10), null);
  const a = k85PositionForSlot(9)!;
  assert.equal(k85SlotForPosition(a.row, a.col), 9);
  assert.equal(k85SlotForPosition(0, 0), 0);
  assert.equal(k85SlotForPosition(99, 99), null);
});
