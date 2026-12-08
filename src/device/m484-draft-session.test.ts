import assert from "node:assert/strict";
import { test } from "node:test";
import { createM484ManagedKeymap, editM484ManagedAssignment, m484FactoryKeymap } from "@openmouse/keyboard-protocol/redragon";
import { m484DraftSession, existingM484DraftSession, M484DetachedDrafts } from "./m484-draft-session.ts";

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

test("M484 detached recovery survives session closure and retains multiple independent drafts", () => {
  const recoveries = new M484DetachedDrafts();
  const first = m484DraftSession({});
  const second = m484DraftSession({});
  first.setDraft(edited, submitted);
  second.setDraft(submitted, factory);
  recoveries.retain(first.close()!);
  recoveries.retain(second.close()!);
  const items = recoveries.getSnapshot();
  assert.equal(items.length, 2);
  assert.notEqual(items[0]!.id, items[1]!.id);
  assert.equal(items[0]!.image, edited);
  assert.equal(items[1]!.image, submitted);
  // A new session, even for an identical keyboard, never inherits a recovery.
  assert.equal(m484DraftSession({}).getSnapshot().draft, null);
  recoveries.remove(items[0]!.id);
  assert.deepEqual(recoveries.getSnapshot(), [items[1]]);
  recoveries.remove(items[1]!.id);
  assert.equal(recoveries.getSnapshot().length, 0);
});

test("M484 teardown permission rechecks dirty state after asynchronous preparation", async () => {
  const store = m484DraftSession({});
  store.setDraft(submitted, submitted);
  const noPrompt = () => { throw new Error("automatic activation must not prompt"); };
  assert.equal(store.permitDeparture(false, noPrompt), true);
  let finishProbe!: () => void;
  const probe = new Promise<void>(resolve => { finishProbe = resolve; });
  const activation = probe.then(() => store.permitDeparture(false, noPrompt));
  store.setDraft(edited, submitted);
  finishProbe();
  assert.equal(await activation, false);
  assert.equal(store.getSnapshot().draft, edited);
  assert.equal(store.permitDeparture(true, () => false), false);
  assert.equal(store.getSnapshot().draft, edited);
  assert.equal(store.permitDeparture(true, () => true), true);
  assert.equal(store.close(), null);
});

test("M484 active imports and uploads block both manual and automatic teardown", () => {
  const store = m484DraftSession({});
  const noPrompt = () => { throw new Error("an operation must block before confirmation"); };
  for (const kind of ["import", "upload"] as const) {
    assert.equal(store.begin(kind), true);
    assert.equal(store.permitDeparture(false, noPrompt), false);
    assert.equal(store.permitDeparture(true, noPrompt), false);
    store.end();
  }
  assert.equal(store.permitDeparture(false, noPrompt), true);
});
