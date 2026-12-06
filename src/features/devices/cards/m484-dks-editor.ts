import type { M484ManagedAssignment } from "@openmouse/keyboard-protocol/redragon";

export type M484Dks = Extract<M484ManagedAssignment, { kind: "dks" }>;
export type M484DksEvent = 0 | 1 | 2 | 3;
const SLOT_COUNT = 4;
const rows = (value: M484Dks) => Array.from({ length: SLOT_COUNT }, (_, i) => value.actions[i] ?? null);

/** Expose the event view without reordering or merging the original wire rows. */
export function m484DksTaps(value: M484Dks, event: M484DksEvent): { slot: number; usage: number }[] {
  return rows(value).flatMap((action, slot) => action?.steps[event] === 1 ? [{ slot, usage: action.usage }] : []);
}

export function m484DksUsedSlots(value: M484Dks): number {
  return rows(value).filter(Boolean).length;
}

export function canAddM484DksTap(value: M484Dks, event: M484DksEvent, usage: number): boolean {
  return rows(value).some(action => !action || (action.usage === usage && action.steps[event] === 0));
}

/** A matching output row can be reused at another event. Never overwrite another event's taps. */
export function addM484DksTap(value: M484Dks, event: M484DksEvent, usage: number): M484Dks {
  const actions = rows(value);
  let slot = actions.findIndex(action => action?.usage === usage && action.steps[event] === 0);
  if (slot < 0) slot = actions.findIndex(action => action === null);
  if (slot < 0) throw new RangeError("All four M484 DKS output slots are occupied.");
  const old = actions[slot];
  const steps = [...(old?.steps ?? [0, 0, 0, 0])] as [0 | 1, 0 | 1, 0 | 1, 0 | 1];
  steps[event] = 1;
  actions[slot] = { usage, steps };
  return { ...value, actions };
}

export function removeM484DksTap(value: M484Dks, event: M484DksEvent, slot: number): M484Dks {
  const actions = rows(value);
  const old = actions[slot];
  if (!old || old.steps[event] !== 1) return value;
  const steps = [...old.steps] as [0 | 1, 0 | 1, 0 | 1, 0 | 1];
  steps[event] = 0;
  actions[slot] = steps.some(Boolean) ? { ...old, steps } : null;
  return { ...value, actions };
}

export function m484DksThresholdBounds(value: M484Dks, event: M484DksEvent): readonly [number, number] {
  const [shallow, deep, deepRelease, shallowRelease] = value.thresholdsMm;
  switch (event) {
    case 0: return [0.1, deep];
    case 1: return [shallow, 4];
    case 2: return [shallowRelease, 4];
    case 3: return [0.1, deepRelease];
  }
}

export function setM484DksThreshold(value: M484Dks, event: M484DksEvent, mm: number): M484Dks {
  if (!Number.isFinite(mm)) return value;
  const [min, max] = m484DksThresholdBounds(value, event);
  const thresholdsMm = [...value.thresholdsMm] as [number, number, number, number];
  thresholdsMm[event] = Math.max(min, Math.min(max, Math.round(mm * 10) / 10));
  return { ...value, thresholdsMm };
}
