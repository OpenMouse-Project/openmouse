import assert from "node:assert/strict";
import test from "node:test";
import {
  DRAG_THRESHOLD_PX,
  clipRect,
  computeDragBoxStyle,
  dragRectFromPoints,
  dragSelectMode,
  mergeDragSelection,
  pointInRect,
  rectsIntersect,
} from "./key-deck-selection.ts";

test("dragRectFromPoints normalizes drags in every direction", () => {
  assert.equal(DRAG_THRESHOLD_PX, 6);
  assert.deepEqual(dragRectFromPoints(10, 20, 60, 80), { left: 10, top: 20, width: 50, height: 60 });
  assert.deepEqual(dragRectFromPoints(60, 80, 10, 20), { left: 10, top: 20, width: 50, height: 60 });
  assert.deepEqual(dragRectFromPoints(60, 20, 10, 80), { left: 10, top: 20, width: 50, height: 60 });
  assert.deepEqual(dragRectFromPoints(10, 80, 60, 20), { left: 10, top: 20, width: 50, height: 60 });
});

test("dragRectFromPoints keeps minimum 1px dimensions for straight-line drags", () => {
  const horizontal = dragRectFromPoints(10, 20, 80, 20);
  assert.deepEqual(horizontal, { left: 10, top: 20, width: 70, height: 1 });
  assert.equal(rectsIntersect(horizontal, { left: 30, top: 10, width: 20, height: 30 }), true);

  const vertical = dragRectFromPoints(10, 20, 10, 80);
  assert.deepEqual(vertical, { left: 10, top: 20, width: 1, height: 60 });
  assert.equal(rectsIntersect(vertical, { left: 0, top: 40, width: 30, height: 20 }), true);

  assert.deepEqual(dragRectFromPoints(10, 20, 10, 20), { left: 10, top: 20, width: 1, height: 1 });
});

test("pointInRect includes boundaries and rejects points outside", () => {
  const rect = { left: 10, top: 20, width: 40, height: 30 };
  assert.equal(pointInRect(25, 35, rect), true);
  assert.equal(pointInRect(10, 20, rect), true);
  assert.equal(pointInRect(50, 50, rect), true);
  assert.equal(pointInRect(9.9, 35, rect), false);
  assert.equal(pointInRect(50.1, 35, rect), false);
  assert.equal(pointInRect(25, 19.9, rect), false);
  assert.equal(pointInRect(25, 50.1, rect), false);
});

test("rectsIntersect requires strictly positive overlap on both axes", () => {
  const box = { left: 10, top: 10, width: 40, height: 30 };
  assert.equal(rectsIntersect(box, { left: 20, top: 20, width: 10, height: 10 }), true);
  assert.equal(rectsIntersect(box, { left: 49, top: 39, width: 10, height: 10 }), true);
  // Edge-touching rectangles do not intersect.
  assert.equal(rectsIntersect(box, { left: 50, top: 10, width: 10, height: 30 }), false);
  assert.equal(rectsIntersect(box, { left: 10, top: 40, width: 40, height: 10 }), false);
  // Zero-area rectangles do not intersect.
  assert.equal(rectsIntersect(box, { left: 20, top: 20, width: 0, height: 10 }), false);
  assert.equal(rectsIntersect(box, { left: 100, top: 100, width: 10, height: 10 }), false);
});

test("dragSelectMode maps modifier keys consistently", () => {
  assert.equal(dragSelectMode({}), "replace");
  assert.equal(dragSelectMode({ shiftKey: true }), "add");
  assert.equal(dragSelectMode({ ctrlKey: true }), "add");
  assert.equal(dragSelectMode({ metaKey: true }), "add");
  assert.equal(dragSelectMode({ altKey: true }), "remove");
  // Alt takes precedence over additive modifiers.
  assert.equal(dragSelectMode({ altKey: true, shiftKey: true }), "remove");
});

test("mergeDragSelection handles replace, add, and remove with deduplication and order preservation", () => {
  assert.deepEqual(mergeDragSelection([1, 2], [3, 2, 3, 4], "replace"), [3, 2, 4]);
  assert.deepEqual(mergeDragSelection([1, 2], [2, 3, 4, 3], "add"), [1, 2, 3, 4]);
  assert.deepEqual(mergeDragSelection([1, 2, 3, 4], [2, 4, 5], "remove"), [1, 3]);
  assert.deepEqual(mergeDragSelection(["a", "b"], [], "replace"), []);
  assert.deepEqual(mergeDragSelection(["a", "b"], [], "add"), ["a", "b"]);
  assert.deepEqual(mergeDragSelection(["a", "b"], [], "remove"), ["a", "b"]);
});

test("computeDragBoxStyle converts viewport coordinates relative to container and clamps to bounds", () => {
  const container = { left: 100, top: 50, width: 300, height: 120 };
  assert.deepEqual(
    computeDragBoxStyle(container, { left: 120, top: 70, width: 80, height: 40 }),
    { left: 20, top: 20, width: 80, height: 40 },
  );
  // Drag extends outside all four edges.
  assert.deepEqual(
    computeDragBoxStyle(container, { left: 60, top: 20, width: 420, height: 220 }),
    { left: 0, top: 0, width: 300, height: 120 },
  );
  // Drag completely outside the container clamps to zero size.
  const outside = computeDragBoxStyle(container, { left: 450, top: 200, width: 30, height: 20 });
  assert.equal(outside.width, 0);
  assert.equal(outside.height, 0);
});

test("computeDragBoxStyle offsets overlay placement for scrolled containers", () => {
  const container = { left: 100, top: 50, width: 300, height: 120 };
  const inside = { left: 120, top: 70, width: 80, height: 40 };

  assert.deepEqual(
    computeDragBoxStyle(container, inside, { left: 0, top: 0 }),
    computeDragBoxStyle(container, inside),
  );
  assert.deepEqual(
    computeDragBoxStyle(container, inside, { left: 100, top: 25 }),
    { left: 120, top: 45, width: 80, height: 40 },
  );
  // Drag extends outside container edges while scrolled: size clamps to visible bounds.
  assert.deepEqual(
    computeDragBoxStyle(container, { left: 60, top: 20, width: 420, height: 220 }, { left: 100, top: 25 }),
    { left: 100, top: 25, width: 300, height: 120 },
  );
});

test("clipRect clips viewport drag rectangles to visible bounds", () => {
  const bounds = { left: 100, top: 50, width: 300, height: 120 };
  const inside = { left: 120, top: 70, width: 80, height: 40 };
  assert.deepEqual(clipRect(inside, bounds), inside);

  const overflowing = { left: 320, top: 40, width: 150, height: 100 };
  const clipped = clipRect(overflowing, bounds);
  assert.deepEqual(clipped, { left: 320, top: 50, width: 80, height: 90 });

  // A scrolled-out key outside the visible padding box does not intersect the clipped hit rect.
  const scrolledOutKey = { left: 410, top: 60, width: 40, height: 40 };
  assert.equal(rectsIntersect(overflowing, scrolledOutKey), true);
  assert.equal(rectsIntersect(clipped, scrolledOutKey), false);

  // Disjoint rectangles clip to zero size and never intersect.
  const disjoint = clipRect({ left: 450, top: 200, width: 30, height: 20 }, bounds);
  assert.equal(disjoint.width, 0);
  assert.equal(disjoint.height, 0);
  assert.equal(rectsIntersect(disjoint, bounds), false);
});
