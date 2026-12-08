import assert from "node:assert/strict";
import test from "node:test";
import { LOGITECH_SETTINGS_STORAGE_KEY, rememberedLogitechSettings, rememberLogitechSetting } from "./logitech-keyboard-memory.ts";

function store() {
  const items = new Map<string, string>();
  return { items, getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value); } };
}

test("settings are remembered per keyboard model and gestures merge", () => {
  const s = store();
  rememberLogitechSetting(0x404d, { fnInversion: true }, s);
  rememberLogitechSetting(0x404d, { gestures: { 45: true } }, s);
  rememberLogitechSetting(0x404d, { gestures: { 42: false } }, s);
  rememberLogitechSetting(0x4024, { pointerSpeed: 300 }, s);
  assert.deepEqual(rememberedLogitechSettings(0x404d, s), { fnInversion: true, gestures: { 45: true, 42: false } });
  assert.deepEqual(rememberedLogitechSettings(0x4024, s), { pointerSpeed: 300 });
  assert.deepEqual(Object.keys(JSON.parse(s.items.get(LOGITECH_SETTINGS_STORAGE_KEY)!)).sort(), ["4024", "404d"]);
});

test("unreadable or missing storage remembers nothing and does not throw", () => {
  const s = store();
  s.items.set(LOGITECH_SETTINGS_STORAGE_KEY, "{not json");
  assert.deepEqual(rememberedLogitechSettings(0x404d, s), {});
  assert.deepEqual(rememberedLogitechSettings(0x404d, null), {});
  rememberLogitechSetting(0x404d, { fnInversion: true }, null);
  const full = { getItem: () => null, setItem: () => { throw new Error("quota"); } };
  rememberLogitechSetting(0x404d, { fnInversion: true }, full);
});

test("malformed remembered settings are dropped field by field", () => {
  const items = new Map<string, string>([[LOGITECH_SETTINGS_STORAGE_KEY, JSON.stringify({
    "4024": { fnInversion: "yes", disabledKeys: "capsLock", gestures: { "45": true, x: true, "34": 1 }, pointerSpeed: "300" },
  })]]);
  const store = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value); } };
  assert.deepEqual(rememberedLogitechSettings(0x4024, store), { gestures: { "45": true } });
});
