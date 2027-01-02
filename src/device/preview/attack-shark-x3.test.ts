import assert from "node:assert/strict";
import test from "node:test";
import { x3Fixture, x3PreviewClient } from "./attack-shark-x3.ts";

test("X3 preview edits and activation are independent and local to the preview", async () => {
  const client = x3PreviewClient();
  await client.setDpiStageCount(8);
  await client.setDpiStageValue(7, 1050);
  assert.equal((await client.readStatus()).dpi, 800);
  await client.setActiveDpiStage(7);
  assert.equal((await client.readStatus()).dpi, 1050);
  await client.setDpiStageCount(3);
  await client.setX11KeyboardShortcut("Back", 1, 27);
  const result = await client.readStatus();
  assert.equal(result.activeDpiStage, 2);
  assert.equal(result.dpi, result.dpiStages?.[2]);
  assert.equal(result.buttonMappings?.Back, "Ctrl+X");
  assert.equal(result.defaultButtonMappings?.Back, "Backward");
  await client.close();
  assert.deepEqual(await x3PreviewClient().readStatus(), x3Fixture.status);
});
