import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import type { ControlSnapshot } from "./types.ts";
import type { PendingChange } from "./pending-changes.ts";
import { verifiedDeviceSettings } from "./traits.ts";

export type WorkspaceDevice = "attack-shark-x3";
export function workspaceDevice(s: MouseStatus | null): WorkspaceDevice | null {
  if (s?.brand === "Attack Shark" && s.name === "Attack Shark X3" && s.ui?.family === "attackshark"
    && (s.ui.valuesVerified != null || s.ui.settingsReady === false)) return "attack-shark-x3";
  return null;
}

export function liveTarget(s: MouseStatus | null): string | undefined {
  return workspaceDevice(s) ?? undefined;
}

export function targetChanged(changes: readonly PendingChange[], status: MouseStatus | null): boolean {
  if (changes.some(c => c.liveTarget !== undefined && c.liveTarget !== liveTarget(status))) return true;
  const dpi = changes.find(c => c.liveDpiStage != null);
  if (!dpi) return false;
  if (!status) return true;
  // Only earlier edits can change which stage the DPI request addresses.
  const preview = { ...status };
  for (const change of changes) {
    if (change === dpi) break;
    if (change.key === "dpi-active-stage" || change.key === "dpi-stage-count") change.preview?.(preview);
  }
  return preview.activeDpiStage !== (dpi.retryFromStage ?? dpi.liveDpiStage);
}

export interface WriteResult {
  key: string;
  /** The reading addressed by this write, even after a stage switch. */
  reading?: string;
  outcome: "confirmed" | "sent" | "failed" | "different" | "preview";
}

export interface WorkspaceFeedback {
  results: readonly WriteResult[];
  proposed?: MouseStatus;
  previous?: MouseStatus;
  previousUnavailable?: readonly string[];
  conflict?: boolean;
  stale?: boolean;
  uncertain?: readonly string[];
  proposedColors?: Readonly<Record<string, string>>;
}

// Compare the fields actually requested. An unrelated battery update is not
// evidence for any setting. In particular, applying a preview to a missing
// field can be a no-op, so a JSON equality test by itself is insufficient.
const fields: Record<string, readonly (keyof MouseStatus)[]> = {
  dpi: ["dpi", "dpiY"],
  "polling-rate": ["pollingRateHz"],
  motionSync: ["motionSync"],
  angleSnapping: ["angleSnapping"],
  rippleControl: ["rippleControl"],
  sleep: ["sleepTimeout"],
  "deep-sleep": ["deepSleepMinutes"],
  debounce: ["debounceMs"],
  "dpi-active-stage": ["activeDpiStage"],
  "lift-off-distance": ["liftOffDistance"],
};

export function checkWrite(change: PendingChange, wanted: MouseStatus, actual: MouseStatus | null, freshX3 = false): WriteResult["outcome"] {
  const { key } = change;
  if (!actual || !verifiedDeviceSettings(actual) || !change.preview) return "sent";
  if (!workspaceDevice(wanted) || workspaceDevice(wanted) !== workspaceDevice(actual)) return "sent";
  if (actual.brand === "Attack Shark") {
    if (!freshX3 || !actual.ui?.valuesVerified) return "sent";
    const compare = (a: unknown, b: unknown) => a == null || b == null ? "sent" : a === b ? "confirmed" : "different";
    if (key === "dpi" && change.liveDpiStage != null) {
      // A later selection changes both snapshots' active DPI. Compare the
      // captured slot, which already accounts for a preceding count change.
      const slot = change.liveDpiStage;
      if (wanted.dpiStages?.[slot] != null && actual.dpiStages?.[slot] != null) {
        return compare(wanted.dpiStages[slot], actual.dpiStages[slot]);
      }
      // Only use generic fields if both readings describe this same slot.
      if (wanted.activeDpiStage !== slot || actual.activeDpiStage !== slot) return "sent";
    }
    if (key === "dpi-stage-count") return compare(wanted.dpiStages?.length, actual.dpiStages?.length);
    const stage = /^dpi-stage-(color-)?(\d+)$/.exec(key);
    if (stage) {
      const index = Number(stage[2]);
      return stage[1] ? compare(wanted.dpiStageColors?.[index]?.toLowerCase(), actual.dpiStageColors?.[index]?.toLowerCase())
        : compare(wanted.dpiStages?.[index], actual.dpiStages?.[index]);
    }
    if (key === "button-defaults") {
      const buttons = Object.keys(wanted.defaultButtonMappings ?? {});
      if (!buttons.length || buttons.some(button => !actual.buttonMappings?.[button])) return "sent";
      return buttons.every(button => wanted.buttonMappings?.[button] === actual.buttonMappings?.[button]) ? "confirmed" : "different";
    }
    if (key.startsWith("button-")) {
      const button = key.slice(7);
      const binding = wanted.buttonMappings?.[button];
      // A binding alone cannot verify an uploaded macro's contents.
      return binding === "Macro" && actual.buttonMappings?.[button] === binding ? "sent"
        : compare(binding, actual.buttonMappings?.[button]);
    }
  }
  const expected = fields[key]?.filter(field => wanted[field] != null);
  if (!expected?.length || expected.some(field => actual[field] == null)) return "sent";
  return expected.every(field => JSON.stringify(wanted[field]) === JSON.stringify(actual[field])) ? "confirmed" : "different";
}

// Generic DPI edits write the active slot. Keep uncertainty on that slot
// so a physical stage switch does not transfer it to a different reading.
export function readingKey(key: string, activeStage?: number | null): string {
  return key === "dpi" && activeStage != null ? `dpi-stage-${activeStage}` : key;
}

export function readUnavailable(status: MouseStatus, feedback: WorkspaceFeedback | undefined, key: string): boolean {
  return !verifiedDeviceSettings(status) || !!feedback?.stale || !!feedback?.uncertain?.includes(readingKey(key, status.activeDpiStage));
}

/** A pending proposal remains visible even if its baseline is unavailable. */
export function unreported(s: Pick<ControlSnapshot, "deviceStatus" | "workspaceFeedback" | "pending" | "gameProfileKeys">, key: string): boolean {
  if (!s.deviceStatus || !s.workspaceFeedback || s.pending.keys.includes(key) || s.gameProfileKeys?.includes(key)) return false;
  if (key === readingKey("dpi", s.deviceStatus.activeDpiStage) && s.pending.keys.includes("dpi")) return false;
  return readUnavailable(s.deviceStatus, s.workspaceFeedback, key);
}
