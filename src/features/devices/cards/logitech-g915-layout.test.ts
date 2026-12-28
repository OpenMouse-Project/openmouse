import assert from "node:assert/strict";
import test from "node:test";
import { logitechLightingRows } from "./logitech-g915-layout.ts";

const range = (start: number, end: number) => Array.from({ length: end - start + 1 }, (_, i) => start + i);
const proX60 = [...range(1, 0x31), ...range(0x33, 0x36), ...range(0x61, 0x6f)];

test("the PRO X 60 bitmap in #2250 reuses the key map with Esc on the number row", () => {
  const present = new Set([...proX60, 0xd2]);
  const rows = logitechLightingRows(present, false);
  assert.deepEqual(rows.map(row => row[0].label), ["Esc", "Tab", "Caps", "Shift", "Ctrl"]);
  assert.equal(rows[0][1].label, "1");
  const keys = rows.flat();
  assert.equal(keys.find(key => key.label === "A")?.zone, 1);
  assert.equal(keys.find(key => key.label === "␣")?.zone, 0x29);
  const visible = new Set(keys.map(key => key.zone));
  assert.equal(visible.size, keys.length);
  assert.deepEqual([...present].filter(zone => !visible.has(zone)), [...range(0x62, 0x67), 0xd2]);
});

test("partial and incompatible zone lists keep the raw LED fallback", () => {
  for (const zones of [[], [1, 2], proX60.slice(1), [...proX60, 0x32], [...proX60, 0x37]]) {
    assert.deepEqual(logitechLightingRows(new Set(zones), false), []);
  }
});

test("G915 X TKL keeps its function row even with a sparse presence bitmap", () => {
  const rows = logitechLightingRows(new Set([0x26, 0x37, 0x1b]), true);
  assert.deepEqual(rows[0].map(key => key.label), ["Esc", "F1"]);
  assert.deepEqual(rows[1].map(key => key.label), ["1"]);
});
