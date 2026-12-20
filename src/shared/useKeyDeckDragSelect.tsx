import { useCallback, useEffect, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import {
  DRAG_THRESHOLD_PX,
  clipRect,
  computeDragBoxStyle,
  dragRectFromPoints,
  dragSelectMode,
  mergeDragSelection,
  rectsIntersect,
  type DragRect,
} from "./key-deck-selection";

function sequencesEqual<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function visibleHitRect(
  container: HTMLElement,
  pointerRect: DragRect,
  visibleBounds: DragRect,
): DragRect {
  let rect = clipRect(pointerRect, visibleBounds);
  const docEl = container.ownerDocument.documentElement;
  for (let node = container.parentElement; node && node !== docEl; node = node.parentElement) {
    if (rect.width <= 0 || rect.height <= 0) return rect;
    const style = getComputedStyle(node);
    if (style.display === "contents") continue;
    const clipsX = style.overflowX !== "visible";
    const clipsY = style.overflowY !== "visible";
    if (!clipsX && !clipsY) continue;
    const bounds = node.getBoundingClientRect();
    rect = clipRect(rect, {
      left: clipsX ? bounds.left + node.clientLeft : rect.left,
      top: clipsY ? bounds.top + node.clientTop : rect.top,
      width: clipsX ? node.clientWidth : rect.width,
      height: clipsY ? node.clientHeight : rect.height,
    });
  }
  if (!docEl) return rect;
  return clipRect(rect, {
    left: 0,
    top: 0,
    width: docEl.clientWidth,
    height: docEl.clientHeight,
  });
}

export interface KeyDeckDragSelectOptions<T> {
  disabled: boolean;
  selected: readonly T[];
  parseKeyId: (raw: string) => T | null;
  onChange: (next: T[]) => void;
}

export interface KeyDeckDragSelectResult {
  containerRef: { current: HTMLDivElement | null };
  dragging: boolean;
  box: DragRect | null;
  handlers: {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
    onClickCapture: (event: ReactMouseEvent<HTMLDivElement>) => void;
  };
}

/**
 * Adds click-and-drag box selection to any keyboard deck whose selectable
 * key buttons carry `data-key-id`. Plain drags replace the selection,
 * Shift/Ctrl/Cmd+drag adds to it, and Alt+drag removes from it.
 */
export function useKeyDeckDragSelect<T>({
  disabled,
  selected,
  parseKeyId,
  onChange,
}: KeyDeckDragSelectOptions<T>): KeyDeckDragSelectResult {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState<DragRect | null>(null);
  const [dragging, setDragging] = useState(false);

  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const parseRef = useRef(parseKeyId);
  parseRef.current = parseKeyId;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const suppressClickRef = useRef(false);
  const cancelMoveRef = useRef<(() => void) | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const clearSuppressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (disabled) {
      cancelMoveRef.current?.();
    }
  }, [disabled]);

  useEffect(() => () => {
    cleanupRef.current?.();
    if (clearSuppressTimerRef.current !== null) {
      clearTimeout(clearSuppressTimerRef.current);
      clearSuppressTimerRef.current = null;
    }
  }, []);

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0 || event.pointerType === "touch") return;
    const container = containerRef.current;
    if (!container) return;

    cleanupRef.current?.();

    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    const baseSelection = [...selectedRef.current];
    let lastApplied: readonly T[] = baseSelection;
    let active = false;
    let dragged = false;

    const cancelMove = () => {
      window.removeEventListener("pointermove", onMove);
      cancelMoveRef.current = null;
      if (active) {
        active = false;
        setDragging(false);
        setBox(null);
      }
    };

    const finish = () => {
      cancelMove();
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      cleanupRef.current = null;
      if (dragged) {
        dragged = false;
        if (clearSuppressTimerRef.current !== null) clearTimeout(clearSuppressTimerRef.current);
        clearSuppressTimerRef.current = setTimeout(() => {
          suppressClickRef.current = false;
          clearSuppressTimerRef.current = null;
        }, 0);
      }
    };

    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      if (disabledRef.current) {
        cancelMove();
        return;
      }
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!active) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        active = true;
        dragged = true;
        suppressClickRef.current = true;
        setDragging(true);
      }

      const pointerRect = dragRectFromPoints(startX, startY, moveEvent.clientX, moveEvent.clientY);
      const containerBounds = container.getBoundingClientRect();
      const visibleBounds: DragRect = {
        left: containerBounds.left + container.clientLeft,
        top: containerBounds.top + container.clientTop,
        width: container.clientWidth,
        height: container.clientHeight,
      };
      const hitRect = visibleHitRect(container, pointerRect, visibleBounds);
      setBox(
        computeDragBoxStyle(visibleBounds, pointerRect, {
          left: container.scrollLeft,
          top: container.scrollTop,
        }),
      );

      const hits: T[] = [];
      const buttons = container.querySelectorAll<HTMLButtonElement>("button[data-key-id]:not(:disabled)");
      for (const button of buttons) {
        const raw = button.dataset.keyId;
        if (raw === undefined) continue;
        const rect = button.getBoundingClientRect();
        if (!rectsIntersect(hitRect, rect)) continue;
        const parsed = parseRef.current(raw);
        if (parsed !== null) hits.push(parsed);
      }

      const next = mergeDragSelection(baseSelection, hits, dragSelectMode(moveEvent));
      if (!sequencesEqual(lastApplied, next)) {
        lastApplied = next;
        onChangeRef.current(next);
      }
    };

    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      finish();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    cancelMoveRef.current = cancelMove;
    cleanupRef.current = finish;
  }, [disabled]);

  const onClickCapture = useCallback((event: ReactMouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    if (clearSuppressTimerRef.current !== null) {
      clearTimeout(clearSuppressTimerRef.current);
      clearSuppressTimerRef.current = null;
    }
    event.preventDefault();
    event.stopPropagation();
  }, []);

  return {
    containerRef,
    dragging,
    box,
    handlers: { onPointerDown, onClickCapture },
  };
}

export function parseNumericKeyId(raw: string): number | null {
  if (raw === "") return null;
  const value = Number(raw);
  return Number.isInteger(value) ? value : null;
}

export function KeyDeckDragBox({ box }: { box: DragRect | null }): ReactNode {
  if (!box) return null;
  return (
    <div
      className="keyboard-drag-box"
      aria-hidden="true"
      style={{
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      }}
    />
  );
}
