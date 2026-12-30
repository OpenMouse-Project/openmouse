import type { LogitechHidppClient, OnboardProfile } from "@openmouse/protocol/drivers/logitech/hidpp";
import { decodeOnboardProfile, encodeButtonAssignment, stageLodLevel } from "@openmouse/protocol/drivers/logitech/onboard-profiles";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import type { AnalogTuning } from "../types";

/** In-memory, per-slot data for the dev/insiders preview. Never open HID or synthesize travel. */
export function superstrikePreview(x3: boolean) {
  const dpiOptions = Array.from({ length: 639 }, (_, i) => 100 + i * 50);
  const status: MouseStatus = {
    brand: "Logitech",
    name: x3 ? "PRO X 3 Superstrike" : "PRO X 2 Superstrike",
    ui: { family: "logitech-hidpp" },
    batteryPercent: 87, batteryVoltageMv: 3989, batteryState: "Discharging",
    dpi: 800, dpiY: 800, supportsSeparateDpiAxes: true,
    pollingRateHz: 4000, supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000],
    liftOffDistance: "High", supportedLiftOffDistances: ["Low", "Medium", "High"],
    activeProfile: 1, deviceMode: "Onboard",
    onboardProfileFormat: { id: 8, name: "FORMAT 8", base: "v6", verified: true, supported: true, writable: true },
    transportIds: x3 ? { USB: "C0A9" } : { USB: "C0A8", Wireless: "40BD" },
    connectionType: "Wireless", connectionDetail: "Lightspeed receiver",
    firmware: x3 ? [] : ["MPM 42.00.B0011", "BL2 73.00.B0011"],
  };
  const actions = ["Left click", "Right click", "Middle click", "Back", "Forward"] as const;
  const profiles = [1, 2, 3].map((sector): OnboardProfile => {
    let raw: Uint8Array = new Uint8Array(255);
    actions.forEach((action, i) => { raw = encodeButtonAssignment(raw, 8, "primary", i, action); });
    const base = decodeOnboardProfile(raw, 8, { sector, enabled: sector !== 3 }, sector === 1);
    return { ...base, name: `Profile ${sector}`, defaultDpiIndex: 0,
      dpiStages: (sector === 1 ? [800, 1200, 1600, 2400, 3200] : [1600, 3200]).map(x => ({ x, y: x, lod: sector === 1 ? 3 : 1 })),
      buttonAssignments: base.buttonAssignments.slice(0, actions.length), gShiftAssignments: [],
      reportRateWired: x3 ? 8000 : 1000, reportRateWireless: sector === 1 ? 4000 : 1000,
      bunnyHoppingMs: sector === 1 ? 0 : 150, crcValid: true,
    };
  });
  const tuning = profiles.map(({ sector }) => [0, 1].map(() => ({
    actuation: sector === 1 ? 3 : 6, rapidTrigger: 2, haptics: 3, rapidTriggerEnabled: true,
  } as AnalogTuning)));
  const load = (slot: number) => {
    const profile = profiles[slot - 1];
    profiles.forEach(p => { p.isCurrent = p === profile; });
    const stage = profile.dpiStages[profile.defaultDpiIndex ?? 0];
    status.activeProfile = slot;
    status.dpi = stage.x;
    status.dpiY = stage.y;
    status.liftOffDistance = stageLodLevel(stage.lod);
    status.pollingRateHz = profile.reportRateWireless!;
    status.analogButtonTuning = {
      maxActuation: 10, maxRapidTrigger: 5, maxHaptics: 5, buttons: structuredClone(tuning[slot - 1]),
    };
  };
  load(1);
  const methods = {
    open: async () => undefined,
    close: async () => undefined,
    readStatus: async () => structuredClone(status),
    readOnboardProfiles: async () => structuredClone(profiles),
    readOnboardMacroSupport: async () => null,
    setDpi: async (x: number, y = x) => { status.dpi = x; status.dpiY = y; },
    setPollingRate: async (hz: number) => { status.pollingRateHz = hz; },
    setLiftOffDistance: async (lod: MouseStatus["liftOffDistance"]) => { status.liftOffDistance = lod; },
    setHostBunnyHopMs: async (n: number) => { status.hostBunnyHopMs = n; },
    setOnboardMode: async (mode: "Onboard" | "Host") => {
      status.deviceMode = mode;
      if (mode === "Onboard") load(status.activeProfile ?? 1);
    },
    setCurrentProfile: async (n: number) => load(n),
    setProfileEnabled: async (n: number, enabled: boolean) => { profiles[n - 1].enabled = enabled; },
    setAnalogButtonTuning: async (index: number, values: AnalogTuning) => {
      status.analogButtonTuning!.buttons[index] = { ...values };
    },
    persistAnalogButtonTuning: async (values: (AnalogTuning & { button: number })[]) => {
      for (const { button, ...v } of values) tuning[status.activeProfile! - 1][button] = v;
    },
    writeActiveProfile: async (edits: Parameters<LogitechHidppClient["writeActiveProfile"]>[0]) => {
      const profile = profiles[(edits.sector ?? status.activeProfile!) - 1];
      for (const { button, ...v } of edits.analogButtons ?? []) tuning[profile.sector - 1][button] = v;
      if (edits.name != null) profile.name = edits.name;
      if (edits.bunnyHoppingMs != null) profile.bunnyHoppingMs = edits.bunnyHoppingMs;
      if (edits.reportRateWiredHz) profile.reportRateWired = edits.reportRateWiredHz;
      if (edits.reportRateWirelessHz) profile.reportRateWireless = edits.reportRateWirelessHz;
      if (edits.dpiStages) {
        profile.dpiStages = structuredClone(edits.dpiStages.stages);
        profile.defaultDpiIndex = edits.dpiStages.defaultIndex;
      }
      for (const { layer, button, binding } of edits.buttonAssignments ?? []) {
        profile.raw = encodeButtonAssignment(profile.raw, 8, layer, button, binding);
        const decoded = decodeOnboardProfile(profile.raw, 8, profile, profile.isCurrent);
        profile.buttonAssignments = decoded.buttonAssignments.slice(0, actions.length);
      }
      if (profile.isCurrent && status.deviceMode === "Onboard") load(profile.sector);
    },
  };
  return { methods, dpiOptions, profiles: structuredClone(profiles), status: structuredClone(status) };
}
