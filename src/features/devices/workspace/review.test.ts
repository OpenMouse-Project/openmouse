import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as feedback from "../../../device/workspace-feedback.ts";
import * as options from "../../../device/options.ts";
import * as traits from "../../../device/traits.ts";
import * as i18n from "../../../i18n/index.ts";
import { x3Fixture } from "../../../device/preview/attack-shark-x3.ts";
import * as summaries from "./value-summary.ts";

// Exercise the props passed to native inputs and shared controls without HID or a browser.
function render(file: string, review = false) {
  const exports: any = {};
  const fields = new Map<string, any>();
  const writes: unknown[][] = [];
  const jsx = (type: string, props: any) => {
    if (props.id) fields.set(props.id, props);
    if (type === "color" || type === "button") fields.set(props.children ?? type, props);
    return props.children;
  };
  const code = ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, require(name: string) {
    if (name === "@openmouse/protocol/xiaomi") return { XIAOMI_KEY_MODIFIERS: {}, XIAOMI_KEY_CODES: {} };
    if (name === "react") return { useState: (v: unknown) => [review || v], useEffect() {} };
    if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
    if (name.endsWith("/controller")) return { PULSAR_SLEEP_OPTIONS: [], applyDpiStageColor: (...args: unknown[]) => writes.push(args) };
    if (name.endsWith("/workspace-feedback")) return feedback;
    if (name.endsWith("/traits")) return traits;
    if (name.endsWith("/options")) return options;
    if (name.endsWith("/noir.ts")) return { isNoirKsnakeStatus: () => false };
    if (name.endsWith("/i18n/index")) return i18n;
    if (name.endsWith("/DpiCard")) return { StageColorPicker: "color" };
    if (name === "./controls") return { locked: () => false };
    if (name === "./value-summary") return summaries;
    return {};
  } });
  const snapshot = {
    ...x3Fixture, deviceStatus: x3Fixture.status, preferences: { locale: "en" },
    pending: { keys: [] as string[], labels: [] as string[], count: 0 },
    gameProfileDraft: false, gameProfileKeys: [] as string[],
    workspaceFeedback: { results: [], uncertain: ["sleep", "deep-sleep", "debounce", "button-Back", "dpi-stage-color-0"],
      proposedColors: { "dpi-stage-color-0": "#abcdef" } } as feedback.WorkspaceFeedback,
    traits: { directMode: true }, capabilities: { debounceOptions: [2, 4, 6, 8, 10, 12] },
  };
  return { exports, snapshot, fields, writes };
}

test("echo-only menus and button mappings allow the same selection again", () => {
  const { exports, snapshot, fields } = render("../cards/AdvancedCards.tsx");
  const draw = () => {
    exports.SleepCard({ snapshot });
    exports.DebounceCard({ snapshot });
    exports.ButtonMappingCard({ snapshot });
  };
  draw();
  for (const id of ["sleep-select", "deep-sleep-select", "debounce-select"]) {
    assert.equal(fields.get(id).value, null);
    assert.ok(!fields.get(id).disabled);
  }
  assert.equal(fields.get("button-back-select").value, "");
  assert.equal(fields.get("button-forward-select").value, "Forward");
  snapshot.gameProfileDraft = true;
  snapshot.gameProfileKeys = ["sleep", "button-Back"];
  draw();
  assert.equal(fields.get("sleep-select").value, 300);
  assert.equal(fields.get("button-back-select").value, "Backward");
  assert.equal(fields.get("deep-sleep-select").value, null);
  assert.equal(fields.get("debounce-select").value, null);
  snapshot.gameProfileKeys.push("deep-sleep", "debounce");
  draw();
  assert.equal(fields.get("deep-sleep-select").value, 30);
  assert.equal(fields.get("debounce-slider").value, 4);
  snapshot.gameProfileDraft = false;
  snapshot.gameProfileKeys = [];
  snapshot.pending.keys = ["sleep", "deep-sleep", "debounce", "button-Back"];
  draw();
  assert.equal(fields.get("sleep-select").value, 300);
  assert.equal(fields.get("deep-sleep-select").value, 30);
  assert.equal(fields.get("debounce-slider").value, 4);
  assert.equal(fields.get("button-back-select").value, "Backward");
});

test("unconfirmed stage colors can be retried unchanged or edited", () => {
  const { exports, snapshot, fields, writes } = render("./X3Panel.tsx");
  const text = exports.X3Panel({ snapshot }).flat(Infinity);
  assert.ok(text.includes(i18n.t("en", "diag.notReported")));
  assert.equal(fields.get("color").color, "#abcdef");
  fields.get(i18n.t("en", "set.retry")).onClick();
  fields.get("color").onCommit("#123456");
  assert.deepEqual(writes, [[0, "#abcdef"], [0, "#123456"]]);
});

test("Review includes the selected macro name and the generic DPI receipt", () => {
  const { exports, snapshot } = render("./ChangeBar.tsx", true);
  const previous = snapshot.status;
  snapshot.status = { ...previous, dpi: 1200, buttonMappings: { ...previous.buttonMappings, Back: "Macro" } };
  snapshot.pending = { keys: ["button-Back"], labels: ["Back → Quick cast"], count: 1 };
  snapshot.workspaceFeedback = { results: [{ key: "dpi", outcome: "sent" }], previous, proposed: snapshot.status };
  const text = exports.ChangeBar({ snapshot }).flat(Infinity);
  for (const value of ["Back → Quick cast", "DPI", "Sent · 1200 DPI", "Previously reported · 800 DPI"]) {
    assert.ok(text.includes(value), value);
  }
});

test("DPI receipts use the edited stage even after a later selection", () => {
  const { exports, snapshot } = render("./ChangeBar.tsx", true);
  const previous = snapshot.status;
  const proposed = { ...previous, dpi: 1600, activeDpiStage: 1, dpiStages: [1200, 1600] };
  snapshot.workspaceFeedback = { results: [{ key: "dpi", reading: "dpi-stage-0", outcome: "sent" }], previous, proposed };
  const text = exports.ChangeBar({ snapshot }).flat(Infinity);
  assert.ok(text.includes("Stage 1 DPI"));
  assert.ok(text.includes("Sent · 1200 DPI"));
  assert.ok(text.includes("Previously reported · 800 DPI"));
  assert.ok(!text.includes("Sent · 1600 DPI"));
});
