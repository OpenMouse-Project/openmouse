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

/**
 * Parse a whitespace/comma separated macro draft. Every token must be a
 * complete one- or two-digit hexadecimal byte: `1g` and `1.5` are rejected
 * instead of being truncated to `01` by parseInt.
 */
export function parseAttackSharkMacroHex(text: string): number[] {
  return text.trim().split(/[\s,]+/).filter(Boolean).map((token) => {
    if (!/^[0-9a-f]{1,2}$/i.test(token)) throw new Error(`Invalid hex byte: ${token}`);
    return Number.parseInt(token, 16);
  });
}
