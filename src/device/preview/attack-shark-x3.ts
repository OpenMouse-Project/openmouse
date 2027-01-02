import { x11MacroUsageName } from "../x11-macros.ts";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";

const buttons = {
  Left: "Left Click", Right: "Right Click", Middle: "Middle Click",
  Forward: "Forward", Back: "Backward", DPI: "DPI Cycle",
};
const colors = ["#ff0000", "#00ff00", "#0000ff", "#ffff00", "#00ffff", "#ff00ff", "#ff4000", "#ffffff"];

export const x3Fixture = {
  label: "Attack Shark X3",
  dpiOptions: Array.from({ length: 520 }, (_, i) => (i + 1) * 50),
  status: {
    brand: "Attack Shark", name: "Attack Shark X3", connectionType: "Wireless", activeProfile: null,
    ui: { family: "attackshark", settingsReady: true, valuesVerified: true, x11MacroBindings: true,
      hideUnsupportedPollingRates: true, showAdvancedSection: true, forceShowBattery: true,
      dpiStageEditor: { maxStages: 8, countEditable: true, minDpi: 50, maxDpi: 26000, stepDpi: 50 } },
    batteryPercent: 60, batteryState: "Discharging", firmware: ["Firmware 1.05"],
    dpiStages: [800, 1600, 2400, 3200, 5000, 26000], dpiStageColors: colors.slice(0, 6),
    activeDpiStage: 0, dpi: 800, pollingRateHz: 1000, supportedPollingRates: [125, 250, 500, 1000],
    liftOffDistance: "High", supportedLiftOffDistances: ["Low", "High"],
    motionSync: false, angleSnapping: false, rippleControl: false, sleepTimeout: 300, deepSleepMinutes: 30, debounceMs: 4,
    buttonMappings: buttons, defaultButtonMappings: buttons,
    buttonOptions: [...Object.values(buttons), "Off", "Double Click", "DPI+", "DPI-", "Mute", "Macro"],
  } satisfies MouseStatus,
};

/** The preview never opens an HID device. Keep its writes local to one page. */
export function x3PreviewClient() {
  const state: MouseStatus = structuredClone(x3Fixture.status);
  state.buttonMappings = { ...buttons };
  const stages = state.dpiStages!;
  const bind = async (button: string, action: string) => { state.buttonMappings![button] = action; };
  const select = async (index: number) => { state.activeDpiStage = index; state.dpi = stages[index]; };
  const read = async () => structuredClone(state);
  return {
    device: {} as HIDDevice, pollIntervalMs: 0, close: async () => undefined,
    readStatus: read, readX3Configuration: read,
    getDebounceOptions: () => Array.from({ length: 25 }, (_, i) => (i + 1) * 2),
    getSleepOptions: () => Array.from({ length: 60 }, (_, i) => (i + 1) * 30),
    setDpiStageCount: async (count: number) => {
      while (stages.length < count) stages.push(stages.at(-1)!);
      stages.length = count;
      state.dpiStageColors = colors.slice(0, count).map((c, i) => state.dpiStageColors?.[i] ?? c);
      await select(Math.min(count - 1, state.activeDpiStage!));
    },
    setActiveDpiStage: select,
    setDpiStageValue: async (i: number, v: number) => { stages[i] = v; await select(state.activeDpiStage!); },
    setDpiStageColor: async (i: number, v: string) => { state.dpiStageColors![i] = v; },
    setPollingRate: async (v: number) => { state.pollingRateHz = v; },
    setLiftOffDistance: async (v: MouseStatus["liftOffDistance"]) => { state.liftOffDistance = v; },
    setMotionSync: async (v: boolean) => { state.motionSync = v; },
    setRippleControl: async (v: boolean) => { state.rippleControl = v; },
    setAngleSnapping: async (v: boolean) => { state.angleSnapping = v; },
    setSleepTimeout: async (v: number) => { state.sleepTimeout = v; },
    setDeepSleepTimeout: async (v: number) => { state.deepSleepMinutes = v; },
    setDebounceTime: async (v: number) => { state.debounceMs = v; },
    setButtonMapping: bind,
    resetButtonMappings: async () => { state.buttonMappings = { ...buttons }; },
    assignX11Macro: (button: string) => bind(button, "Macro"),
    setX11KeyboardShortcut: (button: string, modifiers: number, usage: number) =>
      bind(button, [...["Ctrl", "Shift", "Alt", "Win"].filter((_, index) => modifiers & (1 << index)), x11MacroUsageName(usage)].join("+")),
  };
}
