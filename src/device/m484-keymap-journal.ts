import { parseM484ManagedKeymap, type M484Identity, type M484ManagedKeymap } from "@openmouse/keyboard-protocol/redragon";

export interface M484KeymapJournal {
  status: "pending" | "submitted";
  previous: M484ManagedKeymap | null;
  target: M484ManagedKeymap;
}

/** In-memory authorization is tied to the connected session and last successful submission. */
export interface M484ApplyAuthorization {
  session: unknown;
  journal: M484KeymapJournal;
}

export function canReuseM484ApplyAuthorization(authorization: M484ApplyAuthorization | null,
  session: unknown, current: M484KeymapJournal | null): boolean {
  return authorization !== null && authorization.session === session && current?.status === "submitted"
    && authorization.journal.status === "submitted" && JSON.stringify(authorization.journal) === JSON.stringify(current);
}

type KeymapStorage = Pick<Storage, "getItem" | "setItem">;

const previewJournals = new WeakMap<object, KeymapStorage>();

/** Preview sessions get isolated ephemeral journals, including across tab changes. */
export function m484PreviewJournalStorage(session: object): KeymapStorage {
  let storage = previewJournals.get(session);
  if (!storage) {
    const values = new Map<string, string>();
    storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); } };
    previewJournals.set(session, storage);
  }
  return storage;
}

// This firmware reports no serial. Storage is model/build scoped, not a device identity.
function storageKey(identity: M484Identity): string {
  return ["openmouse-m484-keymap-v1", identity.board, identity.hardwareCode, identity.deviceClass,
    identity.makerCode, identity.product, identity.firmware, identity.build].join(":");
}

export function readM484KeymapJournal(storage: KeymapStorage, identity: M484Identity): M484KeymapJournal | null {
  const raw = storage.getItem(storageKey(identity));
  if (raw === null) return null;
  const entry = JSON.parse(raw) as Partial<M484KeymapJournal>;
  if (!entry || (entry.status !== "pending" && entry.status !== "submitted")) throw new Error("Invalid M484 recovery journal.");
  return {
    status: entry.status,
    previous: entry.previous === null ? null : parseM484ManagedKeymap(entry.previous, identity),
    target: parseM484ManagedKeymap(entry.target, identity),
  };
}

function store(storage: KeymapStorage, identity: M484Identity, entry: M484KeymapJournal): void {
  const raw = JSON.stringify(entry);
  storage.setItem(storageKey(identity), raw);
  if (storage.getItem(storageKey(identity)) !== raw) throw new Error("M484 recovery journal was not saved.");
}

export function beginM484KeymapUpload(storage: KeymapStorage, identity: M484Identity,
  target: M484ManagedKeymap, recover = false): M484KeymapJournal {
  const next = parseM484ManagedKeymap(target, identity);
  const old = readM484KeymapJournal(storage, identity);
  if (old?.status === "pending" && !recover) throw new Error("Recover the interrupted M484 upload first.");
  const entry: M484KeymapJournal = {
    status: "pending", previous: old?.status === "submitted" ? old.target : old?.previous ?? null, target: next,
  };
  store(storage, identity, entry);
  return entry;
}

export function finishM484KeymapUpload(storage: KeymapStorage, identity: M484Identity, pending: M484KeymapJournal): M484KeymapJournal {
  if (pending.status !== "pending" || JSON.stringify(readM484KeymapJournal(storage, identity)) !== JSON.stringify(pending)) {
    throw new Error("The M484 recovery journal changed during upload.");
  }
  const entry: M484KeymapJournal = { ...pending, status: "submitted" };
  store(storage, identity, entry);
  return entry;
}
