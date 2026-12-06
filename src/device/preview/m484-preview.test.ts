import assert from "node:assert/strict";
import test from "node:test";
import { M484PreviewClient } from "./m484-preview.ts";

test("M484 preview provides synthetic writable settings and keeps changes in its own session", async () => {
  const a = new M484PreviewClient(), b = new M484PreviewClient();
  const first = await a.command({ kind: "refresh" });
  assert.equal(first.vendorStatus?.m484?.configuration.keys.length, 81);
  assert.match((await a.readIdentity()).name, /preview data/);
  const changed = await a.command({ kind: "m484Polling", hz: 4000 });
  assert.equal(changed.vendorStatus?.m484?.configuration.pollingRateHz, 4000);
  assert.equal((await b.command({ kind: "refresh" })).vendorStatus?.m484?.configuration.pollingRateHz, 8000);
  const stop = new AbortController();
  stop.abort();
  await a.command({ kind: "m484Travel", indices: [0], signal: stop.signal, listener: () => assert.fail("aborted preview") });
});
