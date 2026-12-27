import { selectableValues } from "../../../device/options.ts";
import { leobogMacroLimits } from "../../../device/leobog-macro-timing.ts";
import { isPulsarProProtocol } from "../../../device/traits.ts";
import { isSlxStatus, slxProfiles, slxTmr } from "../../../device/finalmouse-slx.ts";
import { isNoirKsnakeStatus } from "../../../device/noir.ts";
import type { ControlSnapshot } from "../../../device/types";
import { atkSupportsMacroBindings } from "./atk-capabilities.ts";

export interface CardAvailability {
  keychronReceiver: boolean;
  wlmouseReceiver: boolean;
  wlmouseSensor: boolean;
  wlmouseDynamicDpi: boolean;
  wlmouseMacros: boolean;
  wlmouseReset: boolean;
  aqirysReset: boolean;
  dpi: boolean;
  polling: boolean;
  sensor: boolean;
  lightforce: boolean;
  superstrike: boolean;
  logitechButtons: boolean;
  magnetic: boolean;
  lighting: boolean;
  lightingAdvanced: boolean;
  signal: boolean;
  debounce: boolean;
  sleep: boolean;
  ksnakeScroll: boolean;
  lowPower: boolean;
  processing: boolean;
  ninjutsoSensor: boolean;
  ninjutsoClick: boolean;
  teevolutionDpiLighting: boolean;
  finalmouse: boolean;
  tmrDs: boolean;
  perfectPolling: boolean;
  finalmouseProfiles: boolean;
  incott: boolean;
  incottMacros: boolean;
  lunafuryButtons: boolean;
  lunafuryWheelGuard: boolean;
  lunafuryReceiverLight: boolean;
  lunafuryBottomButton: boolean;
  dongleLed: boolean;
  eggFilter: boolean;
  eggSpdt: boolean;
  eggPolling: boolean;
  eggCpi: boolean;
  eggButtons: boolean;
  eggV2Sensor: boolean;
  eggHanded: boolean;
  razerButtons: boolean;
  razerLayoutButtons: boolean;
  razerHyperScroll: boolean;
  atkButtons: boolean;
  atkMacros: boolean;
  atkProfile: boolean;
  atkReceiver: boolean;
  atkF1Sensor: boolean;
  atkF1Dongle: boolean;
  mxMasterButtons: boolean;
  mxPersistentButtons: boolean;
  logitechForceButtons: boolean;
  logitechPointerSpeed: boolean;
  pulsarPro: boolean;
  onboardProfiles: boolean;
  buttonMapping: boolean;
  asusButtons: boolean;
  ksnakeMacros: boolean;
  redragonMacros: boolean;
  xiaomiMacros: boolean;
  leobogMacros: boolean;
  x11Macros: boolean;
  wallhackScanning: boolean;
  wallhackCurves: boolean;
  wallhackMacros: boolean;
  powerMode: boolean;
  profiles: boolean;
  keychronNapeLayers: boolean;
  logitechDetails: boolean;
  advancedHost: boolean;
}

const NOTHING: CardAvailability = {
  keychronReceiver: false,
  wlmouseReceiver: false,
  wlmouseSensor: false,
  wlmouseDynamicDpi: false,
  wlmouseMacros: false,
  wlmouseReset: false,
  aqirysReset: false,
  dpi: false,
  polling: false,
  sensor: false,
  lightforce: false,
  superstrike: false,
  logitechButtons: false,
  magnetic: false,
  lighting: false,
  lightingAdvanced: false,
  signal: false,
  debounce: false,
  sleep: false,
  ksnakeScroll: false,
  lowPower: false,
  processing: false,
  ninjutsoSensor: false,
  ninjutsoClick: false,
  teevolutionDpiLighting: false,
  finalmouse: false,
  tmrDs: false,
  perfectPolling: false,
  finalmouseProfiles: false,
  incott: false,
  incottMacros: false,
  lunafuryButtons: false,
  lunafuryWheelGuard: false,
  lunafuryReceiverLight: false,
  lunafuryBottomButton: false,
  dongleLed: false,
  eggFilter: false,
  eggSpdt: false,
  eggPolling: false,
  eggCpi: false,
  eggButtons: false,
  eggV2Sensor: false,
  eggHanded: false,
  razerButtons: false,
  razerLayoutButtons: false,
  razerHyperScroll: false,
  atkButtons: false,
  atkMacros: false,
  atkProfile: false,
  atkReceiver: false,
  atkF1Sensor: false,
  atkF1Dongle: false,
  mxMasterButtons: false,
  mxPersistentButtons: false,
  logitechForceButtons: false,
  logitechPointerSpeed: false,
  pulsarPro: false,
  onboardProfiles: false,
  buttonMapping: false,
  asusButtons: false,
  ksnakeMacros: false,
  redragonMacros: false,
  xiaomiMacros: false,
  leobogMacros: false,
  x11Macros: false,
  wallhackScanning: false,
  wallhackCurves: false,
  wallhackMacros: false,
  powerMode: false,
  profiles: false,
  keychronNapeLayers: false,
  logitechDetails: false,
  advancedHost: false,
};

function computeCardAvailability(snapshot: ControlSnapshot): CardAvailability {
  const status = snapshot.status;
  if (!status) return NOTHING;
  const ui = status.ui;
  const { traits, capabilities } = snapshot;
  const ready = !snapshot.settingsPending;
  // Receiver detected, mouse disconnected.
  const mouseDisconnected = ui?.receiverOnly === true;
  const host = traits.advancedSection;
  const isNoirKsnake = isNoirKsnakeStatus(status);

  const sensor = Boolean(status.gamingSurfaceMode
    || !Array.isArray(status.supportedLiftOffDistances)
    || status.supportedLiftOffDistances.length > 0);

  const processing = ui?.hideProcessingCard !== true && (
    (status.motionSync != null && ui?.hideMotionSync !== true)
    || (status.angleSnapping != null && ui?.hideAngleSnapping !== true)
    || (status.rippleControl != null && ui?.hideRippleControl !== true)
    || (status.performanceMode != null && !traits.eggFamily && !traits.finalmouse)
    || status.trackingTrajectory != null
    || status.hyperMode != null
    || status.turboMode != null
    || status.buttonCombination != null
    || status.angleTuning != null
    || status.longRangeMode != null
    || status.sensorMode != null || status.performanceDuration != null
  );

  const eggs = host && traits.eggControls;
  // Only the full Razer driver reports these, and selectableValues treats an
  // empty option list as "anything goes", so the capability is the real gate.
  const razerSleep = capabilities?.razerSleepOptions != null
    && selectableValues(capabilities.razerSleepOptions, status.sleepTimeout) !== null;
  const razerLowPower = capabilities?.razerLowPowerOptions != null
    && selectableValues(capabilities.razerLowPowerOptions, status.lowBatteryWarning) !== null;

  return {
    keychronReceiver: Boolean(status.keychronReceiver || (ui?.receiverControls && status.brand === "Keychron")
      || snapshot.devices?.some(device => device.selected
        && device.vendorId === 0x3434 && device.productId === 0xd05a)),
    wlmouseReceiver: Boolean(status.wlmouse?.dongleScreen),
    wlmouseSensor: Boolean(status.wlmouse && (status.wlmouse.lodMode != null || status.wlmouse.bhopWheel != null || status.wlmouse.sensorPosition != null)),
    wlmouseDynamicDpi: Boolean(status.wlmouse?.dynamicDpi),
    wlmouseMacros: Boolean(status.wlmouse && status.wlmouse.macroSlots > 0),
    wlmouseReset: Boolean(status.wlmouse),
    // A protocol release reports the lift-off options and factoryReset() together,
    // so an older pinned driver never shows a button it cannot serve.
    aqirysReset: status.brand === "AQIRYS" && Boolean(status.supportedLiftOffDistances?.length),
    dpi: ready,
    // The Attack Shark X11's settings channel is native-only (settingsReady
    // stays false), but its polling rate is still controllable through
    // OpenMouse Bridge — see isNativeAttackSharkX11 in device/controller.ts.
    //
    // The Finalmouse Starlight X reports a polling rate but has no adjustable
    // one: PerfectPolling runs a fixed pipeline (see PerfectPollingCard), so
    // there is nothing to pick. Ultralight X keeps the selector.
    polling: !isSlxStatus(status) && (ready || (
      status.brand === "Attack Shark"
      && status.name === "Attack Shark X11"
      && status.ui?.settingsReady === false
    )),
    sensor: sensor && ready,
    lightforce: Boolean(status.lightforceSwitchMode),
    logitechButtons: traits.logitech && status.onboardProfileFormat?.writable === true,
    superstrike: traits.logitech && status.analogButtonTuning?.buttons.length === 2,
    magnetic: status.magneticButtons?.buttons.length === 2,
    lighting: Boolean(status.lighting || status.lightingZones?.length),
    lightingAdvanced: host && ui?.hideAdvancedLighting !== true && !isNoirKsnake && Boolean(status.lighting || status.lightingZones?.length),
    onboardProfiles: !mouseDisconnected && (status.profileCount ?? 0) > 1 && status.activeProfile != null,
    buttonMapping: !mouseDisconnected && Boolean(status.buttonMappings) && Boolean(status.buttonOptions?.length)
      && !(snapshot.gameProfileDraft && ui?.family === "steelseries-rival650"),
    // Gear Link's remap page. The mouse cannot read the mapping back, so the
    // card keeps its own record instead of exposing `buttonMappings`.
    asusButtons: !mouseDisconnected && Boolean(status.asusButtons),
    // K-snake/M2-NEX exposes the macro write/commit path. The editor starts
    // with local slots because this firmware does not expose a reliable macro
    // read through the browser.
    ksnakeMacros: ui?.family === "ksnake" || isNoirKsnake,
    // The Impact Elite and Areson JM03 mice (e.g. Lamzu Atlantis OG) keep one
    // macro region per button, written through the OEM command channel.
    redragonMacros: (ui?.family === "redragon"
      && (ui?.defaultDisplayName ?? status.name) === "Redragon Impact Elite")
      || (!mouseDisconnected && ui?.aresonMacros === true),
    // The Xiaomi Mi Gaming Mouse exposes per-button custom combos and macros
    // through the vendor control interface.
    xiaomiMacros: ui?.family === "xiaomi",
    // WALLHACK M-001 extras. Curves and macros need mouse firmware 57+; the
    // cards surface the device error when an older board refuses the read.
    wallhackScanning: ui?.family === "wallhack-mouse" && status.sensorScanningMode != null,
    wallhackCurves: status.dynamicSensitivityEnabled != null,
    wallhackMacros: ui?.family === "wallhack-mouse",
    // The GM3 and Sora macro tables are write-only, so the editor is always
    // offered; it starts blank and holds whatever this session uploaded.
    leobogMacros: leobogMacroLimits(ui?.family) !== null,
    x11Macros: ui?.x11MacroBindings === true,
    powerMode: host && Boolean(status.powerModes?.length),
    profiles: traits.logitech
      && status.deviceMode !== undefined && status.deviceMode !== "Unknown",
    keychronNapeLayers: status.napeLayerCount != null && status.napeLayerCount >= 1,
    logitechDetails: traits.logitech,
    advancedHost: host,

    signal: host && traits.signal,
    debounce: host && !mouseDisconnected && traits.debounce
      && status.lunafury?.leftDebounceMs == null && status.lunafury?.rightDebounceMs == null
      && status.debounceMs !== null && status.debounceMs !== undefined,
    sleep: host && !mouseDisconnected && (traits.sleep || capabilities?.sleepOptions != null || razerSleep)
      && ui?.hideSleepCard !== true,
    ksnakeScroll: (ui?.family === "ksnake" || isNoirKsnake || ui?.family === "keychron-8k") && status.scrollDirection != null,
    lowPower: host && razerLowPower,
    processing: host && !mouseDisconnected && processing,
    ninjutsoSensor: host && traits.ninjutso
      && Boolean(status.ninjutsoSystemMode || status.ninjutsoOpticalEngine),
    ninjutsoClick: host && traits.ninjutso
      && Boolean(status.ninjutsoHyperClick != null || status.ninjutsoSlamClick),
    teevolutionDpiLighting: host && (ui?.dpiLighting != null
      || (traits.teevolution && capabilities?.teevolutionProfile != null)),
    finalmouse: host && traits.finalmouse,
    tmrDs: host && traits.finalmouse && isSlxStatus(status) && slxTmr(status) !== null,
    perfectPolling: host && traits.finalmouse && isSlxStatus(status),
    finalmouseProfiles: host && traits.finalmouse && slxProfiles(status) !== null,
    // Gated on the fields themselves rather than a brand trait: the receiver
    // LED is absent over the cable, so the card follows what the device
    // actually reported.
    incott: host
      && (status.incottFireKeyTimes != null || status.incottReceiverLedMode != null),
    // Macros are authored here and uploaded; the mouse cannot report one back.
    // A driver that offers the per-button "Macro" action is the one that can
    // bind a button to its own buffer, so that option is the gate.
    incottMacros: ui?.family === "incott" && Boolean(status.buttonMappings)
      && Boolean(status.buttonOptions?.includes("Macro")),
    lunafuryButtons: host && status.brand === "LunaFury" && (
      status.lunafury?.lightningMode != null || status.lunafury?.leftDebounceMs != null
      || status.lunafury?.rightDebounceMs != null || status.lunafury?.middleDebounceMs != null
      || (status.lunafury?.buttonPollingRateHz != null && Boolean(status.lunafury.supportedButtonPollingRates?.length))
    ),
    lunafuryWheelGuard: host && status.brand === "LunaFury" && status.lunafury?.wheelGuard != null,
    lunafuryReceiverLight: host && status.brand === "LunaFury" && status.lunafury?.receiverLightMode != null,
    lunafuryBottomButton: host && status.brand === "LunaFury" && status.lunafury?.bottomButtonMode != null,
    dongleLed: typeof status.dongleLedEnabled === "boolean" || Array.isArray(status.receiverLedModes),
    eggFilter: eggs,
    eggSpdt: eggs,
    // The 4K v2 reports no divider: its polling byte is a vendor enum.
    eggPolling: eggs && snapshot.preferences.showExperimental && status.eggPollingDivider != null,
    eggCpi: eggs,
    eggButtons: eggs
      && status.eggMulticlickFilters !== undefined && status.eggButtonMappings !== undefined,
    // The v2 mice (OP1/XM2 8K v2, OP1w/XM2w 4K v2) expose three more sensor
    // controls; the driver flags them rather than the panel guessing from PID.
    eggV2Sensor: eggs && status.eggSupportsV2SensorControls === true,
    eggHanded: eggs && typeof status.eggLeftHanded === "boolean",
    // The driver reports an empty list for a mouse without 0x1B04, which the
    // controller stores as null — so this is "the device has controls", not
    // "the device is an MX Master".
    // Not gated on `host`: Logitech opts out of the shared advanced section,
    // and this card lives in the buttons tab regardless.
    // Razer has no BY_FAMILY entry in traits.ts — it reaches the advanced
    // section through the ui.showAdvancedSection escape hatch — so this reads
    // the driver's own field directly. The base RazerHidClient populates it
    // only for a product whose profile sets buttonMapping; the Viper Mini and
    // Naga V2 HyperSpeed clients populate it from their own control sets.
    razerButtons: status.razerButtonMappings != null,
    razerLayoutButtons: !mouseDisconnected && status.razerButtonMappings == null
      && (snapshot.razerLayoutButtons?.length ?? 0) > 0,
    razerHyperScroll: !mouseDisconnected && (
      typeof status.razerScrollMode === "string"
      || typeof status.razerScrollAcceleration === "boolean"
      || typeof status.razerScrollSmartReel === "boolean"
    ),
    atkButtons: (status.atkButtonMappings?.length ?? 0) > 0,
    atkMacros: atkSupportsMacroBindings(status),
    atkProfile: status.atkProfileCount !== undefined && status.activeProfile !== null,
    atkReceiver: status.atkReceiver !== undefined,
    atkF1Sensor: status.atkSensorMode != null,
    // A null dongle light is write-only and starts at Battery (vendor default).
    // The driver leaves it undefined when there is no such light to set: over a
    // cable, or on a receiver without the four-mode LED.
    atkF1Dongle: status.atkSensorMode != null && status.atkDongleLight !== undefined,
    mxMasterButtons: traits.logitech && (snapshot.buttons?.length ?? 0) > 0,
    mxPersistentButtons: traits.logitech && (snapshot.logitechPersistentButtons?.length ?? 0) > 0,
    logitechForceButtons: traits.logitech
      && (status.logitechForceButtons?.some((entry) => entry.changeable !== false) ?? false),
    logitechPointerSpeed: traits.logitech
      && (typeof status.logitechPointerSpeed === "number" || typeof status.angleSnapping === "boolean"),
    pulsarPro: host && isPulsarProProtocol(status),
  };
}

const lastAvailability = new WeakMap<ControlSnapshot, CardAvailability>();

/**
 * Availability of every card for this snapshot. Several components in one
 * render pass (OverviewPage, OverviewContent, Workspace) ask for the same
 * snapshot, so the result is memoized by identity — the snapshot object is
 * replaced wholesale on every emit, so a stale entry can never be reused.
 */
export function cardAvailability(snapshot: ControlSnapshot): CardAvailability {
  const cached = lastAvailability.get(snapshot);
  if (cached) return cached;
  const value = computeCardAvailability(snapshot);
  lastAvailability.set(snapshot, value);
  return value;
}
