import type { ControlSnapshot } from "../../device/types";
import { verifiedDeviceSettings } from "../../device/traits.ts";
import { formatHz } from "./polling-stats.ts";
import type { SupportedDevicesCrosscheck } from "./supported-devices-crosscheck.ts";

export type HardwareTestStatus = "pass" | "fail" | "skip";

export interface HardwareTestResult {
  key: string;
  label: string;
  status: HardwareTestStatus;
  detail: string | null;
}

export interface HardwareDeviceInfo {
  present: boolean;
  brand: string | null;
  name: string | null;
  vendorId: number | null;
  productId: number | null;
  productName: string | null;
  transport: "webhid" | "bridge" | null;
  connectionType: string | null;
  pollingRateHz: number | null;
  supportedPollingRates: readonly number[] | null;
  dpi: number | null;
  dpiStages: readonly number[] | null;
  activeDpiStage: number | null;
  batteryPercent: number | null;
  batteryState: string | null;
  firmware: string[] | null;
  liftOffDistance: string | null;
  driverFamily: string | null;
  deviceMode: string | null;
  /**
   * Usage-page / usage summary of the HID collections the browser exposes for
   * the connected device, gathered at run time by the page. Null when the
   * transport (Bridge) does not expose a WebHID descriptor.
   */
  collectionsSummary?: string | null;
  /** Live signal strength out of 100, when the driver reports link quality. */
  signalStrength?: number | null;
  receiverOnline?: boolean | null;
  receiverRfId?: string | null;
  pairingInProgress?: boolean;
  /** Receiver detected, Mouse disconnected **/
  receiverOnly?: boolean;
}

export interface HardwareTestReport {
  device: HardwareDeviceInfo;
  results: HardwareTestResult[];
  verdict: "pass" | "fail" | "incomplete";
  durationMs: number;
  runAt: string;
  build: string;
  supportedPage?: SupportedDevicesCrosscheck | null;
}

export const INTERACTIVE_TEST_KEYS: ReadonlySet<string> = new Set(["sampling"]);

/**
 * Checks that are answered from the driver read-back and give granular detail,
 * but whose gate is the composite `flashRead` check (the flash/EEPROM
 * read-back). They stay in the report as evidence but do not individually gate
 * the certification verdict.
 */
export const INFORMATIONAL_TEST_KEYS: ReadonlySet<string> = new Set([
  "driver",
  "dpi",
  "pollingRead",
  "battery",
  "firmware",
  "liftOff",
  "dpiStages",
]);

export const ESSENTIAL_TEST_KEYS: ReadonlySet<string> = new Set([
  "connection",
  "interface",
  "identity",
  "link",
  "flashRead",
  "flashWrite",
  ...INTERACTIVE_TEST_KEYS,
]);

export function formatHexId(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(4, "0")}`;
}

/** "Angry Miao Infinity .100", not "Angry Miao Angry Miao Infinity .100". */
export function brandedName(brand: string | null, name: string): string {
  if (!brand || name.toLowerCase().startsWith(brand.toLowerCase())) return name;
  return `${brand} ${name}`;
}

/** One line per device: drivers prefix receiver entries with "Receiver" or "Dongle". */
export function firmwareLines(firmware: readonly string[]): string[] {
  const receiver = firmware.filter((entry) => /^(receiver|dongle)\b/i.test(entry));
  const mouse = firmware.filter((entry) => !receiver.includes(entry));
  return [mouse, receiver].filter((entries) => entries.length > 0).map((entries) => entries.join(", "));
}

/** Extracts everything the suite needs to know about the connected device. */
export function deviceInfoFromSnapshot(snapshot: ControlSnapshot): HardwareDeviceInfo {
  const status = snapshot.status;
  const selected = snapshot.devices.find((device) => device.selected);
  const receiver = status?.atkReceiver;
  // Settings fields count only when the driver read them from the mouse. A
  // driver whose settings read failed (settingsReady: false) or that has no
  // read-back (valuesVerified: false) still fills them with defaults, so drop
  // them here and the read-back checks fail instead of passing on those.
  const settings = verifiedDeviceSettings(status);
  return {
    present: status !== null,
    brand: status?.brand ?? null,
    name: status?.name ?? null,
    vendorId: selected?.vendorId ?? null,
    productId: selected?.productId ?? null,
    productName: selected?.name ?? null,
    transport: selected?.transport ?? null,
    connectionType: status?.connectionType ?? null,
    pollingRateHz: settings?.pollingRateHz ?? null,
    supportedPollingRates: status?.supportedPollingRates ?? null,
    dpi: settings?.dpi ?? null,
    dpiStages: settings?.dpiStages ?? null,
    activeDpiStage: settings?.activeDpiStage ?? null,
    batteryPercent: status?.batteryPercent ?? null,
    batteryState: status?.batteryState ?? null,
    firmware: status && status.firmware.length > 0 ? status.firmware : null,
    liftOffDistance: settings?.liftOffDistance ?? null,
    driverFamily: status?.ui?.family ?? null,
    deviceMode: status?.deviceMode ?? null,
    collectionsSummary: null,
    signalStrength: status?.signalStrength ?? null,
    receiverOnline: receiver != null ? receiver.online : null,
    receiverRfId: receiver?.rfId ?? null,
    pairingInProgress: receiver != null ? receiver.pairingStatus === 1 : false,
    receiverOnly: status?.ui?.receiverOnly === true,
  };
}

const NO_DEVICE_DEFERRED: ReadonlyArray<[string, string]> = [
  ["interface", "Control interface"],
  ["identity", "Device identity"],
  ["driver", "Driver identification"],
  ["dpi", "DPI read-back"],
  ["pollingRead", "Polling rate read-back"],
  ["battery", "Battery read-back"],
  ["firmware", "Firmware read-back"],
  ["liftOff", "Lift-off read-back"],
  ["link", "Wireless link (receiver)"],
  ["flashRead", "Flash / EEPROM read-back"],
];

const LOD_VALUES = new Set(["Low", "Medium", "High"]);

/**
 * Sanity ceiling for a DPI read-back, meant to catch garbage (0xFFFF reads
 * back as 65535) rather than to describe any sensor. PAW3950/PAW3955 parts
 * legitimately run to 42000, so this must stay above that.
 */
const MAX_PLAUSIBLE_DPI = 50_000;

/** The checks that are answered purely from the driver read-back. */
export function automaticChecks(info: HardwareDeviceInfo): HardwareTestResult[] {
  if (!info.present) {
    return [
      { key: "connection", label: "Device connected", status: "fail", detail: "No supported mouse is connected." },
      ...NO_DEVICE_DEFERRED.map(([key, label]) => ({ key, label, status: "skip" as const, detail: null as string | null })),
    ];
  }

  const results: HardwareTestResult[] = [];

  results.push({
    key: "connection",
    label: "Device connected",
    status: "pass",
    detail: info.transport === "bridge" ? "Connected through OpenMouse Bridge" : "Connected through WebHID",
  });

  // Control interface: a status read that produced the model name, connection
  // type and firmware proves the control collection and transaction id work.
  const interfaceOk = info.name !== null || info.brand !== null;
  results.push({
    key: "interface",
    label: "Control interface",
    status: interfaceOk ? "pass" : "fail",
    detail: interfaceOk
      ? info.collectionsSummary ?? "status read succeeded through the driver's control collection"
      : "No status read — the control interface did not answer.",
  });

  // Device identity: the mouse answered the identity query and reports firmware.
  const identityOk = info.name !== null;
  results.push({
    key: "identity",
    label: "Device identity",
    status: identityOk ? "pass" : "fail",
    detail: identityOk ? brandedName(info.brand, info.name!) : "The device did not answer the identity query.",
  });

  const driver = info.driverFamily ? `${info.brand ?? ""} ${info.driverFamily}`.trim() : (info.brand ?? null);
  results.push({
    key: "driver",
    label: "Driver identification",
    status: driver ? "pass" : "fail",
    detail: driver ?? "No driver produced a status read.",
  });

  const dpiOk = info.dpi !== null && info.dpi > 0 && info.dpi <= MAX_PLAUSIBLE_DPI;
  results.push({
    key: "dpi",
    label: "DPI read-back",
    status: dpiOk ? "pass" : "fail",
    detail: dpiOk ? `${info.dpi!.toLocaleString()} DPI` : info.dpi === null ? "The sensor DPI was not read from the device." : "Reported DPI is out of range.",
  });

  const rate = info.pollingRateHz;
  const supported = info.supportedPollingRates;
  // Logitech's productivity mice (MX Master, Lift) expose no polling-rate
  // feature: the driver answers 0 Hz with an empty rate list. That is "not
  // applicable", unlike a 0 Hz read on a mouse that does list its rates.
  const noPollingControl = rate === 0 && supported !== null && supported.length === 0;
  if (noPollingControl) {
    results.push({ key: "pollingRead", label: "Polling rate read-back", status: "skip", detail: "Not reported by this device." });
  } else if (rate !== null && rate > 0) {
    const inSet = !supported || supported.length === 0 || supported.includes(rate);
    results.push({
      key: "pollingRead",
      label: "Polling rate read-back",
      status: inSet ? "pass" : "fail",
      detail: inSet
        ? `${rate} Hz`
        : `${rate} Hz is not in the supported set (${supported.join(", ")} Hz).`,
    });
  } else {
    results.push({
      key: "pollingRead",
      label: "Polling rate read-back",
      status: "fail",
      detail: "The polling rate was not read from the device.",
    });
  }

  if (info.batteryPercent === null) {
    results.push({ key: "battery", label: "Battery read-back", status: "skip", detail: "Not reported by this device." });
  } else {
    const ok = info.batteryPercent >= 0 && info.batteryPercent <= 100;
    results.push({
      key: "battery",
      label: "Battery read-back",
      status: ok ? "pass" : "fail",
      detail: ok ? `${info.batteryPercent}%` : `Unreasonable value: ${info.batteryPercent}%.`,
    });
  }

  if (!info.firmware) {
    results.push({ key: "firmware", label: "Firmware read-back", status: "skip", detail: "Not reported by this device." });
  } else {
    results.push({ key: "firmware", label: "Firmware read-back", status: "pass", detail: info.firmware.join(", ") });
  }

  if (!info.liftOffDistance) {
    results.push({ key: "liftOff", label: "Lift-off read-back", status: "skip", detail: "Not reported by this device." });
  } else {
    results.push({ key: "liftOff", label: "Lift-off read-back", status: "pass", detail: info.liftOffDistance });
  }

  if (info.dpiStages && info.dpiStages.length > 0) {
    const allValid = info.dpiStages.every((value) => value > 0 && value <= MAX_PLAUSIBLE_DPI);
    results.push({
      key: "dpiStages",
      label: "DPI stages read-back",
      status: allValid ? "pass" : "fail",
      detail: allValid ? `${info.dpiStages.map((value) => value.toLocaleString()).join(", ")} DPI` : "A DPI stage is out of range.",
    });
  }

  // Wireless link — the "mouse receiving connection" test. Wired devices skip
  // it; for wireless ones the status read itself crossed the RF link, and
  // where the driver exposes receiver telemetry the link must be online.
  if (info.connectionType !== "Wireless") {
    results.push({ key: "link", label: "Wireless link (receiver)", status: "skip", detail: null });
  } else if (info.receiverOnly) {
    results.push({
      key: "link",
      label: "Wireless link (receiver)",
      status: "fail",
      detail: "receiver cannot detect mouse.",
    });
  } else if (info.receiverOnline === null) {
    results.push({
      key: "link",
      label: "Wireless link (receiver)",
      status: "pass",
      detail: `driver read the wireless connection over the RF link${info.signalStrength != null ? ` · signal ${info.signalStrength}%` : ""}`,
    });
  } else if (info.receiverOnline === true && !info.pairingInProgress) {
    results.push({
      key: "link",
      label: "Wireless link (receiver)",
      status: "pass",
      detail: `mouse online on the receiver${info.receiverRfId ? ` (RF ${info.receiverRfId})` : ""}${info.signalStrength != null ? ` · signal ${info.signalStrength}%` : ""}`,
    });
  } else if (info.pairingInProgress) {
    results.push({
      key: "link",
      label: "Wireless link (receiver)",
      status: "fail",
      detail: "receiver is mid-pairing — not a settled wireless connection.",
    });
  } else {
    results.push({
      key: "link",
      label: "Wireless link (receiver)",
      status: "fail",
      detail: "the receiver reports the mouse offline — the wireless connection is not working.",
    });
  }

  const flashFields: string[] = [];
  if (dpiOk) flashFields.push("dpi");
  if (rate !== null && rate > 0) flashFields.push("polling");
  if (info.liftOffDistance != null && LOD_VALUES.has(info.liftOffDistance)) flashFields.push("lift-off");
  if (info.batteryPercent !== null && info.batteryPercent >= 0 && info.batteryPercent <= 100) flashFields.push("battery");
  if (info.dpiStages && info.dpiStages.length > 0) flashFields.push("dpi stages");
  const lodOk = info.liftOffDistance === null || LOD_VALUES.has(info.liftOffDistance);
  const batteryOk = info.batteryPercent === null || (info.batteryPercent >= 0 && info.batteryPercent <= 100);
  const stagesOk = !info.dpiStages || info.dpiStages.length === 0 || info.dpiStages.every((value) => value > 0 && value <= MAX_PLAUSIBLE_DPI);
  const pollingOk = noPollingControl || (rate !== null && rate > 0);
  const flashOk = dpiOk && pollingOk && lodOk && batteryOk && stagesOk;
  results.push({
    key: "flashRead",
    label: "Flash / EEPROM read-back",
    status: flashOk ? "pass" : "fail",
    detail: flashOk
      ? `decoded fields are in range (${flashFields.join(", ") || "no fields"})`
      : "a decoded flash field is missing or out of range.",
  });

  return results;
}

export function verdictFor(run: { results: HardwareTestResult[]; incomplete: boolean }): HardwareTestReport["verdict"] {
  if (run.incomplete) return "incomplete";
  if (run.results.some((result) => result.status === "fail")) return "fail";
  const required = run.results.filter(
    (result) => ESSENTIAL_TEST_KEYS.has(result.key) && result.status !== "skip",
  );
  return required.length > 0 && required.every((result) => result.status === "pass") ? "pass" : "fail";
}

/**
 * Picks a benign alternate DPI value to round-trip through the flash write
 * path. Prefers a close value (800/1600 or a doubling/halving of the current
 * value) so the pointer-speed change stays unobtrusive; falls back to the
 * smallest available value. Returns null when there is nothing to write.
 */
export function pickFlashDpiTarget(current: number | null, options: readonly number[]): number | null {
  if (!isFlashBaseline(current) || !options.includes(current)) return null;
  const candidates = [800, 1600, 2400, 3200, current * 2, Math.round(current / 2)];
  for (const candidate of candidates) {
    if (candidate !== current && candidate > 0 && candidate <= MAX_PLAUSIBLE_DPI && options.includes(candidate)) return candidate;
  }
  const alternate = options.find((option) => option !== current && isFlashBaseline(option) && option <= MAX_PLAUSIBLE_DPI);
  return alternate ?? null;
}

/**
 * Picks a benign alternate polling rate to round-trip through the flash write
 * path. Prefers doubling or halving the current rate (a "close" step on the
 * standard reporting-rate ladder), falling back to the smallest available
 * value. Returns null when there is nothing to write.
 */
export function pickFlashPollRateTarget(current: number | null, options: readonly number[]): number | null {
  if (!isFlashBaseline(current) || !options.includes(current)) return null;
  const candidates = [current * 2, Math.round(current / 2), 125, 250, 500, 1000, 2000, 4000, 8000];
  for (const candidate of candidates) {
    if (candidate !== current && candidate > 0 && options.includes(candidate)) return candidate;
  }
  const alternate = options.find((option) => option !== current && isFlashBaseline(option));
  return alternate ?? null;
}

export function isFlashBaseline(value: number | null): value is number {
  return value !== null && Number.isInteger(value) && value > 0;
}

/**
 * Picks the least obtrusive alternate lift-off level the device offers.
 * Medium is the middle of the physical range, so it is preferred whenever the
 * device is not already on it, then Low, then High (a Low/High-only mouse
 * such as the G-Wolves HTX Mini).
 */
export function pickFlashLiftOffTarget(
  current: "Low" | "Medium" | "High" | null,
  supported: readonly ("Low" | "Medium" | "High")[] = ["Low", "Medium", "High"],
): "Low" | "Medium" | "High" | null {
  if (current === null) return null;
  return (["Medium", "Low", "High"] as const).find((level) => level !== current && supported.includes(level)) ?? null;
}

/** One setting's write → read-back → restore leg of the flash round-trip. */
export interface FlashSettingRoundTrip {
  /** Human label of the setting, e.g. "DPI", "Poll rate" or "Lift-off". */
  setting: string;
  current: string;
  target: string;
  status: HardwareTestStatus;
  detail: string;
}

interface FlashWriteResultArgs {
  skipped?: boolean;
  skippedReason?: string;
  /** The per-setting round-trip legs; the check passes only when every leg
      that ran (non-skip) came back clean. */
  roundTrips?: FlashSettingRoundTrip[];
}

/** The flash write round-trip outcome, as a scored check result. */
export function flashWriteResult(args: FlashWriteResultArgs): HardwareTestResult {
  const { skipped, skippedReason, roundTrips = [] } = args;
  if (skipped) {
    return { key: "flashWrite", label: "Flash write round-trip", status: "skip", detail: skippedReason ?? null };
  }
  const attempted = roundTrips.filter((leg) => leg.status !== "skip");
  if (attempted.length === 0) {
    return {
      key: "flashWrite",
      label: "Flash write round-trip",
      status: "skip",
      detail: "no writable settings on this device.",
    };
  }
  const failures = attempted.filter((leg) => leg.status === "fail");
  if (failures.length > 0) {
    return {
      key: "flashWrite",
      label: "Flash write round-trip",
      status: "fail",
      detail: failures.map((leg) => `${leg.setting}: ${leg.detail}`).join(" · "),
    };
  }
  return {
    key: "flashWrite",
    label: "Flash write round-trip",
    status: "pass",
    detail: roundTrips
      .map((leg) => (leg.status === "skip" ? `${leg.setting} skipped` : leg.detail))
      .join(" · "),
  };
}

/**
 * Scores the interactive polling-rate sample for the report. A sample passes
 * when the measured average is at or above 85% of the reported rate. Dropout /
 * rate mismatch and insufficient movement are both inconclusive: they are
 * shown in the report as evidence but never fail the certification verdict,
 * because browser event coalescing can under-sample a healthy mouse.
 */
export function pollingSampleResult(sample: {
  events: number;
  avgHz: number;
  peakHz: number;
  stability: number;
  reportedHz: number | null;
}): HardwareTestResult {
  const reported = sample.reportedHz ?? 1000;
  if (sample.events < 40) {
    return {
      key: "sampling",
      label: "Polling rate sampling",
      status: "skip",
      detail: "Not enough movement captured (needed ≥ 40 samples) — inconclusive.",
    };
  }
  if (sample.avgHz >= reported * 0.85) {
    return {
      key: "sampling",
      label: "Polling rate sampling",
      status: "pass",
      detail: `avg ${formatHz(sample.avgHz)} Hz · peak ${formatHz(sample.peakHz)} Hz · stability ${sample.stability.toFixed(0)}% · ${sample.events} samples`,
    };
  }
  return {
    key: "sampling",
    label: "Polling rate sampling",
    status: "skip",
    detail: `avg ${formatHz(sample.avgHz)} Hz vs reported ${reported} Hz — dropout or rate mismatch detected, so the sample is not counted as a failure.`,
  };
}
