import assert from "node:assert/strict";
import test from "node:test";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import { checkWrite, destination, liveTarget, readUnavailable, targetChanged, workspaceDevice } from "./workspace-feedback.ts";
import type { PendingChange } from "./pending-changes.ts";
import { changed, describeHits, describeSlx, shared, slxModes, slxSide, validDepth } from "../features/devices/workspace/click-values.ts";
import { valueSummary } from "../features/devices/workspace/value-summary.ts";
import { runningSlot, slotName } from "../features/devices/workspace/profile-state.ts";
import type { MouseSnapshot } from "../features/devices/workspace/controls";

const slx = {
  name: "Starlight X", brand: "Finalmouse", finalmouseIsSlx: true, dpi: 800, pollingRateHz: 8000,
  finalmouseReadback: { dpi: true, pollingRateHz: true }, finalmouseProfileActive: 0,
  finalmouseProfileNames: { 0: "One", 1: "Two" }, finalmouseProfileEnabledMask: 3,
  finalmouseClickModeL: 1, finalmouseClickModeR: 0, finalmouseClickIntentL: 0,
  finalmouseTmrThrL: 10, finalmouseTmrHystL: 220, finalmouseClickReleaseL: 0,
} as MouseStatus;
const change = (key: string) => ({ key, preview() {}, liveTarget: liveTarget(slx) }) as PendingChange;

test("only the supported mouse families get the workspace", () => {
  const named = (brand: string, name: string) => workspaceDevice({ brand, name } as MouseStatus);
  assert.equal(workspaceDevice(slx), "slx");
  assert.equal(named("Finalmouse", "UltralightX"), "ulx");
  assert.equal(named("Finalmouse", "ULX"), "ulx");
  assert.equal(named("Finalmouse", "Starlight-12"), null);
  assert.equal(named("Logitech", "PRO X 2 Superstrike"), "superstrike");
  assert.equal(named("Logitech", "PRO X3 SUPERSTRIKE"), "superstrike");
  assert.equal(named("Logitech", "PRO X SUPERLIGHT 2"), null);
  assert.equal(named("Attack Shark", "X3"), null);
  assert.equal(named("Other", "PRO X 2 Superstrike"), null);
  assert.equal(workspaceDevice(null), null);
});

test("absent, stale and mismatched readings never promote a successful send to a confirmation", () => {
  const partial = { ...slx, finalmouseReadback: { dpi: false, pollingRateHz: true } };
  assert.equal(checkWrite(change("dpi"), slx, partial), "sent");
  assert.equal(checkWrite(change("polling-rate"), slx, partial), "confirmed");
  assert.equal(checkWrite(change("dpi"), slx, { ...slx, dpi: 1600 }), "different");
  assert.equal(checkWrite(change("dpi"), slx, null), "sent");
  for (const ui of [{ valuesVerified: false }, { settingsReady: false }]) {
    const defaults = { ...slx, ui } as MouseStatus;
    assert.equal(checkWrite(change("dpi"), slx, defaults), "sent");
    assert.equal(readUnavailable(defaults, undefined, "dpi"), true);
  }
  assert.equal(checkWrite(change("dpi"), slx, { ...slx, finalmouseProfileActive: 1 }), "sent");
  assert.equal(checkWrite(change("finalmouse-click-mode"), slx, { ...slx, finalmouseClickIntentL: null }), "sent");
  assert.equal(checkWrite(change("finalmouse-click-mode"), slx, { ...slx, finalmouseClickIntentL: 2 }), "different");
  assert.equal(checkWrite(change("finalmouse-enabled-1"), slx, { ...slx, finalmouseProfileEnabledMask: 2 }), "confirmed");
  assert.equal(checkWrite(change("finalmouse-enabled-1"), slx, { ...slx, finalmouseProfileEnabledMask: 1 }), "different");
  assert.equal(checkWrite(change("finalmouse-enabled-1"), slx, { ...slx, finalmouseProfileEnabledMask: null }), "sent");
  assert.equal(checkWrite(change("finalmouse-dongle-led"), slx, slx), "sent");
  assert.equal(checkWrite(change("unknown"), slx, slx), "sent");
  assert.ok(readUnavailable(partial, undefined, "dpi"));
  assert.ok(!readUnavailable(partial, undefined, "polling-rate"));
  assert.ok(readUnavailable(slx, { results: [], stale: true }, "dpi"));
  assert.ok(readUnavailable(slx, { results: [], uncertain: ["dpi"] }, "dpi"));
});

test("an open profile and a live mouse setting are independent targets", () => {
  const s = { deviceStatus: slx, status: { ...slx, finalmouseProfileActive: 1 }, editedProfile: 1, preferences: { locale: "en" } } as MouseSnapshot;
  assert.equal(runningSlot(s), 0);
  assert.equal(slotName(s, 0), "One");
  assert.equal(runningSlot({ ...s, workspaceFeedback: { results: [], stale: true } }), null);
  const logi = { ...slx, brand: "Logitech", name: "PRO X 3 Superstrike", finalmouseIsSlx: false,
    deviceMode: "Onboard", activeProfile: 3 } as MouseStatus;
  assert.equal(runningSlot({ ...s, deviceStatus: logi }), 3);
  assert.equal(runningSlot({ ...s, deviceStatus: { ...logi, deviceMode: "Host" } }), "host");
  assert.equal(runningSlot({ ...s, deviceStatus: { ...logi, deviceMode: "Unknown" } }), null);
  assert.ok(targetChanged([change("dpi")], { ...slx, finalmouseProfileActive: 2 }));
  assert.ok(!targetChanged([change("dpi")], slx));
  assert.deepEqual(destination({ key: "logitech-dpi-slots", group: "logitech-profile-sector" }, 2),
    { key: "logitech-dpi-slots", destination: "onboard", sector: 2 });
  assert.equal(destination({ key: "analog-button-1" }, 2).destination, "live");
  assert.equal(destination({ key: "finalmouse-name-0" }).sector, 1);
  assert.equal(destination({ key: "logitech-host-buttons" }).destination, "bridge");
});

test("ordinary 0.10 mm never identifies Ultraclick and mechanical reset stays off", () => {
  assert.equal(slxSide(slx, "left").ultra, false);
  assert.deepEqual(describeSlx("en", slx, "left"), { press: "0.10 mm", reset: "220 µm", release: "Normal" });
  assert.equal(describeSlx("en", slx, "right").reset, "Off");
  const ultra = { ...slx, finalmouseTmrThrL: 30, finalmouseClickIntentL: 3 };
  assert.equal(describeSlx("en", ultra, "left").press, "Ultraclick");
  assert.equal(slxSide(ultra, "left").steps, 10);
  assert.equal(slxSide(ultra, "left").intent, true);
  assert.equal(valueSummary("en", "dpi", { status: slx }), "800 DPI");
  assert.equal(valueSummary("en", "finalmouse-profile", { status: slx }), "Profile 1");
  assert.match(valueSummary("en", "finalmouse-click-mode", { status: ultra }), /Ultraclick/);
});

test("incomplete analog mode reports never imply manual actuation or Ultraclick", () => {
  for (const flag of [null, undefined, 7]) {
    const partial = { ...slx, finalmouseClickIntentL: flag, finalmouseUltraclickSupported: true };
    assert.equal(slxSide(partial, "left").mode, null);
    assert.equal(describeSlx("en", partial, "left").press, null);
    assert.equal(slxSide(partial, "right").mode, 0);
  }
  const legacy = { ...slx, finalmouseClickIntentL: null, finalmouseUltraclickSupported: false };
  assert.equal(slxSide(legacy, "left").mode, 1);
  assert.equal(describeSlx("en", legacy, "left").press, "0.10 mm");
});

test("mixed HITS, unknown flags and zero travel have distinct representations", () => {
  assert.ok(changed("both", 4, 6, 3, 6));
  assert.ok(changed("both", false, true, true, false));
  assert.ok(!changed("right", 4, 6, 3, 6));
  assert.ok(!changed("left", 3, 4, 3, 6));
  assert.ok(!changed("both", 3, 6, 3, 6));
  assert.equal(shared("both", true, false), "mixed");
  assert.equal(shared("both", false, false), false);
  const hits = { actuation: 3, rapidTrigger: 2, haptics: 0 };
  assert.equal(describeHits("en", hits).reset, null);
  assert.equal(describeHits("en", hits).release, "Off");
  assert.equal(describeHits("en", { ...hits, rapidTriggerEnabled: false }).reset, "Off");
  assert.deepEqual(validDepth(0, 10, true), [0, 10]);
  assert.deepEqual(validDepth(11, -1, true), [null, null]);
  assert.deepEqual(validDepth(null, 185, false), [null, 185]);
  assert.deepEqual(validDepth(65535, NaN, false), [null, null]);
});

test("a shared SLX selection distinguishes unknown readings from an explicit analog draft", () => {
  const prior = { ...slx, finalmouseClickModeL: 0, finalmouseClickIntentL: null };
  const next = { ...prior, finalmouseClickModeL: 1 };
  assert.equal(slxSide(next, "left").mode, null);
  assert.equal(slxSide(next, "left", prior).mode, 1);
  assert.equal(slxModes("both", null, 0), null);
  assert.equal(slxModes("both", "ultraclick", 1), "mixed");
  assert.equal(slxModes("right", null, 0), 0);
});
