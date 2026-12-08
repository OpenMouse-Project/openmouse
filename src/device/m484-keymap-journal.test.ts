import assert from "node:assert/strict";
import { test } from "node:test";
import { createM484ManagedKeymap, editM484ManagedAssignment, editM484ManagedFn, removeM484UnverifiedAssignments, m484FactoryKeymap, withM484KeymapBinding } from "@openmouse/keyboard-protocol/redragon";
import { beginM484KeymapUpload, finishM484KeymapUpload, readM484KeymapJournal, m484PreviewJournalStorage, canReuseM484ApplyAuthorization } from "./m484-keymap-journal.ts";

const identity = { board: "M484", hardwareCode: "22", deviceClass: "KB", makerCode: "FR",
  product: "7272USZAXNHJHERGB", firmware: "V1_13_00", build: "Aug 19 2024 13:42:28" };
const base = m484FactoryKeymap(identity)!.base;
const factory = createM484ManagedKeymap(identity, base);
const edited = createM484ManagedKeymap(identity, withM484KeymapBinding(base, 14, Uint8Array.of(0, 0x68, 0, 0)));
function memory() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
}

test("journal preserves the last submitted image through interruption and explicit recovery", () => {
  const storage = memory();
  const first = beginM484KeymapUpload(storage, identity, edited);
  assert.equal(first.previous, null);
  const submitted = finishM484KeymapUpload(storage, identity, first);
  assert.equal(submitted.status, "submitted");
  const second = beginM484KeymapUpload(storage, identity, factory);
  assert.deepEqual(second.previous, edited);
  assert.deepEqual(readM484KeymapJournal(storage, identity), second);
  assert.throws(() => beginM484KeymapUpload(storage, identity, edited), /Recover/);
  const recovery = beginM484KeymapUpload(storage, identity, edited, true);
  assert.deepEqual(recovery.previous, edited);
  assert.throws(() => finishM484KeymapUpload(storage, identity, second), /changed/);
  assert.equal(finishM484KeymapUpload(storage, identity, recovery).status, "submitted");
});

test("unavailable storage and corrupt images block a write", () => {
  assert.throws(() => beginM484KeymapUpload({ getItem: () => null, setItem: () => {} }, identity, factory), /not saved/);
  assert.throws(() => readM484KeymapJournal({ getItem: () => "bad json", setItem: () => {} }, identity));
});

test("recovery journal retains complete advanced banks and the earlier ordinary remap", () => {
  const storage = memory();
  let mixed = editM484ManagedAssignment(edited, 91, { kind: "mt", tapUsage: 13, holdUsage: 14, holdMs: 150 });
  mixed = editM484ManagedFn(mixed, 68, { kind: "macro", events: [{ usage: 4, pressed: true, delayMs: 20 }, { usage: 4, pressed: false, delayMs: 0 }] }, []);
  mixed = editM484ManagedFn(mixed, 69, { kind: "mt", tapUsage: 4, holdUsage: 5, holdMs: 150 }, []);
  mixed = editM484ManagedFn(mixed, 70, { kind: "dks", thresholdsMm: [0.2, 3.6, 3.6, 0.2], actions: [{ usage: 13, steps: [1, 0, 0, 0] }, null, null, null] }, []);
  mixed = editM484ManagedFn(mixed, 91, { kind: "tgl", usage: 4 }, []);
  const first = beginM484KeymapUpload(storage, identity, mixed);
  finishM484KeymapUpload(storage, identity, first);
  const next = editM484ManagedAssignment(mixed, 16, { kind: "keyboard", usage: 0x68 });
  beginM484KeymapUpload(storage, identity, next);
  const recovered = readM484KeymapJournal(storage, identity)!;
  assert.deepEqual(recovered.previous, mixed);
  assert.deepEqual(removeM484UnverifiedAssignments(recovered.previous!), mixed);
  assert.deepEqual(recovered.target.fn, mixed.fn);
  assert.deepEqual(recovered.target.macros, mixed.macros);
  assert.deepEqual(recovered.target.advanced, mixed.advanced);
  assert.deepEqual(recovered.target.base.slice(56,60), [0,0x68,0,0]);
});

test("preview recovery storage is ephemeral and scoped to the synthetic session", () => {
  const first = {}, second = {};
  const storage = m484PreviewJournalStorage(first);
  storage.setItem("record", "synthetic");
  assert.equal(m484PreviewJournalStorage(first).getItem("record"), "synthetic");
  assert.equal(m484PreviewJournalStorage(second).getItem("record"), null);
});

test("journal preserves explicitly disabled base keys and Fn mouse assignments", () => {
  const storage = memory();
  const disabled = editM484ManagedAssignment(factory, 46, { kind: "disabled" });
  const image = editM484ManagedFn(disabled, 68, { kind: "mouse", button: 16 }, []);
  const first = beginM484KeymapUpload(storage, identity, image);
  finishM484KeymapUpload(storage, identity, first);
  const next = editM484ManagedFn(image, 68, { kind: "disabled" }, []);
  beginM484KeymapUpload(storage, identity, next);
  const saved = readM484KeymapJournal(storage, identity)!;
  assert.deepEqual(saved.previous, image);
  assert.deepEqual(saved.target, disabled);
  assert.deepEqual(saved.target.disabledBase, [46]);
  assert.deepEqual(removeM484UnverifiedAssignments(saved.previous!), image);
});

test("Apply authorization is reusable only for the same live session and successful journal", () => {
  const storage = memory();
  const session = {};
  assert.equal(canReuseM484ApplyAuthorization(null, session, null), false);
  const pending = beginM484KeymapUpload(storage, identity, edited);
  assert.equal(canReuseM484ApplyAuthorization({ session, journal: pending }, session, pending), false);
  const submitted = finishM484KeymapUpload(storage, identity, pending);
  const authorization = { session, journal: submitted };
  assert.equal(canReuseM484ApplyAuthorization(authorization, session, readM484KeymapJournal(storage, identity)), true);
  assert.equal(canReuseM484ApplyAuthorization(authorization, {}, submitted), false);
  assert.equal(canReuseM484ApplyAuthorization(authorization, session, null), false);
  const next = beginM484KeymapUpload(storage, identity, factory);
  assert.equal(canReuseM484ApplyAuthorization(authorization, session, next), false);
  const changed = finishM484KeymapUpload(storage, identity, next);
  assert.equal(canReuseM484ApplyAuthorization(authorization, session, changed), false);
});
