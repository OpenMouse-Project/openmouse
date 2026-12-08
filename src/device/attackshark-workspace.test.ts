import assert from "node:assert/strict";
import test from "node:test";
import { parseAttackSharkMacroHex } from "./attackshark-workspace.ts";

test("macro hex accepts complete one- and two-digit byte tokens", () => {
  assert.deepEqual(parseAttackSharkMacroHex("00 0a, ff 7"), { ok: true, data: [0, 10, 255, 7] });
  assert.deepEqual(parseAttackSharkMacroHex("  "), { ok: true, data: [] });
});

test("macro hex returns the first token that is not a complete byte", () => {
  for (const token of ["1g", "1.5", "001", "-1", "0x0a"]) {
    assert.deepEqual(parseAttackSharkMacroHex(`00 ${token} ff`), { ok: false, token });
  }
});
