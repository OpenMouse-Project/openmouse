import assert from "node:assert/strict";
import test from "node:test";

import { HARPE_ACE_MINI_SHORTCUTS, guideText } from "./shortcut-guide.ts";

test("the Harpe Ace Mini guide covers the four official groups with complete rows", () => {
  assert.deepEqual(HARPE_ACE_MINI_SHORTCUTS.map((group) => group.id), ["performance", "settings", "ble", "lift-off"]);
  const ids = new Set(HARPE_ACE_MINI_SHORTCUTS.map((group) => group.id));
  assert.equal(ids.size, HARPE_ACE_MINI_SHORTCUTS.length);
  for (const group of HARPE_ACE_MINI_SHORTCUTS) {
    assert.ok(group.title.zh && group.title.en, `${group.id} title missing a language`);
    assert.ok(group.rows.length > 0, `${group.id} has no rows`);
    for (const row of group.rows) {
      assert.ok(row.action.zh && row.action.en, `${group.id} row action missing a language`);
      assert.ok(row.keys.zh && row.keys.en, `${group.id} row keys missing a language`);
    }
  }
});

test("only Chinese locales read the Chinese guide; everything else falls back to English", () => {
  const text = { zh: "按下 DPI 键", en: "Press the DPI button" };
  assert.equal(guideText("zh", text), "按下 DPI 键");
  assert.equal(guideText("zh-CN", text), "按下 DPI 键");
  assert.equal(guideText("en", text), "Press the DPI button");
  assert.equal(guideText("de", text), "Press the DPI button");
});
