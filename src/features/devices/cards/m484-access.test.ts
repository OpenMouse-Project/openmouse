import assert from "node:assert/strict";
import test from "node:test";
import { M484_MODELS } from "@openmouse/keyboard-protocol/redragon";
import { keepM484FaultedStatus, m484Can, m484HasDiagnostics } from "./m484-access.ts";
import { availableKeyboardWorkspaceTabs } from "../workspace-tabs.ts";

test("an M484 feature is usable only when its own capability is listed", () => {
  assert.equal(m484Can({ capabilities: ["keySettings"] }, "keySettings"), true);
  assert.equal(m484Can({ capabilities: ["keySettings"] }, "keymap"), false);
  assert.equal(m484Can({}, "keySettings"), false);
  assert.equal(m484Can(null, "keySettings"), false);
  assert.equal(m484Can(undefined, "lighting"), false);
});

test("a W75 with key settings only gets no keymap or diagnostics tab", () => {
  const configuration = { keys: [{}], lighting: {} } as unknown as Parameters<typeof availableKeyboardWorkspaceTabs>[2];
  const w75 = { capabilities: ["keySettings"] };
  assert.deepEqual(availableKeyboardWorkspaceTabs("redragon", null, configuration, m484Can(w75, "keymap"), m484HasDiagnostics(w75)),
    ["overview", "performance", "lighting"]);
  const k721 = { capabilities: ["keySettings", "lighting", "pollingRate", "antiShake", "travel", "rawHall", "calibration", "restore", "keymap"] };
  assert.deepEqual(availableKeyboardWorkspaceTabs("redragon", null, configuration, m484Can(k721, "keymap"), m484HasDiagnostics(k721)),
    ["overview", "performance", "buttons", "lighting", "advanced"]);
  assert.equal(m484HasDiagnostics({ capabilities: ["travel"] }), false);
  assert.equal(m484HasDiagnostics({ capabilities: ["travel", "rawHall"] }), true);
});

test("a faulted session keeps the last M484 status only when it lists verified features", () => {
  const w75 = { capabilities: ["keySettings", "lighting", "pollingRate", "antiShake", "travel", "rawHall", "restore"] };
  assert.equal(keepM484FaultedStatus(w75), w75);
  // Kept, but its own list still hides the keymap tab.
  assert.equal(m484Can(keepM484FaultedStatus(w75), "keymap"), false);
  assert.equal(keepM484FaultedStatus({ capabilities: [] }), undefined);
  assert.equal(keepM484FaultedStatus({}), undefined);
  assert.equal(keepM484FaultedStatus(undefined), undefined);
});

test("each catalogued M484 model gets the keymap page and factory calibration only where its driver verified them", () => {
  const expected = new Map([["Redragon K721WRB", { keymap: true, calibration: true }], ["Wraith W75 V1", { keymap: true, calibration: false }]]);
  assert.deepEqual(M484_MODELS.map((model) => model.name).sort(), [...expected.keys()].sort());
  for (const model of M484_MODELS) {
    assert.deepEqual({ keymap: m484Can(model, "keymap"), calibration: m484Can(model, "calibration") }, expected.get(model.name), model.name);
  }
});
