import assert from "node:assert/strict";
import test from "node:test";
import type { AjazzAk820ProState } from "@openmouse/keyboard-protocol/ajazz";
import { cachedBatterySamples } from "../features/devices/battery-history.ts";
import { AJAZZ_BATTERY_NAME, AjazzKeyboardClient, type AjazzSender } from "./ajazz-keyboard.ts";

const STATE_KEY = "openmouse-ajazz-ak820-pro-state-v1";
const keymap = { 5: { kind: "key" as const, mods: 1, code: 4 } };

function setup(sender: Partial<AjazzSender>, batteryPercent: number | null = null) {
  const stored = new Map<string, string>([[STATE_KEY, JSON.stringify({ keymapNormal: keymap })]]);
  const localStorage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, value); } };
  (globalThis as { window?: unknown }).window = { localStorage };
  const state = { transport: "wireless", lighting: {}, perKeyColors: {}, keymapNormal: {}, keymapFn: {}, macros: [], sleepTimer: 2, system: { sleep: 2 }, batteryPercent, writeOnly: true };
  const client = new AjazzKeyboardClient({} as HIDDevice, { name: "AJAZZ AK820 Pro (2.4G)", readState: async () => state as unknown as AjazzAk820ProState, ...sender } as AjazzSender);
  return { client, localStorage, saved: () => JSON.parse(stored.get(STATE_KEY)!) };
}

test.afterEach(() => { delete (globalThis as { window?: unknown }).window; });

const apply = { kind: "ajazzKeymapAndMacros" as const, normal: {}, fn: {}, macros: [] };

test("a keymap refused before anything is written keeps the saved one", async () => {
  const { client, saved } = setup({ setKeymapAndMacros: async () => { throw new RangeError("Macros exceed the limit."); } });
  await assert.rejects(client.command(apply), RangeError);
  assert.deepEqual(saved().keymapNormal, { 5: keymap[5] });
  assert.deepEqual((await client.command({ kind: "refresh" })).ajazz?.keymapNormal, keymap);
});

test("a keymap that failed on the way to the keyboard is no longer trusted", async () => {
  const { client, saved } = setup({ setKeymapAndMacros: async () => { throw new Error("The keyboard did not accept the key table."); } });
  await assert.rejects(client.command(apply));
  assert.equal(saved().keymapNormal, undefined);
});

test("battery readings reach the history the chart shows", async () => {
  const { client, localStorage } = setup({}, 64);
  await client.readIdentity();
  const samples = cachedBatterySamples(localStorage as unknown as Storage, AJAZZ_BATTERY_NAME);
  assert.deepEqual(samples.map(({ percent, mode }) => ({ percent, mode })), [{ percent: 64, mode: "discharging" }]);
});
