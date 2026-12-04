import assert from "node:assert/strict";
import test from "node:test";
import { RAZER_KEY_MODIFIERS, razerKeyLabel } from "@openmouse/protocol/razer";
import { hidKeyUsage, keyChordFromLabel } from "./hid-keys.ts";
import { incottMacroKeyForCode } from "../device/incott-macros.ts";

test("a Razer key label turns back into the key it was made from", () => {
  const bits = Object.values(RAZER_KEY_MODIFIERS);
  for (const key of [{ mods: 0x01, usage: 0x68 }, { mods: 0x0f, usage: 0x04 }, { mods: 0, usage: 0x73 }]) {
    assert.deepEqual(keyChordFromLabel(razerKeyLabel(key), razerKeyLabel, bits), key);
  }
  assert.equal(keyChordFromLabel("Middle Click", razerKeyLabel, bits), null);
});

test("F13 to F24 can be captured without joining the Incott key list", () => {
  assert.equal(hidKeyUsage("F13"), 0x68);
  assert.equal(hidKeyUsage("F24"), 0x73);
  assert.equal(incottMacroKeyForCode("F13"), null);
  assert.equal(incottMacroKeyForCode("F12"), 0x45);
});
