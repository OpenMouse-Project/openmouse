import assert from "node:assert/strict";
import test from "node:test";

import { KEYBOARD_FRAME_RULES } from "../../device/keyboard-frame-rules.ts";
import type { CardAvailability } from "./cards/availability.ts";
import { M484_MODELS } from "@openmouse/keyboard-protocol/redragon";
import { availableKeyboardWorkspaceTabs, availableWorkspaceTab, availableWorkspaceTabs, hasM484KeymapPage, isRedragonK721Wrb, receiverPanel } from "./workspace-tabs.ts";

test("only the K721WRB gets the keymap page and factory calibration, which are drawn for that keyboard", () => {
  for (const model of [...M484_MODELS, { name: "Wraith W75 V1" }]) {
    const own = model.name === "Redragon K721WRB";
    const live = { model, writable: true };
    assert.equal(isRedragonK721Wrb(live), own, model.name);
    assert.equal(hasM484KeymapPage(live, undefined), own, model.name);
    assert.equal(hasM484KeymapPage(undefined, live), own, model.name);
    assert.equal(hasM484KeymapPage({ model, writable: false }, undefined), false, model.name);
  }
  assert.equal(isRedragonK721Wrb(undefined), false);
  assert.equal(hasM484KeymapPage(undefined, undefined), false);
});

test("every keyboard has an Advanced tab for its diagnostics", () => {
  const families = Object.keys(KEYBOARD_FRAME_RULES);
  assert.ok(families.length > 15);
  for (const family of families) {
    const tabs = availableKeyboardWorkspaceTabs(family);
    assert.equal(tabs.filter((tab) => tab === "advanced").length, 1, family);
    assert.equal(tabs[0], "overview", family);
  }
});

test("HB68 exposes only system mode; Wooting exposes key tuning and global settings", () => {
  assert.deepEqual(availableKeyboardWorkspaceTabs("kochi"), ["overview", "advanced"]);
  assert.deepEqual(availableKeyboardWorkspaceTabs("arbiter"), ["overview", "performance", "buttons", "lighting", "advanced"]);
  assert.deepEqual(availableKeyboardWorkspaceTabs("aula"), ["overview", "performance", "buttons", "lighting", "advanced"]);
  assert.deepEqual(availableKeyboardWorkspaceTabs("attackshark"), ["overview", "performance", "lighting", "macro", "advanced"]);
  assert.equal(availableWorkspaceTab("performance", availableKeyboardWorkspaceTabs("kochi")), "overview");
  assert.deepEqual(availableKeyboardWorkspaceTabs("keychron"), ["overview", "performance", "buttons", "profiles", "advanced"]);
  assert.deepEqual(availableKeyboardWorkspaceTabs("attackshark-r82"), ["overview", "performance", "advanced"]);
  assert.equal(availableWorkspaceTab("lighting", availableKeyboardWorkspaceTabs("keychron")), "overview");
  assert.equal(availableWorkspaceTab("advanced", availableKeyboardWorkspaceTabs("keychron")), "advanced");
  assert.deepEqual(availableKeyboardWorkspaceTabs("wooting"), ["overview", "performance", "lighting", "profiles", "advanced"]);
  assert.equal(availableWorkspaceTab("buttons", availableKeyboardWorkspaceTabs("wooting")), "overview");
  assert.equal(availableWorkspaceTab("performance", availableKeyboardWorkspaceTabs("wooting")), "performance");
  assert.ok(availableKeyboardWorkspaceTabs("wuque").includes("performance"));
  assert.ok(availableKeyboardWorkspaceTabs().includes("lighting"));
});

test("Logitech performance tabs follow the controls read from the keyboard", () => {
  const noPerformance = { pollingRateHz: null, supportedPollingRates: [], analog: null };
  assert.deepEqual(availableKeyboardWorkspaceTabs("logitech"), ["overview", "lighting", "advanced"]);
  const unavailableTabs = availableKeyboardWorkspaceTabs("logitech", noPerformance);
  assert.deepEqual(unavailableTabs, ["overview", "lighting", "advanced"]);
  assert.equal(availableWorkspaceTab("performance", unavailableTabs), "overview");

  const rates = { ...noPerformance, supportedPollingRates: [125, 1000] };
  assert.ok(!availableKeyboardWorkspaceTabs("logitech", { ...rates, pollingRateHz: 500 }).includes("performance"));
  assert.deepEqual(availableKeyboardWorkspaceTabs("logitech", { ...rates, pollingRateHz: 1000 }), [
    "overview", "performance", "lighting", "advanced",
  ]);

  for (const analog of [
    { rapidTrigger: false, keyPriority: null, capabilities: null },
    { rapidTrigger: null, keyPriority: false, capabilities: null },
  ]) {
    assert.ok(availableKeyboardWorkspaceTabs("logitech", { ...noPerformance, analog }).includes("performance"));
  }
});

test("M484 tabs appear only after live settings are available", () => {
  assert.deepEqual(availableKeyboardWorkspaceTabs("redragon"), ["overview", "advanced"]);
  const color = { r: 0, g: 0, b: 0 };
  const lighting = {
    enabled: false, effect: 2, brightness: 0, speed: 3, direction: 0, colorMode: 0,
    foreground: color, background: color, raw: [],
  };
  assert.deepEqual(availableKeyboardWorkspaceTabs("redragon", undefined, { lighting, keys: [] }), ["overview", "lighting", "advanced"]);
  const keys = [{ index: 46, mode: 0, actuationSteps: 5, secondaryActuationSteps: 5, rapidPressSteps: 1, rapidReleaseSteps: 2 }];
  assert.deepEqual(availableKeyboardWorkspaceTabs("redragon", undefined, { lighting, keys }), ["overview", "performance", "lighting", "advanced"]);
  assert.deepEqual(availableKeyboardWorkspaceTabs("redragon", undefined, { lighting, keys }, true),
    ["overview", "performance", "buttons", "lighting", "advanced"]);
});

function availability(enabled: Partial<CardAvailability>): CardAvailability {
  return new Proxy(enabled, { get: (target, property) => Reflect.get(target, property) ?? false }) as CardAvailability;
}

test("LunaFury response and wheel guard retain the Buttons tab without global debounce", () => {
  for (const field of ["lunafuryButtons", "lunafuryWheelGuard", "lunafuryBottomButton"] as const) {
    assert.deepEqual(availableWorkspaceTabs(true, availability({ [field]: true })), [
      "overview", "performance", "buttons", "advanced",
    ]);
  }
});

test("ASUS button remap retains the Buttons tab without global debounce", () => {
  assert.deepEqual(availableWorkspaceTabs(true, availability({ asusButtons: true })), [
    "overview", "performance", "buttons", "advanced",
  ]);
});

test("a connected mouse exposes only tabs backed by available controls", () => {
  assert.deepEqual(availableWorkspaceTabs(true, availability({})), ["overview", "performance", "advanced"]);
  assert.deepEqual(availableWorkspaceTabs(true, availability({ debounce: true })), [
    "overview", "performance", "buttons", "advanced",
  ]);
});

test("receiver controls get a tab inside the mouse without requiring mouse lighting", () => {
  assert.ok(availableWorkspaceTabs(true, availability({ keychronReceiver: true })).includes("receiver"));
  assert.ok(!availableWorkspaceTabs(true, availability({})).includes("receiver"));
  assert.equal(availableWorkspaceTab("receiver", availableWorkspaceTabs(true, availability({}))), "overview");
});

test("Games omits device-only bottom-button controls without hiding editable button settings", () => {
  const deviceOnly = availability({ lunafuryBottomButton: true });
  assert.equal(availableWorkspaceTabs(true, deviceOnly).includes("buttons"), true);
  assert.equal(availableWorkspaceTabs(true, deviceOnly, { gameProfile: true }).includes("buttons"), false);
  for (const field of ["lunafuryButtons", "lunafuryWheelGuard", "buttonMapping"] as const) {
    assert.equal(availableWorkspaceTabs(true, availability({
      lunafuryBottomButton: true, [field]: true,
    }), { gameProfile: true }).includes("buttons"), true);
  }
});

test("magnetic buttons put their settings under the buttons tab", () => {
  assert.deepEqual(availableWorkspaceTabs(true, availability({ magnetic: true })), [
    "overview", "performance", "buttons", "advanced",
  ]);
});

test("every profile surface retains the profiles tab", () => {
  for (const surface of ["profiles", "keychronNapeLayers", "atkProfile", "onboardProfiles", "pulsarPro"] as const) {
    assert.equal(availableWorkspaceTabs(true, availability({ [surface]: true })).includes("profiles"), true, surface);
  }
});

test("an unavailable selected tab falls back to overview", () => {
  const tabs = availableWorkspaceTabs(true, availability({}));
  assert.equal(availableWorkspaceTab("profiles", tabs), "overview");
  assert.equal(availableWorkspaceTab("performance", tabs), "performance");
});

test("the disconnected state keeps every navigation tab", () => {
  assert.deepEqual(availableWorkspaceTabs(false, availability({})), [
    "overview", "performance", "buttons", "macro", "lighting", "profiles", "advanced",
  ]);
});

test("the macro tab follows the onboard macro capability", () => {
  const tabs = availableWorkspaceTabs(true, availability({ ksnakeMacros: true }));
  assert.deepEqual(tabs, ["overview", "performance", "macro", "advanced"]);
});

test("the macro tab also follows the WALLHACK macro capability", () => {
  const tabs = availableWorkspaceTabs(true, availability({ wallhackMacros: true }));
  assert.deepEqual(tabs, ["overview", "performance", "macro", "advanced"]);
});

test("VXE R1 macro support adds the macro tab", () => {
  const tabs = availableWorkspaceTabs(true, availability({ atkButtons: true, atkMacros: true }));
  assert.deepEqual(tabs, ["overview", "performance", "buttons", "macro", "advanced"]);
});

test("M2-NEX can hide the lighting tab without changing other capabilities", () => {
  const tabs = availableWorkspaceTabs(true, availability({
    lighting: true,
    buttonMapping: true,
    ksnakeMacros: true,
  }), { hideLighting: true });
  assert.deepEqual(tabs, ["overview", "performance", "buttons", "macro", "advanced"]);
});

test("a K-snake scroll control is placed behind the Buttons tab", () => {
  const tabs = availableWorkspaceTabs(true, availability({ ksnakeScroll: true }));
  assert.deepEqual(tabs, ["overview", "performance", "buttons", "advanced"]);
});

test("the macro tab also follows the Incott macro capability", () => {
  const tabs = availableWorkspaceTabs(true, availability({ incottMacros: true }));
  assert.deepEqual(tabs, ["overview", "performance", "macro", "advanced"]);
});

test("the macro tab also follows the Xiaomi macro capability", () => {
  const tabs = availableWorkspaceTabs(true, availability({ xiaomiMacros: true }));
  assert.deepEqual(tabs, ["overview", "performance", "macro", "advanced"]);
});

test("the macro tab also follows the Redragon Impact Elite macro capability", () => {
  const tabs = availableWorkspaceTabs(true, availability({
    buttonMapping: true,
    lighting: true,
    redragonMacros: true,
  }));
  assert.deepEqual(tabs, ["overview", "performance", "buttons", "macro", "lighting", "advanced"]);
});

test("a Logitech mouse with writable onboard profiles gets Buttons, but not in a game profile", () => {
  const has = availability({ logitechButtons: true });
  assert.equal(availableWorkspaceTabs(true, has).includes("buttons"), true);
  assert.equal(availableWorkspaceTabs(true, has, { gameProfile: true }).includes("buttons"), false);
});

test("the receiver tab shows the WLMouse dongle panel ahead of the Keychron one", () => {
  assert.equal(receiverPanel(availability({ wlmouseReceiver: true })), "wlmouse");
  assert.equal(receiverPanel(availability({ wlmouseReceiver: true, keychronReceiver: true })), "wlmouse");
  assert.equal(receiverPanel(availability({ keychronReceiver: true })), "keychron");
  assert.equal(receiverPanel(availability({})), null);
  assert.ok(availableWorkspaceTabs(true, availability({ wlmouseReceiver: true })).includes("receiver"));
});

test("WLMouse onboard macros open the Macro tab", () => {
  assert.ok(availableWorkspaceTabs(true, availability({ wlmouseMacros: true })).includes("macro"));
  assert.ok(!availableWorkspaceTabs(true, availability({})).includes("macro"));
});
