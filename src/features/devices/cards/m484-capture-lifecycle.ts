/** Scope one active capture to a mounted keyboard session. */
export function bindM484CaptureLifecycle<T>(
  target: EventTarget, active: { current: T | null },
  abort: (capture: T) => void, cleanup?: () => void,
): () => void {
  const stop = () => { if (active.current !== null) abort(active.current); };
  target.addEventListener("pagehide", stop);
  return () => {
    target.removeEventListener("pagehide", stop);
    const capture = active.current;
    active.current = null;
    if (capture !== null) abort(capture);
    cleanup?.();
  };
}
