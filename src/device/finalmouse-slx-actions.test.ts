import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as pending from "./pending-changes.ts";
import * as snapshots from "./game-profile-snapshot.ts";
import * as dpiPresets from "./dpi-presets.ts";
import * as traits from "./traits.ts";
import * as slx from "./finalmouse-slx.ts";

type Call = [string, ...number[]];

function finalmouseHarness(status: Record<string, unknown>) {
  pending.clearPendingChanges();
  const calls: Call[] = [];
  class FakeFinalmouseClient {
    device = {};
    async setClickMode(...args: number[]): Promise<void> { calls.push(["setClickMode", ...args]); }
    async setIndicatorColor(...args: number[]): Promise<void> { calls.push(["setIndicatorColor", ...args]); }
    async setDongleLedMode(...args: number[]): Promise<void> { calls.push(["setDongleLedMode", ...args]); }
  }
  const driverModules = { FinalmouseHidClient: FakeFinalmouseClient };
  const exports: any = {};
  const mocks = new Map();
  const source = readFileSync(new URL("./controller.ts", import.meta.url), "utf8").replaceAll("import.meta.env", "({ DEV: false })") + `
export function testSelectFinalmouse(client, status) { clearActiveClients(); clearPendingChanges(); active = client; activeDevice = client.device; latestDeviceStatus = status; }
export function testStatus() { return latestDeviceStatus; }
`;
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const localStorage = { getItem: () => null };
  const context = { exports, structuredClone, Date, __BUILD_CHANNEL__: "stable", __BUILD_ID__: "test", __APP_VERSION__: "test", localStorage, window: { localStorage, setTimeout: () => 1, clearTimeout() {} }, setTimeout, clearTimeout, console, require: (name: string) => {
    if (name.endsWith("pending-changes")) return pending;
    if (name.endsWith("game-profile-snapshot")) return snapshots;
    if (name.endsWith("dpi-presets")) return dpiPresets;
    if (name.endsWith("/traits")) return traits;
    if (name.endsWith("finalmouse-slx.ts")) return slx;
    if (name.endsWith("driver-classes")) return { driverModules: () => driverModules, ensureDriverModules: async () => driverModules };
    if (name.endsWith("interface-preferences")) return { loadInterfacePreferences: () => ({ locale: "en", reducedMotion: false }) };
    if (name.endsWith("i18n/index")) return { t: (_locale: string, key: string) => key, tp: (_locale: string, key: string) => key };
    if (!mocks.has(name)) mocks.set(name, new Proxy({}, { get: (target: any, key) => target[key] ??= function () {} }));
    return mocks.get(name);
  } };
  vm.runInNewContext(code, context);
  exports.testSelectFinalmouse(new FakeFinalmouseClient(), { name: "Finalmouse Starlight X", ...status });
  return {
    control: exports,
    preview: () => pending.withPendingChanges(exports.testStatus()) as Record<string, unknown>,
    staged: () => pending.pendingChanges().map((change) => change.key).sort(),
    async flash(): Promise<Call[]> {
      for (const change of pending.pendingChanges()) await change.apply();
      return calls;
    },
  };
}

const slxStatus = {
  finalmouseIsSlx: true,
  finalmouseDongleLedMode: 1,
  finalmouseClickModeL: 0,
  finalmouseClickModeR: 0,
  finalmouseClickReleaseL: 1,
  finalmouseClickReleaseR: 2,
  finalmouseClickIntentL: 1,
  finalmouseClickIntentR: 1,
};

test("an Intent toggle keeps a staged switch to analog in the same click-mode write", async () => {
  const h = finalmouseHarness(slxStatus);
  h.control.applyFinalmouseClickMode("left", 1);
  h.control.applyFinalmouseIntent("left", true);
  assert.deepEqual(h.staged(), ["finalmouse-click-mode"]);
  assert.deepEqual(await h.flash(), [["setClickMode", 1, 0, 1, 2, 0, 1]]);
});

test("chained mode, Intent and release edits preview and write the combined click state", async () => {
  const h = finalmouseHarness(slxStatus);
  h.control.applyFinalmouseClickMode("left", 1);
  h.control.applyFinalmouseIntent("right", true);
  h.control.applyFinalmouseRelease("left", 0);
  assert.deepEqual(h.staged(), ["finalmouse-click-mode"]);
  const preview = h.preview();
  assert.deepEqual(
    [preview.finalmouseClickModeL, preview.finalmouseClickModeR, preview.finalmouseClickReleaseL, preview.finalmouseClickReleaseR, preview.finalmouseClickIntentL, preview.finalmouseClickIntentR],
    [1, 0, 0, 2, 1, 0],
  );
  assert.deepEqual(await h.flash(), [["setClickMode", 1, 0, 0, 2, 1, 0]]);
});

test("both-switch Intent sets both sides and carries the current release points", async () => {
  const h = finalmouseHarness(slxStatus);
  h.control.applyFinalmouseIntentBoth(true);
  assert.deepEqual(await h.flash(), [["setClickMode", 0, 0, 1, 2, 0, 0]]);
});

test("a one-side Intent toggle stages nothing when the other side is unknown", () => {
  const h = finalmouseHarness({ ...slxStatus, finalmouseClickIntentR: null });
  h.control.applyFinalmouseIntent("left", true);
  assert.deepEqual(h.staged(), []);
});

test("click mode writes carry intent only when both sides are known", async () => {
  const h = finalmouseHarness({ ...slxStatus, finalmouseClickIntentR: null });
  h.control.applyFinalmouseClickMode("right", 1);
  assert.deepEqual(await h.flash(), [["setClickMode", 0, 1, 1, 2, undefined, undefined]]);
});

test("LED mode and custom color staged together both get written", async () => {
  const h = finalmouseHarness(slxStatus);
  h.control.applyFinalmouseSetting("dongleLed", 2);
  h.control.applyFinalmouseIndicatorColor(255, 16, 0);
  assert.deepEqual(h.staged(), ["finalmouse-dongle-led", "finalmouse-indicator-color"]);
  const calls = await h.flash();
  assert.deepEqual(calls.find(([method]) => method === "setIndicatorColor"), ["setIndicatorColor", 255, 16, 0]);
  assert.equal(calls.length, 2);
});
