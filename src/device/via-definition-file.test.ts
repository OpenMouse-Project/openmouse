import assert from "node:assert/strict";
import test from "node:test";
import { parseViaDefinition } from "@openmouse/keyboard-protocol/via";
import { normalizeRawViaDefinition } from "./via-definition-file.ts";
import { parseViaDefinitionFile } from "./via-keyboard.ts";

const RAW = {
  name: "Raw Board",
  vendorId: "0x1234",
  productId: "0x0001",
  matrix: { rows: 2, cols: 3 },
  keycodes: [],
  menus: [],
  layouts: {
    labels: ["Split key"],
    keymap: [
      ["0,0\nl0", "0,1\nl1"],
      ["1,0\nl2", "1,1\nl3\n\n0,0", "1,2\nl4\n\n0,1"],
    ],
  },
};

test("a raw VIA definition file becomes the key list the shared parser reads", async () => {
  const definition = await parseViaDefinitionFile(JSON.stringify(RAW));
  assert.equal(definition.name, "Raw Board");
  assert.equal(definition.vendorId, 0x1234);
  assert.equal(definition.productId, 0x0001);
  assert.deepEqual(definition.matrix, { rows: 2, cols: 3 });
  assert.deepEqual(definition.labels, ["Split key"]);
  assert.equal(definition.width, 2);
  assert.equal(definition.height, 2);
  assert.deepEqual(definition.keys.map((key) => [key.row, key.col, key.x, key.y, key.led]), [
    [0, 0, 0, 0, 0],
    [0, 1, 1, 0, 1],
    [1, 0, 0, 1, 2],
  ]);
  assert.equal(definition.optionKeys[0]?.[0]?.length, 1);
  assert.equal(definition.optionKeys[0]?.[1]?.length, 1);
  assert.deepEqual(definition.optionKeys[0]?.[0]?.map((key) => [key.row, key.col, key.x, key.y]), [[1, 1, 1, 1]]);
  // The alternative key is moved over the default key instead of sitting one unit to its right.
  assert.deepEqual(definition.optionKeys[0]?.[1]?.map((key) => [key.row, key.col, key.x, key.y]), [[1, 2, 1, 1]]);
});

test("a rotated layout alternative keeps its rotation origin anchored", async () => {
  const definition = await parseViaDefinitionFile(JSON.stringify({
    ...RAW,
    matrix: { rows: 2, cols: 2 },
    layouts: {
      labels: ["Rotated"],
      keymap: [
        ["0,0"],
        ["1,0\n\n\n0,0"],
        [{ x: 1, r: 30, rx: 1, ry: 1 }, "1,1\n\n\n0,1"],
      ],
    },
  }));
  const first = definition.optionKeys[0]?.[0]?.[0];
  const second = definition.optionKeys[0]?.[1]?.[0];
  assert.deepEqual([second?.x, second?.y], [first?.x, first?.y]);
  assert.deepEqual([second?.rx, second?.ry], [1, 1]);
});

test("a normalized VIA definition is left in its own shape", () => {
  const served = {
    name: "Served Board",
    vendorProductId: 0x12340001,
    matrix: { rows: 1, cols: 1 },
    layouts: { width: 1, height: 1, keys: [{ row: 0, col: 0, x: 0, y: 0, w: 1, h: 1, r: 0, rx: 0, ry: 0 }] },
  };
  const normalized = normalizeRawViaDefinition(served) as typeof served;
  assert.equal(normalized.layouts, served.layouts);
  assert.equal(normalized.vendorProductId, served.vendorProductId);
  assert.equal(parseViaDefinition(normalized).keys.length, 1);
});

test("a raw key without a matrix position is refused", async () => {
  await assert.rejects(parseViaDefinitionFile(JSON.stringify({
    ...RAW,
    layouts: { labels: [], keymap: [["not a matrix position"]] },
  })), /missing its matrix row and column/);
});
