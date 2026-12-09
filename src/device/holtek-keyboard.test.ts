import assert from "node:assert/strict";
import test from "node:test";
import { HoltekKeyboardClient, type HoltekSender } from "./holtek-keyboard.ts";

function fakeSender(): HoltekSender & { calls: string[] } {
  const calls: string[] = [];
  let state = {
    firmware: { major: 6, minor: 5, version: "6.05", layoutMode: 0 },
    profile: 0,
    led: { effect: 6, brightness: 24, speed: 5, direction: 0, color: 1, bl0: 0xc4, bl1: 0x3c },
  };
  return {
    calls,
    name: "Cosmic Byte CB-GK-31 Artemis",
    async open() { calls.push("open"); },
    async close() { calls.push("close"); },
    async readState() { return structuredClone(state); },
    async setProfile(profileIndex: number) {
      calls.push(`profile:${profileIndex}`);
      state = { ...state, profile: profileIndex };
    },
    async setLed(led) {
      calls.push(`led:${led.effect}:${led.brightness}`);
      state = { ...state, led: { ...led } };
    },
    async factoryReset() {
      calls.push("reset");
      state = {
        ...state,
        profile: 0,
      };
    },
  };
}

test("HoltekKeyboardClient reads identity and updates profile, LED, and reset state", async () => {
  const sender = fakeSender();
  const client = new HoltekKeyboardClient({} as HIDDevice, sender);
  const id = await client.readIdentity();
  assert.equal(id.brand, "Cosmic Byte");
  assert.equal(id.firmwareVersion, "6.05");
  assert.equal(id.pcbVersion, "ANSI");

  const initial = await client.command({ kind: "refresh" });
  assert.equal(initial.holtek?.profile, 0);

  const secondRefresh = await client.command({ kind: "refresh" });
  assert.equal(secondRefresh.holtek?.profile, 0);

  const afterProfile = await client.command({ kind: "holtekProfile", profile: 2 });
  assert.equal(afterProfile.holtek?.profile, 2);

  const afterLed = await client.command({
    kind: "holtekLed",
    led: { effect: 1, brightness: 40, speed: 4, direction: 1, color: 7, bl0: 0xc4, bl1: 0x3c },
  });
  assert.equal(afterLed.holtek?.led.effect, 1);
  assert.equal(afterLed.holtek?.led.brightness, 40);

  const afterReset = await client.command({ kind: "holtekFactoryReset" });
  assert.equal(afterReset.holtek?.profile, 0);
  assert.ok(sender.calls.includes("reset"));
});

test("a failed read-back after a write drops the stale Holtek state", async () => {
  const sender = fakeSender();
  const client = new HoltekKeyboardClient({} as HIDDevice, sender);
  await client.readIdentity();
  await client.command({ kind: "refresh" });
  sender.readState = async () => { throw new Error("read-back failed"); };
  await assert.rejects(() => client.command({ kind: "holtekProfile", profile: 2 }), /read-back failed/);
  assert.deepEqual(client.recoveredWorkspace(), { holtek: undefined });
  assert.equal(client.recoveredWorkspace(), null);
});
