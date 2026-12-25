import assert from "node:assert/strict";
import { test } from "node:test";
import { createM484ManagedKeymap, editM484ManagedAssignment, editM484ManagedFn, addM484ManagedRapidSwitch, m484FactoryKeymap } from "@openmouse/keyboard-protocol/redragon";
import { m484BindingMark, m484KeyThresholds, m484BoardId, m484FileStem, m484IdentityFileStem, m484IdentityModelName, m484ResetHint } from "./m484-key-display.ts";
import { M484_UI_STRINGS } from "../../../i18n/locales/m484-ui.ts";

const identity = { board: "M484", hardwareCode: "22", deviceClass: "KB", makerCode: "FR",
  product: "7272USZAXNHJHERGB", firmware: "V1_13_00", build: "Aug 19 2024 13:42:28" };
test("marks distinguish factory keys, ordinary/rotary edits and every supported special assignment", () => {
  const base = m484FactoryKeymap(identity)!.base;
  let image = createM484ManagedKeymap(identity, base);
  image = editM484ManagedAssignment(image, 16, { kind: "keyboard", usage: 0x68 });
  image = editM484ManagedAssignment(image, 14, { kind: "combination", modifier: 0xe0, usage: 4 });
  image = editM484ManagedAssignment(image, 90, { kind: "mt", tapUsage: 13, holdUsage: 14, holdMs: 150 });
  image = editM484ManagedAssignment(image, 91, { kind: "tgl", usage: 20 });
  image = editM484ManagedAssignment(image, 92, { kind: "dks", thresholdsMm: [0.2, 3.6, 3.6, 0.2], actions: [{ usage: 13, steps: [1, 0, 0, 0] }] });
  image = editM484ManagedAssignment(image, 69, { kind: "macro", events: [{ usage: 4, pressed: true, delayMs: 50 }, { usage: 4, pressed: false, delayMs: 0 }] });
  image = addM484ManagedRapidSwitch(image, 68, 70);
  assert.equal(m484BindingMark(image, base, 68), "rs");
  assert.equal(m484BindingMark(image, base, 70), "rs");
  for (const [index, expected] of [[0,"default"],[16,"remap"],[17,"default"],[14,"remap"],[90,"mt"],[91,"tgl"],[92,"dks"],[69,"macro"]] as const) {
    assert.equal(m484BindingMark(image, base, index), expected);
  }
  assert.equal(m484BindingMark(editM484ManagedAssignment(image, 90, "factory"), base, 90), "default");
});

test("reported per-key thresholds preserve split actuation and independent RT, without inventing unknown modes", () => {
  const key = { mode: 0x0d, actuationSteps: 5, secondaryActuationSteps: 5, rapidPressSteps: 1, rapidReleaseSteps: 2 };
  const format = (mm: number) => mm.toFixed(1);
  assert.deepEqual(m484KeyThresholds(key, 0.1, format), { actuation: "0.5", rapid: "on", press: "0.1", release: "0.2" });
  assert.equal(m484KeyThresholds({ ...key, secondaryActuationSteps: 7 }, 0.1, format).actuation, "0.5/0.7");
  assert.equal(m484KeyThresholds({ ...key, mode: 0 }, 0.1, format).rapid, "off");
  assert.equal(m484KeyThresholds({ ...key, mode: 0xff }, 0.1, format).rapid, "unknown");
});

test("Fn annotations use the selected layer and shared advanced records", () => {
  const base = m484FactoryKeymap(identity)!.base;
  let image = createM484ManagedKeymap(identity, base);
  image = editM484ManagedAssignment(image, 68, { kind: "keyboard", usage: 0x68 });
  image = editM484ManagedFn(image, 68, { kind: "mt", tapUsage: 13, holdUsage: 14, holdMs: 150 }, []);
  image = editM484ManagedFn(image, 69, { kind: "macro", events: [{ usage: 4, pressed: true, delayMs: 50 }, { usage: 4, pressed: false, delayMs: 0 }] }, []);
  image = editM484ManagedFn(image, 70, { kind: "tgl", usage: 20 }, []);
  image = editM484ManagedFn(image, 71, { kind: "dks", thresholdsMm: [0.2, 3.6, 3.6, 0.2], actions: [{ usage: 13, steps: [1, 0, 0, 0] }] }, []);
  assert.equal(m484BindingMark(image, base, 68), "remap");
  assert.equal(m484BindingMark(image, base, 68, "fn"), "mt");
  assert.equal(m484BindingMark(image, base, 69, "fn"), "macro");
  assert.equal(m484BindingMark(image, base, 70, "fn"), "tgl");
  assert.equal(m484BindingMark(image, base, 71, "fn"), "dks");
  assert.equal(m484BindingMark(image, base, 72, "fn"), "default");
  assert.equal(m484BindingMark(editM484ManagedFn(image,68,"factory",[]),base,68,"fn"),"default");
});

test("the board ID leaves out a missing database name", () => {
  assert.equal(m484BoardId("M484", "M82"), "M484 · M82");
  assert.equal(m484BoardId("M484", null), "M484");
});

test("M484 file names follow the connected model and keep the K721WRB's names", () => {
  assert.equal(m484FileStem("Redragon K721WRB"), "redragon-k721wrb");
  assert.equal(m484FileStem("Wraith W75 V1"), "wraith-w75-v1");
});

test("the backup error names no particular keyboard", () => {
  assert.doesNotMatch(M484_UI_STRINGS["kb.m484.backupInvalid"], /K721|Redragon|Wraith/);
});

test("a saved image's identity names its download even with no keyboard connected", () => {
  const w75 = { board: "M484", hardwareCode: "22", deviceClass: "KB", makerCode: "ML", product: "GM081XHERGB", firmware: "V1.13.12", build: "Apr  9 2025 14:22:32" };
  assert.equal(m484IdentityFileStem(w75), "wraith-w75-v1");
  assert.equal(m484IdentityFileStem({ ...w75, makerCode: "FR", product: "7272USZAXNHJHERGB" }), "redragon-k721wrb");
  assert.equal(m484IdentityFileStem({ ...w75, product: "UNKNOWN" }), "m484");
  assert.equal(m484IdentityModelName(w75), "Wraith W75 V1");
});

test("keymap upload copy names a reset shortcut only for a model that has one", () => {
  for (const key of ["kb.m484.keymapConfirm", "kb.m484.keymapPending"] as const) {
    assert.doesNotMatch(M484_UI_STRINGS[key], /Fn\+Esc/);
    assert.match(M484_UI_STRINGS[key], /\{reset\}/);
  }
  const hints = { keymap: M484_UI_STRINGS["kb.m484.keymapResetHint"], keyboard: M484_UI_STRINGS["kb.m484.keyboardResetHint"] };
  assert.equal(m484ResetHint({ shortcut: "Fn+Esc", holdSeconds: 0, resetsSettings: false }, hints), " Fn+Esc restores factory typing.");
  assert.equal(m484ResetHint({ shortcut: "Fn+Space", holdSeconds: 3, resetsSettings: true }, hints),
    " Holding Fn+Space for 3 seconds restores factory typing and also resets lighting, polling rate and anti-shake; per-key actuation is kept.");
  assert.equal(m484ResetHint(null, hints), "");
});

test("detached recovery drafts are labelled with their own model", () => {
  assert.match(M484_UI_STRINGS["kb.m484.recoveryEntry"], /^\{model\} · /);
  assert.doesNotMatch(M484_UI_STRINGS["kb.m484.recoveryEntry"], /K721|Redragon/);
});
