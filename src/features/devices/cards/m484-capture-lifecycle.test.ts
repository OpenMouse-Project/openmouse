import assert from "node:assert/strict";
import test from "node:test";
import { bindM484CaptureLifecycle } from "./m484-capture-lifecycle.ts";

test("page exit aborts the current capture and teardown detaches the listener", () => {
  const target = new EventTarget();
  const first = new AbortController();
  const active = { current: first as AbortController | null };
  let cleaned = 0;
  const dispose = bindM484CaptureLifecycle(target, active, capture => capture.abort(), () => cleaned++);
  target.dispatchEvent(new Event("pagehide"));
  assert.equal(first.signal.aborted, true);
  dispose();
  assert.equal(active.current, null);
  assert.equal(cleaned, 1);
  const next = new AbortController();
  active.current = next;
  target.dispatchEvent(new Event("pagehide"));
  assert.equal(next.signal.aborted, false);
});

test("session teardown invalidates the old capture before abort callbacks run", () => {
  const target = new EventTarget();
  const first = new AbortController();
  const active = { current: first as AbortController | null };
  let accepted = false;
  first.signal.addEventListener("abort", () => { accepted = active.current === first; });
  const dispose = bindM484CaptureLifecycle(target, active, capture => capture.abort());
  dispose();
  assert.equal(first.signal.aborted, true);
  assert.equal(accepted, false);
  assert.equal(active.current, null);
});
