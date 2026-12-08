import assert from "node:assert/strict";
import { test } from "node:test";
import { createM484ManagedKeymap, editM484ManagedAssignment, m484FactoryKeymap } from "@openmouse/keyboard-protocol/redragon";
import { m484DraftSession, existingM484DraftSession } from "./m484-draft-session.ts";

const identity = { board: "M484", hardwareCode: "22", deviceClass: "KB", makerCode: "FR",
  product: "7272USZAXNHJHERGB", firmware: "V1_13_00", build: "Aug 19 2024 13:42:28" };
const factory = createM484ManagedKeymap(identity, m484FactoryKeymap(identity)!.base);
const submitted = editM484ManagedAssignment(factory, 68, { kind: "keyboard", usage: 0x68 });
const edited = editM484ManagedAssignment(submitted, 69, { kind: "keyboard", usage: 0x69 });

test("M484 drafts survive editor remounts but not another keyboard session", () => {
  const sessionA = {}, sessionB = {};
  const store = m484DraftSession(sessionA);
  store.setDraft(submitted, submitted);
  assert.equal(store.dirty, false);
  store.setDraft(edited, submitted);
  assert.equal(store.dirty, true);
  assert.equal(m484DraftSession(sessionA).getSnapshot().draft, edited);
  assert.equal(m484DraftSession(sessionB).getSnapshot().draft, null);
  assert.equal(existingM484DraftSession(sessionA), store);
  store.setDraft(edited, edited);
  assert.equal(store.dirty, false);
});

test("M484 import and upload exclusion survives remounts; discard requires idle", () => {
  const session = {};
  const store = m484DraftSession(session);
  store.setDraft(edited, submitted);
  let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);
  assert.equal(store.begin("import"), true);
  assert.equal(m484DraftSession(session).begin("upload"), false);
  assert.equal(store.begin("import"), false);
  store.discard();
  assert.equal(store.getSnapshot().draft, edited);
  store.end();
  assert.equal(store.begin("upload"), true);
  assert.equal(store.begin("import"), false);
  store.end();
  unsubscribe();
  assert.equal(notifications, 4);
  store.discard();
  assert.equal(store.dirty, false);
  assert.equal(store.getSnapshot().draft, null);
  assert.equal(store.begin("import"), true);
  store.end();
});

test("M484 session loss returns an unsaved recovery image and ignores stale completions", () => {
  const session = {};
  const store = m484DraftSession(session);
  store.setDraft(edited, submitted);
  assert.equal(store.begin("import"), true);
  assert.equal(store.close(), edited);
  store.setDraft(factory, factory);
  store.end();
  assert.equal(store.getSnapshot().draft, null);
  assert.equal(store.dirty, false);
  assert.equal(store.begin("upload"), false);
  assert.equal(m484DraftSession({}).getSnapshot().draft, null);
});
