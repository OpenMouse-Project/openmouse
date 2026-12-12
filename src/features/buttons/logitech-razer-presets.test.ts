import assert from "node:assert/strict";
import test from "node:test";
import {
  LOGITECH_PERSISTENT_OPTIONS,
  RAZER_LAYOUT_ACTION_OPTIONS,
  decodeLogitechPersistentAction,
  decodeRazerLayoutAction,
  encodeLogitechPersistentAction,
  encodeRazerLayoutAction,
  optionsWithCustom,
} from "./logitech-razer-presets.ts";

test("Logitech 0x1C00 persistent actions round-trip through preset values", () => {
  assert.equal(
    encodeLogitechPersistentAction({ remapped: false, action: { kind: "mouse", buttonMask: 8 }, label: "Back" }),
    "reset",
  );
  assert.equal(decodeLogitechPersistentAction("reset"), null);

  const keyEncoded = encodeLogitechPersistentAction({
    remapped: true,
    action: { kind: "key", modifiers: 1, usage: 6 },
    label: "Ctrl+C",
  });
  assert.equal(keyEncoded, "key:1:6");
  assert.deepEqual(decodeLogitechPersistentAction(keyEncoded), { kind: "key", modifiers: 1, usage: 6 });

  const hScrollEncoded = encodeLogitechPersistentAction({
    remapped: true,
    action: { kind: "hScroll", direction: "left" },
    label: "Scroll left",
  });
  assert.equal(hScrollEncoded, "hScroll:left");
  assert.deepEqual(decodeLogitechPersistentAction(hScrollEncoded), { kind: "hScroll", direction: "left" });

  assert.deepEqual(decodeLogitechPersistentAction("empty"), { kind: "empty" });
  assert.deepEqual(decodeLogitechPersistentAction("consumer:233"), { kind: "consumer", usage: 233 });
});

test("Razer class 0x02 structured actions round-trip through preset values", () => {
  assert.equal(encodeRazerLayoutAction({ kind: "scrollModeSwitch" }, "Scroll mode switch"), "scrollModeSwitch");
  assert.deepEqual(decodeRazerLayoutAction("scrollModeSwitch"), { kind: "scrollModeSwitch" });

  assert.equal(encodeRazerLayoutAction({ kind: "dpiClutch", x: 400, y: 400 }, "DPI clutch"), "dpiClutch:400");
  assert.deepEqual(decodeRazerLayoutAction("dpiClutch:400"), { kind: "dpiClutch", x: 400, y: 400 });
  assert.equal(encodeRazerLayoutAction({ kind: "dpiClutch", x: 400, y: 800 }, "DPI clutch"), "dpiClutch:400:800");
  assert.deepEqual(decodeRazerLayoutAction("dpiClutch:400:800"), { kind: "dpiClutch", x: 400, y: 800 });

  assert.equal(encodeRazerLayoutAction({ kind: "hypershift" }, "Hypershift"), "hypershift");
  assert.deepEqual(decodeRazerLayoutAction("hypershift"), { kind: "hypershift" });

  assert.equal(encodeRazerLayoutAction({ kind: "macroFixed", macroId: 2, repeats: 1 }, "Macro #2"), "custom:Macro #2");
  assert.equal(decodeRazerLayoutAction("custom:Macro #2"), null);
});

test("optionsWithCustom keeps custom bindings visible without duplicating presets", () => {
  const existing = optionsWithCustom(LOGITECH_PERSISTENT_OPTIONS, "mouse:8", "Back");
  assert.equal(existing.length, LOGITECH_PERSISTENT_OPTIONS.length);

  const withCustom = optionsWithCustom(RAZER_LAYOUT_ACTION_OPTIONS, "custom:Macro #2", "Macro #2");
  assert.equal(withCustom.length, RAZER_LAYOUT_ACTION_OPTIONS.length + 1);
  assert.deepEqual(withCustom[0], { value: "custom:Macro #2", label: "Macro #2" });
});
