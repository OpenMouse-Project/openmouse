import { t, tp } from "../../../i18n/index.ts";
import { readUnavailable } from "../../../device/workspace-feedback.ts";
import type { MouseSnapshot } from "./controls";

export function runningSlot(s: MouseSnapshot) {
  const live = s.deviceStatus;
  if (readUnavailable(live, s.workspaceFeedback, "finalmouse-profile")) return null;
  if (live.finalmouseIsSlx) return live.finalmouseProfileActive ?? null;
  if (live.deviceMode === "Host") return "host";
  return live.deviceMode === "Onboard" ? live.activeProfile ?? null : null;
}

export function slotName(s: MouseSnapshot, slot: number | "host" | null) {
  const l = s.preferences.locale;
  if (slot === "host") return t(l, "prof.hostName");
  if (slot == null) return t(l, "diag.unknown");
  const slx = s.deviceStatus.finalmouseIsSlx;
  const name = slx
    ? readUnavailable(s.deviceStatus, s.workspaceFeedback, `finalmouse-name-${slot}`) ? null : s.deviceStatus.finalmouseProfileNames?.[slot]
    : s.onboardProfiles?.find(p => p.sector === slot)?.name;
  return name || tp(l, "prof.profileName", { n: slx ? slot + 1 : slot });
}
