import { INCOTT_MACRO_KEY_CHOICES, incottMacroKeyForCode, incottMacroKeyName, newMacroId } from "./incott-macros.ts";
import { hidKeyForCode } from "../features/profiles/hid-keys.ts";

export interface X11MacroStep {
  usage: number;
  down: boolean;
  delayMs: number;
}

export interface X11Macro {
  id: string;
  name: string;
  playback: number;
  repeats: number;
  steps: X11MacroStep[];
}

const STORE_KEY = "openmouse.x11-macros";
export const X11_MACRO_LIMIT = 50;
export const X11_DELAY_MIN = 10;
export const X11_DELAY_MAX = 50_000;
const STANDARD_DELAY_MAX = 1270;

const punctuation = new Map([
  [0x2d, "-"], [0x2e, "="], [0x2f, "["], [0x30, "]"], [0x31, "\\"],
  [0x33, ";"], [0x34, "'"], [0x35, "`"], [0x36, ","], [0x37, "."], [0x38, "/"],
]);
const mouseNames = ["Left click", "Right click", "Middle click", "Back", "Forward"];
export const X11_KEY_CHOICES = [...INCOTT_MACRO_KEY_CHOICES.keyboard, ...punctuation.keys()];
export const X11_MOUSE_CHOICES = mouseNames.map((_, index) => 0xf1 + index);
const knownUsages = new Set([...X11_KEY_CHOICES, ...X11_MOUSE_CHOICES]);

export function x11MacroUsageName(usage: number): string {
  return mouseNames[usage - 0xf1] ?? punctuation.get(usage) ?? incottMacroKeyName(usage);
}

export function x11MacroKeyboardUsage(code: string): number | null {
  return incottMacroKeyForCode(code) ?? hidKeyForCode(code);
}

export function x11MacroMouseUsage(button: number): number | null {
  return [0xf1, 0xf3, 0xf2, 0xf4, 0xf5][button] ?? null;
}

export function newX11Macro(name: string): X11Macro {
  return { id: newMacroId(), name, playback: 0, repeats: 1, steps: [] };
}

export function x11MacroUnits(steps: readonly X11MacroStep[]): number {
  return steps.reduce((total, step) => total + (step.delayMs > STANDARD_DELAY_MAX ? 2 : 1), 0);
}

export function x11MacroBalanced(steps: readonly X11MacroStep[]): boolean {
  const held = new Set<number>();
  for (const { usage, down } of steps) {
    if (held.has(usage) === down) return false;
    if (down) held.add(usage);
    else held.delete(usage);
  }
  return held.size === 0;
}

export function x11MacroQuantize(delayMs: number): number {
  return Math.max(X11_DELAY_MIN, Math.min(X11_DELAY_MAX, Math.round(delayMs / 10) * 10));
}

export function isX11MacroDelay(value: number): boolean {
  return Number.isInteger(value) && value >= X11_DELAY_MIN && value <= X11_DELAY_MAX && value % 10 === 0;
}

interface Recording {
  steps: X11MacroStep[];
  held: Set<number>;
  units: number;
  lastAt: number | null;
  shortenedRelease: boolean;
}

export function startX11MacroRecording(): Recording {
  return { steps: [], held: new Set(), units: 0, lastAt: null, shortenedRelease: false };
}

/** Reserve one short release for each pressed input, including at capacity. */
export function recordX11MacroEvent(recording: Recording, usage: number, down: boolean, at: number): boolean {
  if (recording.held.has(usage) === down) return false;
  const delayMs = recording.lastAt === null ? X11_DELAY_MIN : x11MacroQuantize(at - recording.lastAt);
  const remainingReleases = recording.held.size + (down ? 1 : -1);
  const units = recording.units + (delayMs > STANDARD_DELAY_MAX ? 2 : 1);
  if (units + remainingReleases > X11_MACRO_LIMIT) {
    // Preserve a release even when its long measured delay would not fit.
    if (down) return false;
    recording.shortenedRelease = true;
    recording.steps.push({ usage, down, delayMs: STANDARD_DELAY_MAX });
    recording.units++;
  } else {
    recording.steps.push({ usage, down, delayMs });
    recording.units = units;
  }
  if (down) recording.held.add(usage);
  else recording.held.delete(usage);
  recording.lastAt = at;
  return true;
}

export function finishX11MacroRecording(recording: Recording): X11MacroStep[] {
  return [...recording.steps, ...[...recording.held].map((usage) => ({ usage, down: false, delayMs: X11_DELAY_MIN }))];
}

function isStoredMacro(value: unknown): value is X11Macro {
  if (typeof value !== "object" || value === null) return false;
  const { id, name, playback, repeats, steps } = value as Partial<X11Macro>;
  return typeof id === "string" && id.length > 0 && typeof name === "string" && name.trim().length > 0
    && typeof playback === "number" && [0, 1, 2].includes(playback)
    && typeof repeats === "number" && Number.isInteger(repeats) && repeats >= 1 && repeats <= 255
    && Array.isArray(steps) && steps.length > 0 && steps.length <= X11_MACRO_LIMIT
    && steps.every((step) => step && knownUsages.has(step.usage) && typeof step.down === "boolean" && isX11MacroDelay(step.delayMs))
    && x11MacroUnits(steps) <= X11_MACRO_LIMIT && x11MacroBalanced(steps);
}

export function readX11MacroLibrary(): X11Macro[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORE_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter(isStoredMacro) : [];
  } catch {
    return [];
  }
}

export function writeX11MacroLibrary(macros: readonly X11Macro[]): boolean {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(macros));
    return true;
  } catch {
    return false;
  }
}

/** Unknown vendor bindings must stay intact for shortcut and macro writes too. */
export function x11AssignableButtons(status: { buttonMappings?: Record<string, string>; fixedButtons?: readonly string[] } | null): string[] {
  return Object.entries(status?.buttonMappings ?? {})
    .filter(([name, action]) => name !== "Left" && action !== "Unknown" && !status?.fixedButtons?.includes(name))
    .map(([name]) => name);
}
