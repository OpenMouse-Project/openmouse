import type { LogitechMacroStep } from "@openmouse/protocol/drivers/logitech/onboard-profiles";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import { typingKeyUsage } from "../../shared/key-legends.ts";
import { keyName, usageForCode, type HostKey } from "./logitech-commands.ts";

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
  delays?: "after";
}

export interface HostMacro {
  macro: { name?: string; mode: MacroMode; steps: MacroStep[]; hold: MacroStep[]; release: MacroStep[]; delays?: "after" };
}

export const PAUSE = 0;

export type HostButtonAction = Exclude<NonNullable<MouseStatus["hostButtons"]>[number], { key: number }> | HostKey | HostMacro;

const MODIFIER_CODES: Record<string, number> = {
  ControlLeft: 0xe0, ShiftLeft: 0xe1, AltLeft: 0xe2, MetaLeft: 0xe3,
  ControlRight: 0xe4, ShiftRight: 0xe5, AltRight: 0xe6, MetaRight: 0xe7,
};
const MODIFIER_NAMES = ["Ctrl", "Shift", "Alt", "Win"];

export function macroUsage(code: string): number | null {
  return MODIFIER_CODES[code] ?? typingKeyUsage(code) ?? usageForCode(code);
}

const isModifier = (usage: number): boolean => usage >= 0xe0 && usage <= 0xe7;

export function stepName(usage: number): string {
  return isModifier(usage) ? MODIFIER_NAMES[(usage - 0xe0) % 4]! : keyName(usage);
}

const OVERLAP = "lgm.errOverlap";

export function chordsFromSteps(steps: readonly MacroStep[]): LogitechMacroStep[] {
  const chords: LogitechMacroStep[] = [];
  let modifiers = 0;
  let pressed: { usage: number; holdMs: number } | null = null;
  let waiting = 0;
  for (const step of steps) {
    if (step.usage === PAUSE) {
      if (pressed) pressed.holdMs += step.delay;
      else waiting += step.delay;
    } else if (isModifier(step.usage)) {
      if (pressed) throw new Error(OVERLAP);
      const bit = 1 << ((step.usage - 0xe0) % 4);
      modifiers = step.down ? modifiers | bit : modifiers & ~bit;
      waiting += step.delay;
    } else if (step.down) {
      if (pressed) throw new Error(OVERLAP);
      pressed = { usage: step.usage, holdMs: step.delay };
    } else {
      if (pressed?.usage !== step.usage) throw new Error(OVERLAP);
      chords.push({ key: step.usage, modifiers, delayMs: waiting, holdMs: pressed.holdMs, gapMs: step.delay });
      pressed = null;
      waiting = 0;
    }
  }
  if (pressed) throw new Error(OVERLAP);
  const last = chords.at(-1);
  if (last) last.gapMs = (last.gapMs ?? 0) + waiting;
  return chords;
}

export function moveDelay(steps: readonly MacroStep[], from: number, to: number | null): { steps: MacroStep[]; at: number } | null {
  const lead = steps[0]?.usage === PAUSE;
  const ms = steps[from]?.delay ?? 0;
  const target = lead && to === 0 ? null : to;
  if (!ms || (target !== null && (target === from || target >= steps.length)) || (target === null && lead && from === 0)) return null;
  const next = steps.map((step, index) => (index === from ? { ...step, delay: 0 } : step));
  if (target === null && !lead) next.unshift({ usage: PAUSE, down: false, delay: 0 });
  let at = target ?? 0;
  next[at] = { ...next[at]!, delay: Math.min(60000, next[at]!.delay + ms) };
  if (next[0]?.usage === PAUSE && !next[0].delay) {
    next.shift();
    at = Math.max(0, at - 1);
  }
  return { steps: next, at };
}

export function afterOrder(steps: readonly MacroStep[]): MacroStep[] {
  const lead = steps[0]?.delay ?? 0;
  const moved = steps.map((step, index) => ({ ...step, delay: steps[index + 1]?.delay ?? 0 }));
  return lead ? [{ usage: PAUSE, down: false, delay: lead }, ...moved] : moved;
}

export function onboardMacro(macro: Macro): { kind: "once" | "hold" | "sequence"; steps: LogitechMacroStep[]; release: LogitechMacroStep[] } {
  if (macro.mode === "toggle") throw new Error("lgm.toggleNeedsBridge");
  const release = macro.mode === "sequence" ? macro.release : [];
  if (macro.mode === "sequence" && macro.hold.length) throw new Error("lgm.errHoldPart");
  if (!macro.steps.length && !release.length) throw new Error("lgm.errEmpty");
  const steps = chordsFromSteps(macro.steps);
  const after = chordsFromSteps(release);
  if (!steps.length && !after.length) throw new Error("lgm.errModifiersOnly");
  return { kind: macro.mode, steps, release: after };
}

export function hostMacro(macro: Macro): HostMacro {
  const sequence = macro.mode === "sequence";
  return { macro: { name: macro.name, mode: macro.mode, steps: macro.steps, hold: sequence ? macro.hold : [], release: sequence ? macro.release : [], delays: "after" } };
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
    return Array.isArray(parsed) ? parsed.filter(validMacro).map((macro) => (macro.delays === "after" ? macro : {
      ...macro, steps: afterOrder(macro.steps), hold: afterOrder(macro.hold), release: afterOrder(macro.release), delays: "after" as const,
    })) : [];
  } catch {
    return [];
  }
}

export function saveMacros(macros: readonly Macro[], storage: Storage = localStorage): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(macros.map((macro) => ({ ...macro, delays: "after" }))));
}
