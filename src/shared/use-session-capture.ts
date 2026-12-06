import { useEffect, useRef } from "react";

/** Stop an active device capture on navigation, session replacement or page exit. */
export function useSessionCapture<T>(session: unknown, abort: (capture: T) => void, cleanup?: () => void) {
  const active = useRef<T | null>(null);
  useEffect(() => {
    const stop = () => { if (active.current !== null) abort(active.current); };
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
      cleanup?.();
      active.current = null;
    };
    // Callbacks operate on stable refs; only a session change tears down capture.
  }, [session]);
  return active;
}
