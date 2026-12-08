import assert from "node:assert/strict";
import test from "node:test";
import { addM484DksTap, canAddM484DksTap, m484DksTaps, m484DksUsedSlots, removeM484DksTap, setM484DksThreshold, type M484Dks } from "./m484-dks-editor.ts";

const initial = (): M484Dks => ({ kind: "dks", thresholdsMm: [0.2,3.6,3.6,0.2], actions: [
  { usage: 13, steps: [1,1,0,0] }, null, { usage: 13, steps: [0,1,0,0] }, null,
] });
test("event view preserves distinct existing rows including repeated outputs", () => {
  const before = initial();
  assert.deepEqual(m484DksTaps(before,1),[{slot:0,usage:13},{slot:2,usage:13}]);
  const after = removeM484DksTap(before,1,0);
  assert.deepEqual(m484DksTaps(after,0),[{slot:0,usage:13}]);
  assert.deepEqual(m484DksTaps(after,1),[{slot:2,usage:13}]);
  assert.deepEqual(before.actions[0]?.steps,[1,1,0,0]);
  assert.equal(removeM484DksTap(after,1,2).actions[2],null);
});
test("shared output rows can span events; capacity is never silently exceeded", () => {
  let value = initial();
  value = addM484DksTap(value,2,13);
  assert.equal(m484DksUsedSlots(value),2);
  assert.deepEqual(m484DksTaps(value,2),[{slot:0,usage:13}]);
  value = addM484DksTap(value,0,4);
  value = addM484DksTap(value,3,5);
  assert.equal(m484DksUsedSlots(value),4);
  assert.equal(canAddM484DksTap(value,3,6),false);
  assert.throws(()=>addM484DksTap(value,3,6),/four/);
  assert.equal(canAddM484DksTap(value,3,13),true);
  assert.deepEqual(m484DksTaps(addM484DksTap(value,3,13),3),[{slot:0,usage:13},{slot:3,usage:5}]);
});
test("threshold edits snap to tenths and preserve downstroke/upstroke order", () => {
  const value = initial();
  assert.deepEqual(setM484DksThreshold(value,0,4).thresholdsMm,[3.6,3.6,3.6,0.2]);
  assert.deepEqual(setM484DksThreshold(value,1,0.1).thresholdsMm,[0.2,0.2,3.6,0.2]);
  assert.deepEqual(setM484DksThreshold(value,2,0.1).thresholdsMm,[0.2,3.6,0.2,0.2]);
  assert.deepEqual(setM484DksThreshold(value,3,0.30000000000000004).thresholdsMm,[0.2,3.6,3.6,0.3]);
});
