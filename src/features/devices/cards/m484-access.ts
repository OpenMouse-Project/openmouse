import type { M484Capability } from "@openmouse/keyboard-protocol/redragon";

/** Whether an M484 status lists a feature verified on its exact model and build. */
export function m484Can(state: { capabilities?: readonly string[] } | null | undefined, capability: M484Capability): boolean {
  return state?.capabilities?.includes(capability) ?? false;
}

/** The workspace's diagnostics tab holds native calibration and the travel/raw Hall audit. */
export function m484HasDiagnostics(state: { capabilities?: readonly string[] } | null | undefined): boolean {
  return m484Can(state, "calibration") || (m484Can(state, "rawHall") && m484Can(state, "travel"));
}

/** After a fault, keep the last status for display only if it listed any verified feature. */
export function keepM484FaultedStatus<T extends { capabilities?: readonly string[] }>(previous: T | null | undefined): T | undefined {
  return previous?.capabilities?.length ? previous : undefined;
}
