import assert from "node:assert/strict";
import test from "node:test";
import { ensureLocale } from "../../../i18n/index.ts";
import { m484LightingDirectionLabel as label } from "./m484-lighting.ts";

test("lighting labels describe rotation, travel and radial motion for the appropriate modes", async () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(direction => label("en", 2, direction)),
    ["Right", "Left", "Up", "Down", "Outward", "Inward"]);
  assert.deepEqual([6, 7].map(direction => label("en", 4, direction)), ["Clockwise", "Counterclockwise"]);
  assert.deepEqual([6, 7].map(direction => label("en", 15, direction)), ["Right", "Left"]);
  assert.deepEqual([4, 5].map(direction => label("en", 7, direction)), ["Outward", "Inward"]);
  assert.deepEqual([2, 3].map(direction => label("en", 12, direction)), ["Up", "Down"]);
  await ensureLocale("ar");
  assert.equal(label("ar", 4, 7), "عكس عقارب الساعة");
  assert.equal(label("ar", 15, 7), "يسارًا");
});
