import assert from "node:assert/strict";
import { test } from "node:test";
import { createM484ManagedKeymap, m484FactoryKeymap, withM484KeymapBinding } from "@openmouse/keyboard-protocol/m484";
import { beginM484KeymapUpload, finishM484KeymapUpload, readM484KeymapJournal } from "./m484-keymap-journal.ts";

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
