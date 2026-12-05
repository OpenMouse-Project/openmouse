import assert from "node:assert/strict";
import test from "node:test";
import { PREVIEW_KEYS, parsePreviewMode, previewsEnabled } from "./preview-modes.ts";

test("previews are enabled locally and on insiders builds only", () => {
  assert.equal(previewsEnabled("stable", true), true);
  assert.equal(previewsEnabled("insiders", false), true);
  assert.equal(previewsEnabled("stable", false), false);
});

test("preview mode accepts every explicitly supported route", () => {
  for (const key of PREVIEW_KEYS) assert.equal(parsePreviewMode(key), key);
});

test("the Angry Miao previews also answer to their model names", () => {
  assert.equal(parsePreviewMode("am30"), "angry-miao-infinity-100");
  assert.equal(parsePreviewMode("angry-miao-infinity"), "angry-miao-infinity-100");
  assert.equal(parsePreviewMode("am35"), "angry-miao-infinity-97");
  assert.equal(parsePreviewMode("am30r2"), "angry-miao-infinity-100r2");
});

test("arbitrary URL values cannot disable HID startup", () => {
  assert.equal(parsePreviewMode(null), null);
  assert.equal(parsePreviewMode(""), null);
  assert.equal(parsePreviewMode("unknown-driver"), null);
  assert.equal(parsePreviewMode("SUPERSTRIKE"), null);
});
