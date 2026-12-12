import assert from "node:assert/strict";
import test from "node:test";
import { attackSharkCalibrationSummary, parseAttackSharkMacroHex } from "./attackshark-workspace.ts";

test("macro hex accepts complete one- and two-digit byte tokens", () => {
  assert.deepEqual(parseAttackSharkMacroHex("00 0a, ff 7"), { ok: true, data: [0, 10, 255, 7] });
  assert.deepEqual(parseAttackSharkMacroHex("  "), { ok: true, data: [] });
});

test("macro hex returns the first token that is not a complete byte", () => {
  for (const token of ["1g", "1.5", "001", "-1", "0x0a"]) {
    assert.deepEqual(parseAttackSharkMacroHex(`00 ${token} ff`), { ok: false, token });
  }
});

test("calibration summary stays finite when a read is empty", () => {
  assert.equal(attackSharkCalibrationSummary(null), null);
  assert.equal(attackSharkCalibrationSummary({ values: [], maximums: [] }), "0 / 0");
  assert.equal(attackSharkCalibrationSummary({ values: [100, 200], maximums: [400, 500] }), "2 / 2 · 100–200");
});
