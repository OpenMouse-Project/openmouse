import assert from "node:assert/strict";
import test from "node:test";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import { LogitechKeyboardClient } from "./logitech-keyboard.ts";

const device = {
  vendorId: 0x046d, productId: 0xc351, productName: "PRO X 60", opened: false,
  collections: [{ usagePage: 0xff00, usage: 1, children: [], inputReports: [], outputReports: [], featureReports: [] }],
} as unknown as HIDDevice;

function driverOf(client: LogitechKeyboardClient): Record<string, unknown> {
  // The test replaces the in-process driver, not an untrusted device response.
  const withDriver = client as unknown as { client: Record<string, unknown> };
  return withDriver.client;
}

function status(): KeyboardStatus {
  return {
    brand: "Logitech", name: "PRO X 60", firmwareVersion: "1.2", serial: "ABC",
    logitech: {
      productId: 0xc351, receiverProductId: null, unitId: null, serial: "ABC", transport: ["USB"],
      modelIds: [], firmware: "1.2", battery: { percent: 75, level: null, status: null },
      pollingRateHz: 1000, supportedPollingRates: [125, 1000],
      brightness: { min: 0, max: 100, value: 50, steps: 101, illumination: true },
      analog: { rapidTrigger: true, keyPriority: false, capabilities: null },
      lighting: {
        zones: [1, 2], rgbZones: [{ index: 0, location: 1, effects: [{ index: 0, id: 0x04, period: 5000 }] }],
        legacyZones: [], legacyEffectReadback: false,
      },
      controls: null, wireless: false, verified: false,
    },
  } as KeyboardStatus;
}

test("Logitech adapter accepts keyboard HID++ only, never mouse product IDs", () => {
  assert.equal(LogitechKeyboardClient.isSupported(device), true);
  assert.equal(LogitechKeyboardClient.isSupported({ ...device, productId: 0xc08b } as HIDDevice), false);
  assert.equal(LogitechKeyboardClient.isSupported({ ...device, vendorId: 0x1532 } as HIDDevice), false);
});

test("Initial refresh exposes actual Logitech status and identity without extra read", async () => {
  const client = new LogitechKeyboardClient(device);
  const current = status();
  const reads: unknown[] = [];
  driverOf(client).readStatus = async (options?: unknown) => { reads.push(options); return current; };
  assert.deepEqual(await client.readIdentity(), {
    brand: "Logitech", name: "PRO X 60", firmwareVersion: "1.2", serial: "ABC",
    boardId: null, capabilities: null, appVersion: null, pcbVersion: null,
  });
  assert.deepEqual(await client.readPolling(), { currentHz: 1000, supportedHz: [125, 1000] });
  assert.equal((await client.command({ kind: "refresh" })).vendorStatus, current);
  assert.deepEqual(reads, [undefined]);
  assert.equal((await client.command({ kind: "logitechRefresh" })).vendorStatus, current);
  assert.deepEqual(reads, [undefined, { refreshFeatures: true }]);
});

test("Status-gated writes use the protocol's verified methods then reread status", async () => {
  const client = new LogitechKeyboardClient(device);
  const calls: unknown[][] = [];
  const inner = driverOf(client);
  inner.readStatus = async () => status();
  for (const method of ["setPollingRate", "setBrightness", "setAnalogRapidTrigger", "setAnalogKeyPriority", "setRgbEffect", "setSolidColor"]) {
    inner[method] = async (...args: unknown[]) => { calls.push([method, ...args]); return true; };
  }
  for (const command of [
    { kind: "logitechPolling", hz: 1000 }, { kind: "logitechBrightness", value: 40 },
    { kind: "logitechRapidTrigger", enabled: false }, { kind: "logitechKeyPriority", enabled: true },
    { kind: "logitechRgbEffect", mode: "Wave" }, { kind: "logitechSolidColor", red: 2, green: 3, blue: 4 },
  ] as const) {
    assert.ok((await client.command(command)).vendorStatus?.logitech);
  }
  assert.deepEqual(calls, [
    ["setPollingRate", 1000], ["setBrightness", 40], ["setAnalogRapidTrigger", false],
    ["setAnalogKeyPriority", true], ["setRgbEffect", "Wave"], ["setSolidColor", 2, 3, 4],
  ]);
});

test("Unadvertised RGB modes and unavailable analog state never write", async () => {
  const client = new LogitechKeyboardClient(device);
  const current = status();
  if (!current.logitech?.analog) throw new Error("Test fixture has no analog state.");
  current.logitech.analog.rapidTrigger = null;
  const inner = driverOf(client);
  inner.readStatus = async () => current;
  inner.setAnalogRapidTrigger = async () => { throw new Error("Unexpected analog write"); };
  inner.setRgbEffect = async () => { throw new Error("Unexpected RGB write"); };
  await assert.rejects(client.command({ kind: "logitechRapidTrigger", enabled: true }), /not available/);
  await assert.rejects(client.command({ kind: "logitechRgbEffect", mode: "Cycling" }), /not advertised/);
});

test("Lighting writes target the advertised cluster, addressable keys and firmware timers", async () => {
  const client = new LogitechKeyboardClient(device);
  const current = status();
  const lighting = current.logitech?.lighting;
  assert.ok(lighting);
  const calls: unknown[][] = [];
  const inner = driverOf(client);
  inner.readStatus = async () => current;
  for (const method of ["setRgbEffect", "setRgbTimers", "setZoneColors"]) {
    inner[method] = async (...args: unknown[]) => { calls.push([method, ...args]); };
  }
  const effect = { kind: "logitechRgbEffect", mode: "Wave", cluster: 0, target: "idle", periodMs: 3120 } as const;
  const timers = { dimAfterSeconds: 30, offAfterDimSeconds: null };
  await assert.rejects(client.command(effect), /did not report inactivity settings/);
  await assert.rejects(client.command({ kind: "logitechRgbTimers", timers }), /did not report inactivity settings/);
  lighting.timers = { dimAfterSeconds: 60, offAfterDimSeconds: 300 };
  await assert.rejects(client.command({ ...effect, cluster: 1 }), /not advertised/);
  await client.command(effect);
  const colors = [{ zone: 2, red: 5, green: 10, blue: 20 }];
  await client.command({ kind: "logitechZoneColors", colors });
  await client.command({ kind: "logitechRgbTimers", timers });
  assert.deepEqual(calls, [
    ["setRgbEffect", "Wave", undefined, 3120, { cluster: 0, target: "idle" }],
    ["setZoneColors", colors],
    ["setRgbTimers", timers],
  ]);
});

test("Logitech startup settings require readable device colors and preserve both values", async () => {
  const client = new LogitechKeyboardClient(device);
  const current = status();
  const lighting = current.logitech?.lighting;
  assert.ok(lighting);
  const inner = driverOf(client);
  inner.readStatus = async () => current;
  const settings = { enabled: true, primary: { red: 0, green: 255, blue: 255 }, secondary: { red: 128, green: 0, blue: 255 } };
  const writes: unknown[] = [];
  inner.setStartupLighting = async (value: unknown) => { writes.push(value); };
  await assert.rejects(client.command({ kind: "logitechStartupLighting", settings }), /did not report two-color/);
  lighting.startup = settings;
  await client.command({ kind: "logitechStartupLighting", settings });
  assert.deepEqual(writes, [settings]);
});

function k400Status(over: { fn?: boolean; disabled?: string[]; natural?: boolean; speed?: number } = {}): KeyboardStatus {
  return {
    brand: "Logitech", name: "K400 Plus", firmwareVersion: "22.02", serial: null,
    logitech: {
      productId: 0x404d, receiverProductId: 0xc52b, unitId: null, serial: null, transport: [],
      modelIds: [], firmware: "22.02", battery: null, pollingRateHz: null, supportedPollingRates: [],
      brightness: null, analog: null, lighting: null, controls: null, wireless: true, verified: false,
      fnInversion: over.fn ?? false,
      disabledKeys: { supported: ["capsLock", "scrollLock", "insert", "windows"], disabled: over.disabled ?? [] },
      touchpad: {
        gestures: [
          { id: 45, enabled: over.natural ?? false, canEnable: true, showInUi: true, defaultEnabled: false, persistent: false },
          { id: 34, enabled: false, canEnable: true, showInUi: true, defaultEnabled: false, persistent: true },
        ],
        pointerSpeed: { value: over.speed ?? 256, defaultValue: 256, min: 0x2e, max: 0x1ff },
      },
    },
  } as unknown as KeyboardStatus;
}

function withMemoryStorage(t: { after(fn: () => void): void }): Map<string, string> {
  const items = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value); } },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  });
  return items;
}

test("K400 Plus settings set here are written again when the keyboard reconnects", async (t) => {
  withMemoryStorage(t);
  const client = new LogitechKeyboardClient(device);
  const inner = driverOf(client);
  let current = k400Status();
  const writes: string[] = [];
  let link: (online: boolean) => void = () => undefined;
  inner.readStatus = async () => current;
  inner.setFnInversion = async (on: boolean) => { writes.push(`fn ${on}`); current = k400Status({ ...flags(), fn: on }); return on; };
  inner.setDisabledKeys = async (keys: string[]) => { writes.push(`keys ${keys.join(",")}`); current = k400Status({ ...flags(), disabled: keys }); return keys; };
  inner.setGesture = async (id: number, on: boolean) => { writes.push(`gesture ${id} ${on}`); if (id === 45) current = k400Status({ ...flags(), natural: on }); return on; };
  inner.setPointerSpeed = async (value: number) => { writes.push(`speed ${value}`); current = k400Status({ ...flags(), speed: value }); return value; };
  inner.watchLink = (listener: (online: boolean) => void) => { link = listener; return () => { link = () => undefined; }; };
  function flags() {
    const state = current.logitech!;
    return { fn: state.fnInversion ?? false, disabled: [...(state.disabledKeys?.disabled ?? [])], natural: state.touchpad?.gestures[0]?.enabled ?? false, speed: state.touchpad?.pointerSpeed?.value ?? 256 };
  }
  const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise(resolve => setImmediate(resolve)); };

  await client.command({ kind: "logitechFnInversion", enabled: true });
  await client.command({ kind: "logitechDisabledKeys", keys: ["capsLock", "insert"] });
  await client.command({ kind: "logitechGesture", gesture: 45, enabled: true });
  await client.command({ kind: "logitechPointerSpeed", value: 0x120 });
  writes.length = 0;

  const events: boolean[] = [];
  const stop = client.watchLink(online => events.push(online));
  await settle();
  // Already as remembered: nothing is written on connect, and nothing is reported.
  assert.deepEqual(writes, []);
  assert.deepEqual(events, []);

  // Switched off: reported at once, nothing written.
  link(false);
  assert.deepEqual(events, [false]);
  assert.deepEqual(writes, []);

  // Switched on: everything but the persistent gesture 34 is back to default.
  current = k400Status();
  link(true);
  await settle();
  assert.deepEqual(writes, ["fn true", "keys capsLock,insert", "gesture 45 true", "speed 288"]);
  assert.deepEqual(events, [false, true]);
  const refreshed = await client.command({ kind: "refresh" });
  assert.equal(refreshed.vendorStatus?.logitech?.fnInversion, true);

  // Back with nothing forgotten: still reported, so the host reads its status.
  writes.length = 0;
  link(true);
  await settle();
  assert.deepEqual(writes, []);
  assert.deepEqual(events, [false, true, true]);

  stop();
  current = k400Status();
  link(true);
  await settle();
  assert.deepEqual(writes, []);
  assert.deepEqual(events, [false, true, true]);
});

test("a keyboard with nothing remembered is left as it is", async (t) => {
  withMemoryStorage(t);
  const client = new LogitechKeyboardClient(device);
  const inner = driverOf(client);
  const writes: string[] = [];
  inner.readStatus = async () => k400Status({ fn: true });
  inner.setFnInversion = async () => { writes.push("fn"); return false; };
  inner.watchLink = () => () => undefined;
  const events: boolean[] = [];
  client.watchLink(online => events.push(online));
  for (let i = 0; i < 20; i += 1) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes, []);
  assert.deepEqual(events, []);
});

test("a remembered setting that cannot be read yet is retried, and stopping cancels the retry", async (t) => {
  withMemoryStorage(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise(resolve => setImmediate(resolve)); };
  const make = () => {
    const client = new LogitechKeyboardClient(device);
    const inner = driverOf(client);
    const writes: string[] = [];
    const state = { unreadable: 0 };
    let link: (online: boolean) => void = () => undefined;
    inner.readStatus = async () => {
      const status = k400Status();
      if (state.unreadable > 0 && state.unreadable--) (status.logitech as { fnInversion: boolean | null }).fnInversion = null;
      return status;
    };
    inner.setFnInversion = async (on: boolean) => { writes.push(`fn ${on}`); return on; };
    inner.watchLink = (listener: (online: boolean) => void) => { link = listener; return () => undefined; };
    return { client, writes, state, up: () => link(true) };
  };

  const first = make();
  await first.client.command({ kind: "logitechFnInversion", enabled: true });
  first.writes.length = 0;
  first.state.unreadable = 1;
  const events: boolean[] = [];
  first.client.watchLink(online => events.push(online));
  await settle();
  assert.deepEqual(first.writes, []);
  assert.deepEqual(events, []);
  t.mock.timers.tick(1_000);
  await settle();
  assert.deepEqual(first.writes, ["fn true"]);
  assert.deepEqual(events, [true]);

  const second = make();
  await second.client.command({ kind: "logitechFnInversion", enabled: true });
  second.writes.length = 0;
  second.state.unreadable = 1;
  const stop = second.client.watchLink(() => undefined);
  await settle();
  stop();
  t.mock.timers.tick(1_000);
  await settle();
  assert.deepEqual(second.writes, []);
});

test("a write made before a failed attempt still reports the keyboard back", async (t) => {
  withMemoryStorage(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise(resolve => setImmediate(resolve)); };
  const client = new LogitechKeyboardClient(device);
  const inner = driverOf(client);
  let fn = false;
  let speedUnreadable = false;
  inner.readStatus = async () => {
    const status = k400Status({ fn });
    if (speedUnreadable) {
      speedUnreadable = false;
      (status.logitech!.touchpad as { pointerSpeed: unknown }).pointerSpeed = null;
    }
    return status;
  };
  inner.setFnInversion = async (on: boolean) => { fn = on; return on; };
  inner.setPointerSpeed = async (value: number) => value;
  inner.watchLink = () => () => undefined;
  await client.command({ kind: "logitechFnInversion", enabled: true });
  await client.command({ kind: "logitechPointerSpeed", value: 256 });
  fn = false;
  speedUnreadable = true;
  const events: boolean[] = [];
  client.watchLink(online => events.push(online));
  await settle();
  t.mock.timers.tick(1_000);
  await settle();
  assert.equal(fn, true);
  assert.deepEqual(events, [true]);
});
