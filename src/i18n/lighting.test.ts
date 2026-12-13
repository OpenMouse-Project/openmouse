import assert from "node:assert/strict";
import test from "node:test";

import { ensureLocale } from "./index.ts";
import { mouseLightingModeLabel } from "./lighting.ts";

test("mouse lighting modes use keyed translations", async () => {
  await ensureLocale("zh");
  assert.equal(mouseLightingModeLabel("zh", "Static"), "静态");
  assert.equal(mouseLightingModeLabel("zh", "Breathing single"), "单色呼吸");
  assert.equal(mouseLightingModeLabel("zh", "Marquee"), "跑马灯");
  assert.equal(mouseLightingModeLabel("en", "Breathing dual"), "Breathing dual");
});

test("unknown mouse lighting modes pass through unchanged", () => {
  assert.equal(mouseLightingModeLabel("zh", "Future protocol mode"), "Future protocol mode");
});
