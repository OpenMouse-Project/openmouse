import type { LogitechMacroStep } from "@openmouse/protocol/drivers/logitech/onboard-profiles";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import { typingKeyUsage } from "../../shared/key-legends.ts";
import { BridgeHttpError, bridgeMacros, deleteBridgeMacro, saveBridgeMacro, type SharedMacro, type SharedMacroBody, type SharedMacroList, type SharedMacroStep } from "../bridge/bridge.ts";
import { desktopKeyName, desktopKeyUsage, keyName, usageForCode, type HostKey } from "./logitech-commands.ts";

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
  sync?: "shared" | "edited" | "deleted";
}

export interface HostMacro {
  macro: { id?: string; name?: string; mode: MacroMode; steps: MacroStep[]; hold: MacroStep[]; release: MacroStep[]; delays?: "after" };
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

const waitsAfter = <T extends HostMacro["macro"]>(macro: T): T => (macro.delays === "after" ? macro : {
  ...macro, steps: afterOrder(macro.steps), hold: afterOrder(macro.hold), release: afterOrder(macro.release), delays: "after",
});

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
  return { macro: { id: macro.id, name: macro.name, mode: macro.mode, steps: macro.steps, hold: sequence ? macro.hold : [], release: sequence ? macro.release : [], delays: "after" } };
}

const contentOf = ({ name, mode, steps, hold, release }: HostMacro["macro"]): string =>
  JSON.stringify([name, mode, ...[steps, hold, release].map((part) => part.map((step) => [step.usage, step.down, step.delay]))]);

export const playsMacro = (body: HostMacro["macro"], macro: Macro): boolean =>
  (body.id ?? macro.id) === macro.id && contentOf(waitsAfter(body)) === contentOf(hostMacro(macro).macro);

export const holdsMacro = (body: HostMacro["macro"], macro: Macro): boolean => (body.id ? body.id === macro.id : playsMacro(body, macro));

export type TriggerMacro = HostMacro["macro"] & { owner?: string };
type MacroStore = { hostButtons?: Record<number, HostButtonAction>; triggerMacros?: Record<string, TriggerMacro> };

export function replaceMacro({ hostButtons = {}, triggerMacros = {} }: MacroStore, old: Macro, macro: Macro): void {
  const next = hostMacro(macro);
  for (const [bit, action] of Object.entries(hostButtons)) {
    if ("macro" in action && holdsMacro(action.macro, old)) hostButtons[Number(bit)] = next;
  }
  if (macro.mode !== "toggle") return;
  for (const body of Object.values(triggerMacros)) {
    if (holdsMacro(body, old)) Object.assign(body, next.macro);
  }
}

export const F13 = 0x68;
const COPILOT_KEY = 0x72;

export const triggerOwners = (device: string, sector: number, layer: string, button: number): string[] =>
  [`${device}:${sector}:${layer}:${button}`, `${device}:${layer}:${button}`];

export function triggerKeyFor(
  triggers: Record<string, { owner?: string }>,
  owners: readonly string[],
  sent: readonly number[],
  keys = /Mac/.test(navigator.userAgent) ? 8 : 12,
): number | null {
  const own = (key: number): boolean => owners.includes(triggers[key]?.owner ?? "");
  const free = Array.from({ length: keys }, (_, index) => F13 + keys - 1 - index)
    .sort((a, b) => Number(a === COPILOT_KEY) - Number(b === COPILOT_KEY))
    .filter((key) => !sent.includes(key) && (own(key) || !(key in triggers)));
  return free.find((key) => own(key) && key >= F13 + keys / 2) ?? free[0] ?? null;
}

export function freeTriggers({ triggerMacros = {} }: MacroStore, owned: (owner: string) => boolean): void {
  for (const [key, body] of Object.entries(triggerMacros)) {
    if (owned(body.owner ?? "")) delete triggerMacros[key];
  }
}

export function storeButtons(
  store: MacroStore,
  device: string,
  sector: number,
  edits: readonly { layer: string; button: number; steps?: readonly LogitechMacroStep[]; macro?: Macro }[],
): void {
  for (const { layer, button, steps, macro } of edits) {
    const owners = triggerOwners(device, sector, layer, button);
    freeTriggers(store, (owner) => owners.includes(owner));
    if (macro?.mode === "toggle" && steps?.[0]) (store.triggerMacros ??= {})[steps[0].key] = { ...hostMacro(macro).macro, owner: owners[0] };
  }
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
    return Array.isArray(parsed) ? parsed.filter(validMacro).map(waitsAfter) : [];
  } catch {
    return [];
  }
}

export function saveMacros(macros: readonly Macro[], storage: Storage = localStorage): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(macros.map((macro) => ({ ...macro, delays: "after" }))));
}

const LIST_KEY = `${STORAGE_KEY}-list`;

export function withMacro(macros: readonly Macro[], macro: Macro): Macro[] {
  const old = macros.find(({ id }) => id === macro.id);
  const next: Macro = { ...macro, sync: old?.sync && "edited" };
  return old ? macros.map((item) => (item === old ? next : item)) : [...macros, next];
}

export const withoutMacro = (macros: readonly Macro[], id: string): Macro[] =>
  macros.flatMap((macro) => (macro.id !== id ? macro : macro.sync ? { ...macro, sync: "deleted" as const } : []));

export type MacroChange = [old: Macro, macro: Macro];

const sharedId = ({ uid, id }: SharedMacro): string => uid ?? String(id);

function fromShared(entry: SharedMacro): Macro | null {
  const part = (steps?: SharedMacroStep[] | null) => (steps ?? []).map(({ key, down, delay }) => ({ usage: desktopKeyUsage(key), down, delay }));
  const macro: unknown = {
    id: sharedId(entry), name: entry.name, mode: entry.mode, steps: part(entry.steps), hold: part(entry.hold), release: part(entry.release), delays: "after", sync: "shared",
  };
  return validMacro(macro) ? macro : null;
}

function toShared({ name, mode, steps, hold, release }: Macro): SharedMacroBody | null {
  if ([...steps, ...hold, ...release].some(({ usage }) => desktopKeyName(usage) === null)) return null;
  const part = (list: MacroStep[]): SharedMacroStep[] => list.map(({ usage, down, delay }) => ({ key: desktopKeyName(usage)!, down, delay }));
  return { name, mode, steps: part(steps), hold: part(hold), release: part(release) };
}

export function mergeMacros(stored: readonly Macro[], shared: readonly SharedMacro[], sameList = true): { macros: Macro[]; changes: MacroChange[] } {
  const changes: MacroChange[] = [];
  const local = sameList ? stored : stored.flatMap((macro): Macro[] => {
    const listed = shared.find((entry) => sharedId(entry) === macro.id);
    const theirs = listed && fromShared(listed);
    if (!/^\d+$/.test(macro.id) || (theirs && playsMacro(hostMacro(macro).macro, theirs))) return [macro];
    if (macro.sync === "deleted") return [];
    const renumbered: Macro = { ...macro, id: crypto.randomUUID(), sync: undefined };
    changes.push([macro, renumbered]);
    return [renumbered];
  });
  const listed = shared.flatMap((entry) => {
    const mine = local.find(({ id }) => id === sharedId(entry));
    if (mine?.sync === "edited" || mine?.sync === "deleted") return mine;
    const theirs = fromShared(entry);
    if (mine && theirs && !playsMacro(hostMacro(mine).macro, theirs)) changes.push([mine, theirs]);
    return theirs ?? [];
  });
  const ids = new Set(shared.map(sharedId));
  const played = (macro: Macro): string => contentOf(hostMacro(macro).macro);
  const added = new Map(listed.filter(({ id }) => !local.some((macro) => macro.id === id)).map((macro) => [played(macro), macro]));
  const unlisted = local
    .filter(({ id, sync }) => !ids.has(id) && sync !== "deleted" && !(sameList && sync === "shared"))
    .map((macro): Macro => (macro.sync === "shared" ? { ...macro, sync: undefined } : macro))
    .filter((macro) => {
      const twin = macro.sync ? undefined : added.get(played(macro));
      if (twin) changes.push([macro, twin]);
      return !twin;
    });
  return { macros: [...listed, ...unlisted], changes };
}

async function readAndSend(onMerge: (changes: MacroChange[]) => void, storage: Storage): Promise<void> {
  let shared: SharedMacroList;
  try {
    shared = await bridgeMacros();
  } catch (error) {
    if (error instanceof BridgeHttpError && error.status === 404) return;
    throw error;
  }
  const { macros, changes } = mergeMacros(loadMacros(storage), shared.macros, storage.getItem(LIST_KEY) === shared.list);
  saveMacros(macros, storage);
  storage.setItem(LIST_KEY, shared.list);
  onMerge(changes);
  const mark = (sent: Macro, sync?: Macro["sync"]): void => saveMacros(loadMacros(storage).flatMap((macro) => {
    if (macro.id !== sent.id || macro.sync !== sent.sync || contentOf(macro) !== contentOf(sent)) return macro;
    return sync ? { ...macro, sync } : [];
  }), storage);
  let refused: unknown;
  for (const { id } of macros) {
    const macro = loadMacros(storage).find((item) => item.id === id);
    if (!macro || macro.sync === "shared") continue;
    const body = toShared(macro);
    try {
      if (macro.sync === "deleted") {
        await deleteBridgeMacro(id);
        mark(macro);
      } else if (body) {
        mark(macro, "edited");
        await saveBridgeMacro(id, body);
        mark({ ...macro, sync: "edited" }, "shared");
      }
    } catch (error) {
      if (!(error instanceof BridgeHttpError)) throw error;
      refused = error;
    }
  }
  if (refused) throw refused;
}

let running: Promise<void> = Promise.resolve();
let waiting: Promise<void> | null = null;

export function syncMacros(onMerge: (changes: MacroChange[]) => void, storage: Storage = localStorage): Promise<void> {
  waiting ??= running.then(() => {
    waiting = null;
    return readAndSend(onMerge, storage);
  });
  running = waiting.catch(() => undefined);
  return waiting;
}
