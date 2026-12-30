import assert from "node:assert/strict";
import test from "node:test";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import { decodeProfileKey, encodeProfileKey, profileKeyMatchesDevice } from "./profile-key.ts";

test("a profile key carries the backup of a mouse that cannot report its settings", () => {
  const status = { brand: "Ninjutso", name: "Ninjutso Sora", dpi: 1200, pollingRateHz: 500, savedSettings: '{"macro":"Sağ tık"}' };
  const decoded = decodeProfileKey(encodeProfileKey(status as unknown as MouseStatus));
  assert.ok(decoded.ok);
  assert.equal(decoded.payload.savedSettings, '{"macro":"Sağ tık"}');
});

test("a profile key rejects a malformed backup", () => {
  for (const savedSettings of ["not-json", "null", "[]", 7]) {
    const status = { brand: "Ninjutso", name: "Ninjutso Sora", dpi: 1200, savedSettings };
    assert.equal(decodeProfileKey(encodeProfileKey(status as unknown as MouseStatus)).ok, false);
  }
});

test("a profile key from a mouse's old name still fits, but not the other way round", () => {
  const status = (name: string) => ({ brand: "Attack Shark", name, dpi: 800 }) as unknown as MouseStatus;
  const key = (name: string) => {
    const decoded = decodeProfileKey(encodeProfileKey(status(name)));
    assert.ok(decoded.ok);
    return decoded.payload;
  };
  assert.equal(profileKeyMatchesDevice(key("Attack Shark R1"), status("Attack Shark X3")), true);
  assert.equal(profileKeyMatchesDevice(key("Attack Shark R1"), status("Attack Shark X6")), true);
  assert.equal(profileKeyMatchesDevice(key("Attack Shark R1"), status("Attack Shark X11")), false);
  assert.equal(profileKeyMatchesDevice(key("Attack Shark X3"), status("Attack Shark R1")), false);
  assert.equal(profileKeyMatchesDevice(key("Attack Shark X3"), status("Attack Shark X3")), true);
});
