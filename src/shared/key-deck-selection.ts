export interface DragRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type DragSelectMode = "replace" | "add" | "remove";

export const DRAG_THRESHOLD_PX = 6;

export function dragRectFromPoints(x1: number, y1: number, x2: number, y2: number): DragRect {
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  return {
    left,
    top,
    width: Math.max(1, Math.abs(x2 - x1)),
    height: Math.max(1, Math.abs(y2 - y1)),
  };
}

/** True when `(x, y)` lies inside or on the boundary of `rect`. */
export function pointInRect(x: number, y: number, rect: DragRect): boolean {
  return x >= rect.left && x <= rect.left + rect.width && y >= rect.top && y <= rect.top + rect.height;
}

/** True when two rectangles overlap with strictly positive area on both axes. */
export function rectsIntersect(a: DragRect, b: DragRect): boolean {
  if (a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) return false;
  return (
    a.left < b.left + b.width &&
    a.left + a.width > b.left &&
    a.top < b.top + b.height &&
    a.top + a.height > b.top
  );
}

export function dragSelectMode(modifiers: {
  altKey?: boolean;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}): DragSelectMode {
  if (modifiers.altKey) return "remove";
  if (modifiers.shiftKey || modifiers.ctrlKey || modifiers.metaKey) return "add";
  return "replace";
}

/** Combines the starting selection with the keys currently inside the drag box. */
export function mergeDragSelection<T>(
  base: readonly T[],
  hit: readonly T[],
  mode: DragSelectMode,
): T[] {
  if (mode === "replace") {
    const result: T[] = [];
    const seen = new Set<T>();
    for (const item of hit) {
      if (!seen.has(item)) {
        seen.add(item);
        result.push(item);
      }
    }
    return result;
  }
  if (mode === "add") {
    const result: T[] = [];
    const seen = new Set<T>();
    for (const item of base) {
      if (!seen.has(item)) {
        seen.add(item);
        result.push(item);
      }
    }
    for (const item of hit) {
      if (!seen.has(item)) {
        seen.add(item);
        result.push(item);
      }
    }
    return result;
  }
  const removed = new Set<T>(hit);
  return base.filter((item) => !removed.has(item));
}

/** Clips `rect` to `bounds` in the same coordinate space. */
export function clipRect(rect: DragRect, bounds: DragRect): DragRect {
  const minLeft = bounds.left;
  const minTop = bounds.top;
  const maxRight = bounds.left + Math.max(0, bounds.width);
  const maxBottom = bounds.top + Math.max(0, bounds.height);

  const left = Math.max(minLeft, Math.min(maxRight, rect.left));
  const top = Math.max(minTop, Math.min(maxBottom, rect.top));
  const right = Math.max(minLeft, Math.min(maxRight, rect.left + Math.max(0, rect.width)));
  const bottom = Math.max(minTop, Math.min(maxBottom, rect.top + Math.max(0, rect.height)));

  return {
    left,
    top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

/**
 * Translates a viewport drag rectangle into scroll-content coordinates clamped
 * to the container's visible bounds.
 */
export function computeDragBoxStyle(
  containerRect: DragRect,
  pointerRect: DragRect,
  scrollOffset?: { left: number; top: number },
): DragRect {
  const clipped = clipRect(pointerRect, containerRect);
  const scrollLeft = scrollOffset?.left ?? 0;
  const scrollTop = scrollOffset?.top ?? 0;

  return {
    left: clipped.left - containerRect.left + scrollLeft,
    top: clipped.top - containerRect.top + scrollTop,
    width: clipped.width,
    height: clipped.height,
  };
}
