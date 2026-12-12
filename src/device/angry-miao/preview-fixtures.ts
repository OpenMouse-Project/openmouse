import type { MouseLighting, MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import {
  ANGRY_MIAO_INFINITY_100R2_MODEL,
  ANGRY_MIAO_INFINITY_97_MODEL,
} from "@openmouse/protocol/angry-miao";
import type { PreviewFixture } from "../preview/preview-fixtures.ts";

export type AngryMiaoPreviewMode = "angry-miao-infinity-100" | "angry-miao-infinity-97" | "angry-miao-infinity-100r2";

const MOUSE_LIGHT: MouseLighting = {
  zone: "Mouse", modes: ["Off", "Static"], mode: "Off", color: "#ffffff", color2: null,
  colorModes: ["Static"], dualColorModes: [], reactiveModes: [], speeds: [], speed: null,
};

const RECEIVER_EFFECTS: MouseLighting["modes"] = ["Static", "Breathing single", "Neon", "Wave", "Marquee", "Ring", "Buffer", "Chase"];

const RECEIVER_LIGHT: MouseLighting = {
  zone: "Receiver", modes: ["Off", ...RECEIVER_EFFECTS], mode: "Neon", color: "#ffffff", color2: null,
  colorModes: RECEIVER_EFFECTS.filter((mode) => mode !== "Neon"), dualColorModes: [],
  reactiveModes: RECEIVER_EFFECTS.filter((mode) => mode !== "Static"),
  speeds: [1, 2, 3, 4, 5], speed: 1, brightness: 100, brightnessLevels: [0, 25, 50, 75, 100],
};

/**
 * Angry Miao Infinity .100 (AM30) on its 2.4 GHz receiver, from the vendor-app read of 2026-12-02
 * (mouse-protocol captures/angry-miao-infinity/dongle-reads.json); the receiver light is the captured
 * `88`/`87` reply in src/angry-miao/index.test.ts. No profile read, so no profiles or button map.
 */
const ANGRY_MIAO_INFINITY_100_MODEL: MouseStatus = {
  brand: "Angry Miao",
  name: "Angry Miao Infinity .100",
  ui: {
    family: "angry-miao",
    settingsReady: true,
    defaultDisplayName: "Angry Miao Infinity .100",
    hideAdvancedLighting: true,
    separateLightingZones: true,
    dpiStageEditor: { maxStages: 8, minDpi: 50, maxDpi: 30000, stepDpi: 50, countEditable: true },
  },
  dpi: 1600,
  dpiY: 1600,
  supportsSeparateDpiAxes: true,
  dpiStages: [400, 800, 1200, 1600, 3200, 6400, 10000, 30000],
  dpiStageColors: ["#ff0000", "#ff3200", "#ffff00", "#00ff00", "#00ffff", "#0000ff", "#ff00ff", "#ffffff"],
  activeDpiStage: 3,
  pollingRateHz: 1000,
  supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000],
  connectionType: "Wireless",
  connectionDetail: "2.4 GHz",
  liftOffDistance: "Medium",
  angleSnapping: false,
  debounceMs: 10,
  rippleControl: false,
  motionSync: false,
  sleepTimeout: 30,
  activeProfile: null,
  firmware: ["Mouse SoC 0x0318", "Receiver USB 0x0008", "Receiver RF 0xf0", "Receiver LED 0x0109", "PixArt PAW3950"],
  batteryPercent: 100,
  batteryState: "Discharging",
  spareBattery: { percent: 99, state: "Charging" },
  lighting: MOUSE_LIGHT,
  lightingZones: [MOUSE_LIGHT, RECEIVER_LIGHT],
  turboMode: false,
};

/**
 * The .97 and .100R2 on their 2.4 GHz receivers, in the shape the read-only AM35 driver reports
 * (`readOnlyStatus` in @openmouse/protocol). Nobody has read either mouse yet: the settings are the
 * .100's captured ones and the buttons are the model's factory map. Firmware stays unknown.
 */
function readOnlyInfinity(model: typeof ANGRY_MIAO_INFINITY_97_MODEL): MouseStatus {
  const name = `${model.brand} ${model.model}`;
  return {
    brand: model.brand,
    name,
    ui: {
      family: "angry-miao",
      settingsReady: false,
      valuesVerified: true,
      pollingReadOnly: true,
      defaultDisplayName: name,
      hideAdvancedLighting: true,
      separateLightingZones: true,
      statusNote: "OpenMouse reads this mouse but does not change it yet. Run Hardware test and share the report so settings can be turned on.",
    },
    dpi: ANGRY_MIAO_INFINITY_100_MODEL.dpi,
    dpiY: ANGRY_MIAO_INFINITY_100_MODEL.dpiY,
    supportsSeparateDpiAxes: true,
    dpiStages: ANGRY_MIAO_INFINITY_100_MODEL.dpiStages,
    dpiStageColors: ANGRY_MIAO_INFINITY_100_MODEL.dpiStageColors,
    activeDpiStage: ANGRY_MIAO_INFINITY_100_MODEL.activeDpiStage,
    pollingRateHz: ANGRY_MIAO_INFINITY_100_MODEL.pollingRateHz,
    supportedPollingRates: ANGRY_MIAO_INFINITY_100_MODEL.supportedPollingRates,
    connectionType: "Wireless",
    connectionDetail: "2.4 GHz",
    liftOffDistance: ANGRY_MIAO_INFINITY_100_MODEL.liftOffDistance,
    angleSnapping: ANGRY_MIAO_INFINITY_100_MODEL.angleSnapping,
    debounceMs: ANGRY_MIAO_INFINITY_100_MODEL.debounceMs,
    rippleControl: ANGRY_MIAO_INFINITY_100_MODEL.rippleControl,
    motionSync: ANGRY_MIAO_INFINITY_100_MODEL.motionSync,
    sleepTimeout: ANGRY_MIAO_INFINITY_100_MODEL.sleepTimeout,
    activeProfile: null,
    firmware: [],
    batteryPercent: ANGRY_MIAO_INFINITY_100_MODEL.batteryPercent,
    batteryState: ANGRY_MIAO_INFINITY_100_MODEL.batteryState,
    buttonMappings: { ...model.defaultButtonMappings },
  };
}

export const ANGRY_MIAO_FIXTURES: Record<AngryMiaoPreviewMode, PreviewFixture> = {
  "angry-miao-infinity-100": { label: "Angry Miao Infinity .100 (AM30)", status: ANGRY_MIAO_INFINITY_100_MODEL },
  "angry-miao-infinity-97": { label: "Angry Miao Infinity .97 (AM35)", status: readOnlyInfinity(ANGRY_MIAO_INFINITY_97_MODEL) },
  "angry-miao-infinity-100r2": { label: "Angry Miao Infinity .100R2 (AM30R2)", status: readOnlyInfinity(ANGRY_MIAO_INFINITY_100R2_MODEL) },
};
