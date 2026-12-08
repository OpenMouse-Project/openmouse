import type { M484TravelSample } from "@openmouse/keyboard-protocol/redragon";

export interface TravelObservation {
  index: number;
  firstMs: number;
  lastMs: number;
  reports: number;
  min: number;
  max: number;
  last: number;
  zeroReports: number;
  fullReports: number;
  aboveRange: number;
}

export class M484TravelAudit {
  readonly observations = new Map<number, TravelObservation>();
  readonly events: { ms: number; index: number; steps: number }[] = [];
  dropped = 0;
  readonly maximumSteps: number;
  readonly startMs: number;
  readonly eventLimit: number;
  constructor(maximumSteps: number, startMs: number, eventLimit = 100_000) {
    this.maximumSteps = maximumSteps;
    this.startMs = startMs;
    this.eventLimit = eventLimit;
  }
  observe(sample: M484TravelSample, timeMs: number): void {
    const ms = timeMs - this.startMs;
    const { index, steps } = sample;
    const old = this.observations.get(index);
    this.observations.set(index, {
      index, firstMs: old?.firstMs ?? ms, lastMs: ms, reports: (old?.reports ?? 0) + 1,
      min: Math.min(old?.min ?? steps, steps), max: Math.max(old?.max ?? steps, steps), last: steps,
      zeroReports: (old?.zeroReports ?? 0) + Number(steps === 0),
      fullReports: (old?.fullReports ?? 0) + Number(steps === this.maximumSteps),
      aboveRange: (old?.aboveRange ?? 0) + Number(steps > this.maximumSteps),
    });
    if (this.events.length < this.eventLimit) this.events.push({ ms, index, steps });
    else this.dropped++;
  }
}

/** User-declared exercise, not inferred physical truth. No report is not zero. */
export function summarizeM484TravelExercise(audit: M484TravelAudit, expected: readonly number[]) {
  const targets = new Set(expected);
  const values = [...audit.observations.values()].sort((a, b) => a.index - b.index);
  return {
    targets: expected.map(index => audit.observations.get(index) ?? { index, reports: 0 }),
    otherActivity: values.filter(key => !targets.has(key.index) && key.max > 0),
    observed: values,
  };
}
