import type { M484RawHallRow } from "@openmouse/keyboard-protocol/redragon";

interface RawObservation {
  index: number;
  reports: number;
  last: number;
  min: number;
  max: number;
  mean: number;
  m2: number;
}

/** Bounded, online per-key statistics; never retains the 6 kHz report stream. */
export class M484RawHallAudit {
  private readonly keys: Set<number>;
  private readonly observations = new Map<number, RawObservation>();
  rows = 0;

  constructor(indices: readonly number[]) {
    this.keys = new Set(indices);
  }

  observe({ row, samples }: M484RawHallRow): void {
    this.rows++;
    for (let column = 0; column < samples.length; column++) {
      const index = row * 22 + column;
      if (!this.keys.has(index)) continue;
      const value = samples[column]!;
      const old = this.observations.get(index);
      if (!old) {
        this.observations.set(index, { index, reports: 1, last: value, min: value, max: value, mean: value, m2: 0 });
        continue;
      }
      old.reports++;
      old.last = value;
      old.min = Math.min(old.min, value);
      old.max = Math.max(old.max, value);
      const delta = value - old.mean;
      old.mean += delta / old.reports;
      old.m2 += delta * (value - old.mean);
    }
  }

  summary() {
    return [...this.observations.values()].map(({ m2, ...key }) => ({
      ...key, range: key.max - key.min,
      standardDeviation: Math.sqrt(Math.max(0, m2 / key.reports)),
    })).sort((a, b) => b.range - a.range || a.index - b.index);
  }
}
