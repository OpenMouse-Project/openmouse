import type { Yc500Lighting } from "@openmouse/keyboard-protocol/attackshark";

/** Attack Shark K85 state read over its vendor collection. */
export interface AttackSharkWorkspace {
  /** Main key lighting; the K85 has no side lighting. */
  lighting: Yc500Lighting | null;
  /** Raw 256-byte macro buffer for one slot. */
  macro: { slot: number; data: number[] } | null;
  /** Per-key calibration values and their maximums. */
  calibration: { values: number[]; maximums: number[] } | null;
}

export const emptyAttackSharkWorkspace = (): AttackSharkWorkspace => ({ lighting: null, macro: null, calibration: null });

export type AttackSharkMacroParse =
  | { ok: true; data: number[] }
  | { ok: false; token: string };

/**
 * Parse a whitespace/comma separated macro draft. Every token must be a
 * complete one- or two-digit hexadecimal byte: `1g` and `1.5` are rejected
 * instead of being truncated to `01` by parseInt. The invalid token is
 * returned separately so the caller can format a localized message.
 */
export function parseAttackSharkMacroHex(text: string): AttackSharkMacroParse {
  const data: number[] = [];
  for (const token of text.trim().split(/[\s,]+/).filter(Boolean)) {
    if (!/^[0-9a-f]{1,2}$/i.test(token)) return { ok: false, token };
    data.push(Number.parseInt(token, 16));
  }
  return { ok: true, data };
}

/** Counts plus the observed value range, without Infinity on an empty read. */
export function attackSharkCalibrationSummary(calibration: AttackSharkWorkspace["calibration"]): string | null {
  if (!calibration) return null;
  const counts = `${calibration.values.length} / ${calibration.maximums.length}`;
  if (calibration.values.length === 0) return counts;
  return `${counts} · ${Math.min(...calibration.values)}–${Math.max(...calibration.values)}`;
}
