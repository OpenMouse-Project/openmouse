import assert from "node:assert/strict";
import { test } from "node:test";
import { M484TravelAudit, summarizeM484TravelExercise } from "./m484-travel-audit.ts";

const sample = (index: number, steps: number) => ({ index, steps, row: Math.floor(index / 22), column: index % 22 });
test("missing data stays missing and nonzero released endpoints are preserved", () => {
  const audit = new M484TravelAudit(40, 100);
  audit.observe(sample(70, 39), 101);
  audit.observe(sample(70, 1), 120);
  audit.observe(sample(66, 3), 121);
  const result = summarizeM484TravelExercise(audit, [70, 71]);
  assert.deepEqual(result.targets[0], { index: 70, firstMs: 1, lastMs: 20, reports: 2, min: 1, max: 39, last: 1, zeroReports: 0, fullReports: 0, aboveRange: 0 });
  assert.deepEqual(result.targets[1], { index: 71, reports: 0 });
  assert.deepEqual(result.otherActivity.map(key => key.index), [66]);
});

test("zero and full endpoint counts survive bounded raw event retention", () => {
  const audit = new M484TravelAudit(40, 0, 2);
  for (const [i, steps] of [0, 40, 41, 0].entries()) audit.observe(sample(70, steps), i);
  assert.equal(audit.events.length, 2);
  assert.equal(audit.dropped, 2);
  const key = audit.observations.get(70)!;
  assert.equal(key.zeroReports, 2);
  assert.equal(key.fullReports, 1);
  assert.equal(key.aboveRange, 1);
  assert.equal(key.last, 0);
});
