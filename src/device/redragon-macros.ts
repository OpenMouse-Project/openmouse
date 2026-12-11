import type { RedragonM913Macro, RedragonM913MacroEvent } from "@openmouse/protocol/redragon";

/**
 * Local library for Redragon Impact Elite (M913) macros.
 *
 * The M913 stores one macro per button in a fixed 384-byte region, has no
 * separate macro-pool and no command to read back a name; it cannot hold a
 * macro that is not bound to a button. So a created macro lives here in the
 * browser; assigning it to a button (Buttons tab) writes its steps into that
 * button's region and binds it. The library survives reloads; the mouse only
 * ever sees the assigned copies.
 *
 */

export const REDRAGON_MACRO_NAME_MAX = 15;
export const REDRAGON_MACRO_MAX_EVENTS = 70;
export const REDRAGON_MACRO_MIN_DELAY_MS = 3;

export type RedragonMacroEventKind = "key" | "modifier" | "mouse";
export type RedragonMacroRepeat = number | "hold" | "toggle";

export type RedragonMacroEvent =
  Omit<RedragonM913MacroEvent, "kind"> & { kind: RedragonMacroEventKind };

export interface RedragonStoredMacro {
  id: string;
  name: string;
  repeat: RedragonMacroRepeat;
  events: RedragonMacroEvent[];
}

export interface RedragonMacroStore {
  macros: RedragonStoredMacro[];
  /** Assignment key `device::button` -> assigned macro id (app-side; hardware only knows "Macro"). */
  assignments: Record<string, string>;
}

const KEY = "openmouse.redragon.m913-macros";

export function newRedragonMacroId(): string {
  return `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function emptyRedragonMacro(name: string): RedragonStoredMacro {
  return { id: newRedragonMacroId(), name, repeat: 1, events: [] };
}

// ── Key name <-> HID usage ────────────────────────────────────────────────

const KEY_NAMES: ReadonlyArray<readonly [string, number]> = [
  ...Array.from({ length: 26 }, (_, i) => [String.fromCharCode(65 + i), 0x04 + i] as const),
  ...Array.from({ length: 9 }, (_, i) => [String(i + 1), 0x1e + i] as const),
  ["0", 0x27],
  ["Enter", 0x28], ["Escape", 0x29], ["Backspace", 0x2a], ["Tab", 0x2b], ["Space", 0x2c],
  ["-", 0x2d], ["=", 0x2e], ["[", 0x2f], ["]", 0x30], ["\\", 0x31], [";", 0x33], ["'", 0x34], ["`", 0x35],
  [",", 0x36], [".", 0x37], ["/", 0x38], ["Caps Lock", 0x39],
  ...Array.from({ length: 12 }, (_, i) => [`F${i + 1}`, 0x3a + i] as const),
  ["Print Screen", 0x46], ["Scroll Lock", 0x47], ["Pause", 0x48], ["Insert", 0x49], ["Home", 0x4a],
  ["Page Up", 0x4b], ["Delete", 0x4c], ["End", 0x4d], ["Page Down", 0x4e],
  ["Right arrow", 0x4f], ["Left arrow", 0x50], ["Down arrow", 0x51], ["Up arrow", 0x52],
  ["Num Lock", 0x53], ["Numpad /", 0x54], ["Numpad *", 0x55], ["Numpad -", 0x56], ["Numpad +", 0x57],
  ["Numpad Enter", 0x58], ...Array.from({ length: 9 }, (_, i) => [`Numpad ${i + 1}`, 0x59 + i] as const),
  ["Numpad 0", 0x62], ["Numpad .", 0x63],
];

const NAME_BY_USAGE = new Map<number, string>(KEY_NAMES.map(([name, usage]) => [usage, name]));
const USAGE_BY_NAME = new Map<string, number>(KEY_NAMES.map(([name, usage]) => [name.toLowerCase(), usage]));

export function keyNameForUsage(usage: number): string {
  return NAME_BY_USAGE.get(usage) ?? `#${usage}`;
}

export function usageForKeyName(name: string): number | null {
  const trimmed = name.trim();
  // Explicit `#N` raw usage.
  if (/^#\d+$/.test(trimmed)) return Number(trimmed.slice(1));
  // Resolve known names (digits, letters, named keys) BEFORE bare numbers.
  const named = USAGE_BY_NAME.get(trimmed.toLowerCase());
  if (named !== undefined) return named;
  return null;
}

const MODIFIER_NAMES: ReadonlyArray<readonly [string, number]> = [
  ["Ctrl", 0x01], ["Shift", 0x02], ["Alt", 0x04], ["Win", 0x08],
];
const MOUSE_NAMES: ReadonlyArray<readonly [string, number]> = [
  ["left", 0x01], ["right", 0x02], ["middle", 0x04], ["back", 0x08], ["forward", 0x10],
];

/** All key names for an add-press picker (letters, digits, function keys, ...). */
export const REDRAGON_KEY_NAMES: readonly string[] = KEY_NAMES.map(([name]) => name);
/** Modifier names (Ctrl/Shift/Alt/Win). */
export const REDRAGON_MODIFIER_NAMES: readonly string[] = MODIFIER_NAMES.map(([name]) => name);

function nameForCode(map: ReadonlyArray<readonly [string, number]>, code: number): string {
  return map.find(([, value]) => value === code)?.[0] ?? `#${code}`;
}
function codeForName(map: ReadonlyArray<readonly [string, number]>, name: string): number | null {
  const trimmed = name.trim().toLowerCase();
  if (/^#\d+$/.test(trimmed)) return Number(trimmed.slice(1));
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return map.find(([label]) => label.toLowerCase() === trimmed)?.[1] ?? null;
}

// ── Text <-> events ─────────────────────────────────────────────────────────

function eventLine(event: RedragonMacroEvent): string {
  const name = event.kind === "key"
    ? keyNameForUsage(event.code)
    : event.kind === "modifier"
      ? nameForCode(MODIFIER_NAMES, event.code)
      : nameForCode(MOUSE_NAMES, event.code);
  return `${event.kind} ${name} ${event.press ? "down" : "up"}`;
}

/** Serialize events to an editable, line-per-command list; `delay N` after an event sets its pause. */
export function redragonEventsToText(events: readonly RedragonMacroEvent[]): string {
  const lines: string[] = [];
  for (const event of events) {
    lines.push(eventLine(event));
    if (event.delayMs > 0) lines.push(`delay ${event.delayMs}`);
  }
  return lines.join("\n");
}

/** Parse an editable command list back to events; unknown lines are ignored. */
export function redragonTextToEvents(text: string): RedragonMacroEvent[] {
  const events: RedragonMacroEvent[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    const head = (parts[0] ?? "").toLowerCase();
    if (head === "delay") {
      const ms = Number(parts[1]);
      const previous = events[events.length - 1];
      if (previous && Number.isFinite(ms)) previous.delayMs = Math.max(0, Math.min(65535, Math.round(ms)));
      continue;
    }
    if (head !== "key" && head !== "modifier" && head !== "mouse") continue;
    const pressToken = (parts[parts.length - 1] ?? "").toLowerCase();
    const press = pressToken !== "up" && pressToken !== "release";
    const nameParts = parts.slice(1, pressToken === "down" || pressToken === "up" || pressToken === "press" || pressToken === "release" ? -1 : undefined);
    const name = nameParts.join(" ");
    let code: number | null;
    if (head === "key") code = usageForKeyName(name);
    else if (head === "modifier") code = codeForName(MODIFIER_NAMES, name);
    else code = codeForName(MOUSE_NAMES, name);
    if (code === null) continue;
    events.push({ kind: head, code, press, delayMs: 0 });
  }
  return events;
}

// ── Hardware conversion ─────────────────────────────────────────────────────

/** M913 stores key/modifier/mouse events. */
export function toHardwareEvents(
  events: readonly RedragonMacroEvent[],
  minDelayMs: number = REDRAGON_MACRO_MIN_DELAY_MS,
): RedragonM913MacroEvent[] {
  return events
    .map((event) => ({ ...event, delayMs: Math.max(minDelayMs, event.delayMs) }));
}

function checkedHardwareEvents(
  events: readonly RedragonMacroEvent[],
  minDelayMs: number = REDRAGON_MACRO_MIN_DELAY_MS,
): RedragonM913MacroEvent[] {
  const out = toHardwareEvents(events, minDelayMs);
  if (out.length > REDRAGON_MACRO_MAX_EVENTS) throw new RangeError(`Macro has ${out.length} events; max ${REDRAGON_MACRO_MAX_EVENTS}.`);
  return out;
}

export function toHardwareMacro(
  macro: RedragonStoredMacro,
  options?: { minDelayMs?: number },
): RedragonM913Macro {
  return {
    name: macro.name.trim().slice(0, REDRAGON_MACRO_NAME_MAX) || "Macro",
    repeat: clampRepeat(macro.repeat),
    events: checkedHardwareEvents(macro.events, options?.minDelayMs),
  };
}

function hardwareMacroEquals(a: RedragonM913Macro, b: RedragonM913Macro): boolean {
  if (a.name.trim() !== b.name.trim() || a.repeat !== b.repeat || a.events.length !== b.events.length) return false;
  for (let i = 0; i < a.events.length; i += 1) {
    const left = a.events[i]!;
    const right = b.events[i]!;
    if (left.kind !== right.kind || left.code !== right.code || left.press !== right.press || left.delayMs !== right.delayMs) {
      return false;
    }
  }
  return true;
}

const syncedHardwareByDevice = new Map<string, string>();

/**
 * Reconcile active macros read from hardware flash into the local library once
 * per hardware snapshot: imports any bound hardware macro not yet in the
 * library and updates `device::button` assignments to match what the mouse
 * actually has bound. Skips buttons with unapplied pending edits and avoids
 * re-running on tab switches for the same hardware snapshot.
 */
export function syncRedragonStoreWithHardware(
  store: RedragonMacroStore,
  device: string | null,
  hardwareMacros: readonly (RedragonM913Macro | null)[],
  buttons: readonly string[],
  minDelayMs: number = REDRAGON_MACRO_MIN_DELAY_MS,
  pendingKeys: readonly string[] = [],
): { store: RedragonMacroStore; changed: boolean } {
  const deviceKey = device ?? "unknown";
  const hasPendingMacro = pendingKeys.some((key) => key.startsWith("redragon-macro-") || key.startsWith("button-"));
  const sig = JSON.stringify(hardwareMacros);
  if (hasPendingMacro || syncedHardwareByDevice.get(deviceKey) === sig) {
    return { store, changed: false };
  }
  syncedHardwareByDevice.set(deviceKey, sig);

  const macros = store.macros.slice();
  const assignments = { ...store.assignments };
  let changed = false;

  buttons.forEach((button, index) => {
    const key = redragonAssignmentKey(device, button);
    const hw = hardwareMacros[index] ?? null;
    if (!hw) {
      if (key in assignments) {
        delete assignments[key];
        changed = true;
      }
      return;
    }
    let match = macros.find((candidate) => {
      try {
        return hardwareMacroEquals(toHardwareMacro(candidate, { minDelayMs }), hw);
      } catch {
        return false;
      }
    });
    if (!match) {
      match = {
        id: newRedragonMacroId(),
        name: hw.name.trim().slice(0, REDRAGON_MACRO_NAME_MAX) || `Macro ${macros.length + 1}`,
        repeat: clampRepeat(hw.repeat),
        events: hw.events.map((event) => ({
          kind: event.kind,
          code: event.code,
          press: event.press,
          delayMs: event.delayMs,
        })),
      };
      macros.push(match);
      changed = true;
    }
    if (assignments[key] !== match.id) {
      assignments[key] = match.id;
      changed = true;
    }
  });

  return { store: { macros, assignments }, changed };
}

export function clampRepeat(repeat: RedragonMacroRepeat): RedragonMacroRepeat {
  if (repeat === "hold" || repeat === "toggle") return repeat;
  if (!Number.isInteger(repeat) || repeat < 1) return 1;
  return Math.min(253, repeat);
}

// ── Persistence ─────────────────────────────────────────────────────────────

function isEvent(value: unknown): value is RedragonMacroEvent {
  if (typeof value !== "object" || value === null) return false;
  const event = value as Record<string, unknown>;
  return (event.kind === "key" || event.kind === "modifier" || event.kind === "mouse")
    && typeof event.code === "number" && typeof event.press === "boolean" && typeof event.delayMs === "number";
}

function readMacro(entry: unknown, index: number): RedragonStoredMacro | null {
  if (typeof entry !== "object" || entry === null) return null;
  const macro = entry as Record<string, unknown>;
  const repeat = macro.repeat;
  return {
    id: typeof macro.id === "string" && macro.id ? macro.id : newRedragonMacroId(),
    name: typeof macro.name === "string" && macro.name ? macro.name : `Macro ${index + 1}`,
    repeat: repeat === "hold" || repeat === "toggle" || (typeof repeat === "number" && repeat >= 1)
      ? repeat as RedragonMacroRepeat
      : 1,
    events: Array.isArray(macro.events) ? macro.events.filter(isEvent).map((event) => ({ ...event })) : [],
  };
}

/** Scoped assignment key. */
export function redragonAssignmentKey(device: string | null, button: string): string {
  return `${device ?? "unknown"}::${button}`;
}

export function redragonAssignedMacroId(store: RedragonMacroStore, device: string | null, button: string): string | undefined {
  return store.assignments[redragonAssignmentKey(device, button)];
}

export function parseRedragonMacroStore(raw: string | null): RedragonMacroStore {
  const empty: RedragonMacroStore = { macros: [], assignments: {} };
  if (!raw) return empty;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return empty;
    const source = parsed as Record<string, unknown>;
    const macros = Array.isArray(source.macros)
      ? source.macros.map(readMacro).filter((macro): macro is RedragonStoredMacro => macro !== null)
      : [];
    const ids = new Set(macros.map((macro) => macro.id));
    const assignments: Record<string, string> = {};
    if (typeof source.assignments === "object" && source.assignments !== null) {
      for (const [button, id] of Object.entries(source.assignments as Record<string, unknown>)) {
        if (typeof id === "string" && ids.has(id)) assignments[button] = id;
      }
    }
    return { macros, assignments };
  } catch {
    return empty;
  }
}

export function loadRedragonMacroStore(): RedragonMacroStore {
  try {
    return parseRedragonMacroStore(localStorage.getItem(KEY));
  } catch {
    return parseRedragonMacroStore(null);
  }
}

const listeners = new Set<() => void>();

export function onRedragonMacroStoreChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function saveRedragonMacroStore(store: RedragonMacroStore): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    return false;
  }
  for (const listener of listeners) listener();
  return true;
}

/** Library macro id each button's still-unapplied first assignment writes, by button. */
export const pendingRedragonAssignments = new Map<string, string>();
