import assert from "node:assert/strict";
import test from "node:test";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import { decodeProfileKey, encodeProfileKey } from "./profile-key.ts";

test("a profile key carries the backup of a mouse that cannot report its settings", () => {
  const status = { brand: "Ninjutso", name: "Ninjutso Sora", dpi: 1200, pollingRateHz: 500, savedSettings: '{"macro":"Sağ tık"}' };
  const decoded = decodeProfileKey(encodeProfileKey(status as unknown as MouseStatus));
  assert.ok(decoded.ok);
  assert.equal(decoded.payload.savedSettings, '{"macro":"Sağ tık"}');
});
