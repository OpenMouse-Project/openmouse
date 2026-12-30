import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as feedback from "../../../device/workspace-feedback.ts";
import * as traits from "../../../device/traits.ts";

const code = ts.transpileModule(readFileSync(new URL("./controls.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

// Keep the old field's event handlers alive while the controller changes targets.
function slider(props: object = {}) {
  const snapshot = {
    deviceStatus: { name: "Attack Shark X3", brand: "Attack Shark", ui: { family: "attackshark", valuesVerified: true }, activeDpiStage: 0 },
    editedProfile: 2, profile: { entry: { sector: 2 } }, pending: { busy: false },
  };
  const writes: number[] = [];
  const exports: any = {};
  const slots: any[] = [];
  let cursor = 0;
  const inputs: Record<string, any> = {};
  const jsx = (type: unknown, props: any) => {
    if (type === "input") inputs[props.type] = props;
    return typeof type === "function" ? type(props) : props;
  };
  const react = {
    createContext: () => ({}),
    useContext: () => ({ target: exports.editTarget(snapshot) }),
    useRef: (current: unknown) => slots[cursor++] ??= { current },
    useState(initial: unknown) {
      const slot = slots[cursor++] ??= { value: initial };
      return [slot.value, (v: unknown) => { slot.value = v; }];
    },
  };
  vm.runInNewContext(code, { exports, require(name: string) {
    if (name === "react") return react;
    if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
    if (name.endsWith("/controller")) return { getSnapshot: () => snapshot };
    if (name.endsWith("/workspace-feedback")) return feedback;
    if (name.endsWith("/traits")) return traits;
    if (name.endsWith("/ui-locale")) return { useUiLocale: () => "en" };
    if (name.endsWith("/i18n/index")) return { t: (_: string, key: string) => key };
    return {};
  } });
  const render = () => {
    cursor = 0;
    exports.Slider({ min: 0, max: 10, value: 3, onChange: (v: number) => writes.push(v), ...props });
  };
  render();
  return { snapshot, writes, inputs, render };
}

const pointer = { pointerId: 1, button: 0, currentTarget: {} };
const input = (valueAsNumber: number) => ({ currentTarget: { valueAsNumber, value: String(valueAsNumber) } });

test("a drag cannot follow a physical DPI switch or a change of mouse", () => {
  for (const patch of [{ activeDpiStage: 2 }, { name: "Attack Shark X6" }]) {
    const { snapshot, inputs, writes } = slider();
    inputs.range.onPointerDown(pointer);
    inputs.range.onInput(input(5));
    Object.assign(snapshot.deviceStatus, patch);
    inputs.range.onPointerUp(pointer);
    assert.deepEqual(writes, []);
  }
});

test("DPI blur cancels after the active stage changes", () => {
  for (const switchSlot of [true, false]) {
    const h = slider({ value: 800, numbers: [400, 800, 1600], max: 2 });
    h.inputs.number.onInput(input(1600));
    h.render();
    if (switchSlot) h.snapshot.deviceStatus.activeDpiStage = 3;
    h.inputs.number.onBlur();
    assert.deepEqual(h.writes, switchSlot ? [] : [1600]);
  }
});

test("Escape cancels the whole drag and releasing another key never commits it", () => {
  const { inputs: { range }, writes } = slider();
  range.onPointerDown(pointer);
  range.onInput(input(5));
  range.onKeyUp({ key: "Shift" });
  range.onKeyDown({ key: "Escape" });
  range.onKeyUp({ key: "Escape" });
  range.onInput(input(6));
  range.onPointerUp(pointer);
  assert.deepEqual(writes, []);
  range.onPointerDown(pointer);
  range.onInput(input(7));
  range.onPointerUp(pointer);
  range.onLostPointerCapture(pointer);
  assert.deepEqual(writes, [7]);
});

test("a mixed or unknown value accepts an explicit minimum without an input event", () => {
  for (const props of [{ value: null, mixed: true }, { value: 0, unknown: true }]) {
    const { inputs: { range }, writes } = slider(props);
    range.onBlur();
    range.onPointerDown(pointer);
    range.onPointerCancel(pointer);
    assert.deepEqual(writes, []);
    range.onKeyDown({ key: "Home" });
    range.onKeyUp({ key: "Home" });
    range.onPointerDown(pointer);
    range.onPointerUp(pointer);
    assert.deepEqual(writes, [0, 0]);
  }
});

test("the X3 number spinner advances by one supported DPI step", () => {
  const h = slider({ value: 800, numbers: [750, 800, 850], max: 2 });
  const field = h.inputs.number;
  assert.equal(field.step, 50);
  field.onInput(input(field.value + field.step));
  h.render();
  h.inputs.number.onBlur();
  assert.deepEqual(h.writes, [850]);
});
