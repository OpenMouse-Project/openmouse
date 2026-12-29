import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { connectionLink, connectionText } from "../i18n/index.ts";
import * as pending from "./pending-changes.ts";
import * as snapshots from "./game-profile-snapshot.ts";
import * as dpiPresets from "./dpi-presets.ts";
import * as traits from "./traits.ts";
import * as slx from "./finalmouse-slx.ts";
import * as feedback from "./workspace-feedback.ts";

type Call = [string, ...number[]];

const source = readFileSync(new URL("./controller.ts", import.meta.url), "utf8").replaceAll("import.meta.env", "({ DEV: false })") + `
export function testSelectFinalmouse(client, status) { clearActiveClients(); clearPendingChanges(); active = client; activeDevice = client.device; latestDeviceStatus = status; }
export function testStatus() { return latestDeviceStatus; }
export function testRefresh(status) { applyStatus(status); }
export function testToasts() { return toasts; }
export function testFeedback() { return workspaceFeedback; }
export function testInstant() { interfacePreferences.instantFlash = true; }
export function testManualBatch() { return manualFlashBatch; }
`;
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

function finalmouseHarness(status: Record<string, unknown>) {
  pending.clearPendingChanges();
  const calls: Call[] = [];
  const replies = {
    error: "",
    status: null as Record<string, unknown> | null,
    before: status,
    click: undefined as Record<string, unknown> | null | undefined,
    travelError: false,
    stream: undefined as undefined | ((sample: unknown) => void),
  };
  class FakeFinalmouseClient {
    device = {};
    onTmrTravel(listener: (sample: unknown) => void) {
      replies.stream = listener;
      return () => { replies.stream = undefined; };
    }
    async setClickMode(...args: number[]): Promise<void> {
      calls.push(["setClickMode", ...args]);
      if (replies.error) throw Object.assign(new Error("write failed"), { name: replies.error });
    }
    async setTmrActuation(...args: number[]): Promise<void> {
      calls.push(["setTmrActuation", ...args]);
      if (replies.travelError) throw new Error("travel failed");
    }
    getClickReadback() {
      if (!calls.some(([name]) => name === "setClickMode")) return replies.before;
      if (replies.click !== undefined) return replies.click;
      const [, finalmouseClickModeL, finalmouseClickModeR, finalmouseClickReleaseL,
        finalmouseClickReleaseR, finalmouseClickIntentL, finalmouseClickIntentR] = calls.at(-1)!;
      return { finalmouseClickModeL, finalmouseClickModeR, finalmouseClickReleaseL,
        finalmouseClickReleaseR, finalmouseClickIntentL, finalmouseClickIntentR };
    }
    async readStatus() {
      if (!replies.status) throw new Error("No status");
      return replies.status;
    }
    async setProfileEnabled(n: number, value: boolean) { calls.push(["enable", n, Number(value)]); }
    async setProfileName(n: number, value: string) { calls.push(["rename", n, new TextEncoder().encode(value).length]); }
    async setActiveProfile(n: number) { calls.push(["switch", n]); }
    async setTournamentScrollMode(n: number) { calls.push(["scroll", n]); }
    async setIndicatorColor(...args: number[]): Promise<void> { calls.push(["setIndicatorColor", ...args]); }
    async setDongleLedMode(...args: number[]): Promise<void> { calls.push(["setDongleLedMode", ...args]); }
  }
  const driverModules = { FinalmouseHidClient: FakeFinalmouseClient };
  const exports: any = {};
  const mocks = new Map();
  const localStorage = { getItem: () => null };
  const context = { exports, TextEncoder, document: { title: "" }, structuredClone, Date, __BUILD_CHANNEL__: "stable", __BUILD_ID__: "test", __APP_VERSION__: "test", localStorage, window: { localStorage, setTimeout: () => 1, clearTimeout() {} }, setTimeout, clearTimeout, console, require: (name: string) => {
    if (name.endsWith("pending-changes")) return pending;
    if (name.endsWith("game-profile-snapshot")) return snapshots;
    if (name.endsWith("dpi-presets")) return dpiPresets;
    if (name.endsWith("/traits")) return traits;
    if (name.endsWith("finalmouse-slx.ts")) return slx;
    if (name.endsWith("workspace-feedback.ts")) return feedback;
    if (name.endsWith("driver-classes")) return { driverModules: () => driverModules, ensureDriverModules: async () => driverModules };
    if (name.endsWith("interface-preferences")) return { loadInterfacePreferences: () => ({ locale: "en", reducedMotion: true }) };
    if (name.endsWith("i18n/index")) return { connectionLink, connectionText, t: (_locale: string, key: string) => key, tp: (_locale: string, key: string) => key };
    if (!mocks.has(name)) mocks.set(name, new Proxy({}, { get: (target: any, key) => target[key] ??= function () {} }));
    return mocks.get(name);
  } };
  vm.runInNewContext(code, context);
  exports.testSelectFinalmouse(new FakeFinalmouseClient(), { name: "Finalmouse Starlight X", ...status });
  return {
    control: exports, calls, replies,
    preview: () => pending.withPendingChanges(exports.testStatus()) as Record<string, unknown>,
    staged: () => pending.pendingChanges().map((change) => change.key).sort(),
    async flash(): Promise<Call[]> {
      for (const group of pending.pendingChangeBatches()) await group.at(-1)!.apply();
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

const ready = {
  name: "Finalmouse Starlight X", brand: "Finalmouse", dpi: 800, pollingRateHz: 8000, batteryPercent: null,
  ...slxStatus,
  finalmouseProfileActive: 1,
  finalmouseUltraclickSupported: true,
  finalmouseClickModeL: 1, finalmouseClickModeR: 1,
  finalmouseClickIntentL: 1, finalmouseClickIntentR: 0,
  finalmouseTmrThrL: 20, finalmouseTmrThrR: 15,
  finalmouseTmrHystL: 220, finalmouseTmrHystR: 200,
};

test("Ultraclick is independent of the analog threshold and retains the stored Intent preference", async () => {
  assert.equal(slx.slxClickChoice(1, 0), 1);
  assert.equal(slx.slxClickChoice(1, 255), 1);
  assert.equal(slx.slxClickChoice(0, 3), 0);
  const h = finalmouseHarness({ ...ready, finalmouseTmrThrR: 10 });
  assert.equal(slx.slxHasUltraclick(h.control.testStatus(), "right"), false);
  h.control.applyFinalmouseClickMode("left", "ultraclick");
  assert.equal(slx.slxHasUltraclick(h.control.testStatus(), "left"), false);
  assert.equal(slx.slxHasUltraclick(h.preview() as any, "left"), true);
  assert.equal(h.preview().finalmouseTmrThrL, 20);
  h.control.applyFinalmouseTmrActuation("left", 0.31);
  h.control.applyFinalmouseTmrActuationBoth(0.31);
  h.control.applyFinalmouseIntentBoth(false);
  h.control.applyFinalmouseRelease("right", 1);
  assert.deepEqual(await h.flash(), [["setClickMode", 1, 1, 1, 1, 3, 0]]);
});

test("both buttons enter and leave Ultraclick independently without leaking the preset or low bit", async () => {
  const h = finalmouseHarness(ready);
  h.control.applyFinalmouseClickModeBoth("ultraclick");
  assert.deepEqual(await h.flash(), [["setClickMode", 1, 1, 1, 2, 3, 2]]);
  const g = finalmouseHarness({ ...ready, finalmouseClickIntentL: 3, finalmouseClickIntentR: 2 });
  g.control.applyFinalmouseClickMode("right", 0);
  assert.deepEqual(await g.flash(), [["setClickMode", 1, 0, 1, 2, 3, 0]]);
  const i = finalmouseHarness({ ...ready, finalmouseClickIntentL: 3, finalmouseClickIntentR: 2 });
  i.control.applyFinalmouseClickModeBoth(1);
  assert.deepEqual(await i.flash(), [["setClickMode", 1, 1, 1, 2, 1, 0]]);
});

test("manual drafts survive a temporary preset selection, then discard returns to reported state", async () => {
  const h = finalmouseHarness(ready);
  h.control.applyFinalmouseTmrActuation("left", 0.29);
  h.control.applyFinalmouseIntent("left", true);
  h.control.applyFinalmouseClickMode("left", "ultraclick");
  assert.deepEqual(h.staged(), ["finalmouse-click-mode"]);
  assert.equal(h.preview().finalmouseClickIntentL, 3);
  h.control.applyFinalmouseClickMode("left", 1);
  assert.equal(h.preview().finalmouseClickIntentL, 0);
  assert.equal(h.preview().finalmouseTmrThrL, 29);
  h.control.revertPendingChanges();
  assert.equal(h.preview().finalmouseTmrThrL, 20);
  assert.equal(h.preview().finalmouseClickIntentL, 1);
  assert.deepEqual(await h.flash(), []);
});

test("travel and mode edits preserve the opposite side and apply the lock first in either order", async () => {
  for (const presetFirst of [true, false]) {
    const h = finalmouseHarness(ready);
    if (presetFirst) h.control.applyFinalmouseClickMode("left", "ultraclick");
    h.control.applyFinalmouseTmrActuationBoth(0.26);
    h.control.applyFinalmouseTmrActuation("right", 0.28);
    h.control.applyFinalmouseRtSensitivity("left", 210);
    if (!presetFirst) h.control.applyFinalmouseClickMode("left", "ultraclick");
    assert.deepEqual(await h.flash(), [
      ["setClickMode", 1, 1, 1, 2, 3, 0],
      ["setTmrActuation", 0.20, 0.28, 210, 200],
    ]);
  }
  const g = finalmouseHarness({ ...ready, finalmouseClickIntentL: 3 });
  g.control.applyFinalmouseRtSensitivityBoth(230);
  g.control.applyFinalmouseClickMode("left", 1);
  g.control.applyFinalmouseTmrActuation("left", 0.19);
  assert.deepEqual(await g.flash(), [
    ["setClickMode", 1, 1, 1, 2, 1, 0],
    ["setTmrActuation", 0.19, 0.15, 230, 230],
  ]);
});

test("incompatible SLX and missing or invalid paired data cannot stage Ultraclick", () => {
  for (const patch of [{ finalmouseIsSlx: false }, { finalmouseUltraclickSupported: undefined },
    { finalmouseUltraclickSupported: null }, { finalmouseUltraclickSupported: false },
    { finalmouseClickIntentR: null }, { finalmouseClickIntentL: 255 }, { finalmouseClickReleaseL: null },
    { finalmouseClickModeR: null }, { finalmouseTmrThrR: 0 }, { finalmouseTmrThrR: 60 }]) {
    const h = finalmouseHarness({ ...ready, ...patch });
    h.control.applyFinalmouseClickModeBoth("ultraclick");
    assert.deepEqual(h.staged(), []);
  }
  for (const patch of [{ finalmouseTmrThrR: 60 }, { finalmouseTmrThrL: null },
    { finalmouseClickIntentL: 3, finalmouseUltraclickSupported: undefined }]) {
    const h = finalmouseHarness({ ...ready, ...patch });
    h.control.applyFinalmouseRtSensitivity("left", 200);
    h.control.applyFinalmouseTmrActuation("right", 0.33);
    assert.deepEqual(h.staged(), []);
  }
});

test("a profile switch or a fresh conflicting report cannot write the stale paired settings", async () => {
  const h = finalmouseHarness(ready);
  h.control.applyFinalmouseClickMode("left", "ultraclick");
  h.control.applyFinalmouseProfileActive(2);
  assert.deepEqual(h.staged(), ["finalmouse-click-mode"]);
  h.control.testRefresh({ ...ready, finalmouseClickReleaseR: 0 });
  await assert.rejects(h.flash(), /tmr.changed/);
  assert.deepEqual(h.calls, []);
  const g = finalmouseHarness(ready);
  g.control.applyFinalmouseProfileActive(2);
  g.control.applyFinalmouseClickMode("right", "ultraclick");
  assert.deepEqual(g.staged(), ["finalmouse-profile"]);
});

test("an unconfirmed or mismatched mode leaves dependent travel unsent and raises no success toast", async () => {
  for (const error of ["FinalmouseClickUnconfirmed", "FinalmouseClickMismatch", "NetworkError"]) {
    const h = finalmouseHarness(ready);
    h.replies.error = error;
    h.control.applyFinalmouseClickMode("left", "ultraclick");
    h.control.applyFinalmouseRtSensitivityBoth(180);
    assert.equal(await h.control.flashPendingChanges(), "failed");
    assert.equal(h.control.testToasts()[0].kind, error === "FinalmouseClickUnconfirmed" ? "warning" : "error");
    assert.deepEqual(h.staged(), ["finalmouse-click-mode", "finalmouse-tmr"]);
    assert.deepEqual(h.calls, [["setClickMode", 1, 1, 1, 2, 3, 0]]);
    assert.equal(h.control.testStatus().finalmouseClickIntentL, 1);
  }
});

test("restaging travel retains the first paired report and profile as its write guard", async () => {
  for (const patch of [{ finalmouseProfileActive: 2 }, { finalmouseTmrThrR: 32 }, { finalmouseTmrHystR: 180 },
    { finalmouseClickIntentL: 3 }]) {
    const h = finalmouseHarness(ready);
    h.control.applyFinalmouseTmrActuation("left", 0.27);
    h.control.testRefresh({ ...ready, ...patch });
    h.control.applyFinalmouseRtSensitivity("left", 190);
    await assert.rejects(h.flash(), /tmr.profileFirst|tmr.changed/);
    assert.deepEqual(h.calls, []);
  }
});

test("a matching late report only reconciles the mode that was sent", async () => {
  const h = finalmouseHarness(ready);
  h.control.testInstant();
  h.replies.error = "FinalmouseClickUnconfirmed";
  h.replies.status = { ...ready, finalmouseClickIntentL: 3 };
  h.control.applyFinalmouseClickMode("left", "ultraclick");
  h.control.applyFinalmouseRtSensitivityBoth(180);
  assert.equal(await h.control.flashPendingChanges(), "partial");
  assert.deepEqual(h.staged(), ["finalmouse-tmr"]);
  assert.equal(h.control.testManualBatch(), true);
  assert.deepEqual(Array.from(h.control.testFeedback().results, (r: any) => r.outcome), ["confirmed"]);
  assert.equal(h.control.testStatus().finalmouseClickIntentL, 3);
  assert.equal(h.control.testStatus().finalmouseTmrHystL, 220);
  h.replies.status = { ...ready, finalmouseClickIntentL: 3, finalmouseTmrHystL: 180, finalmouseTmrHystR: 180 };
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.deepEqual(h.calls.at(-1), ["setTmrActuation", 0.2, 0.15, 180, 180]);
});

test("a confirmed click reply remains visible when a subsequent full refresh fails", async () => {
  const h = finalmouseHarness(ready);
  h.replies.click = { finalmouseClickIntentL: 3, finalmouseClickIntentR: 0, finalmouseClickModeL: 1,
    finalmouseClickModeR: 1, finalmouseClickReleaseL: 1, finalmouseClickReleaseR: 2 };
  h.control.applyFinalmouseClickMode("left", "ultraclick");
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.equal(h.control.testStatus().finalmouseClickIntentL, 3);
  assert.equal(h.control.testFeedback().results[0].outcome, "confirmed");
  assert.equal(h.control.testFeedback().stale, true);
  assert.deepEqual(h.staged(), []);
});

test("the driver must provide the complete matching click report before dependent writes", async () => {
  for (const click of [null, { finalmouseClickIntentL: 3 }, ready]) {
    const h = finalmouseHarness(ready);
    h.replies.click = click;
    h.control.applyFinalmouseClickMode("left", "ultraclick");
    h.control.applyFinalmouseRtSensitivityBoth(200);
    assert.equal(await h.control.flashPendingChanges(), "failed");
    assert.equal(h.control.testToasts()[0].kind, click === ready ? "error" : "warning");
    assert.deepEqual(h.staged(), ["finalmouse-click-mode", "finalmouse-tmr"]);
    assert.equal(h.calls.length, 1);
  }
});

test("a new paired report arriving between polls blocks a stale click write", async () => {
  const h = finalmouseHarness(ready);
  h.control.applyFinalmouseClickMode("left", "ultraclick");
  h.replies.before = { ...ready, finalmouseClickReleaseR: 0 };
  await assert.rejects(h.flash(), /tmr.changed/);
  assert.deepEqual(h.calls, []);
});

test("a newer full poll supersedes a matching command 31 without showing a stale success", async () => {
  for (const patch of [{ finalmouseClickIntentL: 0 }, { finalmouseClickIntentL: null }, { finalmouseProfileActive: 2 }]) {
    const h = finalmouseHarness(ready);
    h.replies.status = { ...ready, finalmouseClickIntentL: 3, ...patch };
    h.control.applyFinalmouseClickMode("left", "ultraclick");
    assert.equal(await h.control.flashPendingChanges(), "failed");
    assert.equal(h.control.testToasts()[0].kind, patch.finalmouseClickIntentL === null ? "warning" : "error");
    assert.equal(h.control.testStatus().finalmouseClickIntentL, h.replies.status.finalmouseClickIntentL);
    assert.equal(h.control.testStatus().finalmouseProfileActive, h.replies.status.finalmouseProfileActive);
    assert.deepEqual(h.staged(), ["finalmouse-click-mode"]);
    assert.equal(h.preview().finalmouseClickIntentL, 3);
    await assert.rejects(h.flash(), /tmr.profileFirst|tmr.changed|tmr.missing/);
    assert.equal(h.calls.length, 1);
  }
});

test("a rejected preset keeps the manual edits saved in its draft", async () => {
  const h = finalmouseHarness(ready);
  h.control.applyFinalmouseTmrActuation("left", 0.29);
  h.control.applyFinalmouseIntent("left", true);
  h.control.applyFinalmouseClickMode("left", "ultraclick");
  h.replies.status = ready;
  assert.equal(await h.control.flashPendingChanges(), "failed");
  h.control.applyFinalmouseClickMode("left", 1);
  assert.equal(h.preview().finalmouseClickIntentL, 0);
  assert.equal(h.preview().finalmouseTmrThrL, 29);
});

test("a contradictory poll and failed travel write leave both drafts retryable", async () => {
  const h = finalmouseHarness(ready);
  h.control.applyFinalmouseRtSensitivity("left", 210);
  h.control.applyFinalmouseClickMode("left", "ultraclick");
  h.replies.travelError = true;
  h.replies.status = ready;
  assert.equal(await h.control.flashPendingChanges(), "failed");
  assert.deepEqual(h.staged(), ["finalmouse-click-mode", "finalmouse-tmr"]);
  h.replies.travelError = false;
  h.replies.status = { ...ready, finalmouseTmrHystL: 210 };
  h.control.applyFinalmouseClickMode("left", 1);
  assert.deepEqual(h.staged(), ["finalmouse-tmr"]);
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.deepEqual(h.calls.map(([key]) => key), ["setClickMode", "setTmrActuation", "setTmrActuation"]);
});

test("a failed travel write can retry after an ordinary click edit without resending it", async () => {
  for (const [edit, patch] of [
    ["applyFinalmouseClickMode", { finalmouseClickModeL: 0 }],
    ["applyFinalmouseIntent", { finalmouseClickIntentL: 0 }],
    ["applyFinalmouseRelease", { finalmouseClickReleaseL: 0 }],
  ] as const) {
    const h = finalmouseHarness(ready);
    h.control.applyFinalmouseRtSensitivity("left", 210);
    h.control[edit]("left", edit === "applyFinalmouseIntent" ? true : 0);
    h.replies.status = { ...ready, ...patch };
    h.replies.travelError = true;
    assert.equal(await h.control.flashPendingChanges(), "partial");
    assert.deepEqual(h.staged(), ["finalmouse-tmr"]);
    h.replies.travelError = false;
    h.replies.status = { ...h.replies.status, finalmouseTmrHystL: 210 };
    assert.equal(await h.control.flashPendingChanges(), "written");
    assert.deepEqual(h.staged(), []);
    assert.deepEqual(h.calls.map(([key]) => key), ["setClickMode", "setTmrActuation", "setTmrActuation"]);
  }
});

test("an ordinary click write cannot authorize unrelated changes on travel retry", async () => {
  for (const patch of [{ finalmouseProfileActive: 2 }, { finalmouseClickReleaseR: 0 }, { finalmouseTmrThrR: 22 }]) {
    const h = finalmouseHarness(ready);
    h.control.applyFinalmouseIntent("left", true);
    h.control.applyFinalmouseRtSensitivity("left", 210);
    h.replies.status = { ...ready, finalmouseClickIntentL: 0, ...patch };
    h.replies.travelError = true;
    assert.equal(await h.control.flashPendingChanges(), "partial");
    h.replies.travelError = false;
    await assert.rejects(h.flash(), /tmr.profileFirst|tmr.changed/);
    assert.equal(h.calls.length, 2);
  }
});

test("a retry after a confirmed mode and a failed reset write preserves only the confirmed changes", async () => {
  const h = finalmouseHarness(ready);
  h.replies.status = { ...ready, finalmouseClickIntentL: 3 };
  h.replies.travelError = true;
  h.control.applyFinalmouseClickMode("left", "ultraclick");
  h.control.applyFinalmouseRtSensitivity("left", 210);
  assert.equal(await h.control.flashPendingChanges(), "partial");
  assert.deepEqual(h.staged(), ["finalmouse-tmr"]);
  assert.equal(h.control.testStatus().finalmouseTmrHystL, 220);
  h.replies.travelError = false;
  h.replies.status = { ...ready, finalmouseClickIntentL: 3, finalmouseTmrHystL: 210 };
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.deepEqual(h.staged(), []);
  assert.deepEqual(h.calls.map(([key]) => key), ["setClickMode", "setTmrActuation", "setTmrActuation"]);
});

test("a later refresh confirms an ordinary click after travel and the final poll fail", async () => {
  const h = finalmouseHarness(ready);
  h.control.applyFinalmouseIntent("left", true);
  h.control.applyFinalmouseRtSensitivity("left", 210);
  h.replies.travelError = true;
  assert.equal(await h.control.flashPendingChanges(), "partial");
  assert.deepEqual(h.staged(), ["finalmouse-click-mode", "finalmouse-tmr"]);
  const confirmed = { ...ready, finalmouseClickIntentL: 0 };
  h.control.testRefresh(confirmed);
  h.replies.travelError = false;
  h.replies.status = { ...confirmed, finalmouseTmrHystL: 210 };
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.deepEqual(h.staged(), []);
  assert.deepEqual(h.calls.map(([key]) => key), ["setClickMode", "setTmrActuation", "setTmrActuation"]);
});

test("a late Ultraclick confirmation allows only the remaining travel write on retry", async () => {
  const h = finalmouseHarness(ready);
  h.control.applyFinalmouseClickMode("left", "ultraclick");
  h.control.applyFinalmouseRtSensitivity("left", 210);
  h.replies.error = "FinalmouseClickUnconfirmed";
  assert.equal(await h.control.flashPendingChanges(), "failed");
  const confirmed = { ...ready, finalmouseClickIntentL: 3 };
  for (const patch of [{ finalmouseProfileActive: 2 }, { finalmouseClickReleaseR: 0 },
    { finalmouseClickIntentR: null }, { finalmouseTmrThrR: 22 }]) {
    h.control.testRefresh({ ...confirmed, ...patch });
    await assert.rejects(h.flash(), /tmr.profileFirst|tmr.changed|tmr.missing/);
    assert.equal(h.calls.length, 1);
  }
  h.control.testRefresh(confirmed);
  h.replies.status = { ...confirmed, finalmouseTmrHystL: 210 };
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.deepEqual(h.staged(), []);
  assert.deepEqual(h.calls, [["setClickMode", 1, 1, 1, 2, 3, 0], ["setTmrActuation", 0.2, 0.15, 210, 200]]);
});

test("restaging a click keeps the last sent pair separate from its replacement", async () => {
  const h = finalmouseHarness(ready);
  h.control.applyFinalmouseClickMode("left", "ultraclick");
  h.control.applyFinalmouseRtSensitivity("left", 210);
  h.replies.error = "FinalmouseClickUnconfirmed";
  h.replies.status = { ...ready };
  assert.equal(await h.control.flashPendingChanges(), "failed");
  h.control.applyFinalmouseRelease("left", 0);
  h.control.applyFinalmouseRelease("right", 1);
  const late = { ...ready, finalmouseClickIntentL: 3 };
  h.replies.error = "";
  for (const patch of [{ finalmouseProfileActive: 2 }, { finalmouseClickIntentR: 1 },
    { finalmouseClickReleaseR: 1 }, { finalmouseClickIntentL: null }]) {
    h.control.testRefresh({ ...late, ...patch });
    h.replies.click = { ...late, ...patch };
    await assert.rejects(h.flash(), /tmr.profileFirst|tmr.changed|tmr.missing/);
    assert.equal(h.calls.length, 1);
  }
  h.replies.click = undefined;
  h.control.testRefresh(late);
  h.replies.status = { ...late, finalmouseClickReleaseL: 0, finalmouseClickReleaseR: 1, finalmouseTmrHystL: 210 };
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.deepEqual(h.staged(), []);
  assert.deepEqual(h.calls, [
    ["setClickMode", 1, 1, 1, 2, 3, 0],
    ["setClickMode", 1, 1, 0, 1, 3, 0],
    ["setTmrActuation", 0.2, 0.15, 210, 200],
  ]);
});

const profiles = {
  ...ready, finalmouseProfileCount: 3, finalmouseProfileEnabledMask: 7, finalmouseProfileNames: { 0: "One", 1: "Two", 2: "Three" },
  finalmouseReadback: { dpi: true, pollingRateHz: true },
};

test("SLX name and enable changes stay bound to each target and need a matching device reply", async () => {
  const h = finalmouseHarness(profiles);
  h.control.applyFinalmouseProfileEnabled(1, false);
  h.control.applyFinalmouseProfileName(3, "Outside");
  h.control.applyFinalmouseProfileName(0, "水".repeat(11));
  h.control.applyFinalmouseProfileName(0, "\0hello");
  assert.deepEqual(h.staged(), []);
  h.control.applyFinalmouseProfileName(0, "水".repeat(10));
  h.control.applyFinalmouseProfileName(2, "Third");
  h.control.applyFinalmouseProfileEnabled(2, false);
  const preview = h.preview();
  assert.deepEqual(structuredClone(preview.finalmouseProfileNames), { 0: "水".repeat(10), 1: "Two", 2: "Third" });
  assert.equal(h.control.testStatus().finalmouseProfileNames[2], "Three");
  assert.equal(preview.finalmouseProfileEnabledMask, 3);
  h.replies.status = { ...profiles, finalmouseProfileNames: { 0: "水".repeat(10), 1: "Two" }, finalmouseProfileEnabledMask: 3 };
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.deepEqual(h.calls, [["rename", 0, 30], ["rename", 2, 5], ["enable", 2, 0]]);
  const results = structuredClone(h.control.testFeedback().results);
  assert.deepEqual(results.map((r: any) => [r.sector, r.outcome]), [[1, "confirmed"], [3, "sent"], [3, "confirmed"]]);
});

test("SLX switching waits for a report and keeps unrelated changes out of the switch", async () => {
  const h = finalmouseHarness({ ...profiles, finalmouseProfileEnabledMask: 3 });
  await h.control.switchWorkspaceProfile(2);
  assert.deepEqual(h.calls, []);
  h.control.applyFinalmouseSetting("tournamentScroll", 2);
  await h.control.switchWorkspaceProfile(0);
  assert.deepEqual(h.calls, []);
  h.control.revertPendingChanges();
  h.replies.status = { ...profiles, finalmouseProfileActive: 0, dpi: 1200 };
  await h.control.switchWorkspaceProfile(0);
  assert.deepEqual(h.calls, [["switch", 0]]);
  assert.equal(h.control.testStatus().dpi, 1200);
  assert.equal(h.control.testFeedback().results[0].outcome, "confirmed");
  await h.control.switchWorkspaceProfile(1);
  assert.equal(h.control.testStatus().finalmouseProfileActive, 0);
  assert.equal(h.control.testFeedback().results[0].outcome, "different");
});

test("an old Finalmouse driver's echo is only a send, and a stale profile blocks a live write", async () => {
  const h = finalmouseHarness({ ...ready, finalmouseTournamentScrollMode: 0 });
  h.control.applyFinalmouseSetting("tournamentScroll", 2);
  h.replies.status = { ...ready, finalmouseTournamentScrollMode: 2 };
  assert.equal(await h.control.flashPendingChanges(), "written");
  assert.equal(h.control.testFeedback().results[0].outcome, "sent");
  assert.equal(h.control.testFeedback().previous.finalmouseTournamentScrollMode, 0);
  assert.equal(h.control.testFeedback().proposed.status.finalmouseTournamentScrollMode, 2);
  assert.ok(feedback.readUnavailable(h.control.testStatus(), h.control.testFeedback(), "finalmouse-tournament-scroll"));
  h.control.applyFinalmouseSetting("tournamentScroll", 1);
  h.control.testRefresh({ ...ready, finalmouseProfileActive: 2 });
  assert.equal(await h.control.flashPendingChanges(), "failed");
  assert.deepEqual(h.calls, [["scroll", 2]]);
  assert.deepEqual(h.staged(), ["finalmouse-tournament-scroll"]);
});


test("SLX travel uses only valid samples from the subscribed mouse", () => {
  const h = finalmouseHarness(ready);
  const events: unknown[] = [];
  const stop = h.control.watchButtonDepth((...v: unknown[]) => events.push(v));
  const send = h.replies.stream!;
  assert.deepEqual(events, []);
  send({ lUm: 150, lValid: true, rUm: 230, rValid: false });
  send({ lUm: 0, lValid: true, rUm: 220, rValid: true });
  h.control.testSelectFinalmouse({ device: {} }, ready);
  send({ lUm: 175, lValid: true, rUm: 195, rValid: true });
  stop();
  assert.equal(h.replies.stream, undefined);
  assert.deepEqual(events, [[150, null], [0, 220]]);
  const ulx = finalmouseHarness({ ...ready, finalmouseIsSlx: false });
  ulx.control.watchButtonDepth(() => { throw new Error("ULX must not stream SLX travel"); })();
  assert.equal(ulx.replies.stream, undefined);
});
