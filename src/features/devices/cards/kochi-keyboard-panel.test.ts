import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("./KochiKeyboardPanel.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const jsx = (type: unknown, props: unknown) => ({ type, props });
const panel: { KochiKeyboardPanel?: (props: { snapshot: unknown }) => any } = {};
vm.runInNewContext(code, {
  exports: panel,
  require: (name: string) => name === "react/jsx-runtime"
    ? { jsx, jsxs: jsx }
    : { t: (_: unknown, key: string) => key, displayText: (_: unknown, text: string) => text, Segmented: "segmented" },
});

test("the HB68 shows its Overview card only on the Overview tab", () => {
  for (const workspaceTab of ["overview", "advanced"]) {
    const { props } = panel.KochiKeyboardPanel!({
      snapshot: {
        workspaceTab, preferences: { locale: "en" },
        keyboard: { name: "HB68", workspace: { systemMode: "win" }, trigger: { busy: false, statusText: null } },
      },
    });
    const card = props.children.find((child: any) => child?.type === "article");
    assert.equal(props["aria-labelledby"], `workspace-tab-${workspaceTab}`);
    assert.equal(card.props.hidden, workspaceTab !== "overview", workspaceTab);
  }
});
