import assert from "node:assert/strict";
import test from "node:test";

import {
  runWLMouseDirect,
  wlmouseCoverCrop,
  wlmouseEditMacroStep,
  wlmouseGifSize,
  wlmouseMacroPartner,
  wlmouseMoveStep,
  wlmouseRemoveMacroStep,
  wlmouseStandardLodMm,
  type WLMouseDirectLock,
} from "./wlmouse.ts";
import type { WLMouseMacroEvent } from "@openmouse/protocol/wlmouse";

function lock(busy = false): WLMouseDirectLock & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    busy: () => busy,
    hold: (label) => log.push(`hold ${label}`),
    release: () => log.push("release"),
  };
}

test("a direct WLMouse write holds the lock, refreshes after the write and releases", async () => {
  const held = lock();
  const result = await runWLMouseDirect(held, "busy", "Save macro", async () => {
    held.log.push("write");
    return 7;
  }, async () => { held.log.push("refresh"); });
  assert.equal(result, 7);
  assert.deepEqual(held.log, ["hold Save macro", "write", "refresh", "release"]);
});

test("a direct WLMouse write refuses to start while the controller is busy", async () => {
  const busy = lock(true);
  let ran = false;
  await assert.rejects(runWLMouseDirect(busy, "Wait", "Upload", async () => { ran = true; }), /Wait/);
  assert.equal(ran, false);
  assert.deepEqual(busy.log, []);
});

test("a failed direct WLMouse write still releases the lock and skips the refresh", async () => {
  const held = lock();
  await assert.rejects(runWLMouseDirect(held, "busy", "Delete", async () => {
    throw new Error("nack");
  }, async () => { held.log.push("refresh"); }), /nack/);
  assert.deepEqual(held.log, ["hold Delete", "release"]);
});

test("standard lift-off mode falls back to 1 mm unless the height is a standard one", () => {
  assert.equal(wlmouseStandardLodMm("standard", 1.4), 1);
  assert.equal(wlmouseStandardLodMm("standard", 2), 2);
  assert.equal(wlmouseStandardLodMm("standard", 0.7), 0.7);
  assert.equal(wlmouseStandardLodMm("precise", 1.4), 1.4);
});

test("GIF size comes from the logical screen descriptor", () => {
  const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x40, 0x01, 0xaa, 0x00]);
  assert.deepEqual(wlmouseGifSize(gif), { width: 320, height: 170 });
  assert.equal(wlmouseGifSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0])), null);
  assert.equal(wlmouseGifSize(gif.subarray(0, 8)), null);
});

test("images are center-cropped to fill the dongle screen", () => {
  assert.deepEqual(wlmouseCoverCrop(1920, 1080, 320, 170), { x: 0, y: 30, width: 1920, height: 1020 });
  assert.deepEqual(wlmouseCoverCrop(1000, 1000, 320, 170), { x: 0, y: 234, width: 1000, height: 531 });
  assert.deepEqual(wlmouseCoverCrop(320, 170, 320, 170), { x: 0, y: 0, width: 320, height: 170 });
  assert.deepEqual(wlmouseCoverCrop(160, 85, 320, 170), { x: 0, y: 0, width: 160, height: 85 });
});

test("macro steps move one place and stay put at the ends", () => {
  assert.deepEqual(wlmouseMoveStep(["a", "b", "c"], 1, -1), ["b", "a", "c"]);
  assert.deepEqual(wlmouseMoveStep(["a", "b", "c"], 1, 1), ["a", "c", "b"]);
  assert.deepEqual(wlmouseMoveStep(["a", "b", "c"], 0, -1), ["a", "b", "c"]);
  assert.deepEqual(wlmouseMoveStep(["a", "b", "c"], 2, 1), ["a", "b", "c"]);
});

test("macro down and up steps stay paired when edited or removed", () => {
  const events: WLMouseMacroEvent[] = [
    { type: "keyDown", keyCode: 0x04 },
    { type: "keyDown", keyCode: 0x04 },
    { type: "keyUp", keyCode: 0x04 },
    { type: "delay", ms: 50 },
    { type: "keyUp", keyCode: 0x04 },
    { type: "mouseDown", button: "Left" },
    { type: "mouseUp", button: "Left" },
  ];
  assert.equal(wlmouseMacroPartner(events, 0), 4);
  assert.equal(wlmouseMacroPartner(events, 2), 1);
  assert.equal(wlmouseMacroPartner(events, 3), null);
  assert.deepEqual(wlmouseEditMacroStep(events, 0, { type: "keyDown", keyCode: 0x05 }), [
    { type: "keyDown", keyCode: 0x05 },
    { type: "keyDown", keyCode: 0x04 },
    { type: "keyUp", keyCode: 0x04 },
    { type: "delay", ms: 50 },
    { type: "keyUp", keyCode: 0x05 },
    { type: "mouseDown", button: "Left" },
    { type: "mouseUp", button: "Left" },
  ]);
  assert.deepEqual(wlmouseEditMacroStep(events, 6, { type: "mouseUp", button: "Right" }).slice(5), [
    { type: "mouseDown", button: "Right" },
    { type: "mouseUp", button: "Right" },
  ]);
  assert.deepEqual(wlmouseRemoveMacroStep(events, 2), [
    { type: "keyDown", keyCode: 0x04 },
    { type: "delay", ms: 50 },
    { type: "keyUp", keyCode: 0x04 },
    { type: "mouseDown", button: "Left" },
    { type: "mouseUp", button: "Left" },
  ]);
});
