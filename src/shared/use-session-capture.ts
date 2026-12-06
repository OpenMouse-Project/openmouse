import { useEffect, useRef } from "react";

/** Stop an active device capture on navigation, session replacement or page exit. */
export function useSessionCapture<T>(session: unknown, abort: (capture: T) => void, cleanup?: () => void) {
  const active = useRef<T | null>(null);
  const callbacks = useRef({ abort, cleanup });
  callbacks.current = { abort, cleanup };
  useEffect(() => {
    const stop = () => { if (active.current !== null) callbacks.current.abort(active.current); };
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      const capture = active.current;
      active.current = null;
      if (capture !== null) callbacks.current.abort(capture);
      callbacks.current.cleanup?.();
    };
    // Only a session change tears down capture, not a render's new callbacks.
  }, [session]);
  return active;
}
