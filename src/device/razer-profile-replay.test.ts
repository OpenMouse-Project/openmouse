import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as pending from "./pending-changes.ts";
import * as snapshots from "./game-profile-snapshot.ts";
import * as dpiPresets from "./dpi-presets.ts";
import * as traits from "./traits.ts";

/**
 * Runs controller.ts with its imports mocked, as profile-write-ownership.test.ts
 * does, but with a driver-classes module whose RazerHidClient is a fake, so a
 * game-profile replay reaches the Razer staging path.
 */
function razerHarness(status: Record<string, unknown>, methods: Record<string, unknown> = {}) {
  pending.clearPendingChanges();
  class FakeRazerClient {
    device = {};
    async setButtonMapping(): Promise<string> { return ""; }
  }
  const driverModules = {
    RazerHidClient: FakeRazerClient,
    RAZER_BUTTON_MAPPINGS: ["Left Click", "Right Click", "Mouse Button 4", "Mouse Button 5", "Disabled"],
    RAZER_BUTTON_CONTROL_LABEL: new Proxy({}, { get: (_target, key) => String(key) }),
    RAZER_KEY_MODIFIERS: { ctrl: 1, shift: 2, alt: 4, meta: 8 },
    razerKeyLabel: () => "",
    reportRatesForDevice: () => [],
  };
  const exports: any = {};
  const mocks = new Map();
  const source = readFileSync(new URL("./controller.ts", import.meta.url), "utf8").replaceAll("import.meta.env", "({ DEV: false })") + `
export function testSelectRazer(client, status) { clearActiveClients(); clearPendingChanges(); active = client; activeDevice = client.device; latestDeviceStatus = status; }
export function testSidebarPick(shown, groups, index) { sidebarGroups = shown; return groupBySidebarIndex(groups, index); }
`;
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const localStorage = { getItem: () => null };
  const context = { exports, structuredClone, Date, __BUILD_CHANNEL__: "stable", __BUILD_ID__: "test", __APP_VERSION__: "test", localStorage, window: { localStorage, setTimeout: () => 1, clearTimeout() {} }, setTimeout, clearTimeout, console, require: (name: string) => {
    if (name.endsWith("pending-changes")) return pending;
    if (name.endsWith("game-profile-snapshot")) return snapshots;
    if (name.endsWith("dpi-presets")) return dpiPresets;
    if (name.endsWith("/traits")) return traits;
    if (name.endsWith("driver-classes")) return { driverModules: () => driverModules, ensureDriverModules: async () => driverModules };
    if (name.endsWith("interface-preferences")) return { loadInterfacePreferences: () => ({ locale: "en", reducedMotion: false }) };
    if (name.endsWith("i18n/index")) return { t: (_locale: string, key: string) => key, tp: (_locale: string, key: string) => key };
    if (!mocks.has(name)) mocks.set(name, new Proxy({}, { get: (target: any, key) => target[key] ??= function () {} }));
    return mocks.get(name);
  } };
  vm.runInNewContext(code, context);
  exports.testSelectRazer(Object.assign(new FakeRazerClient(), methods), status);
  return {
    control: exports,
    staged: () => pending.pendingChanges().map((change: { key: string }) => change.key).sort(),
  };
}

test("a Naga profile replays its own controls and media actions, and skips another model's controls", () => {
  const h = razerHarness({
    name: "Razer Naga V2 HyperSpeed",
    razerButtonControls: ["leftClick", "side10", "side12"],
    razerButtonOptions: ["Left Click", "Mouse Button 4", "Mute", "Disabled"],
    razerButtonMappings: { leftClick: "Left Click", side10: "Mouse Button 4", side12: "Disabled" },
  });
  h.control.applyGameProfileSnapshot({
    razerButtonMappings: { side10: "Disabled", side12: "Mute", mouse4: "Mouse Button 4" },
  });
  // Mute is only in the Naga's own option list, not the shared one.
  assert.deepEqual(h.staged(), ["razer-button-side10", "razer-button-side12"]);
});

test("a model that does not list its controls still replays a control whose read failed", () => {
  // The Viper's mappings dict is what answered, not what the mouse has: mouse4's
  // read failed here, and its saved mapping must still be attempted.
  const h = razerHarness({
    name: "Razer Viper V3 Pro",
    razerButtonMappings: { leftClick: "Left Click", rightClick: "Right Click" },
  });
  h.control.applyGameProfileSnapshot({ razerButtonMappings: { mouse4: "Disabled" } });
  assert.deepEqual(h.staged(), ["razer-button-mouse4"]);
});

test("a mouse that reports no Hypershift layer is asked for it only once", async () => {
  for (const answer of [async () => null, async () => { throw new Error("no layer"); }]) {
    let reads = 0;
    const h = razerHarness({ name: "Razer Basilisk V4 Pro", razerButtonLayout: true }, { readLayoutButtonActions: () => { reads += 1; return answer(); } });
    for (let opened = 0; opened < 3; opened += 1) {
      h.control.loadRazerLayoutHypershiftButtons();
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(reads, 1);
  }
});

test("switching DPI acceleration on and picking a curve keeps both changes", () => {
  const h = razerHarness({ name: "Razer Basilisk V4 Pro", dynamicSensitivityEnabled: false });
  h.control.applyDynamicSensitivityEnabled(true);
  h.control.applyDynamicSensitivityMode("jump");
  assert.deepEqual(h.staged(), ["wallhack-dynsens", "wallhack-dynsens-mode"]);
});

test("a saved custom curve is staged and written to the mouse", async () => {
  const curve = [0, 25, 50, 75, 105].map((speed) => ({ speed, gain: 1.25 }));
  const written: unknown[] = [];
  const h = razerHarness({ brand: "Razer", name: "Razer Basilisk V4 Pro", dynamicSensitivityEnabled: true, dynamicSensitivityMode: "custom" }, {
    setCustomCurve: async (points: typeof curve) => { written.push(structuredClone(points)); return points; },
  });
  h.control.applyCustomCurve(curve);
  assert.deepEqual(h.staged(), ["wallhack-curve"]);
  assert.deepEqual(structuredClone(h.control.getSnapshot().stagedCustomCurve), curve);
  await pending.pendingChanges()[0]!.apply();
  assert.deepEqual(written, [curve]);
  h.control.revertPendingChanges();
  assert.equal(h.control.getSnapshot().stagedCustomCurve, null);
});

test("a device list entry keeps pointing at its device when the groups shift", () => {
  const h = razerHarness({ name: "Razer Basilisk V4 Pro" });
  const [wired, receiver, keyboard] = [{ id: "wired" }, { id: "receiver" }, { id: "keyboard" }];
  assert.deepEqual(h.control.testSidebarPick([[wired], [keyboard]], [[wired], [receiver], [keyboard]], 1), [keyboard]);
  assert.equal(h.control.testSidebarPick([[wired], [receiver], [keyboard]], [[wired], [keyboard]], 1), undefined);
  assert.deepEqual(h.control.testSidebarPick([], [[wired], [keyboard]], 1), [keyboard]);
});
