import assert from "node:assert/strict";
import { test } from "node:test";
import { M484RawHallAudit } from "./m484-raw-hall-audit.ts";

test("raw Hall audit uses zero-based matrix indices and retains only active positions", () => {
  const audit = new M484RawHallAudit([46, 47, 68]);
  for (const value of [100, 110, 120]) {
    const samples = new Uint16Array(22);
    samples[2] = value;
    samples[3] = 50;
    samples[4] = 200; // Unpopulated position is excluded.
    audit.observe({ row: 2, samples });
  }
  assert.equal(audit.rows, 3);
  const values = audit.summary();
  assert.deepEqual(values.map(v => v.index), [46, 47]);
  assert.equal(values[0]!.reports, 3);
  assert.equal(values[0]!.range, 20);
  assert.equal(values[0]!.mean, 110);
  assert.ok(Math.abs(values[0]!.standardDeviation - Math.sqrt(200 / 3)) < 1e-10);
  assert.equal(values[1]!.range, 0);
});

test("raw Hall audit aggregates later samples without retaining an event log", () => {
  const audit = new M484RawHallAudit([68]);
  const samples = new Uint16Array(22);
  for (let i = 0; i < 10_000; i++) {
    samples[2] = i % 2;
    audit.observe({ row: 3, samples });
  }
  assert.deepEqual(audit.summary(), [{ index: 68, reports: 10_000, last: 1, min: 0, max: 1,
    mean: 0.5, range: 1, standardDeviation: 0.5 }]);
});
