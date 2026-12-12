import type { WLMouseMacroEvent } from "@openmouse/protocol/wlmouse";

export interface WLMouseDirectLock {
  busy(): boolean;
  hold(label: string): void;
  release(): void;
}

export async function runWLMouseDirect<T>(
  lock: WLMouseDirectLock,
  busyMessage: string,
  label: string,
  work: () => Promise<T>,
  afterWrite?: () => Promise<void>,
): Promise<T> {
  if (lock.busy()) throw new Error(busyMessage);
  lock.hold(label);
  try {
    const result = await work();
    await afterWrite?.();
    return result;
  } finally {
    lock.release();
  }
}

export function wlmouseStandardLodMm(mode: "standard" | "precise", current: number): number {
  return mode === "standard" && ![0.7, 1, 2].includes(current) ? 1 : current;
}

export function wlmouseGifSize(data: Uint8Array): { width: number; height: number } | null {
  if (data.length < 10 || data[0] !== 0x47 || data[1] !== 0x49 || data[2] !== 0x46) return null;
  return { width: data[6]! | (data[7]! << 8), height: data[8]! | (data[9]! << 8) };
}

export function wlmouseCoverCrop(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): { x: number; y: number; width: number; height: number } {
  const scale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight);
  const width = Math.min(sourceWidth, Math.round(targetWidth / scale));
  const height = Math.min(sourceHeight, Math.round(targetHeight / scale));
  return { x: Math.floor((sourceWidth - width) / 2), y: Math.floor((sourceHeight - height) / 2), width, height };
}

export function wlmouseMoveStep<T>(steps: readonly T[], index: number, by: -1 | 1): T[] {
  const to = index + by;
  if (index < 0 || index >= steps.length || to < 0 || to >= steps.length) return [...steps];
  const next = [...steps];
  [next[index], next[to]] = [next[to]!, next[index]!];
  return next;
}

function macroInput(step: WLMouseMacroEvent): { down: boolean; id: string } | null {
  if (step.type === "keyDown" || step.type === "keyUp") return { down: step.type === "keyDown", id: `key${step.keyCode}` };
  if (step.type === "mouseDown" || step.type === "mouseUp") return { down: step.type === "mouseDown", id: `mouse${step.button}` };
  return null;
}

export function wlmouseMacroPartner(events: readonly WLMouseMacroEvent[], index: number): number | null {
  const step = events[index];
  const own = step ? macroInput(step) : null;
  if (!own) return null;
  const by = own.down ? 1 : -1;
  let depth = 0;
  for (let at = index + by; at >= 0 && at < events.length; at += by) {
    const other = macroInput(events[at]!);
    if (!other || other.id !== own.id) continue;
    if (other.down === own.down) depth += 1;
    else if (depth === 0) return at;
    else depth -= 1;
  }
  return null;
}

export function wlmouseEditMacroStep(
  events: readonly WLMouseMacroEvent[],
  index: number,
  next: WLMouseMacroEvent,
): WLMouseMacroEvent[] {
  const partner = wlmouseMacroPartner(events, index);
  return events.map((step, at) => {
    if (at === index) return next;
    if (at !== partner) return step;
    if ((step.type === "keyDown" || step.type === "keyUp") && "keyCode" in next) return { type: step.type, keyCode: next.keyCode };
    if ((step.type === "mouseDown" || step.type === "mouseUp") && "button" in next) return { type: step.type, button: next.button };
    return step;
  });
}

export function wlmouseRemoveMacroStep(events: readonly WLMouseMacroEvent[], index: number): WLMouseMacroEvent[] {
  const partner = wlmouseMacroPartner(events, index);
  return events.filter((_, at) => at !== index && at !== partner);
}
