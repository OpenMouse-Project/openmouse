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
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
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

/**
 * Translates a viewport drag rectangle into scroll-content coordinates clamped
 * to the container's visible bounds.
 */
export function computeDragBoxStyle(
  containerRect: DragRect,
  pointerRect: DragRect,
  scrollOffset?: { left: number; top: number },
): DragRect {
  const minLeft = containerRect.left;
  const minTop = containerRect.top;
  const maxRight = containerRect.left + Math.max(0, containerRect.width);
  const maxBottom = containerRect.top + Math.max(0, containerRect.height);

  const clampedLeft = Math.max(minLeft, Math.min(maxRight, pointerRect.left));
  const clampedTop = Math.max(minTop, Math.min(maxBottom, pointerRect.top));
  const clampedRight = Math.max(minLeft, Math.min(maxRight, pointerRect.left + Math.max(0, pointerRect.width)));
  const clampedBottom = Math.max(minTop, Math.min(maxBottom, pointerRect.top + Math.max(0, pointerRect.height)));

  const scrollLeft = scrollOffset?.left ?? 0;
  const scrollTop = scrollOffset?.top ?? 0;

  return {
    left: clampedLeft - minLeft + scrollLeft,
    top: clampedTop - minTop + scrollTop,
    width: Math.max(0, clampedRight - clampedLeft),
    height: Math.max(0, clampedBottom - clampedTop),
  };
}
