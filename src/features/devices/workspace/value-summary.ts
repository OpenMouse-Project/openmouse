import { sleepLabel } from "../../../device/options.ts";
import { displayText, t } from "../../../i18n/index.ts";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";

const yes = (l: InterfaceLocale, v?: boolean | null) => v == null ? "" : t(l, v ? "common.on" : "common.off");

export function valueSummary(l: InterfaceLocale, key: string, { status: s }: { status: MouseStatus }): string {
  const slot = Number(key.split("-").at(-1));
  if (/^dpi-stage-color-\d+$/.test(key)) return s.dpiStageColors?.[slot] ?? "";
  if (/^dpi-stage-\d+$/.test(key)) return s.dpiStages?.[slot] ? `${s.dpiStages[slot]} DPI` : "";
  if (key.startsWith("button-") && key !== "button-defaults") return displayText(l, s.buttonMappings?.[key.slice(7)] ?? "");
  switch (key) {
    case "dpi-stage-count": return String(s.dpiStages?.length ?? "");
    case "dpi-active-stage": return s.activeDpiStage == null ? "" : String(s.activeDpiStage + 1);
    case "debounce": return s.debounceMs == null ? "" : `${s.debounceMs} ms`;
    case "sleep": return s.sleepTimeout == null ? "" : sleepLabel(s.sleepTimeout, l);
    case "deep-sleep": return s.deepSleepMinutes == null ? "" : sleepLabel(s.deepSleepMinutes * 60, l);
    case "angleSnapping": return yes(l, s.angleSnapping);
    case "rippleControl": return yes(l, s.rippleControl);
    case "polling-rate": return s.pollingRateHz > 0 ? `${s.pollingRateHz} Hz` : "";
    case "motionSync": return yes(l, s.motionSync);
    case "lift-off-distance": return !s.liftOffDistance ? "" : t(l, s.liftOffDistance === "High" ? "perf.lodHigh" : "perf.lodLow");
    default: return "";
  }
}
