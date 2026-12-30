import { sleepLabel } from "../../../device/options.ts";
import { displayText, t, tp } from "../../../i18n/index.ts";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import type { ProposedValues } from "../../../device/workspace-feedback.ts";
import { describeHits, mm, modeName, nameOfSide, releaseLabels, sides, slxSide, um, yes } from "./click-values.ts";

const join = (...values: (string | number | null | undefined | false)[]) => values.filter(v => v != null && v !== false && v !== "").join(" · ");
const dpi = (x: number, y?: number | null) => y && x !== y ? `X ${x} / Y ${y} DPI` : `${x} DPI`;

/** Use the proposal captured before applying. A later refresh can disagree. */
export function valueSummary(l: InterfaceLocale, key: string, { status: s, ...staged }: Pick<ProposedValues, "status"> & Partial<ProposedValues>): string {
  const timeout = (ms?: number | null) => ms == null ? "" : ms > 0 ? `${ms} ms` : t(l, "common.off");
  const profile = (n: number) => tp(l, "prof.profileName", { n });
  const slot = Number(key.split("-").at(-1));
  if (key.startsWith("analog-button-")) {
    const b = describeHits(l, s.analogButtonTuning?.buttons[slot]);
    return join(b.press && `${t(l, "ws.press")} ${b.press}`, b.reset && `${t(l, "ws.rapid")} ${b.reset}`,
      b.release && `${t(l, "mx.haptics")} ${b.release}`);
  }
  if (key.startsWith("finalmouse-name-")) return s.finalmouseProfileNames?.[slot] ?? "";
  if (key.startsWith("finalmouse-enabled-")) return s.finalmouseProfileEnabledMask == null ? ""
    : yes(l, !!(s.finalmouseProfileEnabledMask & (1 << slot)));
  if (key.startsWith("logitech-profile-button-")) return tp(l, "lgm.button", { n: slot + 1 });
  if (/^dpi-stage-color-\d+$/.test(key)) return s.dpiStageColors?.[slot] ?? "";
  if (/^dpi-stage-\d+$/.test(key)) return s.dpiStages?.[slot] ? dpi(s.dpiStages[slot]) : "";
  if (key.startsWith("button-") && key !== "button-defaults") return displayText(l, s.buttonMappings?.[key.slice(7)] ?? "");
  switch (key) {
    case "dpi-stage-count": return String(s.dpiStages?.length ?? "");
    case "dpi-active-stage": return s.activeDpiStage == null ? "" : String(s.activeDpiStage + 1);
    case "debounce": return s.debounceMs == null ? "" : `${s.debounceMs} ms`;
    case "sleep": return s.sleepTimeout == null ? "" : sleepLabel(s.sleepTimeout, l);
    case "deep-sleep": return s.deepSleepMinutes == null ? "" : sleepLabel(s.deepSleepMinutes * 60, l);
    case "angleSnapping": return yes(l, s.angleSnapping);
    case "rippleControl": return yes(l, s.rippleControl);
    case "dpi": return s.dpi > 0 ? dpi(s.dpi, s.dpiY) : "";
    case "polling-rate": return s.pollingRateHz > 0 ? `${s.pollingRateHz} Hz` : "";
    case "motionSync": return yes(l, s.motionSync);
    case "logitech-angle-snapping": return yes(l, s.angleSnapping);
    case "logitech-pointer-speed": return s.logitechPointerSpeed == null ? "" : `${Math.round(s.logitechPointerSpeed / 256 * 100)}%`;
    case "gaming-surface": return s.gamingSurfaceMode === "Auto" ? t(l, "perf.auto")
      : yes(l, s.gamingSurfaceMode == null ? null : s.gamingSurfaceMode === "On");
    case "lift-off-scale": return s.liftOffScale ? `${s.liftOffScale.millimetres.toFixed(1)} mm` : "";
    case "lift-off-distance": return !s.liftOffDistance ? "" : s.brand === "Finalmouse"
      ? s.liftOffDistance === "High" ? "2 mm" : "1 mm"
      : t(l, s.liftOffDistance === "High" ? "perf.lodHigh" : s.liftOffDistance === "Low" ? "perf.lodLow" : "perf.lodMedium");
    case "finalmouse-dongle-led": return s.finalmouseDongleLedMode == null ? "" :
      [t(l, "common.off"), t(l, "ov.batteryLabel"), t(l, s.finalmouseIsSlx ? "adv.customColor" : "adv.solidWhite"), "", "TMR-DS"][s.finalmouseDongleLedMode] ?? "";
    case "finalmouse-indicator-color": {
      const c = s.finalmouseIndicatorColor;
      return c ? "#" + [c.r, c.g, c.b].map(v => v.toString(16).padStart(2, "0")).join("") : "";
    }
    case "finalmouse-tournament-scroll": return s.finalmouseTournamentScrollMode == null ? "" :
      [t(l, "common.off"), t(l, "adv.scrollUp"), t(l, "adv.scrollDown"), t(l, "adv.bothDirections")][s.finalmouseTournamentScrollMode] ?? "";
    case "finalmouse-tournament-timeout": return timeout(s.finalmouseTournamentScrollTimeoutMs);
    case "finalmouse-profile": return s.finalmouseProfileActive == null ? "" : profile(s.finalmouseProfileActive + 1);
    case "finalmouse-tmr":
    case "finalmouse-click-mode": return sides.map(side => {
      const b = slxSide(s, side);
      const value = key === "finalmouse-tmr"
        ? join(b.steps != null && mm(b.steps), b.reset != null && um(b.reset))
        : join(b.mode != null && modeName(l, b.mode), b.release != null && t(l, releaseLabels[b.release]),
          b.analog && b.intent != null && `${t(l, "tmr.intentTrigger")} ${yes(l, b.intent)}`);
      return value ? `${nameOfSide(l, side)} ${value}` : "";
    }).filter(Boolean).join(" / ");
    case "logitech-bunny-hop": return timeout(staged.stagedBunnyHopMs);
    case "logitech-host-bunny-hop": return timeout(s.hostBunnyHopMs);
    case "logitech-profile-name": return staged.stagedProfileName ?? "";
    case "logitech-profile-rate": {
      const rates = staged.stagedProfileRates;
      return join(rates?.wired && `${t(l, "perf.wired")} ${rates.wired} Hz`,
        rates?.wireless && `${t(l, "perf.wireless")} ${rates.wireless} Hz`);
    }
    case "logitech-dpi-slots": return staged.dpiSlotPlan?.stages.map(({ x, y, lod }, i) =>
      join(`${i + 1}. ${dpi(x, y)}`, lod >= 1 && lod <= 3 && t(l, lod === 1 ? "perf.lodLow" : lod === 2 ? "perf.lodMedium" : "perf.lodHigh"),
        i === staged.dpiSlotPlan?.defaultIndex && t(l, "ws.defaultStage"))).join(" / ") ?? "";
    default: return "";
  }
}
