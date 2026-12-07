import assert from "node:assert/strict";
import test from "node:test";
import { M484PreviewClient } from "./m484-preview.ts";
import { addM484ManagedRapidSwitch, createM484ManagedKeymap, editM484ManagedAssignment, editM484ManagedFn, m484FactoryKeymap, type M484ManagedAssignment } from "@openmouse/keyboard-protocol/redragon";

test("M484 preview provides synthetic writable settings and keeps changes in its own session", async () => {
  const a = new M484PreviewClient(), b = new M484PreviewClient();
  const first = await a.command({ kind: "refresh" });
  assert.equal(first.vendorStatus?.m484?.configuration.keys.length, 81);
  assert.match((await a.readIdentity()).name, /preview data/);
  const changed = await a.command({ kind: "m484Polling", hz: 4000 });
  assert.equal(changed.vendorStatus?.m484?.configuration.pollingRateHz, 4000);
  assert.equal((await b.command({ kind: "refresh" })).vendorStatus?.m484?.configuration.pollingRateHz, 8000);
  const adjusted = await a.command({ kind: "m484KeySettings", indices: [0], patch: { actuationSteps: 8 } });
  assert.equal(adjusted.vendorStatus?.m484?.configuration.keys.find(key => key.index === 0)?.actuationSteps, 8);
  await assert.rejects(a.command({ kind: "m484KeySettings", indices: [0], patch: { actuationSteps: 100 } }), /travel range/);
  const stop = new AbortController();
  stop.abort();
  await a.command({ kind: "m484Travel", indices: [0], signal: stop.signal, listener: () => assert.fail("aborted preview") });
});

test("M484 preview accepts verified Fn assignments and rejects unsupported Rapid Switch", async () => {
  const client = new M484PreviewClient();
  const status = (await client.command({ kind: "refresh" })).vendorStatus!.m484!;
  const identity = status.identity;
  let image = createM484ManagedKeymap(identity, m484FactoryKeymap(identity)!.base);
  const assignments: readonly [number, M484ManagedAssignment][] = [
    [68, { kind: "macro", events: [{ usage: 4, pressed: true, delayMs: 20 }, { usage: 4, pressed: false, delayMs: 0 }] }],
    [69, { kind: "mt", tapUsage: 4, holdUsage: 5, holdMs: 150 }],
    [70, { kind: "dks", thresholdsMm: [0.2, 3.6, 3.6, 0.2], actions: [{ usage: 13, steps: [1, 0, 0, 0] }, null, null, null] }],
    [91, { kind: "tgl", usage: 4 }],
  ];
  for (const [index, assignment] of assignments) {
    image = editM484ManagedFn(image, index, assignment, status.configuration.fnMask);
  }
  await client.command({ kind: "m484ManagedKeymap", image, authorization: "replace-both-maps-and-banks" });
  await assert.rejects(client.command({ kind: "m484ManagedKeymap", image: addM484ManagedRapidSwitch(image, 68, 70),
    authorization: "replace-both-maps-and-banks" }), /Rapid Switch/);
});

test("M484 preview accepts disabled keys and mouse outputs on both editable layers", async () => {
  const client = new M484PreviewClient();
  const status = (await client.command({ kind: "refresh" })).vendorStatus!.m484!;
  const identity = status.identity;
  let image = createM484ManagedKeymap(identity, m484FactoryKeymap(identity)!.base);
  image = editM484ManagedAssignment(image, 46, { kind: "disabled" });
  image = editM484ManagedAssignment(image, 68, { kind: "mouse", button: 16 });
  image = editM484ManagedFn(image, 69, { kind: "mouse", button: 8 }, status.configuration.fnMask);
  image = editM484ManagedFn(image, 70, { kind: "wheel", direction: -1 }, status.configuration.fnMask);
  await client.command({ kind: "m484ManagedKeymap", image, authorization: "replace-both-maps-and-banks" });
  image = editM484ManagedFn(image, 69, { kind: "disabled" }, status.configuration.fnMask);
  await client.command({ kind: "m484ManagedKeymap", image, authorization: "replace-both-maps-and-banks" });
});
