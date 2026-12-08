import { useLayoutEffect, useRef } from "react";
import { bindM484CaptureLifecycle } from "./m484-capture-lifecycle.ts";

/** Stop an active capture on navigation, session replacement or page exit. */
export function useM484SessionCapture<T>(session: unknown, abort: (capture: T) => void, cleanup?: () => void) {
  const active = useRef<T | null>(null);
  const callbacks = useRef({ abort, cleanup });
  callbacks.current = { abort, cleanup };
  useLayoutEffect(() => bindM484CaptureLifecycle(window, active,
    capture => callbacks.current.abort(capture), () => callbacks.current.cleanup?.()), [session]);
  return active;
}
