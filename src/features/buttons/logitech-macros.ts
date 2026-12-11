import type { LogitechMacroStep } from "@openmouse/protocol/drivers/logitech/onboard-profiles";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import { keyName, usageForCode } from "./logitech-commands.ts";

export type MacroMode = "once" | "hold" | "toggle" | "sequence";
export const MACRO_MODES: readonly MacroMode[] = ["once", "hold", "toggle", "sequence"];

export interface MacroStep {
  usage: number;
  down: boolean;
  delay: number;
}

export interface Macro {
  id: string;
  name: string;
  mode: MacroMode;
  steps: MacroStep[];
  hold: MacroStep[];
  release: MacroStep[];
}

export interface HostMacro {
  macro: { name?: string; mode: MacroMode; steps: MacroStep[]; hold: MacroStep[]; release: MacroStep[] };
}

export type HostButtonAction = NonNullable<MouseStatus["hostButtons"]>[number] | HostMacro;

const MODIFIER_CODES: Record<string, number> = {
  ControlLeft: 0xe0, ShiftLeft: 0xe1, AltLeft: 0xe2, MetaLeft: 0xe3,
  ControlRight: 0xe4, ShiftRight: 0xe5, AltRight: 0xe6, MetaRight: 0xe7,
};
const MODIFIER_NAMES = ["Ctrl", "Shift", "Alt", "Win"];

export function macroUsage(code: string): number | null {
  return MODIFIER_CODES[code] ?? usageForCode(code);
}

const isModifier = (usage: number): boolean => usage >= 0xe0 && usage <= 0xe7;

export function stepName(usage: number): string {
  return isModifier(usage) ? MODIFIER_NAMES[(usage - 0xe0) % 4]! : keyName(usage);
}

const OVERLAP = "lgm.errOverlap";

export function chordsFromSteps(steps: readonly MacroStep[], leadingDelay = false): LogitechMacroStep[] {
  const chords: LogitechMacroStep[] = [];
  let modifiers = 0;
  let pressed: { usage: number; delayMs: number } | null = null;
  let elapsed = 0;
  for (const step of steps) {
    elapsed += step.delay;
    if (isModifier(step.usage)) {
      if (pressed) throw new Error(OVERLAP);
      const bit = 1 << ((step.usage - 0xe0) % 4);
      modifiers = step.down ? modifiers | bit : modifiers & ~bit;
    } else if (step.down) {
      if (pressed) throw new Error(OVERLAP);
      pressed = { usage: step.usage, delayMs: chords.length || leadingDelay ? elapsed : 0 };
    } else {
      if (pressed?.usage !== step.usage) throw new Error(OVERLAP);
      chords.push({ key: step.usage, modifiers, delayMs: pressed.delayMs });
      pressed = null;
      elapsed = 0;
    }
  }
  if (pressed) throw new Error(OVERLAP);
  return chords;
}

export function onboardMacro(macro: Macro): { kind: "once" | "hold" | "sequence"; steps: LogitechMacroStep[]; release: LogitechMacroStep[] } {
  if (macro.mode === "toggle") throw new Error("lgm.toggleNeedsBridge");
  const release = macro.mode === "sequence" ? macro.release : [];
  if (macro.mode === "sequence" && macro.hold.length) throw new Error("lgm.errHoldPart");
  if (!macro.steps.length && !release.length) throw new Error("lgm.errEmpty");
  const steps = chordsFromSteps(macro.steps);
  const after = chordsFromSteps(release, true);
  if (!steps.length && !after.length) throw new Error("lgm.errModifiersOnly");
  return { kind: macro.mode, steps, release: after };
}

export function hostMacro(macro: Macro): HostMacro {
  const sequence = macro.mode === "sequence";
  return { macro: { name: macro.name, mode: macro.mode, steps: macro.steps, hold: sequence ? macro.hold : [], release: sequence ? macro.release : [] } };
}

export type TriggerMacro = HostMacro["macro"] & { owner?: string };

export const F13 = 0x68;

export function triggerKeyFor(triggers: Record<string, { owner?: unknown }>, owner: string): number | null {
  const own = Object.entries(triggers).find(([, body]) => body.owner === owner);
  if (own) return Number(own[0]);
  for (let usage = F13; usage < F13 + 12; usage += 1) {
    if (!(String(usage) in triggers)) return usage;
  }
  return null;
}

const STORAGE_KEY = "openmouse.logitech-macros";
type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

const validSteps = (value: unknown): value is MacroStep[] => Array.isArray(value)
  && value.every((step) => typeof step?.usage === "number" && typeof step.down === "boolean" && typeof step.delay === "number");

function validMacro(value: unknown): value is Macro {
  const macro = value as Macro | null;
  return typeof macro?.id === "string" && typeof macro.name === "string" && MACRO_MODES.includes(macro.mode)
    && validSteps(macro.steps) && validSteps(macro.hold) && validSteps(macro.release);
}

export function loadMacros(storage: Storage = localStorage): Macro[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(validMacro) : [];
  } catch {
    return [];
  }
}

export function saveMacros(macros: readonly Macro[], storage: Storage = localStorage): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(macros));
}
