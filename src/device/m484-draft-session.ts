import type { M484ManagedKeymap } from "@openmouse/keyboard-protocol/redragon";

type Operation = "import" | "upload";
interface DraftSnapshot {
  draft: M484ManagedKeymap | null;
  baseline: M484ManagedKeymap | null;
  operation: Operation | null;
}

function dirty({ draft, baseline }: DraftSnapshot): boolean {
  return draft !== null && JSON.stringify(draft) !== JSON.stringify(baseline);
}

/** Local, unsubmitted work belongs to one live session, never a model name. */
export class M484DraftSession {
  private snapshot: DraftSnapshot = { draft: null, baseline: null, operation: null };
  private listeners = new Set<() => void>();
  private closed = false;
  private warning = false;
  private beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };

  getSnapshot = (): DraftSnapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  get dirty(): boolean { return dirty(this.snapshot); }

  private update(snapshot: DraftSnapshot): void {
    this.snapshot = snapshot;
    if (typeof window !== "undefined" && this.warning !== this.dirty) {
      this.warning = this.dirty;
      if (this.warning) window.addEventListener("beforeunload", this.beforeUnload);
      else window.removeEventListener("beforeunload", this.beforeUnload);
    }
    for (const listener of this.listeners) listener();
  }

  setDraft(draft: M484ManagedKeymap, baseline: M484ManagedKeymap): void {
    if (!this.closed) this.update({ ...this.snapshot, draft, baseline });
  }

  begin(operation: Operation): boolean {
    if (this.closed || this.snapshot.operation) return false;
    this.update({ ...this.snapshot, operation });
    return true;
  }

  end(): void {
    if (!this.closed) this.update({ ...this.snapshot, operation: null });
  }

  discard(): void {
    if (!this.closed && !this.snapshot.operation) this.update({ draft: null, baseline: null, operation: null });
  }

  /** Call only at the synchronous teardown boundary, after asynchronous preparation. */
  permitDeparture(manual: boolean, confirm: () => boolean): boolean {
    if (this.snapshot.operation) return false;
    if (!this.dirty) return true;
    if (!manual || !confirm()) return false;
    this.discard();
    return true;
  }

  /** Return an orphan for explicit recovery if a dirty session is lost. */
  close(): M484ManagedKeymap | null {
    const recovery = this.dirty ? this.snapshot.draft : null;
    this.closed = true;
    this.update({ draft: null, baseline: null, operation: null });
    this.listeners.clear();
    return recovery;
  }
}

const sessions = new WeakMap<object, M484DraftSession>();
export function m484DraftSession(session: object): M484DraftSession {
  let draft = sessions.get(session);
  if (!draft) {
    draft = new M484DraftSession();
    sessions.set(session, draft);
  }
  return draft;
}
export function existingM484DraftSession(session: object | null): M484DraftSession | undefined {
  return session ? sessions.get(session) : undefined;
}

export interface M484DetachedDraft {
  readonly id: number;
  readonly recordedAt: string;
  readonly image: M484ManagedKeymap;
}

/** Recovery is application-owned, not a notification or a hardware identity. */
export class M484DetachedDrafts {
  private drafts: readonly M484DetachedDraft[] = [];
  private listeners = new Set<() => void>();
  private nextId = 0;
  private beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };

  getSnapshot = (): readonly M484DetachedDraft[] => this.drafts;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private update(drafts: readonly M484DetachedDraft[]): void {
    if (typeof window !== "undefined" && Boolean(this.drafts.length) !== Boolean(drafts.length)) {
      if (drafts.length) window.addEventListener("beforeunload", this.beforeUnload);
      else window.removeEventListener("beforeunload", this.beforeUnload);
    }
    this.drafts = drafts;
    for (const listener of this.listeners) listener();
  }

  retain(image: M484ManagedKeymap): void {
    this.update([...this.drafts, { id: ++this.nextId, recordedAt: new Date().toISOString(), image }]);
  }

  remove(id: number): void {
    if (this.drafts.some(draft => draft.id === id)) this.update(this.drafts.filter(draft => draft.id !== id));
  }
}

export const detachedM484Drafts = new M484DetachedDrafts();
