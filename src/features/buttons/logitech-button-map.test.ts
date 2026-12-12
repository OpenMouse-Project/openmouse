import assert from "node:assert/strict";
import test from "node:test";

import {
  buttonMapLayoutFor,
  engravedButtonNameForProfileSlot,
  engravedButtonNumberForProfileSlot,
  listSpots,
  pictureFor,
  pictureSpots,
} from "./logitech-button-map.ts";

test("G502 X family profiles show engraved button numbers for their slots", () => {
  const expected = [1, 2, 3, 4, 6, 5, 10, 11, 9, 8, 7];
  for (const productId of [0xc099, 0xc098, 0xc095]) {
    const numbers = Array.from({ length: 11 }, (_, slot) => engravedButtonNumberForProfileSlot(slot, 0x046d, productId));
    assert.deepEqual(numbers, expected, `PID 0x${productId.toString(16)}`);
  }
});

test("G502 X paired behind a shared receiver is recognized by its model name", () => {
  assert.equal(engravedButtonNumberForProfileSlot(6, 0x046d, 0xc547, "G502 X LIGHTSPEED"), 10);
  assert.equal(engravedButtonNumberForProfileSlot(10, 0x046d, 0xc547, "G502 X PLUS"), 7);
  assert.equal(engravedButtonNumberForProfileSlot(4, 0x046d, 0xc547, "g502 x  plus wireless"), 6);
  assert.equal(engravedButtonNumberForProfileSlot(4, 0x046d, 0xc547, "G502 HERO"), 5);
});

test("G502 X engraved DPI labels match Logitech's G7/G8 functions", () => {
  assert.equal(engravedButtonNameForProfileSlot(10, 0x046d, 0xc099), "DPI down");
  assert.equal(engravedButtonNameForProfileSlot(9, 0x046d, 0xc099), "DPI up");
  assert.equal(engravedButtonNameForProfileSlot(6, 0x046d, 0xc099), "Horizontal scroll left");
  assert.equal(engravedButtonNameForProfileSlot(7, 0x046d, 0xc099), "Horizontal scroll right");
});

test("other devices keep their one-based onboard slot numbers", () => {
  const numbers = Array.from({ length: 11 }, (_, slot) => engravedButtonNumberForProfileSlot(slot, 0x046d, 0xc094));
  assert.deepEqual(numbers, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(engravedButtonNumberForProfileSlot(6, 0x1234, 0xc099, "G502 X"), 7);
  assert.equal(engravedButtonNameForProfileSlot(6, 0x046d, 0xc094), "DPI up");
  assert.equal(engravedButtonNameForProfileSlot(7, 0x046d, 0xc094), "DPI down");
});

test("the Superstrike mice have a layout, whatever the spacing or case of the name", () => {
  assert.ok(buttonMapLayoutFor("PRO X3 SUPERSTRIKE"));
  assert.ok(buttonMapLayoutFor("PRO X 2 Superstrike"));
  assert.ok(buttonMapLayoutFor("PRO X2 SUPERSTRIKE"));
  assert.equal(buttonMapLayoutFor("Some other mouse"), null);
});

test("each layout offers the five buttons once, inside the artwork", () => {
  for (const name of ["PRO X3 SUPERSTRIKE", "PRO X2 SUPERSTRIKE"]) {
    const layout = buttonMapLayoutFor(name)!;
    assert.ok(layout.aspect > 0.5 && layout.aspect < 3);
    assert.deepEqual(layout.spots.map((spot) => spot.button).sort(), [0, 1, 2, 3, 4]);
    for (const spot of layout.spots) {
      assert.ok(spot.x > 0 && spot.x < 1 && spot.y > 0 && spot.y < 1, `${name} ${spot.label} is on the image`);
    }
  }
});

test("a mouse without a picture lists every button it has, with the primary clicks locked", () => {
  const spots = listSpots([0, 1, 2, 3, 4, 5, 10], (button) => `Button ${button + 1}`);
  assert.deepEqual(spots.map((spot) => spot.button), [0, 1, 2, 3, 4, 5, 10]);
  assert.deepEqual(spots.filter((spot) => spot.locked).map((spot) => spot.button), [0, 1]);
  assert.equal(spots[6].label, "Button 11");
});

test("a mouse's picture marks only the buttons it knows the place of", () => {
  const listed = listSpots([0, 1, 2, 3, 4, 5], (button) => `Button ${button + 1}`);
  const g309 = pictureSpots(listed, pictureFor("https://img.openmouse.app/logitech-g309.png"));
  assert.deepEqual(g309.map((spot) => spot.button), [0, 1, 2, 3, 4, 5]);
  assert.ok(g309.every((spot) => spot.x > 0 && spot.x < 1 && spot.y > 0 && spot.y < 1));
  assert.ok(g309[4].y < g309[3].y);
  assert.deepEqual(pictureSpots(listed, pictureFor("https://img.openmouse.app/logitech-g502.png")).map((spot) => spot.button), [0, 1, 2]);
  assert.deepEqual(pictureSpots(listed, pictureFor("https://img.openmouse.app/unknown-device.png")), []);
});

test("only the two primary clicks are locked, and the side buttons sit left of the wheel", () => {
  const layout = buttonMapLayoutFor("PRO X3 SUPERSTRIKE")!;
  assert.deepEqual(layout.spots.filter((spot) => spot.locked).map((spot) => spot.button).sort(), [0, 1]);
  const wheel = layout.spots.find((spot) => spot.button === 2)!;
  for (const side of layout.spots.filter((spot) => spot.button === 3 || spot.button === 4)) {
    assert.ok(side.x < wheel.x, `${side.label} is left of the wheel`);
  }
  const forward = layout.spots.find((spot) => spot.button === 4)!;
  const back = layout.spots.find((spot) => spot.button === 3)!;
  assert.ok(forward.y < back.y, "forward is in front of back");
});
