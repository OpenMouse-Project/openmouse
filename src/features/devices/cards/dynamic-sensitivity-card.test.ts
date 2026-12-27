import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

type Point = { speed: number; gain: number };

const saved: Point[] = [
  { speed: 0, gain: 1 }, { speed: 70, gain: 1.2 }, { speed: 140, gain: 1.4 }, { speed: 210, gain: 1.6 }, { speed: 280, gain: 1.8 },
];
const code = ts.transpileModule(readFileSync(new URL("./PerformanceCards.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function nodes(node: any): any[] {
  if (Array.isArray(node)) return node.flatMap(nodes);
  return node && typeof node === "object" ? [node, ...nodes(node.props?.children)] : [];
}

function harness() {
  let draft: { value: unknown } | null = null;
  let tree: any;
  let staged: Point[] | null = null;
  let effects: Array<{ run: () => void; deps: unknown[] }> = [];
  let index = 0;
  const curves: Point[][] = [];
  const card: any = {};
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  vm.runInNewContext(code, {
    exports: card,
    require: (name: string) => {
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "react") {
        return {
          useEffect(run: () => void, deps: unknown[]) {
            const at = index++;
            const changed = !effects[at] || deps.some((value, i) => !Object.is(value, effects[at]!.deps[i]));
            effects[at] = { run: changed ? run : () => undefined, deps };
          },
          useState(initial: unknown) {
            const state = draft ??= { value: initial };
            return [state.value, (value: unknown) => { state.value = value; }];
          },
        };
      }
      if (name.endsWith("/controller")) return { applyCustomCurve: (points: Point[]) => curves.push(structuredClone(points)) };
      if (name.endsWith("i18n/index")) return { t: (_: unknown, key: string) => key, displayText: (_: unknown, text: string) => text };
      return {};
    },
  });
  const draw = () => {
    index = 0;
    tree = card.DynamicSensitivityCard({
      snapshot: {
        status: { dynamicSensitivityEnabled: true, dynamicSensitivityMode: "custom" },
        preferences: { locale: "en" }, pending: { keys: staged ? ["wallhack-curve"] : [] }, settingsPending: false,
        stagedCustomCurve: staged, wallhackCurves: { custom: saved }, wallhackCurvesLoading: false, wallhackCurvesError: null,
      },
    });
  };
  const render = () => {
    draw();
    for (const { run } of effects) run();
    draw();
  };
  render();
  return {
    curves,
    gains: () => nodes(tree).filter((node) => node.props?.["aria-label"]?.startsWith("perf.dynSensGain")).map((node) => node.props.value),
    stage(points: Point[] | null) { staged = points; render(); },
    remount() { draft = null; effects = []; render(); },
    type(label: string, value: number) {
      nodes(tree).find((node) => node.props?.["aria-label"] === label).props.onChange({ currentTarget: { value: String(value) } });
      render();
    },
    save() { nodes(tree).find((node) => node.type === "button" && node.props.children === "perf.dynSensSave").props.onClick(); },
  };
}

test("saving a custom curve keeps every point edited since the last save", () => {
  const h = harness();
  h.type("perf.dynSensGain 1", 1.5);
  h.type("perf.dynSensGain 2", 2);
  h.type("perf.dynSensSpeed 3", 150);
  h.save();
  assert.deepEqual(h.curves, [[{ speed: 0, gain: 1.5 }, { speed: 70, gain: 2 }, { speed: 150, gain: 1.4 }, saved[3], saved[4]]]);
});

test("a staged curve stays visible, and reverting it shows the curve on the mouse again", () => {
  const h = harness();
  h.type("perf.dynSensGain 1", 1.5);
  h.save();
  h.stage(h.curves[0]!);
  assert.deepEqual(h.gains(), [1.5, 1.2, 1.4, 1.6, 1.8]);
  h.stage(null);
  assert.deepEqual(h.gains(), [1, 1.2, 1.4, 1.6, 1.8]);
});

test("a staged curve survives leaving the tab, and the next edit builds on it", () => {
  const h = harness();
  h.type("perf.dynSensGain 1", 1.5);
  h.save();
  h.stage(h.curves[0]!);
  h.remount();
  assert.deepEqual(h.gains(), [1.5, 1.2, 1.4, 1.6, 1.8]);
  h.type("perf.dynSensGain 2", 2);
  h.save();
  assert.deepEqual(h.curves[1]!.map((point) => point.gain), [1.5, 2, 1.4, 1.6, 1.8]);
});

test("an edit made after saving stays when the staged curve is written or refused", () => {
  const h = harness();
  h.type("perf.dynSensGain 1", 1.5);
  h.save();
  assert.deepEqual(h.gains(), [1.5, 1.2, 1.4, 1.6, 1.8]);
  h.stage(h.curves[0]!);
  h.type("perf.dynSensGain 2", 2);
  h.stage(null);
  assert.deepEqual(h.gains(), [1.5, 2, 1.4, 1.6, 1.8]);
});
