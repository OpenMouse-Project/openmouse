import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import * as xiaomi from "@openmouse/protocol/xiaomi";
import ts from "typescript";
import * as slx from "../../../device/finalmouse-slx.ts";
import { PREVIEW_FIXTURES } from "../../../device/preview/preview-fixtures.ts";
import * as i18n from "../../../i18n/index.ts";

const cardCode = ts.transpileModule(readFileSync(new URL("./AdvancedCards.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

// Render the card and its local components down to the shared UI primitives.
function card(live: slx.SlxStatusFields, draft?: slx.SlxStatusFields, scope = "auto", busy = false) {
  const exports: any = {};
  const calls: unknown[][] = [];
  const jsx = (type: unknown, props: any) => typeof type === "function" ? type(props) : props;
  vm.runInNewContext(cardCode, {
    exports,
    require(name: string) {
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "react") return { useState: () => [scope, () => {}] };
      if (name === "@openmouse/protocol/xiaomi") return xiaomi;
      if (name.endsWith("/i18n/index")) return i18n;
      if (name.endsWith("/finalmouse-slx.ts")) return slx;
      if (name.endsWith("/controller")) return new Proxy({}, {
        get: (_, method) => (...args: unknown[]) => calls.push([method, ...args]),
      });
      return {};
    },
  });
  const deviceStatus = { ...PREVIEW_FIXTURES["finalmouse-slx"].status, ...live };
  const tree = exports.TmrDsCard({ snapshot: {
    deviceStatus, status: { ...deviceStatus, ...draft }, preferences: { locale: "en" },
    settingInProgress: busy, pending: { busy, keys: draft ? ["finalmouse-click-mode"] : [] },
  } });
  const flatten = (node: any): any[] => Array.isArray(node) ? node.flatMap(flatten)
    : node && typeof node === "object" ? [node, ...flatten(node.children)] : [node];
  const nodes = flatten(tree);
  return {
    calls, text: nodes.filter(node => typeof node === "string").join(""),
    field: (id: string) => nodes.find(node => node?.id === `finalmouse-${id}`),
    thresholds: nodes.find(node => node?.thresholds)?.thresholds,
  };
}

test("a pending Ultraclick locks only the selected button and shows the last reported mode", () => {
  const h = card({ finalmouseTmrThrL: 10 }, { finalmouseClickIntentL: 3 });
  assert.match(h.text, /Pending · Mouse reported TMR Analog/);
  assert.equal(h.field("click-mode-left").value, "ultraclick");
  assert.equal(h.field("actuation-left").value, 10);
  assert.equal(h.field("actuation-left").disabled, true);
  assert.equal(h.field("intent-left").value, true);
  assert.equal(h.field("intent-left").disabled, true);
  assert.equal(h.field("rt-left").disabled, false);
  assert.equal(h.field("actuation-right").disabled, false);
  h.field("click-mode-right").onChange("ultraclick");
  assert.deepEqual(h.calls, [["applyFinalmouseClickMode", "right", "ultraclick"]]);
  const applying = card({}, { finalmouseClickIntentL: 3 }, "auto", true);
  assert.ok(applying.text.includes(i18n.t("en", "pend.applying")));
  assert.equal(applying.field("click-mode-left").disabled, true);
});

test("a reported analog mode needs the Intent flag for each selected button", () => {
  const draft = { finalmouseClickIntentL: 3, finalmouseClickIntentR: 2 };
  for (const live of [{ finalmouseClickIntentL: null }, { finalmouseClickIntentR: null }]) {
    const separate = card(live, draft, "independent");
    assert.match(separate.text, /Mouse reported Unknown/);
    assert.match(separate.text, /Mouse reported TMR Analog/);
    const shared = card(live, draft, "both");
    assert.match(shared.text, /Mouse reported Unknown/);
    assert.equal(shared.field("click-mode-both").value, "ultraclick");
  }
});

test("the shared menu represents mixed values without copying the left button", () => {
  const h = card({ finalmouseClickIntentL: 3, finalmouseTmrHystR: 180 }, undefined, "both");
  assert.equal(h.field("click-mode-both").value, "mixed");
  assert.equal(h.field("release-both").value, -1);
  assert.equal(h.field("rt-both").value, -1);
  assert.equal(h.field("actuation-both"), undefined);
  assert.equal(h.field("intent-both"), undefined);
  h.field("click-mode-both").onChange("ultraclick");
  assert.deepEqual(h.calls, [["applyFinalmouseClickModeBoth", "ultraclick"]]);
  const shared = card({ finalmouseClickIntentL: 3, finalmouseClickIntentR: 2, finalmouseClickReleaseR: 0 });
  assert.equal(shared.field("click-mode-both").value, "ultraclick");
  assert.doesNotMatch(shared.text, /Pending/);
});

test("unsupported Ultraclick stays unavailable without removing manual modes or exposing SLX on ULX", () => {
  for (const flag of [false, null, undefined]) {
    const h = card({ finalmouseUltraclickSupported: flag });
    const menu = h.field("click-mode-left");
    assert.equal(menu.disabled, false);
    assert.equal(menu.options.find((o: any) => o.value === "ultraclick").disabled, true);
  }
  assert.equal(card({ finalmouseIsSlx: false }).field("tmr-settings"), undefined);
  assert.equal(card({ finalmouseClickIntentL: 3, finalmouseUltraclickSupported: undefined }).field("release-right").disabled, true);
  assert.equal(card({}, { finalmouseProfileActive: 2 }).field("click-mode-left").disabled, true);
});

test("missing Intent does not present a confirmed analog mode without a draft", () => {
  const live = { finalmouseClickIntentL: null, finalmouseClickIntentR: null };
  for (const side of ["both", "left", "right"]) {
    const h = card(live, undefined, side === "both" ? "both" : "independent");
    const menu = h.field(`click-mode-${side}`);
    assert.equal(menu.value, null);
    assert.match(menu.ariaLabel, /Unknown/);
    assert.doesNotMatch(h.text, /Pending/);
  }
  const h = card({ ...live, finalmouseClickModeL: 0 }, { finalmouseClickModeL: 1 }, "independent");
  assert.equal(h.field("click-mode-left").value, 1);
  assert.equal(h.field("click-mode-right").value, null);
});

test("swapping mixed modes shows both reported buttons in shared scope", () => {
  const live = { finalmouseClickModeL: 0, finalmouseClickModeR: 1 };
  const h = card(live, { finalmouseClickModeL: 1, finalmouseClickModeR: 0 }, "both");
  assert.equal(h.field("click-mode-both").value, "mixed");
  assert.match(h.text, /Pending · Mouse reported Left click · Mechanical.*Right click · TMR Analog/);
  assert.doesNotMatch(card(live, { finalmouseClickReleaseR: 0 }, "both").text, /Pending/);
});

test("firmware without Ultraclick shows plain analog when it does not report Intent", () => {
  const live = { finalmouseUltraclickSupported: false, finalmouseClickIntentL: null, finalmouseClickIntentR: null };
  assert.equal(card(live, undefined, "both").field("click-mode-both").value, 1);
  assert.equal(card({ ...live, finalmouseUltraclickSupported: null }, undefined, "both").field("click-mode-both").value, 1);
  const h = card(live, { finalmouseClickModeL: 0 }, "independent");
  assert.equal(h.field("click-mode-right").value, 1);
  assert.match(h.text, /Pending · Mouse reported TMR Analog/);
});

test("an active Ultraclick can be left when the receiver cannot turn it on", () => {
  const h = card({ finalmouseUltraclickSupported: false, finalmouseClickIntentL: 3, finalmouseClickIntentR: 2 }, undefined, "both");
  const menu = h.field("click-mode-both");
  assert.equal(menu.value, "ultraclick");
  assert.equal(menu.disabled, false);
  assert.equal(h.field("release-both").disabled, false);
});

test("uncalibrated and mechanical buttons keep their stored values and fitting notes", () => {
  const flat = card({ finalmouseTmrThrL: 0, finalmouseTmrThrR: 0 }, undefined, "both");
  assert.ok(flat.text.includes(i18n.t("en", "tmr.uncalibrated")));
  assert.ok(!flat.text.includes(i18n.t("en", "tmr.missing")));
  const mechanical = card({ finalmouseClickModeL: 0, finalmouseClickIntentL: 0 }, undefined, "independent");
  assert.equal(mechanical.field("intent-left").value, true);
  assert.equal(mechanical.field("intent-left").disabled, true);
});

test("the travel graph marks the actuation point only for a known mode", () => {
  assert.deepEqual([...card({}).thresholds], [200, 150]);
  assert.deepEqual([...card({}, { finalmouseClickIntentL: 3, finalmouseClickModeR: 0 }).thresholds], [100, null]);
  const unknown = { finalmouseClickIntentL: null, finalmouseClickIntentR: null };
  assert.deepEqual([...card(unknown).thresholds], [null, null]);
  assert.deepEqual([...card({ ...unknown, finalmouseUltraclickSupported: false }).thresholds], [200, 150]);
});
