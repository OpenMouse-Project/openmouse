import assert from "node:assert/strict";
import test from "node:test";
import { parseAttackSharkMacroHex } from "./attackshark-workspace.ts";

test("macro hex accepts complete one- and two-digit byte tokens", () => {
  assert.deepEqual(parseAttackSharkMacroHex("00 0a, ff 7"), [0, 10, 255, 7]);
  assert.deepEqual(parseAttackSharkMacroHex("  "), []);
});

test("macro hex rejects tokens that are not a complete byte", () => {
  for (const token of ["1g", "1.5", "001", "-1", "0x0a"]) {
    assert.throws(() => parseAttackSharkMacroHex(token), new RegExp(`Invalid hex byte: ${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  }
});
