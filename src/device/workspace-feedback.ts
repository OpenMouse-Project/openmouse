import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import type { PendingChange } from "./pending-changes.ts";
import type { ControlSnapshot } from "./types.ts";
import { verifiedDeviceSettings } from "./traits.ts";

export type WorkspaceDevice = "slx" | "ulx" | "superstrike" | "attack-shark-x3";
export function workspaceDevice(s: MouseStatus | null): WorkspaceDevice | null {
  if (s?.brand === "Attack Shark" && s.name === "Attack Shark X3" && s.ui?.family === "attackshark"
    && (s.ui.valuesVerified != null || s.ui.settingsReady === false)) return "attack-shark-x3";
  if (s?.brand === "Finalmouse") {
    if (s.finalmouseIsSlx === true || s.ui?.family === "finalmouse-slx") return "slx";
    if (s.ui?.family === "finalmouse-ulx" || /ultralight\s*x|\bULX\b/i.test(s.name)) return "ulx";
  }
  if (s?.brand === "Logitech" && /superstrike/i.test(s.name)) return "superstrike";
  return null;
}

/** Live edits belong to the profile the user was looking at when they made them. */
export function liveTarget(s: MouseStatus | null): string | undefined {
  if (workspaceDevice(s) === "attack-shark-x3") return "attack-shark-x3";
  if (s?.finalmouseIsSlx) return `slx:${s.finalmouseProfileActive ?? "?"}`;
  if (s?.brand !== "Logitech" || workspaceDevice(s) !== "superstrike") return;
  return s.deviceMode === "Host" ? "host" : `${s.deviceMode}:${s.activeProfile ?? "?"}`;
}

export function targetChanged(changes: readonly PendingChange[], status: MouseStatus | null): boolean {
  return changes.some(c => c.liveTarget !== undefined && c.liveTarget !== liveTarget(status));
}

export type ProposedValues = Pick<ControlSnapshot, "dpiSlotPlan" | "stagedProfileRates" | "stagedProfileName" | "stagedBunnyHopMs">
  & { status: MouseStatus };

export interface WriteResult {
  key: string;
  destination: "live" | "onboard" | "host" | "browser" | "bridge";
  sector?: number;
  outcome: "confirmed" | "sent" | "saved" | "failed" | "different" | "preview";
}

export interface WorkspaceFeedback {
  results: readonly WriteResult[];
  /** Only keys with a matching receipt were attempted. */
  proposed?: ProposedValues;
  previous?: MouseStatus;
  /** A cached echo must not become the "previously reported" value on retry. */
  previousUnavailable?: readonly string[];
  conflict?: boolean;
  /** Last status read failed. Keep proposed edits, but do not call old values current. */
  stale?: boolean;
  /** Old drivers can mix echoed writes into later reads for the rest of a connection. */
  uncertain?: readonly string[];
  switching?: number | "host";
}

export function readback(status: MouseStatus) {
  return (status as MouseStatus & { finalmouseReadback?: { dpi: boolean; pollingRateHz: boolean } }).finalmouseReadback;
}

export function destination(change: Pick<PendingChange, "key" | "group">, sector?: number): Omit<WriteResult, "outcome"> {
  const { key, group } = change;
  if (group === "logitech-profile-sector") return { key, destination: "onboard", sector };
  if (key.startsWith("finalmouse-enabled-") || key.startsWith("finalmouse-name-")) {
    return { key, destination: "onboard", sector: Number(key.split("-").at(-1)) + 1 };
  }
  if (key === "logitech-host-buttons") return { key, destination: "bridge" };
  if (key === "logitech-host-bunny-hop") return { key, destination: "host" };
  return { key, destination: "live" };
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
  "gaming-surface": ["gamingSurfaceMode"],
  "logitech-pointer-speed": ["logitechPointerSpeed"],
  "logitech-angle-snapping": ["angleSnapping"],
  "finalmouse-dongle-led": ["finalmouseDongleLedMode"],
  "finalmouse-tournament-scroll": ["finalmouseTournamentScrollMode"],
  "finalmouse-tournament-timeout": ["finalmouseTournamentScrollTimeoutMs"],
  "finalmouse-profile": ["finalmouseProfileActive"],
  "finalmouse-indicator-color": ["finalmouseIndicatorColor"],
  "finalmouse-click-mode": [
    "finalmouseClickModeL", "finalmouseClickModeR", "finalmouseClickReleaseL", "finalmouseClickReleaseR",
    "finalmouseClickIntentL", "finalmouseClickIntentR",
  ],
  "finalmouse-tmr": ["finalmouseTmrThrL", "finalmouseTmrThrR", "finalmouseTmrHystL", "finalmouseTmrHystR"],
};

export function checkWrite(change: PendingChange, wanted: MouseStatus, actual: MouseStatus | null, freshX3 = false): WriteResult["outcome"] {
  const { key } = change;
  if (!actual || !verifiedDeviceSettings(actual) || !change.preview || key === "logitech-host-bunny-hop") return "sent";
  if (!workspaceDevice(wanted) || workspaceDevice(wanted) !== workspaceDevice(actual)) return "sent";
  if (key !== "finalmouse-profile" && liveTarget(wanted) !== liveTarget(actual)) return "sent";
  if (actual.brand === "Attack Shark") {
    if (!freshX3 || !actual.ui?.valuesVerified) return "sent";
    const compare = (a: unknown, b: unknown) => a == null || b == null ? "sent" : a === b ? "confirmed" : "different";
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
  if (actual.brand === "Finalmouse") {
    const fresh = readback(actual);
    if (!fresh || (key === "dpi" && !fresh.dpi) || (key === "polling-rate" && !fresh.pollingRateHz)) return "sent";
  }
  if (key === "lift-off-scale") {
    if (!actual.liftOffScale || !wanted.liftOffScale) return "sent";
    return actual.liftOffScale.value === wanted.liftOffScale.value ? "confirmed" : "different";
  }
  if (key === "lift-off-distance" && wanted.finalmousePawLodMm != null) {
    if (actual.finalmousePawLodMm == null) return "sent";
    return !actual.finalmousePawLodCustom && actual.finalmousePawLodMm === (wanted.liftOffDistance === "High" ? 2 : 1)
      ? "confirmed" : "different";
  }
  const slot = Number(key.split("-").at(-1));
  if (key === "analog-button-0" || key === "analog-button-1") {
    const requested = wanted.analogButtonTuning?.buttons[slot];
    const reported = actual.analogButtonTuning?.buttons[slot];
    if (!requested || !reported) return "sent";
    const keys = (["actuation", "rapidTrigger", "haptics", "rapidTriggerEnabled"] as const)
      .filter(k => requested[k] != null);
    if (keys.some(k => reported[k] != null && reported[k] !== requested[k])) return "different";
    return keys.length && keys.every(k => reported[k] != null) ? "confirmed" : "sent";
  }
  if (key.startsWith("finalmouse-name-")) {
    if (actual.finalmouseProfileNames?.[slot] == null) return "sent";
    return actual.finalmouseProfileNames[slot] === wanted.finalmouseProfileNames?.[slot] ? "confirmed" : "different";
  }
  if (key.startsWith("finalmouse-enabled-")) {
    if (actual.finalmouseProfileEnabledMask == null || wanted.finalmouseProfileEnabledMask == null) return "sent";
    return ((actual.finalmouseProfileEnabledMask ^ wanted.finalmouseProfileEnabledMask) & (1 << slot)) ? "different" : "confirmed";
  }
  const expected = fields[key]?.filter(field => wanted[field] != null);
  if (!expected?.length || expected.some(field => actual[field] == null)) return "sent";
  return expected.every(field => JSON.stringify(wanted[field]) === JSON.stringify(actual[field])) ? "confirmed" : "different";
}

export function readUnavailable(status: MouseStatus, feedback: WorkspaceFeedback | undefined, key: string): boolean {
  if (!verifiedDeviceSettings(status) || feedback?.stale || feedback?.uncertain?.includes(key)) return true;
  const fresh = readback(status);
  return (key === "dpi" && fresh?.dpi === false) || (key === "polling-rate" && fresh?.pollingRateHz === false);
}
