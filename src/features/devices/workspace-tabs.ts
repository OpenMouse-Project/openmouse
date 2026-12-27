import type { M484Configuration } from "@openmouse/keyboard-protocol/redragon";
import type { LogitechKeyboardState } from "@openmouse/keyboard-protocol/logitech";
import { WORKSPACE_TAB_ORDER, type WorkspaceTab } from "../../device/types.ts";
import type { CardAvailability } from "./cards/availability.ts";

export function receiverPanel(has: CardAvailability): "wlmouse" | "keychron" | null {
  return has.wlmouseReceiver ? "wlmouse" : has.keychronReceiver ? "keychron" : null;
}

export function availableWorkspaceTabs(
  connected: boolean,
  has: CardAvailability,
  options: { hideLighting?: boolean; gameProfile?: boolean } = {},
): readonly WorkspaceTab[] {
  if (!connected) return WORKSPACE_TAB_ORDER.filter(tab => tab !== "receiver");
  const hasButtons = has.eggButtons || has.eggHanded || has.razerButtons || has.razerLayoutButtons || has.razerHyperScroll
    || has.mxMasterButtons || has.mxPersistentButtons || has.logitechForceButtons || has.atkButtons
    || has.buttonMapping || has.asusButtons || has.debounce || has.lightforce || has.eggSpdt || has.superstrike
    || (!options.gameProfile && has.logitechButtons) || has.magnetic
    || has.ksnakeScroll || has.lunafuryButtons || has.lunafuryWheelGuard
    || (!options.gameProfile && has.lunafuryBottomButton) || has.tmrDs;
  const hasProfiles = has.profiles || has.keychronNapeLayers || has.atkProfile
    || has.onboardProfiles || has.pulsarPro;
  return WORKSPACE_TAB_ORDER.filter((tab) => {
    if (tab === "receiver") return receiverPanel(has) !== null;
    if (tab === "lighting") return !options.hideLighting && (has.lighting || has.teevolutionDpiLighting);
    if (tab === "buttons") return hasButtons;
    if (tab === "macro") return has.ksnakeMacros || has.wallhackMacros || has.incottMacros || has.xiaomiMacros
      || has.leobogMacros || has.atkMacros || has.x11Macros || has.redragonMacros
      || has.wlmouseMacros;
    if (tab === "profiles") return hasProfiles;
    return true;
  });
}

export function availableWorkspaceTab(
  current: WorkspaceTab,
  tabs: readonly WorkspaceTab[],
): WorkspaceTab {
  return tabs.includes(current) ? current : "overview";
}

type LogitechPerformanceValues = Pick<LogitechKeyboardState, "pollingRateHz" | "supportedPollingRates" | "analog">;

export function logitechPerformanceControls(status?: LogitechPerformanceValues | null) {
  const hz = status?.pollingRateHz;
  const rates = status?.supportedPollingRates ?? [];
  return {
    polling: hz != null && rates.includes(hz) ? { hz, rates } : null,
    rapidTrigger: status?.analog?.rapidTrigger ?? null,
    keyPriority: status?.analog?.keyPriority ?? null,
  };
}

type M484PageState = { model: { name: string }; writable: boolean };

export function isRedragonK721Wrb(m484: Pick<M484PageState, "model"> | undefined): boolean {
  return m484?.model.name === "Redragon K721WRB";
}

export function hasM484KeymapPage(live: M484PageState | undefined, faulted: M484PageState | undefined): boolean {
  return isRedragonK721Wrb(live ?? faulted) && (live?.writable === true || faulted !== undefined);
}

export function availableKeyboardWorkspaceTabs(family?: string, logitech?: LogitechPerformanceValues & Pick<LogitechKeyboardState, "gameMode" | "onboardMemory"> | null, m484?: Pick<M484Configuration, "keys" | "lighting">, m484Keymap = false): readonly WorkspaceTab[] {
  const tabs = keyboardSettingsTabs(family, logitech, m484, m484Keymap);
  return tabs.includes("advanced") ? tabs : [...tabs, "advanced"];
}

function keyboardSettingsTabs(family?: string, logitech?: LogitechPerformanceValues & Pick<LogitechKeyboardState, "gameMode" | "onboardMemory"> | null, m484?: Pick<M484Configuration, "keys" | "lighting">, m484Keymap = false): readonly WorkspaceTab[] {
  if (family === "attackshark-r82") return ["overview", "performance"];
  if (family === "redragon") {
    const tabs: WorkspaceTab[] = ["overview"];
    if (m484?.keys.length) tabs.push("performance");
    if (m484Keymap) tabs.push("buttons");
    if (m484?.lighting) tabs.push("lighting");
    return tabs;
  }
  if (family === "kochi") return ["overview"];
  if (family === "keychron") return ["overview", "performance", "buttons", "profiles", "advanced"];
  if (family === "wooting") return ["overview", "performance", "lighting", "profiles", "advanced"];
  if (family === "razer") return ["overview", "performance", "lighting"];
  if (family === "logitech") {
    const { polling, rapidTrigger, keyPriority } = logitechPerformanceControls(logitech);
    const tabs: WorkspaceTab[] = ["overview"];
    if (polling || rapidTrigger !== null || keyPriority !== null) tabs.push("performance");
    tabs.push("lighting");
    if (logitech?.gameMode) tabs.push("gameMode");
    if (logitech?.onboardMemory) tabs.push("profiles");
    return tabs;
  }
  if (family === "steelseries") return ["overview", "performance", "lighting", "profiles"];
  if (family === "arbiter") return ["overview", "performance", "buttons", "lighting"];
  if (family === "glorious") return ["overview", "performance", "buttons", "macro"];
  if (family === "holtek") return ["overview", "lighting", "profiles", "advanced"];
  if (family === "ajazz") return ["overview", "lighting", "buttons", "macro", "advanced"];
  if (family === "mchose") return ["overview", "performance", "buttons", "macro", "lighting", "advanced"];
  if (family === "aula") return ["overview", "performance", "buttons", "lighting"];
  if (family === "aula-f99pro") return ["overview", "lighting"];
  if (family === "aula-hfd") return ["overview", "performance", "buttons", "lighting"];
  if (family === "attackshark") return ["overview", "performance", "lighting", "macro"];
  if (family === "via") return ["overview", "buttons", "macro", "lighting", "advanced"];
  return WORKSPACE_TAB_ORDER;
}
