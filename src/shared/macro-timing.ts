/** Store the measured interval on the preceding event, not the new one. */
export function appendTimedMacroEvent<E extends { delayMs: number }>(
  events: readonly E[], event: E, gapMs: number | null,
): E[] {
  const next = [...events];
  const last = next.length - 1;
  if (last >= 0 && gapMs !== null) {
    next[last] = { ...next[last]!, delayMs: Math.max(0, Math.min(65535, Math.round(gapMs))) };
  }
  next.push({ ...event, delayMs: 0 });
  return next;
}
