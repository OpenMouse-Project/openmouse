import { M484_MACRO_EVENT_LIMIT, type M484MacroEvent } from "@openmouse/keyboard-protocol/redragon";
import { appendTimedMacroEvent } from "../../../shared/macro-timing.ts";

function heldKeys(events: readonly M484MacroEvent[]): Set<number> {
  const held = new Set<number>();
  for (const event of events) {
    if (event.pressed) held.add(event.usage);
    else held.delete(event.usage);
  }
  return held;
}

/** Reserve a release for every accepted press. Rejected events do not advance the clock. */
export function appendM484RecordedEvent(events: M484MacroEvent[], usage: number, pressed: boolean, gapMs: number | null): M484MacroEvent[] {
  const held = heldKeys(events);
  if (held.has(usage) === pressed) return events;
  if (pressed ? events.length + held.size + 2 > M484_MACRO_EVENT_LIMIT : events.length >= M484_MACRO_EVENT_LIMIT) return events;
  return appendTimedMacroEvent(events, { usage, pressed, delayMs: 0 }, gapMs);
}

export function finishM484Recording(events: M484MacroEvent[], gapMs: number): M484MacroEvent[] {
  let next = events;
  for (const usage of heldKeys(events)) {
    next = appendM484RecordedEvent(next, usage, false, next === events ? gapMs : 0);
  }
  return next;
}
