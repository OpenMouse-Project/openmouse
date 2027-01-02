import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import vm from "node:vm";
import ts from "typescript";
import * as pending from "./pending-changes.ts";
import * as feedback from "./workspace-feedback.ts";
import * as traits from "./traits.ts";
import * as profiles from "./game-profile-snapshot.ts";
import * as sharedModels from "./shared-models.ts";
import * as dpiPresets from "./dpi-presets.ts";
import { x3Fixture, x3PreviewClient } from "./preview/attack-shark-x3.ts";

function controllerHarness() {
  pending.clearPendingChanges();
  const exports: any = {};
  const mocks = new Map();
  const source = readFileSync(new URL("./controller.ts", import.meta.url), "utf8")
    .replaceAll("import.meta.env", "({ DEV: false })") + `
export { activateClient, refreshStatus, showDisconnectedState };
export function testFeedback() { return workspaceFeedback; }
export function testDraftKeys() { return gameProfileDraft ? [...gameProfileDraft.keys] : []; }
export function testStatus() { return latestDeviceStatus; }
export function testDpiOptions() { return dpiOptions; }
applyStatus = (status) => { latestDeviceStatus = status; };
refreshSidebar = async () => {};
startAutomaticRefresh = () => {};
`;
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const localStorage = { getItem: () => null, setItem() {} };
  const modules = new Proxy<Record<PropertyKey, unknown>>({}, {
    get: (target, key) => key === "then" ? undefined : target[key] ??= function () {},
  });
  vm.runInNewContext(code, {
    exports, structuredClone, document: {}, localStorage,
    __BUILD_CHANNEL__: "stable", __BUILD_ID__: "test", __APP_VERSION__: "test",
    navigator: { locks: { request: async (_name: string, _options: object, read: (lock: object) => unknown) => read({}) } },
    window: { localStorage, setTimeout: () => 1, clearTimeout() {} },
    require(name: string) {
      if (name === "@openmouse/protocol/xiaomi") return { XIAOMI_BUTTON_NAMES: [] };
      if (name.endsWith("game-profile-snapshot")) return profiles;
      if (name.endsWith("shared-models")) return sharedModels;
      if (name.endsWith("dpi-presets")) return dpiPresets;
      if (name.endsWith("pending-changes")) return pending;
      if (name.endsWith("workspace-feedback.ts")) return feedback;
      if (name.endsWith("/traits")) return traits;
      if (name.endsWith("driver-classes")) {
        return { driverModules: () => modules, ensureDriverModules: async () => modules };
      }
      if (name.endsWith("interface-preferences")) return { loadInterfacePreferences: () => ({ locale: "en", reducedMotion: true }) };
      if (name.endsWith("i18n/index")) return { t: (_locale: string, key: string) => key, tp: (_locale: string, key: string) => key };
      if (!mocks.has(name)) mocks.set(name, new Proxy({}, { get: (target: any, key) => target[key] ??= function () {} }));
      return mocks.get(name);
    },
  });
  return exports;
}

function receiverStatus(ready: boolean, dpi = 0) {
  return { name: "Attack Shark X11", dpi, ui: { x11ConfigurationAvailable: true, x11AutoReadReady: ready } };
}

test("X11 loads automatically on connect and shares that read with an explicit request", async () => {
  const control = controllerHarness();
  let reads = 0;
  let dpi = 0;
  let finish = () => {};
  const reading = new Promise<void>((resolve) => { finish = resolve; });
  const client = {
    device: {},
    getDpiOptions: () => [800],
    readStatus: async () => receiverStatus(true, dpi),
    async readX11Configuration() {
      reads++;
      await reading;
      dpi = 800;
      return receiverStatus(true, dpi);
    },
  };

  await control.activateClient(client);
  assert.equal(reads, 1);
  const explicitLoad = control.loadX11Settings();
  finish();
  assert.equal(await explicitLoad, true);
  assert.equal(control.testStatus().dpi, 800);
  await control.refreshStatus();
  await control.refreshStatus();
  assert.equal(reads, 1);

  control.showDisconnectedState();
  await control.activateClient(client);
  await setImmediate();
  assert.equal(reads, 2);
});

test("X11 waits for receiver activity and leaves a failed connection read available for manual retry", async () => {
  const control = controllerHarness();
  let ready = false;
  let reads = 0;
  const client = {
    device: {},
    getDpiOptions: () => [800],
    readStatus: async () => receiverStatus(ready),
    async readX11Configuration() {
      if (++reads === 1) throw new Error("Receiver timed out");
      return receiverStatus(ready, 800);
    },
  };

  await control.activateClient(client);
  await setImmediate();
  assert.equal(reads, 0);
  ready = true;
  await control.refreshStatus();
  await setImmediate();
  assert.equal(reads, 1);
  await control.refreshStatus();
  await setImmediate();
  assert.equal(reads, 1);
  assert.equal(await control.loadX11Settings(), true);
  assert.equal(reads, 2);
});

test("the DPI choices follow the model the loaded settings identify", async () => {
  const control = controllerHarness();
  let identified = false;
  const client = {
    device: {},
    getDpiOptions: () => identified ? [400, 18000] : [50],
    readStatus: async () => receiverStatus(false),
    async readX11Configuration() {
      identified = true;
      return receiverStatus(false, 800);
    },
  };
  await control.activateClient(client);
  assert.deepEqual([...control.testDpiOptions()], [50]);
  assert.equal(await control.loadX11Settings(), true);
  assert.deepEqual([...control.testDpiOptions()], [400, 18000]);
});

test("X3 Apply checks the actual mouse, keeps a rejected change, and confirms the retry", async () => {
  const control = controllerHarness();
  let rate = 1000;
  let readbacks = 0;
  const client = {
    device: {},
    getDpiOptions: () => x3Fixture.dpiOptions,
    readStatus: async () => ({ ...x3Fixture.status, pollingRateHz: rate }),
    setPollingRate: async (value: number) => { rate = value; },
    readX3Configuration: async () => ({ ...x3Fixture.status, pollingRateHz: ++readbacks === 1 ? 1000 : rate }),
  };
  await control.activateClient(client);
  control.applyPollingRate(500);
  assert.equal(await control.flashPendingChanges(), "failed");
  assert.equal(control.testFeedback().results[0].outcome, "different");
  assert.equal(control.testStatus().pollingRateHz, 1000);
  assert.equal(pending.withPendingChanges(control.testStatus()).pollingRateHz, 500);
  assert.equal(await control.flashPendingChanges(), "written");
  assert.equal(control.testFeedback().results[0].outcome, "confirmed");
  assert.equal(control.testStatus().pollingRateHz, 500);
  assert.equal(pending.hasPendingChanges(), false);
  assert.equal(readbacks, 2);
});

test("an X3 polling echo stays unconfirmed and can be sent again", async () => {
  const control = controllerHarness();
  let rate = 1000;
  const client = {
    device: {},
    getDpiOptions: () => x3Fixture.dpiOptions,
    readStatus: async () => ({ ...x3Fixture.status, pollingRateHz: rate }),
    setPollingRate: async (value: number) => { rate = value; },
  };
  await control.activateClient(client);
  control.applyPollingRate(500);
  assert.equal(await control.flashPendingChanges(), "written");
  assert.equal(control.testFeedback().results[0].outcome, "sent");
  assert.ok(feedback.readUnavailable(control.testStatus(), control.testFeedback(), "polling-rate"));
  control.applyPollingRate(500);
  assert.equal(pending.hasPendingChanges(), true);
  assert.equal(await control.flashPendingChanges(), "written");
  assert.ok(control.testFeedback().previousUnavailable.includes("polling-rate"));
});

test("X3 hardware tests restore after a rejected read and require fresh proof of restoration", async () => {
  for (const confirmRestore of [true, false]) {
    const control = controllerHarness();
    const rates: number[] = [];
    const readStatus = async () => ({ ...x3Fixture.status, pollingRateHz: rates.at(-1) ?? 1000 });
    await control.activateClient({
      device: {}, getDpiOptions: () => x3Fixture.dpiOptions, readStatus,
      setPollingRate: async (rate: number) => { rates.push(rate); },
      readX3Configuration: async () => {
        if (rates.length === 1 || !confirmRestore) throw new Error("Read timed out");
        return readStatus();
      },
    });
    const result = await control.flashHardwareTestSetting(control.getGameProfileOwner(), {
      currentRaw: 1000, targetRaw: 500,
      stageTarget: () => control.applyPollingRate(500),
      stageRestore: () => control.applyPollingRate(1000, { force: true }),
      read: (status: { pollingRateHz: number } | null) => status?.pollingRateHz,
    });
    assert.deepEqual(rates, [500, 1000]);
    assert.equal(result, confirmRestore ? "writeUnconfirmed" : "restoreUnconfirmed");
    assert.equal(pending.hasPendingChanges(), false);
    if (!confirmRestore) {
      control.applyPollingRate(250);
      assert.equal(await control.flashPendingChanges(), "failed");
      assert.deepEqual(rates, [500, 1000]);
      control.revertPendingChanges();
    }
  }
});

test("retrying X3 button defaults preserves later remaps even when only one write failed", async () => {
  for (const rejectRemap of [true, false]) {
    const control = controllerHarness();
    const writes: string[] = [];
    const defaults = x3Fixture.status.defaultButtonMappings;
    // A remap can also match the live value that defaults are about to erase.
    let buttons = { ...defaults, Forward: "Off", Back: rejectRemap ? defaults.Back : "Mute" };
    const readStatus = async () => ({ ...x3Fixture.status, buttonMappings: { ...buttons } });
    await control.activateClient({
      device: {}, getDpiOptions: () => x3Fixture.dpiOptions, readStatus, readX3Configuration: readStatus,
      resetButtonMappings: async () => {
        writes.push("defaults");
        if (writes.length > 1) buttons = { ...defaults };
      },
      setButtonMapping: async (button: "Back", action: string) => {
        writes.push(button);
        if (rejectRemap && writes.length === 2) throw new Error("Remap failed");
        buttons[button] = action;
      },
    });
    control.restoreDefaultButtonMappings();
    control.applyDeviceButtonMapping("Back", "Mute");
    assert.equal(await control.flashPendingChanges(), rejectRemap ? "failed" : "partial");
    assert.deepEqual(pending.pendingChanges().map(c => c.key), ["button-defaults", "button-Back"]);
    assert.equal(pending.withPendingChanges(control.testStatus()).buttonMappings?.Back, "Mute");
    assert.equal(await control.flashPendingChanges(), "written");
    assert.deepEqual(writes, ["defaults", "Back", "defaults", "Back"]);
    assert.deepEqual(buttons, { ...defaults, Back: "Mute" });
    assert.equal(pending.hasPendingChanges(), false);
  }
});

test("DPI-only X3 edits stay uncertain on the written stage after a physical switch", async () => {
  const control = controllerHarness();
  const { readX3Configuration, ...client } = x3PreviewClient();
  const mouse = {
    ...client, pollIntervalMs: 1000, getDpiOptions: () => x3Fixture.dpiOptions,
    setDpi: async (dpi: number) => client.setDpiStageValue(0, dpi),
  };
  await control.activateClient(mouse);
  assert.ok(control.applyDpiValue(1200));
  assert.equal(await control.flashPendingChanges(), "written");
  const unavailable = (key: string) => feedback.readUnavailable(control.testStatus(), control.testFeedback(), key);
  assert.ok(unavailable("dpi"));
  assert.ok(unavailable("dpi-stage-0"));
  await client.setActiveDpiStage(1);
  await control.refreshStatus(true);
  assert.equal(control.testStatus().activeDpiStage, 1);
  assert.ok(unavailable("dpi-stage-0"));
  assert.ok(!unavailable("dpi") && !unavailable("dpi-stage-1"));
  control.applyDpiStageValue(0, 1200);
  assert.ok(pending.isPendingChange("dpi-stage-0"));
  Object.assign(mouse, { readX3Configuration });
  assert.equal(await control.flashPendingChanges(), "written");
  assert.ok(!unavailable("dpi-stage-0"));
});

test("X3 echo-only settings can be staged again and retain the proposed color across writes", async () => {
  const control = controllerHarness();
  const client = x3PreviewClient();
  await control.activateClient({ ...client, readX3Configuration: undefined, getDpiOptions: () => x3Fixture.dpiOptions });
  const stage = () => {
    control.applyPulsarValue("sleep", 60);
    control.applyDeepSleep(20);
    control.applyPulsarValue("debounce", 6);
    control.applyDeviceButtonMapping("Back", "Mute");
    control.applyDpiStageColor(0, "#abcdef");
  };
  stage();
  assert.equal(await control.flashPendingChanges(), "written");
  control.applyPollingRate(500);
  assert.equal(await control.flashPendingChanges(), "written");
  assert.equal(control.testFeedback().proposedColors["dpi-stage-color-0"], "#abcdef");
  stage();
  assert.deepEqual(pending.pendingChanges().map(c => c.key),
    ["sleep", "deep-sleep", "debounce", "button-Back", "dpi-stage-color-0"]);
  control.revertPendingChanges();
  control.restoreDefaultButtonMappings();
  assert.equal(await control.flashPendingChanges(), "written");
  assert.ok(feedback.readUnavailable(control.testStatus(), control.testFeedback(), "button-Back"));
  control.applyDeviceButtonMapping("Back", x3Fixture.status.defaultButtonMappings.Back);
  assert.ok(pending.isPendingChange("button-Back"));
  control.revertPendingChanges();
});

test("X3 generic DPI refuses a physical stage switch while Apply is waiting", async () => {
  const control = controllerHarness();
  const client = x3PreviewClient();
  const writes: number[] = [];
  await control.activateClient({
    ...client, getDpiOptions: () => x3Fixture.dpiOptions,
    setDpi: async () => { writes.push((await client.readStatus()).activeDpiStage!); },
    setDpiStageValue: async (stage: number) => { writes.push(stage); },
  });
  control.applyDpiValue(1200);
  const running = control.flashPendingChanges();
  await client.setActiveDpiStage(1);
  assert.equal(await running, "failed");
  assert.deepEqual(writes, []);
  assert.ok(pending.isPendingChange("dpi"));
  assert.equal(control.testFeedback().results[0].outcome, "failed");
  assert.equal(await control.flashPendingChanges(), "failed");
  assert.deepEqual(writes, []);
});

test("X3 generic DPI follows an earlier staged selection and marks only that slot uncertain", async () => {
  const control = controllerHarness();
  const client = x3PreviewClient();
  await control.activateClient({
    ...client, getDpiOptions: () => x3Fixture.dpiOptions, readX3Configuration: undefined,
    setDpi: async (dpi: number) => client.setDpiStageValue((await client.readStatus()).activeDpiStage!, dpi),
  });
  control.applyActiveDpiStage(1);
  control.applyDpiValue(1200);
  assert.equal(await control.flashPendingChanges(), "written");
  assert.deepEqual((await client.readStatus()).dpiStages?.slice(0, 2), [800, 1200]);
  assert.ok(control.testFeedback().uncertain.includes("dpi-stage-1"));
  assert.ok(!control.testFeedback().uncertain.includes("dpi-stage-0"));
});

test("a rejected X3 DPI import stays pending after the active slot is removed", async () => {
  const control = controllerHarness();
  const client = x3PreviewClient();
  await client.setActiveDpiStage(5);
  let reject = true;
  const write = async (stage: number, dpi: number) => {
    if (!reject) await client.setDpiStageValue(stage, dpi);
  };
  await control.activateClient({
    ...client, getDpiOptions: () => x3Fixture.dpiOptions,
    setDpi: async (dpi: number) => write((await client.readStatus()).activeDpiStage!, dpi),
    setDpiStageValue: write,
  });
  control.applyDpiStageCount(2);
  control.applyDpiValue(1200);
  assert.equal(await control.flashPendingChanges(), "partial");
  assert.equal(control.testStatus().dpi, 1600);
  assert.equal(control.testFeedback().results.find((r: { key: string }) => r.key === "dpi").outcome, "different");
  assert.deepEqual(pending.pendingChanges().map(c => c.key), ["dpi"]);
  assert.equal(pending.withPendingChanges(control.testStatus()).dpi, 1200);
  reject = false;
  assert.equal(await control.flashPendingChanges(), "written");
  assert.deepEqual(control.testStatus().dpiStages, [800, 1200]);
});

test("a saved X3 draft remembers equal settings without adding device writes", async () => {
  const control = controllerHarness();
  const client = x3PreviewClient();
  await control.activateClient({ ...client, getDpiOptions: () => x3Fixture.dpiOptions });
  assert.ok(control.beginGameProfileDraft({
    sleepTimeout: 300, deepSleepMinutes: 30, debounceMs: 4, buttonMappings: { Back: "Backward" },
  }));
  assert.equal(pending.hasPendingChanges(), false);
  assert.deepEqual([...control.testDraftKeys()].sort(), ["button-Back", "debounce", "deep-sleep", "sleep"]);
  control.resetGameProfileDraft({ sleepTimeout: 300 });
  assert.deepEqual([...control.testDraftKeys()], ["sleep"]);
  control.endGameProfileDraft();
  assert.deepEqual([...control.testDraftKeys()], []);
});

for (const reject of ["dpi", "selection"] as const) {
  test(`X3 verifies the original DPI slot when a later selection is staged and ${reject} is rejected`, async () => {
    const control = controllerHarness();
    const client = x3PreviewClient();
    const calls: string[] = [];
    let retry = false;
    await control.activateClient({
      ...client, getDpiOptions: () => x3Fixture.dpiOptions,
      setDpiStageValue: async (stage: number, value: number) => {
        calls.push(`dpi-${stage}`);
        if (retry || reject !== "dpi") await client.setDpiStageValue(stage, value);
      },
      setActiveDpiStage: async (stage: number) => {
        calls.push(`select-${stage}`);
        if (retry || reject !== "selection") await client.setActiveDpiStage(stage);
      },
    });
    control.applyGameProfileSnapshot({ dpi: 1200, activeDpiStage: 1 }, true);
    assert.equal(await control.flashPendingChanges(), "partial");
    const [dpi, selection] = control.testFeedback().results;
    assert.equal(dpi.reading, "dpi-stage-0");
    assert.equal(dpi.outcome, reject === "dpi" ? "different" : "confirmed");
    assert.equal(selection.outcome, reject === "selection" ? "different" : "confirmed");
    assert.deepEqual(pending.pendingChanges().map(c => c.key), [reject === "dpi" ? "dpi" : "dpi-active-stage"]);
    const preview = pending.withPendingChanges(control.testStatus());
    assert.deepEqual(preview.dpiStages?.slice(0, 2), [1200, 1600]);
    assert.equal(preview.dpi, 1600);
    retry = true;
    assert.equal(await control.flashPendingChanges(), "written");
    assert.deepEqual(calls, ["dpi-0", "select-1", reject === "dpi" ? "dpi-0" : "select-1"]);
    assert.deepEqual(control.testStatus().dpiStages.slice(0, 2), [1200, 1600]);
    assert.equal(control.testStatus().activeDpiStage, 1);
    assert.equal(pending.hasPendingChanges(), false);
  });
}

test("X3 stage edits supersede a generic DPI proposal only on the same slot", async () => {
  const control = controllerHarness();
  await control.activateClient({ ...x3PreviewClient(), getDpiOptions: () => x3Fixture.dpiOptions });
  control.applyDpiValue(1200);
  control.applyDpiStageValue(1, 1800);
  control.applyDpiStageValue(0, 800);
  assert.deepEqual(pending.pendingChanges().map(c => c.key), ["dpi-stage-1"]);
  control.applyDpiStageValue(0, 950);
  control.applyDpiValue(1250);
  assert.deepEqual(pending.pendingChanges().map(c => c.key), ["dpi-stage-1", "dpi"]);
  assert.equal(await control.flashPendingChanges(), "written");
  assert.deepEqual(control.testStatus().dpiStages.slice(0, 2), [1250, 1800]);
});
