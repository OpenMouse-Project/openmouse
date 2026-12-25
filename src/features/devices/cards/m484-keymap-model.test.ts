import assert from "node:assert/strict";
import { test } from "node:test";
import { M484_MODELS, REDRAGON_K721WRB_LAYOUT, WRAITH_W75_LAYOUT } from "@openmouse/keyboard-protocol/redragon";
import { m484DksDefaultDeepMm, m484KeyboardUsagesFor, mediaKnobActions } from "./m484-assignment-picker.ts";

// Today's K721WRB list, captured before the list became model-aware.
const previousK721wrbUsages = ([[41,"Esc","Escape"],[58,"F1","F1"],[59,"F2","F2"],[60,"F3","F3"],[61,"F4","F4"],[62,"F5","F5"],[63,"F6","F6"],[64,"F7","F7"],[65,"F8","F8"],[66,"F9","F9"],[67,"F10","F10"],[68,"F11","F11"],[69,"F12","F12"],[53,"`~","Backquote"],[30,"1!","Digit1"],[31,"2@","Digit2"],[32,"3#","Digit3"],[33,"4$","Digit4"],[34,"5%","Digit5"],[35,"6^","Digit6"],[36,"7&","Digit7"],[37,"8*","Digit8"],[38,"9(","Digit9"],[39,"0)","Digit0"],[45,"-_","Minus"],[46,"=+","Equal"],[42,"Back","Backspace"],[73,"Ins","Insert"],[43,"Tab","Tab"],[20,"Q","KeyQ"],[26,"W","KeyW"],[8,"E","KeyE"],[21,"R","KeyR"],[23,"T","KeyT"],[28,"Y","KeyY"],[24,"U","KeyU"],[12,"I","KeyI"],[18,"O","KeyO"],[19,"P","KeyP"],[47,"[{","BracketLeft"],[48,"]}","BracketRight"],[49,"\\|","Backslash"],[76,"Del","Delete"],[57,"Caps","CapsLock"],[4,"A","KeyA"],[22,"S","KeyS"],[7,"D","KeyD"],[9,"F","KeyF"],[10,"G","KeyG"],[11,"H","KeyH"],[13,"J","KeyJ"],[14,"K","KeyK"],[15,"L","KeyL"],[51,";:","Semicolon"],[52,"\" '","Quote"],[40,"Enter","Enter"],[75,"PgUp","PageUp"],[225,"L-Shift","ShiftLeft"],[29,"Z","KeyZ"],[27,"X","KeyX"],[6,"C","KeyC"],[25,"V","KeyV"],[5,"B","KeyB"],[17,"N","KeyN"],[16,"M","KeyM"],[54,",<","Comma"],[55,".>","Period"],[56,"/?","Slash"],[229,"R-Shift","ShiftRight"],[82,"Up","ArrowUp"],[78,"PgDn","PageDown"],[224,"L-Ctrl","ControlLeft"],[227,"L-Win","MetaLeft"],[226,"L-Alt","AltLeft"],[44,"Space","Space"],[230,"R-Alt","AltRight"],[228,"R-Ctrl","ControlRight"],[80,"Left","ArrowLeft"],[81,"Down","ArrowDown"],[79,"Right","ArrowRight"],[104,"F13","F13"],[105,"F14","F14"],[106,"F15","F15"],[107,"F16","F16"],[108,"F17","F17"],[109,"F18","F18"],[110,"F19","F19"],[111,"F20","F20"],[112,"F21","F21"],[113,"F22","F22"],[114,"F23","F23"],[115,"F24","F24"]] as [number, string, string][]).map(([value, label, code]) => ({ value, label, code }));

test("W75 keyboard usages come from the W75 layout plus F13-F24", () => {
  const usages = m484KeyboardUsagesFor(WRAITH_W75_LAYOUT);
  assert.ok(usages.some(u => u.value === 0x4c && u.label === "Del"));
  assert.ok(usages.some(u => u.value === 0x4a && u.label === "Home"));
  assert.equal(usages.filter(u => /^F(1[3-9]|2[0-4])$/.test(u.label)).length, 12);
});

test("W75 owners can still assign Insert, which the W75 has no key for", () => {
  assert.ok(m484KeyboardUsagesFor(WRAITH_W75_LAYOUT).some(u => u.value === 0x49));
});

test("the K721WRB usage list is unchanged", () => {
  assert.deepEqual(m484KeyboardUsagesFor(REDRAGON_K721WRB_LAYOUT), previousK721wrbUsages);
});

test("the W75 has no knob actions to edit", () => {
  assert.deepEqual(mediaKnobActions(M484_MODELS[1].rotaryActions), []);
  assert.equal(mediaKnobActions(M484_MODELS[0].rotaryActions).length, 3);
});

test("the default DKS deep point stays within a measured full press", () => {
  assert.equal(m484DksDefaultDeepMm(M484_MODELS[1].measuredFullPressMm), 3.0);
  assert.equal(m484DksDefaultDeepMm(M484_MODELS[0].measuredFullPressMm), 3.6);
});
