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
