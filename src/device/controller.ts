import { emptyKeyboardWorkspace } from "./keyboard-workspace.ts";
import { detachedM484Drafts, existingM484DraftSession } from "./m484-draft-session.ts";
import {
  copyAsusProfile,
  factoryResetAsusProfiles as resetAllAsusProfiles,
  resetActiveAsusProfile,
} from "./asus-profile-ops.ts";
import { runAsusCommand, asusButtonClient, asusProfileOpsClient, type AsusDeps } from "./asus-actions.ts";
import { asusWorkspaceView } from "./asus-workspace.ts";
import { asusButtonPreviewClient } from "./asus-preview.ts";
import { track, deviceProps, scrubError } from "../platform/analytics";
import type { KeyboardCommand } from "./keyboard-workspace.ts";
import type { KeyboardKeyReport } from "./keyboard-client.ts";
import { cachedBatterySamples, estimateBatteryTime, estimateFromRatedLife, HISTORY_ESTIMATE_MAX_AGE_MS, ratedBattery, recordBatterySample, type BatteryMode } from "../features/devices/battery-history";
import { bridgeEmptyResultMessage, isBridgeHidActive } from "../features/bridge/bridge-hid";
import { applyBridgeNativeSettings, bridgeDefaultProfile, updateBridgeDefaultSnapshot } from "../features/bridge/bridge";
import { pollingRateText } from "../shared/polling-rate";
import { keyChordFromLabel } from "../shared/hid-keys";
import {
  clientSupportScore,
  createKeyboardClient,
  createMouseClient,
  createSupportedClient,
  describeHidDevice,
  deviceBrand,
  isKeyboardClient,
  isSharedReceiver,
  type KeyboardClient,
  listingClient,
  listLogicalDevices,
  logicalDeviceGroups,
  pickLogicalDevice,
  siblingKeyboardClient,
  siblingMouseClient,
  prepareAutoConnectClient,
  type PulsarClient,
  type SupportedClient,
} from "./device-clients";
import {
  closeSharedLightspeedReceivers,
  expandSharedLightspeed,
  forgetSharedLightspeedInterface,
  isSharedLightspeedReceiver,
  onSharedLightspeedChange,
  retrySharedLightspeedDevice,
  SharedLightspeedDevice,
} from "./shared-lightspeed.ts";
import { closestDpiOption, dpiOptionsForStage, storedDpiStages } from "./dpi-presets";
import {
  RIVAL650_FACTORY_MAPPING,
  editRival650ButtonDraft,
  mergeRival650ButtonEdits,
  previewRival650Buttons,
  rival650ButtonLocked,
  rival650ButtonStatus,
  type Rival650ButtonDraft,
} from "./rival650-buttons.ts";
import { forgetMouseReceiver, persistableDeviceKey, receiverKey, rememberMouseReceiver } from "./mouse-receivers";
import { rememberDeviceName, rememberedDeviceName, sidebarKeyboardBrand } from "./device-names";
import { noteIdentifiedMouse } from "./old-device-names";
import { keepM484FaultedStatus } from "../features/devices/cards/m484-access";
import { lunafurySettingLabel, lunafurySettingPriority } from "./lunafury-labels.ts";
import {
  decodeLogitechPersistentAction,
  decodeRazerLayoutAction,
  encodeLogitechPersistentAction,
  encodeRazerLayoutAction,
} from "../features/buttons/logitech-razer-presets";
import { lunaFuryLightningPriority, stageLunaFuryProfile } from "./lunafury-profile.ts";
import { captureKeyboard, formatHex, hidTraffic, isMark, markHidActivity, releaseKeyboard, startHidCapture, type HidTrafficEntry } from "./hid-diagnostics";
import { keyboardErrorText, loadKeyboardFrameRules, shownTraffic } from "./keyboard-diagnostics";
import {
  clearPendingChanges,
  dropPendingChange,
  hasPendingChanges,
  isPendingChange,
  onPendingChanges,
  pendingChangeBatches,
  pendingChanges,
  restorePendingChanges,
  setStatusOverlay,
  stagePendingChange,
  stashPendingChanges,
  withPendingChanges,
  type PendingChange,
} from "./pending-changes";
import { checkWrite, destination, liveTarget, targetChanged, readback, readUnavailable, workspaceDevice, type WorkspaceFeedback, type WriteResult } from "./workspace-feedback.ts";
import {
  draftProfileSnapshot,
  editableProfileFields,
  matchingProfileFields,
  mergeSnapshots,
  pickSnapshot,
  type GameProfileSnapshot,
} from "./game-profile-snapshot";
import { deviceImage } from "../shared/device-images";
import { batteryNeedsCharging } from "../shared/battery-icon";
import {
  isVxeR1SePlusReceiver,
  receiverPairingSucceeded,
  VXE_R1_SE_PLUS_RECEIVER,
} from "./atk";
import {
  applySharedModelOverride,
  loadSelectedDeviceModel,
  saveSelectedDeviceModel,
  sharedModelFamilyOf,
} from "./shared-models";
import {
  DEFAULT_INTERFACE_PREFERENCES,
  loadInterfacePreferences,
  saveInterfacePreferences as persistInterfacePreferences,
  type InterfaceLocale,
  type InterfacePreferences,
  type InterfaceTheme,
} from "../features/settings/interface-preferences";
import { displayText, displayTemplate, batteryStateText, connectionLink, connectionText, ensureDisplayLocale, layerLabel, t, tp, type I18nKey } from "../i18n/index";
import type {
  EggButtonIndex,
  EggButtonMapping,
  EggCpiDownshift,
  EggSmoothingTuning,
  EggSpdtMode,
  EggOp1HidClient,
} from "@openmouse/protocol/drivers/endgame/egg-op1-hid";
import type { EggWeHidClient } from "@openmouse/protocol/drivers/endgame/egg-we-control";
import type { AtkBitmouseHidClient } from "@openmouse/protocol/drivers/atk/bitmouse-hid";
import type { AtkHidClient } from "@openmouse/protocol/drivers/atk/hid";
import { ATK_R1_BUTTONS, atkButtonAction, type AtkR1MacroStepInput } from "@openmouse/protocol/atk";
import type { LamzuAtlantisHidClient } from "@openmouse/protocol/drivers/lamzu-atlantis/hid";
import type { LamzuHidClient } from "@openmouse/protocol/drivers/lamzu/hid";
import type { LogitechHidppClient, OnboardProfile } from "@openmouse/protocol/drivers/logitech/hidpp";
import type {
  DpiStageCapabilities,
  DpiStagePlan,
  LogitechButtonAction,
  LogitechButtonBinding,
  LogitechMacroStep,
  LogitechMacroShape,
} from "@openmouse/protocol/drivers/logitech/onboard-profiles";
import { freeTriggers, storeButtons, triggerKeyFor, triggerOwners, type HostMacro, type Macro } from "../features/buttons/logitech-macros";
import { engravedButtonNumberForProfileSlot } from "../features/buttons/logitech-button-map";
import type { MagneticButtonClient } from "@openmouse/protocol/drivers/magnetic";
import { setCaptureContext } from "../features/capture/capture-context";
import {
  decodeProfileKey, encodeProfileKey, profileKeyMatchesDevice, savedSettingsOf, type ProfileKeyPayload,
} from "./profile-key";
import { hasCapturedFactoryProfiles } from "./logitech-factory";
import { runWLMouseDirect, wlmouseStandardLodMm } from "./wlmouse.ts";
import { ensureDriverModules, driverModules, type DriverModules } from "./driver-classes";
import type {
  AsusButtonAction,
  AsusButtonName,
  MagneticButtonStatus,
  MouseLighting,
  MouseStatus,
} from "@openmouse/protocol/drivers/mouse-types";
import type { KsnakeMacroProfile } from "@openmouse/protocol/ksnake";
import type { RedragonM913Macro } from "@openmouse/protocol/redragon";
import type { WallhackCurvePoint, WallhackMacroStep } from "@openmouse/protocol/wallhack";
import type { XiaomiBinding, XiaomiMacroEvent } from "@openmouse/protocol/xiaomi";
import { XIAOMI_BUTTON_NAMES, XIAOMI_KEY_COMBOS, XIAOMI_MACRO_EVENT_SIZE } from "@openmouse/protocol/xiaomi";
import type { LeobogGm3MacroStep } from "@openmouse/protocol/leobog";
import { macroPlaybackOf, type MacroPlayback } from "./leobog-macro-timing.ts";
import {
  cloneM2NexProfile,
  loadM2NexProfiles,
  parseM2NexProfileImport,
  saveM2NexProfiles,
  NOIR_E1_PROFILE_COUNT,
  NOIR_E1_PROFILE_STORAGE_KEY,
  NOIR_S1_PROFILE_COUNT,
  NOIR_S1_PROFILE_STORAGE_KEY,
  type M2NexProfile,
} from "./m2nex-profiles";
import { isNoirE1Status, isNoirKsnakeStatus as isNoirKsnakeIdentity, isNoirS1Status as isNoirS1Identity } from "./noir.ts";
import type {
  LogitechHapticPreset,
  LogitechPersistentRemapEntry,
  LogitechReprogrammableControl,
} from "@openmouse/protocol/logitech";
import type { OrbitalHidClient } from "@openmouse/protocol/drivers/orbital/hid";
import type { HitscanXviHidClient } from "@openmouse/protocol/drivers/hitscan/xvi-hid";
import type { RazerHidClient } from "@openmouse/protocol/drivers/razer/hid";
import type {
  RazerButtonControl,
  RazerButtonMapping,
  RazerKeyAction,
  RazerScrollMode,
  RazerToggleControl,
} from "@openmouse/protocol/razer";
import type { RazerViperMiniHidClient } from "@openmouse/protocol/drivers/razer/viper-mini-hid";
import type { RazerCobraHidClient } from "@openmouse/protocol/drivers/razer/cobra-hid";
import type { RazerViperHidClient } from "@openmouse/protocol/drivers/razer/viper-hid";
import type { RazerViperV4ProHidClient } from "@openmouse/protocol/drivers/razer/viper-v4-pro-hid";
import type { FinalmouseHidClient } from "@openmouse/protocol/drivers/finalmouse/hid";
import type { NinjutsoHidClient } from "@openmouse/protocol/drivers/ninjutso/hid";
import type { TeevolutionHidClient } from "@openmouse/protocol/drivers/teevolution/hid";
import type { VgnF2HidClient } from "@openmouse/protocol/drivers/vgn/hid";
import type { KeychronNapeHidClient } from "@openmouse/protocol/drivers/keychron/nape-hid";
import type { Keychron8kHidClient } from "@openmouse/protocol/drivers/keychron/mouse-8k-hid";
import type { Keychron1kHidClient } from "@openmouse/protocol/drivers/keychron/mouse-1k-hid";
import type { Keychron4kHidClient } from "@openmouse/protocol/drivers/keychron/mouse-4k-hid";
import type { GloriousLighting } from "@openmouse/protocol/glorious";
import type { WallhackMouseHidClient } from "@openmouse/protocol/drivers/wallhack/mouse-hid";
import type {
  KeychronNapeButtonAction,
  KeychronNapeLayerKeymap,
} from "@openmouse/protocol/keychron";
import type { WLMouseHidClient } from "@openmouse/protocol/drivers/wlmouse/hid";
import type { WLMouseDongleImage, WLMouseMacro, WLMouseMacroEvent } from "@openmouse/protocol/wlmouse";
import type { WLMouseBeastX4kHidClient } from "@openmouse/protocol/drivers/wlmouse/beast-x-4k-hid";
import type { DareuHidClient } from "@openmouse/protocol/drivers/dareu/hid";
import type { IncottHidClient } from "@openmouse/protocol/drivers/incott/hid";
import type { XiaomiHidClient } from "@openmouse/protocol/drivers/xiaomi/hid";
import type { IncottMacro } from "@openmouse/protocol/incott";
import { BASILISK_V3_PRO_BLUETOOTH, HID_FILTERS } from "./hid-filters";
import { VENDOR_ID } from "@openmouse/protocol/drivers/vendors";
import { RAZER_PRODUCTS } from "@openmouse/protocol/razer-devices";
import { parsePreviewMode, previewsEnabled, type FixturePreviewMode, type KeyboardPreviewMode, type PreviewMode } from "./preview/preview-modes";
import { sleepLabel } from "./options";
import { traitsFor, verifiedDeviceSettings } from "./traits";
import {
  SLX_CLICK_ANALOG, SLX_CLICK_INTENT_OFF, SLX_CLICK_INTENT_ON, SLX_CLICK_MECHANICAL, SLX_TMR, SLX_ULTRACLICK_FLAG,
  slxButtonWritesBlocked, slxHasUltraclick, slxResetKnown, slxTravelKnown, slxUltraclickBlock,
  type SlxClickChoice, type SlxClickScope, type SlxStatus,
} from "./finalmouse-slx.ts";
import type {
  AnalogTuning,
  AnalogTuningState,
  MagneticCalibrationView,
  ControlSnapshot,
  KeyboardIdentityView,
  KeyboardKeyRef,
  KeyboardPollingView,
  KeyboardTriggerKey,
  KeyboardTriggerPatch,
  KeyboardView,
  ProfileView,
  RazerLayoutButtonEntry,
  DeviceCapabilities,
  DiagnosticsView,
  NapeAssignmentControl,
  LiftOffLevel,
  PulsarToggleSetting,
  SidebarDevice,
  StagedNapeAssignment,
  TeevolutionProfile,
  Toast,
  ToastKind,
  WorkspaceTab,
} from "./types";

export const BUILD_LABEL = `${__BUILD_CHANNEL__.toUpperCase()} · v${__BUILD_ID__ || __APP_VERSION__}`;
const DEFAULT_TITLE = typeof document === "undefined" ? "OpenMouse Control" : document.title;
const ACTIVE_DEVICE_STORAGE_KEY = "openmouse.active-device";
const WLMOUSE_SLEEP_NEVER = 0xffff;
export const RATE_STEPS_HZ = [125, 250, 500, 1000, 2000, 4000, 8000];
// Real Attack Shark X11 hardware exposes no HID feature reports the browser
// can reach (see attackSharkNativeOnlyMessage in @openmouse/protocol); the
// driver reports it with `ui.settingsReady: false`. Polling rate can still be
// set through OpenMouse Bridge, which claims the native interface directly,
// so this app-side allowlist of rates and a small local cache of the last
// value we told Bridge to apply (the firmware exposes no read-back command)
// stand in for what the driver would normally advertise.
export const X11_POLLING_RATES_HZ = [125, 250, 500, 1000];
const X11_POLLING_STORAGE_KEY = "openmouse.attack-shark-x11.polling-rate";
export const PULSAR_SLEEP_OPTIONS: ReadonlyArray<readonly [number, string]> = [
  [1, "10 seconds"], [3, "30 seconds"], [6, "1 minute"], [12, "2 minutes"],
  [30, "5 minutes"], [60, "10 minutes"], [180, "30 minutes"],
];
const BACKGROUND = "Background refresh";
const FLASH_STEP_DELAY_MS = 420;
const FLASH_SETTLE_MS = 320;
// Longest a flash waits for an in-flight device read before giving up
// instead of busy-waiting forever. A full onboard-profile reread over a
// wireless link can take a few seconds.
const REFRESH_WAIT_TIMEOUT_MS = 5000;

const previewModeEnabled = previewsEnabled(__BUILD_CHANNEL__, import.meta.env.DEV);
const previewMode = previewModeEnabled
  ? parsePreviewMode(new URLSearchParams(window.location.search).get("preview"))
  : null;
const isAnyPreview = previewMode !== null;

let active: SupportedClient | null = null;

/** The active keyboard, when the selected device is one. Mutually exclusive with `active`. */
let activeKeyboard: KeyboardClient | null = null;
let stopKeyboardBrightness: (() => void) | undefined;
let stopKeyboardLink: (() => void) | undefined;
let keyboardIdentity: KeyboardIdentityView | null = null;
let keyboardPolling: KeyboardPollingView | null = null;
let keyboardMatrix: readonly (readonly number[])[] = [];
let keyboardKeys: readonly KeyboardTriggerKey[] = [];
let keyboardSelected: KeyboardKeyRef | null = null;
let keyboardSelectedKeys: readonly KeyboardKeyRef[] = [];
let keyboardWorkspace = emptyKeyboardWorkspace();
let keyboardBusy = false;
let keyboardStatusText: string | null = null;
let x11PollingRateHz = (() => {
  const saved = Number(window.localStorage.getItem(X11_POLLING_STORAGE_KEY));
  return X11_POLLING_RATES_HZ.includes(saved) ? saved : 1000;
})();

/** True for the specific Attack Shark X11 units whose settings channel is native-only. */
export function isNativeAttackSharkX11(status: MouseStatus | null | undefined): boolean {
  return status?.brand === "Attack Shark"
    && status.name === "Attack Shark X11"
    && status.ui?.settingsReady === false;
}

type ClientClass<T> = abstract new (...args: never[]) => T;

function activeAs<T>(...classes: Array<ClientClass<T> | undefined>): T | null {
  for (const cls of classes) if (cls && active instanceof cls) return active as T;
  return null;
}

/** Class identity test that tolerates the driver modules not being loaded yet. */
function isA<T>(client: unknown, cls: ClientClass<T> | undefined): client is T {
  return cls !== undefined && client instanceof cls;
}

/** Strict driver-module read. Call only where a device context already exists. */
function C(): DriverModules {
  const mods = driverModules();
  if (!mods) throw new Error("Driver modules are not loaded yet");
  return mods;
}

/** Pre-load tolerant driver-module read: null before the lazy chunk lands. */
function CM(): DriverModules | null {
  return driverModules();
}

// The class tables read the lazy modules at call time. Before the load
// resolves every entry is undefined, so activeAs returns null — which matches
// the pre-load state, where no client is active anyway.
const dmClasses = (): Array<ClientClass<WLMouseHidClient | LamzuHidClient | LamzuAtlantisHidClient | AtkHidClient | AtkBitmouseHidClient | NinjutsoHidClient> | undefined> =>
  [CM()?.WLMouseHidClient, CM()?.LamzuHidClient, CM()?.LamzuAtlantisHidClient, CM()?.AtkHidClient, CM()?.AtkBitmouseHidClient, CM()?.NinjutsoHidClient];
const razerClasses = (): Array<ClientClass<RazerHidClient | RazerViperMiniHidClient | RazerViperHidClient | RazerCobraHidClient> | undefined> =>
  [CM()?.RazerHidClient, CM()?.RazerViperMiniHidClient, CM()?.RazerViperHidClient, CM()?.RazerCobraHidClient];
const needsOpenClasses = (): Array<ClientClass<SupportedClient> | undefined> => [
  CM()?.LamzuAtlantisHidClient, CM()?.TeevolutionHidClient, CM()?.VgnF2HidClient, CM()?.KeychronNapeHidClient,
  CM()?.Keychron8kNordicHidClient, CM()?.WLMouseBeastX4kHidClient, CM()?.ModdoHidClient, CM()?.ZaunkoenigHidClient,
  CM()?.CorsairHidClient, CM()?.CorsairBragiHidClient, CM()?.FantechHidClient, CM()?.WallhackMouseHidClient,
  CM()?.WallhackKeyboardHidClient, CM()?.GloriousHidClient, CM()?.GloriousClassicHidClient, CM()?.GloriousCore2HidClient,
  CM()?.MchoseHidClient, CM()?.MchoseDockHidClient, CM()?.MchoseA5ProMaxHidClient, CM()?.MchoseV3HidClient,
  CM()?.MicrosoftHidClient, CM()?.DareuHidClient, CM()?.IncottHidClient, CM()?.BytechHidClient, CM()?.RapooHidClient,
  CM()?.FaterHidClient, CM()?.CoolerMasterHidClient, CM()?.RedragonM690ProHidClient, CM()?.RedragonM719ProHidClient, CM()?.RedgearX13HidClient, CM()?.AjazzHidClient,
  CM()?.HitscanHidClient, CM()?.XiaomiHidClient, CM()?.HuaweiHidClient, CM()?.ThermaltakeHidClient,
  CM()?.DarmosharkHidClient,
];
const pulsarClasses = (): Array<ClientClass<PulsarClient> | undefined> =>
  [CM()?.PulsarHidClient, CM()?.PulsarProHidClient, CM()?.PulsarXs1HidClient];

const logitechClient = (): LogitechHidppClient | null => activeAs(CM()?.LogitechHidppClient);
const eggClient = (): EggOp1HidClient | null => activeAs(CM()?.EggOp1HidClient);
const eggWeClient = (): EggWeHidClient | null =>
  active !== null && CM()?.isEggWeClient(active) === true ? active : null;
const dmClient = (): WLMouseHidClient | LamzuHidClient | LamzuAtlantisHidClient | AtkHidClient | AtkBitmouseHidClient | NinjutsoHidClient | null =>
  activeAs<WLMouseHidClient | LamzuHidClient | LamzuAtlantisHidClient | AtkHidClient | AtkBitmouseHidClient | NinjutsoHidClient>(...dmClasses());
const razerClient = (): RazerHidClient | RazerViperMiniHidClient | RazerViperHidClient | RazerCobraHidClient | null =>
  activeAs<RazerHidClient | RazerViperMiniHidClient | RazerViperHidClient | RazerCobraHidClient>(...razerClasses());
const viperClient = (): RazerViperV4ProHidClient | null => activeAs(CM()?.RazerViperV4ProHidClient);
const hitscanXviClient = (): HitscanXviHidClient | null => activeAs(CM()?.HitscanXviHidClient);

const teevolutionClient = (): TeevolutionHidClient | null => activeAs(CM()?.TeevolutionHidClient);
const dpiLightingClient = (): TeevolutionHidClient | AtkHidClient | DareuHidClient | LamzuAtlantisHidClient | null =>
  activeAs<TeevolutionHidClient | AtkHidClient | DareuHidClient | LamzuAtlantisHidClient>(
    CM()?.TeevolutionHidClient, CM()?.AtkHidClient, CM()?.DareuHidClient, CM()?.LamzuAtlantisHidClient,
  );
const finalmouseClient = (): FinalmouseHidClient | null => activeAs(CM()?.FinalmouseHidClient);
const orbitalClient = (): OrbitalHidClient | null => activeAs(CM()?.OrbitalHidClient);
const vgnClient = (): VgnF2HidClient | null => activeAs(CM()?.VgnF2HidClient);
const keychronNapeClient = (): KeychronNapeHidClient | null => activeAs(CM()?.KeychronNapeHidClient);
const keychron8kClient = (): Keychron8kHidClient | null => activeAs(CM()?.Keychron8kHidClient);
const keychron1kClient = (): Keychron1kHidClient | null => activeAs(CM()?.Keychron1kHidClient);
const keychron4kClient = (): Keychron4kHidClient | null => activeAs(CM()?.Keychron4kHidClient);
const wlmouse4kClient = (): WLMouseBeastX4kHidClient | null => activeAs(CM()?.WLMouseBeastX4kHidClient);
const wallhackMouseClient = (): WallhackMouseHidClient | null => activeAs(CM()?.WallhackMouseHidClient);
const dynamicSensitivityClient = (): WallhackMouseHidClient | RazerHidClient | null =>
  activeAs<WallhackMouseHidClient | RazerHidClient>(CM()?.WallhackMouseHidClient, CM()?.RazerHidClient);
const incottClient = (): IncottHidClient | null => activeAs(CM()?.IncottHidClient);
const xiaomiMacroClient = (): XiaomiHidClient | null => activeAs(CM()?.XiaomiHidClient);
/** Pulsar is the only family with the collection-explorer onboarding path. */
const pulsarClient = (): PulsarClient | null =>
  active !== null ? activeAs<PulsarClient>(...pulsarClasses()) : null;

// The driver chunk starts loading as soon as this module is imported; every
// flow that can set the active client awaits it first (see activateClient,
// refreshSidebar and the connect paths), so the tables above are populated
// before any client can exist.
void ensureDriverModules();

let onboardProfiles: OnboardProfile[] | null = null;
let onboardMacros = false;
let buttons: LogitechReprogrammableControl[] | null = null;
let logitechPersistentButtons: LogitechPersistentRemapEntry[] | null = null;
let razerLayoutButtons: RazerLayoutButtonEntry[] | null = null;
let razerLayoutHypershiftButtons: RazerLayoutButtonEntry[] | null = null;
let razerLayoutHypershiftLoading = false;
const KSNAKE_MACROS_KEY = "ksnake-macros";
const KSNAKE_DEFAULT_BUTTON_MAPPINGS: Readonly<Record<string, string>> = {
  Left: "Left click",
  Right: "Right click",
  Middle: "Middle click",
  Forward: "Forward",
  Backward: "Backward",
  "Scroll up": "Scroll up",
  "Scroll down": "Scroll down",
};
let ksnakeMacros: KsnakeMacroProfile[] | null = null;
let stagedKsnakeMacros: KsnakeMacroProfile[] | null = null;
let ksnakeMacrosLoading = false;
let ksnakeMacrosError: string | null = null;
let wallhackMacros: (WallhackMacroStep[] | null)[] | null = null;
let wallhackMacrosLoading = false;
let wallhackMacrosError: string | null = null;
/** Redragon Impact Elite per-button macros, in the driver's physical order. */
let redragonMacros: (RedragonM913Macro | null)[] | null = null;
let redragonMacrosLoading = false;
let redragonMacrosError: string | null = null;
let xiaomiMacros: (XiaomiMacroEvent[] | null)[] | null = null;
let xiaomiBindings: (XiaomiBinding | null)[] | null = null;
let xiaomiMacrosLoading = false;
let xiaomiMacrosError: string | null = null;
/**
 * Bumped whenever the cached Xiaomi bindings stop matching the device (a
 * preset remap wrote a binding). A load that started before the bump drops
 * what it read, and the macro card's effect then loads again.
 */
let xiaomiCacheGeneration = 0;

function invalidateXiaomiCache(): void {
  xiaomiCacheGeneration += 1;
  xiaomiMacros = null;
  xiaomiBindings = null;
}
let wallhackCurves: Record<"classic" | "natural" | "jump" | "custom", WallhackCurvePoint[]> | null = null;
let wallhackCurvesLoading = false;
let wallhackCurvesError: string | null = null;
let m2nexProfiles: M2NexProfile[] | null = null;
let activeM2NexProfile = 0;
let m2nexProfileDirty = false;
let napeKeymap: KeychronNapeLayerKeymap | null = null;
const napeKeymaps = new Map<number, KeychronNapeLayerKeymap>();
const stagedNapeAssignments = new Map<string, StagedNapeAssignment>();
let keymapReadToken = 0;
let onboardProfilesLoading = false;
// A status applied mid-write skips the profile read; the write's end retries it.
let onboardReloadDeferred = false;
let lastDeviceMode: MouseStatus["deviceMode"] = "Unknown";
let lastProfileFormat: MouseStatus["onboardProfileFormat"] = null;

let refreshTimer: number | null = null;
let refreshInProgress = false;
let pendingDeviceModel: {
  family: string;
  modelName: string | null;
  device: HIDDevice | null;
  recordKey: string | null;
} | null = null;
// True while user edits are set aside for a game-profile draft or write.
// stashPendingChanges() empties the live map, so this keeps model switches
// blocked even though hasPendingChanges() is temporarily false.
let pendingChangesStashed = false;
let dpiOptions: number[] = [];
let settingInProgress = false;
// Profile actions can rewrite the browser-local records for buttons, lighting
// and calibration; cards watch this so they re-read storage without a reload.
let deviceRecordsRevision = 0;
// While the Games page edits a game profile, staged changes are a draft of
// that profile rather than edits to the mouse: nothing is flashed, and the
// user's own unflashed changes wait in `stash` until the draft ends.
// `touched` is every field the profile sets: its saved fields plus any a draft
// edit has changed. A touched field stays in the profile even when its value
// happens to match the mouse right now.
// `held` is what the mouse cannot take now (side buttons; a Host bunny hop while
// it is on Onboard): "Apply now" flashes and clears the staged changes, so these
// stay here and are laid over every preview.
let gameProfileDraft: {
  owner: GameProfileOwner;
  stash: PendingStash;
  touched: Set<string>;
  rates: { wireless?: number; wired?: number };
  held: Pick<MouseStatus, "hostButtons" | "hostBunnyHopMs">;
} | null = null;
let lastRenderedStatusKey: string | null = null;
let activeDevice: HIDDevice | null = null;
let latestReceiverFirmware: { interfaceId: string; mcus: Array<{ mcu: number; version: string | null; raw: number[] }> } | null = null;
const deviceStatuses = new Map<HIDDevice, MouseStatus>();

/** Store a device's status, and remember its mouse's name for the next visit. */
function recordDeviceStatus(device: HIDDevice, status: MouseStatus): void {
  deviceStatuses.set(device, status);
  rememberDeviceName(device, status.name);
  noteIdentifiedMouse(status.name);
}

let latestDiagnosticsSnapshot: Record<string, unknown> | null = null;
let latestDiagnosticStatus: MouseStatus | null = null;
let latestDeviceStatus: MouseStatus | null = null;
let lastDiagnosticCommand: string | null = null;
let lastDiagnosticError: string | null = null;
let reconnectInFlight = false;
let activationInProgress = false;
let activationQueue: Promise<void> = Promise.resolve();
let x11ConnectionReadStarted = false;
let x11SettingsRead: Promise<boolean> | null = null;
let sidebarHidden = false;
let interfaceSettingsOpen = false;
let activeWorkspaceTab: WorkspaceTab = "overview";
let deviceListView: "list" | "device" = "list";
let interfacePreferences = loadInterfacePreferences(localStorage);
let instantFlashQueued = false;
let manualFlashBatch = false;
/** Pending restore of a driver's own backup, imported with a profile key. */
const SAVED_SETTINGS_KEY = "saved-settings";
const RIVAL650_BUTTON_MAP_KEY = "rival650-button-map";
// Set when Apply is clicked while a flash is already writing: the running
// flash performs one more pass at the end instead of swallowing the click.
let flashQueued = false;
let capabilities: DeviceCapabilities | null = null;
let sidebarDevices: SidebarDevice[] = [];
let lastSleepSeconds = 60;
let previewEntries: Array<[string, string]> = [];
let previewListMessage: string | null = null;

let deviceStatusText = st("ctl.noDevice");
let readStatus = st("ctl.addSidebar");
let onboardStatus = st("ctl.onboardIdle");
let connectDisabled = false;
let connectLabel = "Add device";

/** Static controller message in the current interface language. Dynamic
    content (device names, errors, protocol text) stays untranslated. */
function st(key: I18nKey, vars?: Record<string, string | number>): string {
  return vars ? tp(interfacePreferences.locale, key, vars) : t(interfacePreferences.locale, key);
}

let toasts: Toast[] = [];
let nextToastId = 1;
let diagnosticsOpen = false;
let diagnosticDownloadStatus = "";
let diagnosticsView: DiagnosticsView = {
  overview: [],
  snapshot: "Connect a mouse to collect diagnostics.",
  reads: "",
  downloadReady: false,
  downloadStatus: "",
};

let customDpiEditing = false;
let customDpiText = "";
let pendingBusy = false;
let workspaceFeedback: WorkspaceFeedback | undefined;
// A failed localStorage update must not bring back an older "last sent" value.
let sessionHostBunnyHopMs: number | undefined;
let pendingStatusText: string | null = null;
let profilesExpanded = false;
let eggPollingDivider: number | null = null;
const MAGNETIC_IDLE: MagneticCalibrationView = { phase: "idle", message: "", left: 0, right: 0, step: 0, steps: 0 };
let magneticCalibration: MagneticCalibrationView = MAGNETIC_IDLE;
let magneticCalibrationAbort: AbortController | null = null;
let stagedMagneticTypes: ["magnetic" | "optical", "magnetic" | "optical"] | null = null;
let analogTuning: AnalogTuningState = {
  mode: "both",
  left: { actuation: 1, rapidTrigger: 1, haptics: 0 },
  right: { actuation: 1, rapidTrigger: 1, haptics: 0 },
  both: { actuation: 1, rapidTrigger: 1, haptics: 0 },
};

const listeners = new Set<() => void>();
let snapshot: ControlSnapshot | null = null;

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot(): ControlSnapshot {
  snapshot ??= buildSnapshot();
  return snapshot;
}

let batchDepth = 0;
let emitPending = false;

function emit(): void {
  snapshot = null;
  if (batchDepth > 0) { emitPending = true; return; }
  for (const listener of listeners) listener();
}

function batch(run: () => void): void {
  batchDepth += 1;
  try {
    run();
  } finally {
    batchDepth -= 1;
    if (batchDepth === 0 && emitPending) {
      emitPending = false;
      emit();
    }
  }
}

export interface GameProfileOwner {
  readonly client: object;
  readonly device: HIDDevice | null;
}

let gameProfileOwner: GameProfileOwner | null = null;

export function getGameProfileOwner(): GameProfileOwner | null {
  if (!active || !latestDeviceStatus) return null;
  if (!gameProfileOwner || gameProfileOwner.client !== active || gameProfileOwner.device !== activeDevice) {
    gameProfileOwner = { client: active, device: activeDevice };
  }
  return gameProfileOwner;
}

export function isGameProfileOwner(owner: GameProfileOwner | null): boolean {
  return owner !== null && getGameProfileOwner() === owner;
}

export function getActiveDevice(): HIDDevice | null {
  return activeDevice;
}

function buildProfileView(): ProfileView {
  const entry = editedProfileEntry();
  const rates = lastProfileFormat
    ? C().reportRateCapabilitiesFor(lastProfileFormat.id, latestDeviceStatus?.transportIds?.USB)
    : null;
  const view: ProfileView = {
    entry,
    summary: describeProfileEntry(entry),
    slotsAvailable: dpiSlotsAvailable(),
    slotsLocked: dpiSlotsLocked(),
    slotLimits: dpiSlotLimits(),
    lodLevels: lastProfileFormat ? C().capabilitiesForFormat(lastProfileFormat.id).supportedLods : [],
    rateOptions: {
      wireless: profileReportRateOptions("wireless"),
      wired: profileReportRateOptions("wired"),
    },
    ratesPerProfile: entry !== null && rates !== null,
    ratesShared: (lastProfileFormat?.id ?? 6) < 6,
    ratesLocked: lastProfileFormat?.writable !== true,
    bunnyHopSupported: bunnyHopSupported(),
  };
  // A game profile is never written to the mouse's onboard profile, so a draft
  // hides the per-profile controls that could not save into it.
  return gameProfileDraft ? { ...view, entry: null, slotsAvailable: false, bunnyHopSupported: false } : view;
}

let artworkKey: string | null = null;
let artworkValue: string | null = null;

function deviceArtwork(status: MouseStatus | null): string | null {
  if (!status) return null;
  const key = `${activeDevice?.vendorId ?? 0}:${activeDevice?.productId ?? 0}:${status.name}`;
  if (key !== artworkKey) {
    artworkKey = key;
    artworkValue = deviceImage(activeDevice, status.name);
  }
  return artworkValue;
}

/** Keyboard view for the snapshot; null unless a keyboard is active and identified. */
function buildKeyboardView(): KeyboardView | null {
  if (!activeKeyboard || !keyboardIdentity) return null;
  return {
    family: activeKeyboard.family,
    faulted: activeKeyboard.faulted === true,
    name: keyboardIdentity.name,
    vendorId: activeKeyboard.device.vendorId,
    productId: activeKeyboard.device.productId,
    identity: keyboardIdentity,
    workspace: keyboardWorkspace,
    polling: keyboardPolling ?? { currentHz: null, supportedHz: [] },
    trigger: {
      matrix: keyboardMatrix,
      keys: keyboardKeys,
      selected: keyboardSelected,
      selectedKeys: keyboardSelectedKeys,
      busy: keyboardBusy,
      statusText: keyboardStatusText,
    },
  };
}

interface SnapshotCloneCache<Source, Output> {
  source: Source | undefined;
  output: Output | undefined;
}

/**
 * Return the cached clone when the source reference is unchanged, so
 * background emits that touch nothing relevant keep snapshot array identity
 * (and memoized selectors below do not re-render).
 */
function cachedSnapshotClone<Source, Output>(
  cache: SnapshotCloneCache<Source, Output>,
  source: Source,
  clone: (source: Source) => Output,
): Output {
  if (cache.source === source) return cache.output as Output;
  const output = clone(source);
  cache.source = source;
  cache.output = output;
  return output;
}

const EMPTY_PENDING_LABELS: string[] = [];

const wallhackMacrosCache: SnapshotCloneCache<typeof wallhackMacros, typeof wallhackMacros> = {
  source: undefined,
  output: undefined,
};
const xiaomiMacrosCache: SnapshotCloneCache<typeof xiaomiMacros, typeof xiaomiMacros> = {
  source: undefined,
  output: undefined,
};
const xiaomiBindingsCache: SnapshotCloneCache<typeof xiaomiBindings, typeof xiaomiBindings> = {
  source: undefined,
  output: undefined,
};
const wallhackCurvesCache: SnapshotCloneCache<typeof wallhackCurves, typeof wallhackCurves> = {
  source: undefined,
  output: undefined,
};
const m2nexProfilesCache: SnapshotCloneCache<typeof m2nexProfiles, typeof m2nexProfiles> = {
  source: undefined,
  output: undefined,
};

function cloneWallhackMacrosSnapshot(
  source: typeof wallhackMacros,
): typeof wallhackMacros {
  return source?.map((steps) => steps?.map((step) => ({ ...step, event: { ...step.event } })) ?? null) ?? null;
}

function cloneXiaomiMacrosSnapshot(
  source: typeof xiaomiMacros,
): typeof xiaomiMacros {
  return source?.map((events) => events?.map((event) => ({ ...event })) ?? null) ?? null;
}

function cloneXiaomiBindingsSnapshot(
  source: typeof xiaomiBindings,
): typeof xiaomiBindings {
  return source?.map((binding) => (binding ? { ...binding } : null)) ?? null;
}

function cloneWallhackCurvesSnapshot(
  source: typeof wallhackCurves,
): typeof wallhackCurves {
  if (source === null) return null;
  return Object.fromEntries(
    Object.entries(source).map(([mode, points]) => [mode, points.map((p) => ({ ...p }))]),
  ) as Record<"classic" | "natural" | "jump" | "custom", WallhackCurvePoint[]>;
}

function cloneM2NexProfilesSnapshot(
  source: typeof m2nexProfiles,
): typeof m2nexProfiles {
  return source?.map(cloneM2NexProfile) ?? null;
}

function buildSnapshot(): ControlSnapshot {
  const deviceStatus = latestDeviceStatus;
  // Hoisted so the pending field misses no reads: every card and the Games
  // page inspect keys/labels even while suppressed (pending bar hides, the
  // staged state still shows). Instant-flash is the only window where they go
  // unread, and then only until the deferred flash drains the queue.
  const suppressedPending = interfacePreferences.instantFlash && !manualFlashBatch;
  const changes = pendingChanges();
  const previewStatus = deviceStatus ? withPendingChanges(deviceStatus) : null;
  const rawStatus = previewStatus?.ui?.family === "steelseries-rival650" && clientHasMethod("updateVerifiedButtonsMapping")
    ? rival650ButtonStatus(previewStatus)
    : previewStatus;
  const selectedDeviceModel = currentSelectedDeviceModel(rawStatus);
  const effectiveDeviceStatus = applySharedModelOverride(deviceStatus, selectedDeviceModel);
  const status = applySharedModelOverride(rawStatus, selectedDeviceModel);
  const devices = status
    ? sidebarDevices.map((entry) => (entry.selected
      ? {
          ...entry,
          name: status.name,
          detail: entry.kind === "keyboard" ? entry.detail : `${status.brand} · ${connectionText(interfacePreferences.locale, connectionLink(status), "ctl.connected")}`,
          ...(rawStatus && entry.kind !== "keyboard"
            ? { profileDeviceId: `${rawStatus.brand}:${rawStatus.name}`, profileDeviceName: rawStatus.name }
            : {}),
        }
      : entry))
    : sidebarDevices;
  return {
    deviceStatus: effectiveDeviceStatus,
    workspaceFeedback: changes.length && targetChanged(changes, deviceStatus)
      ? { ...workspaceFeedback, results: workspaceFeedback?.results ?? [], conflict: true } : workspaceFeedback,
    status,
    selectedDeviceModel,
    profileDeviceName: deviceStatus?.name ?? null,
    keyboard: buildKeyboardView(),
    // ASUS surfaces come from the real device too: a preview fixture must not
    // claim a remap page or a profile action the driver cannot serve.
    asus: asusWorkspaceView(deviceStatus, {
      buttonWrites: asusButtonClient(active) !== null,
      // Every ASUS model shares the per-profile writes through one client class,
      // so the client check alone is not enough: the panel also needs the model
      // to accept "reset every profile" (`50 04` + `51 36`).
      profileOperations: asusProfileOpsClient(active) !== null && deviceStatus?.asusFactoryReset === true,
    }),
    // Capability traits come from the real device status: previews mirror
    // staged values onto a copy, which must never gate card visibility.
    traits: traitsFor(deviceStatus),
    profile: buildProfileView(),
    capabilities,
    settingsPending: status?.ui?.settingsReady === false,
    deviceStatusText,
    readStatus,
    onboardStatus,
    connectDisabled,
    connectLabel,
    toasts,
    devices,
    hasActiveDevice: activeDevice !== null,
    activeDeviceKey: activeDeviceKey(),
    activeDeviceRecordKey: activeDeviceRecordKey(),
    deviceRecordsRevision,
    deviceArtwork: deviceArtwork(status),
    settingInProgress,
    refreshInProgress,
    activationInProgress,
    atkR1SePlusPairingAvailable: isVxeR1SePlusReceiver(activeDevice),
    receiverFirmware: latestReceiverFirmware,
    preferences: interfacePreferences,
    sidebarHidden,
    interfaceSettingsOpen,
    workspaceTab: activeWorkspaceTab,
    deviceView: deviceListView,
    dpiOptions,
    customDpiEditing,
    customDpiText,
    onboardProfiles,
    buttons,
    logitechPersistentButtons,
    razerLayoutButtons,
    razerLayoutHypershiftButtons,
    razerLayoutHypershiftLoading,
    editedProfile,
    profilesExpanded,
    deviceMode: lastDeviceMode,
    profileFormat: lastProfileFormat,
    onboardMacros,
    dpiSlotPlan,
    dpiAxisLocks,
    stagedBunnyHopMs,
    stagedProfileRates,
    stagedProfileName,
    stagedButtonMappings: Object.fromEntries(stagedButtonMappings),
    stagedLogitechPersistentButtons: Object.fromEntries(stagedLogitechPersistentButtons),
    stagedRazerLayoutButtons: Object.fromEntries(stagedRazerLayoutButtons),
    stagedRazerLayoutHypershiftButtons: Object.fromEntries(stagedRazerLayoutHypershiftButtons),
    ksnakeMacros: stagedKsnakeMacros ?? ksnakeMacros,
    ksnakeMacrosLoading,
    ksnakeMacrosError,
    wallhackMacros: cachedSnapshotClone(wallhackMacrosCache, wallhackMacros, cloneWallhackMacrosSnapshot),
    wallhackMacrosLoading,
    wallhackMacrosError,
    redragonMacros: redragonMacros?.map((macro) => macro
      ? { ...macro, events: macro.events.map((event) => ({ ...event })) }
      : null) ?? null,
    redragonMacrosLoading,
    redragonMacrosError,
    xiaomiMacros: cachedSnapshotClone(xiaomiMacrosCache, xiaomiMacros, cloneXiaomiMacrosSnapshot),
    xiaomiBindings: cachedSnapshotClone(xiaomiBindingsCache, xiaomiBindings, cloneXiaomiBindingsSnapshot),
    xiaomiMacrosLoading,
    xiaomiMacrosError,
    wallhackCurves: cachedSnapshotClone(wallhackCurvesCache, wallhackCurves, cloneWallhackCurvesSnapshot),
    stagedCustomCurve: changes.find((change): change is PendingChange & { curve: WallhackCurvePoint[] } =>
      change.key === "wallhack-curve")?.curve ?? null,
    wallhackCurvesLoading,
    wallhackCurvesError,
    m2nexProfiles: cachedSnapshotClone(m2nexProfilesCache, m2nexProfiles, cloneM2NexProfilesSnapshot),
    activeM2NexProfile,
    m2nexProfileDirty,
    stagedProfileButtonAssignments: [...stagedProfileButtonEdits.entries()]
      .filter(([key]) => isPendingChange(key))
      .map(([, edit]) => ({
        layer: edit.layer,
        button: edit.button,
        value: edit.kind === "macro"
          ? "keyboard"
          : typeof edit.binding === "string"
            ? edit.binding
            : edit.binding.kind === "consumer"
              ? `consumer:${edit.binding.usage}`
              : "keyboard",
        macro: edit.kind === "macro" ? edit.macro : undefined,
      })),
    napeKeymap,
    stagedNapeAssignments: [...stagedNapeAssignments.entries()]
      .filter(([key]) => isPendingChange(key))
      .map(([, staged]) => staged),
    editedNapeLayer,
    analogTuning,
    magneticCalibration,
    eggPollingDivider,
    pending: {
      count: changes.length,
      // Labels render only in the bar, which returns early while suppressed;
      // keys stay live — GameProfilePanel and staged-state cards read them
      // during instant-flash and game-draft windows.
      labels: suppressedPending ? EMPTY_PENDING_LABELS : changes.map((change) => change.label),
      busy: pendingBusy,
      statusText: pendingStatusText,
      suppressed: suppressedPending || gameProfileDraft !== null,
      keys: changes.map((change) => change.key),
    },
    gameProfileDraft: gameProfileDraft !== null,
    gameProfileRates: { ...gameProfileDraft?.rates },
    diagnostics: { ...diagnosticsView, downloadStatus: diagnosticDownloadStatus },
    diagnosticsOpen,
    captureAvailable: logitechClient() !== null && latestDeviceStatus?.brand === "Logitech",
    resetProfilesAvailable: logitechClient() !== null
      && latestDeviceStatus?.brand === "Logitech"
      && C().supportsFactoryReset(latestDeviceStatus?.onboardProfileFormat?.id ?? null),
    setupProfilesAvailable: logitechClient() !== null
      && latestDeviceStatus?.brand === "Logitech"
      && hasCapturedFactoryProfiles(latestDeviceStatus?.onboardProfileFormat)
      && onboardProfiles !== null
      && onboardProfiles.length === 0,
    previewMode,
    previewEnabled: previewModeEnabled,
    previewEntries,
    previewListMessage,
    buildLabel: BUILD_LABEL,
    localeTableRevision,
  };
}

function setReadStatus(text: string): void {
  readStatus = text;
  emit();
}

const TOAST_TIMEOUT_MS: Record<ToastKind, number> = {
  success: 6000,
  info: 7000,
  warning: 9000,
  error: 10000,
};

const TOAST_LIMIT = 4;
const TOAST_EXIT_MS = 180;

type ToastOptions = Pick<Toast, "action" | "prominent" | "persistent">;

class ChromeRazerAccessError extends Error {}

export function pushToast(kind: ToastKind, title: string, detail?: string, options: ToastOptions = {}): void {
  const id = nextToastId++;
  const rest = toasts.filter((entry) => !(entry.kind === kind && entry.title === title));
  toasts = [{ id, kind, title, detail, ...options }, ...rest].slice(0, TOAST_LIMIT);
  if (!options.persistent) window.setTimeout(() => dismissToast(id), TOAST_TIMEOUT_MS[kind]);
  emit();
}

export function dismissToast(id: number): void {
  const toast = toasts.find((entry) => entry.id === id);
  if (!toast || toast.leaving) return;
  toasts = toasts.map((entry) => (entry.id === id ? { ...entry, leaving: true } : entry));
  emit();
  window.setTimeout(() => {
    if (!toasts.some((entry) => entry.id === id)) return;
    toasts = toasts.filter((entry) => entry.id !== id);
    emit();
  }, TOAST_EXIT_MS);
}

function toastForError(title: string, error: unknown): void {
  if (error instanceof ChromeRazerAccessError) {
    pushToast(
      "error",
      "Chrome 153 blocks this Razer mouse",
      "This is a confirmed Chrome change, not a problem with your mouse. See the temporary workaround and project status.",
      {
        action: {
          label: "See workaround & status",
          href: "https://openmouse.app/blog/razer-windows-chrome-153",
        },
        prominent: true,
        persistent: true,
      },
    );
    return;
  }
  if (isLinuxOpenPermissionError(error)) {
    pushToast("error", st("ctl.linuxOpenTitle"), st("ctl.linuxOpenBody"), { persistent: true });
    return;
  }
  pushToast("error", title, error instanceof Error ? error.message : title);
}

/**
 * Chrome reports a Linux device-permission problem as NotAllowedError
 * "Failed to open the device" — the mouse is authorized but /dev/hidraw*
 * is not readable by the user (issue #233). Point at the fix instead of
 * echoing the raw DOMException.
 */
function isLinuxOpenPermissionError(error: unknown): boolean {
  const name = (error as { name?: string } | null)?.name;
  const message = error instanceof Error ? error.message : "";
  if (name !== "NotAllowedError" || !/failed to open the device/i.test(message)) return false;
  try {
    return navigator.userAgent.includes("Linux") && !/Android/i.test(navigator.userAgent);
  } catch {
    return false;
  }
}

export function reportStatus(text: string): void {
  setReadStatus(text);
}

function setOnboardStatus(text: string): void {
  onboardStatus = text;
  emit();
}

async function statusAfterWrite(client: SupportedClient): Promise<MouseStatus> {
  const dm = dmClient();
  const status = dm && client === dm ? await dm.readStatus(true) : await client.readStatus();
  return reconcileSharedModelAfterRead(client, status);
}

function activeSettingsClient(): SupportedClient | null {
  return active;
}

function hasActiveClient(): boolean {
  return activeSettingsClient() !== null;
}

function requireSettingsClient(): SupportedClient {
  const client = activeSettingsClient();
  if (!client) throw new Error(st("ctl.gone"));
  return client;
}

/** Read an optional numeric getter off whatever client is connected. */
function clientNumber(method: string): number | null {
  const client = active as unknown as Record<string, (() => unknown) | undefined> | null;
  const value = client?.[method]?.();
  return typeof value === "number" ? value : null;
}

/** Read an optional number-list getter off whatever client is connected. */
function clientNumberList(method: string): number[] | null {
  const client = active as unknown as Record<string, (() => unknown) | undefined> | null;
  const value = client?.[method]?.();
  return Array.isArray(value) && value.every((entry) => typeof entry === "number") ? value : null;
}

function requireClientMethod<K extends string>(
  method: K,
  setting: string,
): Extract<SupportedClient, Record<K, unknown>> {
  const client = requireSettingsClient();
  if (!(method in client)) throw new Error(`This mouse does not support changing ${setting} yet.`);
  return client as Extract<SupportedClient, Record<K, unknown>>;
}

/** Whether the connected client exposes a given method, for capabilities that are read-only on some firmware. */
export function clientHasMethod(method: string): boolean {
  const client = active as unknown as Record<string, unknown> | null;
  return typeof client?.[method] === "function";
}

type ClientMethod = SupportedClient extends infer C ? C extends unknown ? keyof C & string : never : never;

function clientWithMethod<K extends ClientMethod>(method: K): Extract<SupportedClient, Record<K, unknown>> | null {
  const client = activeSettingsClient();
  return client !== null && method in client ? client as Extract<SupportedClient, Record<K, unknown>> : null;
}

/**
 * The per-stage axes setter this client exposes, if any. Both take
 * `(stage, x, y)`: Lamzu Luna's is per-model (`setLunaFuryDpiStageAxes`), the
 * generic name is what the SteelSeries Gen 2 families use.
 */
function dpiStageAxesWriterName(): string | null {
  if (clientHasMethod("setDpiStageAxes")) return "setDpiStageAxes";
  if (clientHasMethod("setLunaFuryDpiStageAxes")) return "setLunaFuryDpiStageAxes";
  return null;
}

/**
 * Clients that take a plain DPI per stage. Their table is the numeric
 * `status.dpiStages` list, which is what gates the stage editor in the first
 * place. The SteelSeries Gen 2 families (Aerox 3 Wireless Gen 2, Rival 3 Gen 2,
 * Rival 3 Wireless Gen 2) instead take an X/Y/lift-off preset and publish no
 * stage table at all, so they can never reach the write below. Deriving the
 * contract from the protocol union keeps it honest: a client that changes shape
 * becomes a type error here rather than a mis-typed write.
 */
type NumericDpiStageClient = Extract<SupportedClient, {
  setDpiStageValue: (stage: number, dpi: number) => Promise<unknown>;
}>;

type KsnakeMacroClient = {
  setMacros(profiles: readonly KsnakeMacroProfile[]): Promise<void>;
};

type M2NexProfileClient = KsnakeMacroClient & {
  setButtonMapping(button: string, action: string): Promise<unknown>;
  setDpiStageValue(stage: number, dpi: number): Promise<unknown>;
  setActiveDpiStage(stage: number): Promise<unknown>;
  setPollingRate(rate: number): Promise<unknown>;
  setScrollDirection(direction: NonNullable<MouseStatus["scrollDirection"]>): Promise<unknown>;
};

function ksnakeMacroClient(): KsnakeMacroClient | null {
  const client = active as unknown as Partial<KsnakeMacroClient> | null;
  return typeof client?.setMacros === "function"
    ? client as KsnakeMacroClient
    : null;
}

function isNoirProfileDevice(status: MouseStatus | null | undefined = latestDeviceStatus): boolean {
  return isNoirKsnakeIdentity(status);
}


function noirProfileStoreOptions(status: MouseStatus | null | undefined = latestDeviceStatus): {
  count?: number;
  storageKey?: string;
} | undefined {
  if (isNoirS1Identity(status)) {
    return { count: NOIR_S1_PROFILE_COUNT, storageKey: NOIR_S1_PROFILE_STORAGE_KEY };
  }
  if (isNoirE1Status(status)) {
    return { count: NOIR_E1_PROFILE_COUNT, storageKey: NOIR_E1_PROFILE_STORAGE_KEY };
  }
  return undefined;
}

function persistM2NexProfiles(): void {
  if (m2nexProfiles !== null) saveM2NexProfiles(localStorage, m2nexProfiles, noirProfileStoreOptions());
}

function syncActiveM2NexProfileButtonDefaults(): void {
  if (!isNoirProfileDevice() || !m2nexProfiles?.[activeM2NexProfile]) return;
  m2nexProfiles = m2nexProfiles.map((profile, index) => index === activeM2NexProfile
    ? { ...profile, buttonMappings: { ...profile.buttonMappings, ...KSNAKE_DEFAULT_BUTTON_MAPPINGS } }
    : profile);
  persistM2NexProfiles();
}

function profileMacroTable(): KsnakeMacroProfile[] | null {
  return (stagedKsnakeMacros ?? ksnakeMacros)
    ? cloneKsnakeMacros(stagedKsnakeMacros ?? ksnakeMacros ?? [])
    : null;
}

function seedM2NexProfiles(status: MouseStatus): void {
  if (!isNoirProfileDevice(status)) {
    m2nexProfiles = null;
    activeM2NexProfile = 0;
    m2nexProfileDirty = false;
    return;
  }
  m2nexProfiles = loadM2NexProfiles(localStorage, {
    dpi: status.dpi,
    dpiStages: status.dpiStages,
    activeDpiStage: status.activeDpiStage,
    pollingRateHz: status.pollingRateHz,
    buttonMappings: status.buttonMappings,
    scrollDirection: status.scrollDirection,
    macros: null,
  }, noirProfileStoreOptions(status));
  activeM2NexProfile = Math.min(activeM2NexProfile, m2nexProfiles.length - 1);
  m2nexProfileDirty = false;
}

function setEditorToM2NexProfile(): void {
  const profile = m2nexProfiles?.[activeM2NexProfile];
  if (!profile) return;
  ksnakeMacros = cloneKsnakeMacros(profile.macros ?? []);
  stagedKsnakeMacros = null;
  ksnakeMacrosLoading = false;
  ksnakeMacrosError = null;
}

function syncActiveM2NexProfileButton(button: string, action: string): void {
  if (!isNoirProfileDevice() || !m2nexProfiles?.[activeM2NexProfile]) return;
  m2nexProfiles = m2nexProfiles.map((profile, index) => index === activeM2NexProfile
    ? { ...profile, buttonMappings: { ...profile.buttonMappings, [button]: action } }
    : profile);
  persistM2NexProfiles();
}

function cloneKsnakeMacros(profiles: readonly KsnakeMacroProfile[]): KsnakeMacroProfile[] {
  return Array.from({ length: 32 }, (_, slot) => ({
    steps: (profiles[slot]?.steps ?? []).map((step) => ({ ...step })),
  }));
}

/**
 * Prepare the onboard macro editor when the macro card is opened.
 *
 * M2-NEX exposes the macro write/commit commands, but its live HID
 * descriptor does not expose a reliable macro-read command. The vendor
 * configurator therefore treats macro definitions as editor data and writes
 * the complete table on save. OpenMouse starts with 32 empty local slots;
 * this avoids a fake read timeout while keeping the actual write path live.
 */
export function loadKsnakeMacros(): void {
  if (ksnakeMacrosLoading || ksnakeMacros !== null) return;
  const client = ksnakeMacroClient();
  if (!client) {
    ksnakeMacrosError = st("m2nex.macrosUnavailable");
    emit();
    return;
  }
  ksnakeMacrosLoading = false;
  ksnakeMacrosError = null;
  if (isNoirProfileDevice() && m2nexProfiles?.[activeM2NexProfile]) setEditorToM2NexProfile();
  else ksnakeMacros = cloneKsnakeMacros([]);
  stagedKsnakeMacros = null;
  emit();
}

/** Select one of the local M2-NEX profile slots. The device is unchanged until Apply profile. */
export function selectM2NexProfile(index: number): void {
  if (!isNoirProfileDevice() || !m2nexProfiles?.[index]) return;
  if (hasPendingChanges()) {
    setReadStatus(st("m2nex.switchBlocked"));
    return;
  }
  activeM2NexProfile = index;
  setEditorToM2NexProfile();
  setReadStatus(st("m2nex.selected", { name: m2nexProfiles[index].name }));
  emit();
}

/** Create a named local slot without changing the hardware. The vendor S1
 * utility calls this action Create; the selected slot is the new draft. */
export function createM2NexProfile(): void {
  if (!isNoirProfileDevice() || !m2nexProfiles?.[activeM2NexProfile]) return;
  const current = m2nexProfiles[activeM2NexProfile];
  const suggested = `Profile ${activeM2NexProfile + 1}`;
  const name = window.prompt(displayText(interfacePreferences.locale, "Profile name"), suggested)?.trim();
  if (!name) return;
  m2nexProfiles = m2nexProfiles.map((profile, index) => index === activeM2NexProfile
    ? { ...cloneM2NexProfile(current), name }
    : profile);
  m2nexProfileDirty = true;
  persistM2NexProfiles();
  setReadStatus(`${name} created locally. Apply it when you are ready.`);
  emit();
}

/** Import the official-style `{ deviceModel, profileData }` JSON envelope. */
export function importM2NexProfiles(text: string): void {
  if (!isNoirProfileDevice() || !m2nexProfiles) return;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    setReadStatus("This profile file is not valid JSON.");
    emit();
    return;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    setReadStatus("This profile file has an unsupported format.");
    emit();
    return;
  }
  const payload = raw as { deviceModel?: unknown };
  if (typeof payload.deviceModel === "string" && payload.deviceModel !== latestDeviceStatus?.name) {
    setReadStatus(`This profile belongs to ${payload.deviceModel}, not ${latestDeviceStatus?.name ?? "this mouse"}.`);
    emit();
    return;
  }
  let profiles: M2NexProfile[] | null;
  try {
    profiles = parseM2NexProfileImport(raw, m2nexProfiles.length);
  } catch {
    // A crafted or corrupt file must report, not throw out of this handler.
    profiles = null;
  }
  if (!profiles) {
    setReadStatus(`Import requires exactly ${m2nexProfiles.length} valid profile slots.`);
    emit();
    return;
  }
  m2nexProfiles = profiles;
  activeM2NexProfile = 0;
  m2nexProfileDirty = false;
  setEditorToM2NexProfile();
  persistM2NexProfiles();
  setReadStatus(`${latestDeviceStatus?.name ?? "Mouse"} profiles imported.`);
  pushToast("success", "Profiles imported", `${profiles.length} local profiles are ready to apply.`);
  emit();
}

/** Edit the selected profile without touching the mouse yet. */
export function updateM2NexProfileButton(button: string, action: string): void {
  if (!isNoirProfileDevice() || !m2nexProfiles?.[activeM2NexProfile]) return;
  if (button === "Left") return;
  const current = m2nexProfiles[activeM2NexProfile];
  m2nexProfiles = m2nexProfiles.map((profile, index) => index === activeM2NexProfile
    ? { ...profile, buttonMappings: { ...profile.buttonMappings, [button]: action } }
    : profile);
  m2nexProfileDirty = true;
  persistM2NexProfiles();
  setReadStatus(st("m2nex.updated", { name: current.name }));
  emit();
}

/** Save the currently displayed device settings into the selected local slot. */
export function saveCurrentM2NexProfile(): void {
  if (!isNoirProfileDevice() || !latestDeviceStatus || !m2nexProfiles?.[activeM2NexProfile]) return;
  const status = withPendingChanges(latestDeviceStatus);
  const current = m2nexProfiles[activeM2NexProfile];
  const macros = profileMacroTable();
  m2nexProfiles = m2nexProfiles.map((profile, index) => index === activeM2NexProfile
    ? {
        ...profile,
        dpiStages: status.dpiStages?.slice() ?? [status.dpi],
        activeDpiStage: status.activeDpiStage ?? 0,
        pollingRateHz: status.pollingRateHz,
        buttonMappings: { ...(status.buttonMappings ?? {}) },
        scrollDirection: status.scrollDirection ?? profile.scrollDirection,
        macros: macros ?? profile.macros,
      }
    : profile);
  m2nexProfileDirty = false;
  persistM2NexProfiles();
  setReadStatus(st("m2nex.saveDone", { name: current.name }));
  pushToast("success", st("m2nex.saved", { name: current.name }), st("m2nex.savedDetail"));
  emit();
}

/** Apply a complete local M2-NEX profile through the same verified setters as the individual controls. */
export async function applyM2NexProfile(index = activeM2NexProfile): Promise<void> {
  if (!isNoirProfileDevice() || !latestDeviceStatus || !m2nexProfiles?.[index]) return;
  if (hasPendingChanges()) {
    setReadStatus(st("m2nex.applyBlocked"));
    return;
  }
  if (settingInProgress) {
    setReadStatus(st("ctl.waitFlash"));
    return;
  }
  const rawClient = active as unknown as Partial<M2NexProfileClient> | null;
  if (!rawClient
    || typeof rawClient.setButtonMapping !== "function"
    || typeof rawClient.setDpiStageValue !== "function"
    || typeof rawClient.setActiveDpiStage !== "function"
    || typeof rawClient.setPollingRate !== "function"
    || typeof rawClient.setScrollDirection !== "function") {
    setReadStatus(st("m2nex.incomplete"));
    return;
  }
  const profile = m2nexProfiles[index];
  const before = latestDeviceStatus;
  activeM2NexProfile = index;
  settingInProgress = true;
  pendingStatusText = st("m2nex.applyProgress", { name: profile.name });
  readStatus = pendingStatusText;
  emit();
  try {
    // Macro references are written first, so a button assigned to Macro N
    // always points at the table just selected by this profile.
    if (profile.macros !== null) {
      if (typeof rawClient.setMacros !== "function") throw new Error("The M2-NEX macro interface is not available.");
      await rawClient.setMacros(profile.macros);
    }

    const currentMappings = before.buttonMappings ?? {};
    const options = before.buttonOptions ?? [];
    for (const [button, action] of Object.entries(profile.buttonMappings)) {
      if (button === "Left" || action.startsWith("Custom (") || action === "Unknown") continue;
      if (!options.includes(action) || currentMappings[button] === action) continue;
      pendingStatusText = `Applying ${profile.name}: ${button}…`;
      readStatus = pendingStatusText;
      emit();
      await rawClient.setButtonMapping(button, action);
    }

    const currentStages = before.dpiStages ?? [];
    for (const [stage, dpi] of profile.dpiStages.entries()) {
      if (currentStages[stage] === dpi) continue;
      pendingStatusText = `Applying ${profile.name}: DPI stage ${stage + 1}…`;
      readStatus = pendingStatusText;
      emit();
      await rawClient.setDpiStageValue(stage, dpi);
    }
    if (before.activeDpiStage !== profile.activeDpiStage) {
      pendingStatusText = `Applying ${profile.name}: active DPI stage…`;
      readStatus = pendingStatusText;
      emit();
      await rawClient.setActiveDpiStage(profile.activeDpiStage);
    }
    if (before.pollingRateHz !== profile.pollingRateHz) {
      pendingStatusText = st("m2nex.applyPolling", { name: profile.name });
      readStatus = pendingStatusText;
      emit();
      await rawClient.setPollingRate(profile.pollingRateHz);
    }
    if (profile.scrollDirection && before.scrollDirection !== profile.scrollDirection
      && typeof rawClient.setScrollDirection === "function") {
      pendingStatusText = `Applying ${profile.name}: scroll direction…`;
      readStatus = pendingStatusText;
      emit();
      await rawClient.setScrollDirection(profile.scrollDirection);
    }

    const status = await statusAfterWrite(active as SupportedClient);
    // One render for the whole success tail: the status above already flushed
    // through applyStatus, so hold the flag/toast/status-line updates together.
    batch(() => {
      applyStatus(status);
      m2nexProfileDirty = false;
      persistM2NexProfiles();
      setReadStatus(st("m2nex.applyDone", { name: profile.name }));
      pushToast("success", st("m2nex.applied", { name: profile.name }), st("m2nex.appliedDetail"));
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : st("m2nex.applyError");
    setReadStatus(message);
    pushToast("error", st("m2nex.applyFailed"), message);
  } finally {
    pendingStatusText = null;
    settingInProgress = false;
    emit();
    flushPendingDeviceModel();
  }
}

/** Stage one edited slot while preserving other macro slots in the draft. */
export function applyKsnakeMacro(slot: number, profile: KsnakeMacroProfile): void {
  if (!Number.isInteger(slot) || slot < 0 || slot >= 32) return;
  const current = stagedKsnakeMacros ?? ksnakeMacros;
  if (!current) {
    setReadStatus(st("macro.notReady"));
    emit();
    return;
  }
  const next = cloneKsnakeMacros(current);
  next[slot] = { steps: profile.steps.map((step) => ({ ...step })) };
  stagedKsnakeMacros = next;
  stageChange({
    key: KSNAKE_MACROS_KEY,
    label: `Macro ${slot + 1}`,
    command: `Save M2-NEX macro ${slot + 1}`,
    progress: `Saving M2-NEX macro ${slot + 1}…`,
    apply: async () => {
      const client = ksnakeMacroClient();
      if (!client) throw new Error("The M2-NEX macro interface is no longer connected.");
      await client.setMacros(next);
      if (active === client) {
        ksnakeMacros = cloneKsnakeMacros(next);
        stagedKsnakeMacros = null;
        if (isNoirProfileDevice() && m2nexProfiles?.[activeM2NexProfile]) {
          m2nexProfiles = m2nexProfiles.map((profile, index) => index === activeM2NexProfile
            ? { ...profile, macros: cloneKsnakeMacros(next) }
            : profile);
          persistM2NexProfiles();
        }
        emit();
      }
    },
  });
}

/** Stage the WALLHACK M-001 sensor scanning mode (HIGH/ACCEL). */
export function applySensorScanningMode(mode: "HIGH" | "ACCEL"): void {
  if (!wallhackMouseClient()) return;
  stageChange({
    key: "wallhack-scanning",
    label: `Sensor scanning ${mode}`,
    command: `Set sensor scanning to ${mode}`,
    progress: `Setting sensor scanning to ${mode}…`,
    preview: (status) => { status.sensorScanningMode = mode; },
    apply: async () => {
      const client = wallhackMouseClient();
      if (!client) throw new Error(st("ctl.gone"));
      await client.setSensorScanningMode(mode);
    },
  });
}

/** Stage the DPI-acceleration (Dynamic Sensitivity) on/off switch. */
export function applyDynamicSensitivityEnabled(enabled: boolean): void {
  if (!dynamicSensitivityClient()) return;
  stageChange({
    key: "wallhack-dynsens",
    label: `DPI acceleration ${enabled ? "on" : "off"}`,
    command: `${enabled ? "Enable" : "Disable"} DPI acceleration`,
    progress: `${enabled ? "Enabling" : "Disabling"} DPI acceleration…`,
    preview: (status) => { status.dynamicSensitivityEnabled = enabled; },
    apply: async () => {
      const client = dynamicSensitivityClient();
      if (!client) throw new Error(st("ctl.gone"));
      await client.setDynamicSensitivityEnabled(enabled);
    },
  });
}

/** Stage the active DPI-acceleration (Dynamic Sensitivity) curve mode. */
export function applyDynamicSensitivityMode(mode: "classic" | "natural" | "jump" | "custom"): void {
  if (!dynamicSensitivityClient()) return;
  stageChange({
    key: "wallhack-dynsens-mode",
    label: `DPI acceleration curve ${mode}`,
    command: `Set DPI acceleration curve to ${mode}`,
    progress: `Setting DPI acceleration curve to ${mode}…`,
    preview: (status) => { status.dynamicSensitivityMode = mode; },
    apply: async () => {
      const client = dynamicSensitivityClient();
      if (!client) throw new Error(st("ctl.gone"));
      await client.setDynamicSensitivityMode(mode);
    },
  });
}

/** Stage the WALLHACK M-001 motion-speed reporting toggle. */
export function applyDynamicSensitivitySpeedReporting(enabled: boolean): void {
  if (!wallhackMouseClient()) return;
  stageChange({
    key: "wallhack-dynsens-reporting",
    label: `Motion-speed reporting ${enabled ? "on" : "off"}`,
    command: `${enabled ? "Enable" : "Disable"} motion-speed reporting`,
    progress: `${enabled ? "Enabling" : "Disabling"} motion-speed reporting…`,
    preview: (status) => { status.dynamicSensitivitySpeedReporting = enabled; },
    apply: async () => {
      const client = wallhackMouseClient();
      if (!client) throw new Error(st("ctl.gone"));
      await client.setDynamicSensitivitySpeedReporting(enabled);
    },
  });
}

/** Stage a replacement custom DPI acceleration curve (5 points). */
export function applyCustomCurve(points: WallhackCurvePoint[]): void {
  if (!dynamicSensitivityClient()) return;
  const snapshot = points.map((point) => ({ ...point }));
  const change: PendingChange & { curve: WallhackCurvePoint[] } = {
    key: "wallhack-curve",
    curve: snapshot,
    label: "Custom DPI acceleration curve",
    command: "Write custom DPI acceleration curve",
    progress: "Writing custom DPI acceleration curve…",
    apply: async () => {
      const client = dynamicSensitivityClient();
      if (!client) throw new Error(st("ctl.gone"));
      const confirmed = await client.setCustomCurve(snapshot);
      if (wallhackCurves) {
        wallhackCurves = { ...wallhackCurves, custom: confirmed.map((p) => ({ ...p })) };
        emit();
      }
    },
  };
  stageChange(change);
}

/** Read the four Dynamic Sensitivity curve tables into the snapshot. */
export function loadWallhackCurves(): void {
  if (wallhackCurvesLoading || wallhackCurves !== null) return;
  const client = dynamicSensitivityClient();
  if (!client) {
    wallhackCurvesError = st("macro.notReady");
    emit();
    return;
  }
  wallhackCurvesLoading = true;
  wallhackCurvesError = null;
  emit();
  void (async () => {
    try {
      const curves = await client.getDynamicSensitivityCurves();
      if (dynamicSensitivityClient() !== client) return;
      wallhackCurves = curves;
      wallhackCurvesError = null;
    } catch (error) {
      wallhackCurvesError = error instanceof Error ? error.message : String(error);
    } finally {
      wallhackCurvesLoading = false;
      emit();
    }
  })();
}

/** Read the four WALLHACK M-001 macro slots into the snapshot. */
export function loadWallhackMacros(): void {
  if (wallhackMacrosLoading || wallhackMacros !== null) return;
  const client = wallhackMouseClient();
  if (!client) {
    wallhackMacrosError = st("macro.notReady");
    emit();
    return;
  }
  wallhackMacrosLoading = true;
  wallhackMacrosError = null;
  emit();
  void (async () => {
    try {
      const macros = await client.getMacros();
      if (wallhackMouseClient() !== client) return;
      wallhackMacros = macros.map((steps) => steps?.map((step) => ({ ...step, event: { ...step.event } })) ?? null);
      wallhackMacrosError = null;
    } catch (error) {
      wallhackMacrosError = error instanceof Error ? error.message : String(error);
    } finally {
      wallhackMacrosLoading = false;
      emit();
    }
  })();
}

/**
 * Stage one macro upload for the LEOBOG GM3 or the original Ninjutso Sora.
 *
 * The device answers no read for macros, so the editor is seeded from the last
 * record this session uploaded rather than from the mouse — there is nothing
 * to read back and confirm against.
 */
export function applyLeobogMacro(slot: number, name: string, steps: LeobogGm3MacroStep[]): void {
  const snapshot = steps.map((step) => ({ ...step, event: { ...step.event } }));
  stageChange({
    key: `leobog-macro-${slot + 1}`,
    label: `Macro ${slot + 1}`,
    command: `Save macro ${slot + 1}`,
    progress: `Saving macro ${slot + 1}…`,
    apply: async () => {
      const client = requireClientMethod("setMacro", "macro uploads") as unknown as {
        setMacro(slot: number, name: string, steps: LeobogGm3MacroStep[]): Promise<unknown>;
      };
      await client.setMacro(slot, name, snapshot);
    },
  });
}

/** Stage how the button bound to a Sora macro slot plays it. */
export function applyMacroPlayback(slot: number, playback: MacroPlayback): void {
  stageChange({
    key: `macro-playback-${slot + 1}`,
    label: `Macro ${slot + 1}`,
    command: `Set macro ${slot + 1} playback`,
    progress: `Setting macro ${slot + 1} playback…`,
    preview: (status) => {
      const next = macroPlaybackOf(status)?.slice();
      if (!next) return;
      next[slot] = playback;
      Object.assign(status, { macroPlayback: next });
    },
    apply: async () => {
      const client = requireClientMethod("setMacroPlayback", "macro playback") as unknown as {
        setMacroPlayback(slot: number, playback: MacroPlayback): Promise<void>;
      };
      await client.setMacroPlayback(slot, playback);
    },
  });
}

/** Stage one WALLHACK M-001 macro slot write (0-3). */
export function applyWallhackMacroSlot(slot: number, steps: WallhackMacroStep[]): void {
  const client = wallhackMouseClient();
  if (!client) {
    setReadStatus(st("macro.notReady"));
    emit();
    return;
  }
  const snapshot = steps.map((step) => ({ ...step, event: { ...step.event } }));
  stageChange({
    key: `wallhack-macro-${slot + 1}`,
    label: `Macro ${slot + 1}`,
    command: `Save WALLHACK macro ${slot + 1}`,
    progress: `Saving WALLHACK macro ${slot + 1}…`,
    apply: async () => {
      const live = wallhackMouseClient();
      if (!live) throw new Error(st("ctl.gone"));
      const confirmed = await live.setMacroSlot(slot, snapshot);
      if (wallhackMouseClient() === live) {
        wallhackMacros = (wallhackMacros ?? [null, null, null, null]).map((entry, index) =>
          index === slot ? confirmed.map((step) => ({ ...step, event: { ...step.event } })) : entry,
        );
        emit();
      }
    },
  });
}

/** Stage clearing one WALLHACK M-001 macro slot (0-3). */
export function clearWallhackMacroSlot(slot: number): void {
  const client = wallhackMouseClient();
  if (!client) {
    setReadStatus(st("macro.notReady"));
    emit();
    return;
  }
  stageChange({
    key: `wallhack-macro-${slot + 1}`,
    label: `Clear macro ${slot + 1}`,
    command: `Clear WALLHACK macro ${slot + 1}`,
    progress: `Clearing WALLHACK macro ${slot + 1}…`,
    apply: async () => {
      const live = wallhackMouseClient();
      if (!live) throw new Error(st("ctl.gone"));
      await live.clearMacroSlot(slot);
      if (wallhackMouseClient() === live) {
        wallhackMacros = (wallhackMacros ?? [null, null, null, null]).map((entry, index) =>
          index === slot ? null : entry,
        );
        emit();
      }
    },
  });
}

type RedragonMacroClient = {
  getM913Macros(): Promise<(RedragonM913Macro | null)[]>;
  setM913Macro(button: string, macro: RedragonM913Macro): Promise<void>;
  clearM913Macro(button: string): Promise<void>;
  setButtonMapping?(button: string, action: string): Promise<void>;
};

const ARESON_DEFAULT_BUTTON_ACTIONS: Readonly<Record<string, string>> = {
  Left: "Left Click",
  Right: "Right Click",
  Middle: "Middle Click",
  Back: "Backward",
  Forward: "Forward",
  DPI: "DPI Loop",
};

const aresonMacroAdapters = new WeakMap<object, RedragonMacroClient>();

function redragonMacroClient(): RedragonMacroClient | null {
  if (clientHasMethod("getM913Macros") && clientHasMethod("setM913Macro") && clientHasMethod("clearM913Macro")) {
    return active as unknown as RedragonMacroClient;
  }
  if (
    active
    && latestDeviceStatus?.ui?.aresonMacros === true
    && clientHasMethod("getMacros")
    && clientHasMethod("setMacro")
    && clientHasMethod("clearMacro")
  ) {
    const cached = aresonMacroAdapters.get(active);
    if (cached) return cached;
    const raw = active as unknown as {
      getMacros(): Promise<(RedragonM913Macro | null)[]>;
      setMacro(button: string, macro: RedragonM913Macro): Promise<void>;
      clearMacro(button: string): Promise<void>;
      setButtonMapping?(button: string, action: string): Promise<void>;
    };
    const adapter: RedragonMacroClient = {
      getM913Macros: () => raw.getMacros(),
      setM913Macro: (button, macro) => raw.setMacro(button, macro),
      clearM913Macro: (button) => raw.clearMacro(button),
      setButtonMapping: raw.setButtonMapping ? (button, action) => raw.setButtonMapping!(button, action) : undefined,
    };
    aresonMacroAdapters.set(active, adapter);
    return adapter;
  }
  return null;
}

/** Index of a button label in the snapshot's button order, or -1. */
function redragonMacroIndex(button: string): number {
  const labels = Object.keys(latestDeviceStatus?.buttonMappings ?? {});
  return labels.indexOf(button);
}

/** Read the Redragon Impact Elite per-button macro regions. */
export function loadRedragonMacros(): void {
  if (redragonMacrosLoading || redragonMacros !== null) return;
  const client = redragonMacroClient();
  if (!client) {
    redragonMacrosError = st("macro.notReady");
    emit();
    return;
  }
  redragonMacrosLoading = true;
  redragonMacrosError = null;
  emit();
  void (async () => {
    try {
      const macros = await client.getM913Macros();
      if (redragonMacroClient() !== client) return;
      redragonMacros = macros.map((macro) => macro
        ? { ...macro, events: macro.events.map((event) => ({ ...event })) }
        : null);
      redragonMacrosError = null;
    } catch (error) {
      redragonMacrosError = error instanceof Error ? error.message : String(error);
    } finally {
      redragonMacrosLoading = false;
      emit();
    }
  })();
}

/** Stage one Redragon Impact Elite macro write; saving also binds its button. */
export function applyRedragonMacro(button: string, macro: RedragonM913Macro, onApplied?: () => void): void {
  const client = redragonMacroClient();
  if (!client) {
    setReadStatus(st("macro.notReady"));
    emit();
    return;
  }
  const snapshot: RedragonM913Macro = {
    ...macro,
    events: macro.events.map((event) => ({ ...event })),
  };
  const isAreson = latestDeviceStatus?.ui?.aresonMacros === true;
  stageChange({
    key: `redragon-macro-${button}`,
    label: `${button} macro`,
    command: `Save ${button} macro`,
    progress: `Saving ${button.toLowerCase()} macro…`,
    ...(isAreson ? {
      preview: (status: MouseStatus) => {
        if (status.ui?.aresonMacros === true && status.buttonMappings) {
          status.buttonMappings = { ...status.buttonMappings, [button]: "Macro" };
        }
      },
    } : {}),
    apply: async () => {
      const live = redragonMacroClient();
      if (!live) throw new Error(st("ctl.gone"));
      await live.setM913Macro(button, snapshot);
      if (redragonMacroClient() === live) {
        if (latestDeviceStatus?.ui?.aresonMacros === true && latestDeviceStatus.buttonMappings) {
          latestDeviceStatus = {
            ...latestDeviceStatus,
            buttonMappings: { ...latestDeviceStatus.buttonMappings, [button]: "Macro" },
          };
        }
        const index = redragonMacroIndex(button);
        if (index >= 0) {
          redragonMacros = (redragonMacros ?? Array.from({ length: 16 }, () => null)).map((entry, at) =>
            at === index ? { ...snapshot, events: snapshot.events.map((event) => ({ ...event })) } : entry,
          );
        }
        emit();
      }
      onApplied?.();
    },
  }, isAreson ? { force: true } : undefined);
}

/**
 * Assign an app-library Redragon Impact Elite macro to a button: write its
 * steps into that button's region and bind the button to it. The M913 has no
 * separate macro pool, so assignment uploads a copy. Pointer-move steps have
 * no hardware encoding and are dropped (see `toHardwareMacro`).
 */
export function assignRedragonMacro(button: string, macro: RedragonM913Macro, onApplied?: () => void): void {
  applyRedragonMacro(button, macro, onApplied);
}

/** Stage clearing one Redragon Impact Elite macro region. */
export function clearRedragonMacro(button: string, onApplied?: () => void): void {
  const client = redragonMacroClient();
  if (!client) {
    setReadStatus(st("macro.notReady"));
    emit();
    return;
  }
  const isAreson = latestDeviceStatus?.ui?.aresonMacros === true;
  stageChange({
    key: `redragon-macro-${button}`,
    label: `Clear ${button} macro`,
    command: `Clear ${button} macro`,
    progress: `Clearing ${button.toLowerCase()} macro…`,
    ...(isAreson ? {
      preview: (status: MouseStatus) => {
        const fallback = ARESON_DEFAULT_BUTTON_ACTIONS[button];
        if (status.ui?.aresonMacros === true && fallback && status.buttonMappings?.[button] === "Macro") {
          status.buttonMappings = { ...status.buttonMappings, [button]: fallback };
        }
      },
    } : {}),
    apply: async () => {
      const live = redragonMacroClient();
      if (!live) throw new Error(st("ctl.gone"));
      await live.clearM913Macro(button);
      const fallback = ARESON_DEFAULT_BUTTON_ACTIONS[button];
      if (
        latestDeviceStatus?.ui?.aresonMacros === true
        && fallback
        && latestDeviceStatus.buttonMappings?.[button] === "Macro"
        && live.setButtonMapping
      ) {
        await live.setButtonMapping(button, fallback);
        if (redragonMacroClient() === live && latestDeviceStatus?.buttonMappings) {
          latestDeviceStatus = {
            ...latestDeviceStatus,
            buttonMappings: { ...latestDeviceStatus.buttonMappings, [button]: fallback },
          };
        }
      }
      if (redragonMacroClient() === live) {
        const index = redragonMacroIndex(button);
        if (index >= 0) {
          redragonMacros = (redragonMacros ?? Array.from({ length: 16 }, () => null)).map((entry, at) =>
            at === index ? null : entry,
          );
        }
        emit();
      }
      onApplied?.();
    },
  }, isAreson ? { force: true } : undefined);
}

/** Read the eight Xiaomi Mi Gaming Mouse button bindings and macro bodies. */
export function loadXiaomiMacros(): void {
  if (xiaomiMacrosLoading || xiaomiMacros !== null) return;
  const client = xiaomiMacroClient();
  if (!client) {
    xiaomiMacrosError = st("macro.notReady");
    emit();
    return;
  }
  xiaomiMacrosLoading = true;
  xiaomiMacrosError = null;
  const generation = xiaomiCacheGeneration;
  emit();
  void (async () => {
    try {
      const macros: (XiaomiMacroEvent[] | null)[] = [];
      const bindings: (XiaomiBinding | null)[] = [];
      for (let button = 0; button < 8; button++) {
        const binding = await client.readBinding(button);
        bindings.push({ ...binding });
        if (binding.mode === XIAOMI_KEY_COMBOS.MACROS_NO_DELAY || binding.mode === XIAOMI_KEY_COMBOS.MACROS_WITH_DELAY) {
          macros.push((await client.readMacro(button)).map((event) => ({ ...event })));
        } else {
          macros.push(null);
        }
      }
      // A remap landed during the scan: these reads may predate it.
      if (xiaomiMacroClient() !== client || generation !== xiaomiCacheGeneration) return;
      xiaomiMacros = macros;
      xiaomiBindings = bindings;
      xiaomiMacrosError = null;
    } catch (error) {
      // A departed client must not write its error into the current device's
      // snapshot; the new device's own load will set its state.
      if (xiaomiMacroClient() !== client) return;
      xiaomiMacrosError = error instanceof Error ? error.message : String(error);
    } finally {
      if (xiaomiMacroClient() !== client) return;
      xiaomiMacrosLoading = false;
      emit();
    }
  })();
}

function setXiaomiBinding(button: number, binding: XiaomiBinding): void {
  xiaomiBindings = (xiaomiBindings ?? [null, null, null, null, null, null, null, null]).map(
    (entry, index) => (index === button ? { ...binding } : entry),
  );
}

/** Stage a custom key-combo write for one Xiaomi button (0-7). */
export function applyXiaomiCustomCombo(button: number, modifiers: number, key: number): void {
  const client = xiaomiMacroClient();
  if (!client) {
    setReadStatus(st("macro.notReady"));
    emit();
    return;
  }
  stageChange({
    key: `xiaomi-combo-${button}`,
    label: `Button ${button + 1} combo`,
    command: `Save Xiaomi button ${button + 1} combo`,
    progress: `Saving Xiaomi button ${button + 1} combo…`,
    apply: async () => {
      const live = xiaomiMacroClient();
      if (!live) throw new Error(st("ctl.gone"));
      await live.setBinding(button, XIAOMI_KEY_COMBOS.CUSTOM_KEY_COMBO, modifiers, key);
      if (xiaomiMacroClient() === live) {
        setXiaomiBinding(button, { mode: XIAOMI_KEY_COMBOS.CUSTOM_KEY_COMBO, modifiers, key });
        emit();
      }
    },
  });
}

/** Stage a macro write for one Xiaomi button (0-7). */
export function applyXiaomiMacro(button: number, mode: number, events: readonly XiaomiMacroEvent[]): void {
  const client = xiaomiMacroClient();
  if (!client) {
    setReadStatus(st("macro.notReady"));
    emit();
    return;
  }
  const snapshot = events.map((event) => ({ ...event }));
  stageChange({
    key: `xiaomi-macro-${button}`,
    label: `Button ${button + 1} macro`,
    command: `Save Xiaomi button ${button + 1} macro`,
    progress: `Saving Xiaomi button ${button + 1} macro…`,
    apply: async () => {
      const live = xiaomiMacroClient();
      if (!live) throw new Error(st("ctl.gone"));
      await live.setMacro(button, mode, snapshot);
      if (xiaomiMacroClient() === live) {
        xiaomiMacros = (xiaomiMacros ?? [null, null, null, null, null, null, null, null]).map((entry, index) =>
          index === button ? snapshot.map((event) => ({ ...event })) : entry,
        );
        setXiaomiBinding(button, { mode, macroSize: snapshot.length * XIAOMI_MACRO_EVENT_SIZE });
        emit();
      }
    },
  });
}

/** Stage clearing the macro bound to one Xiaomi button (0-7). */
export function clearXiaomiMacro(button: number): void {
  const client = xiaomiMacroClient();
  if (!client) {
    setReadStatus(st("macro.notReady"));
    emit();
    return;
  }
  stageChange({
    key: `xiaomi-macro-${button}`,
    label: `Clear button ${button + 1} macro`,
    command: `Clear Xiaomi button ${button + 1} macro`,
    progress: `Clearing Xiaomi button ${button + 1} macro…`,
    apply: async () => {
      const live = xiaomiMacroClient();
      if (!live) throw new Error(st("ctl.gone"));
      await live.setMacro(button, XIAOMI_KEY_COMBOS.MACROS_NO_DELAY, []);
      if (xiaomiMacroClient() === live) {
        xiaomiMacros = (xiaomiMacros ?? [null, null, null, null, null, null, null, null]).map((entry, index) =>
          index === button ? null : entry,
        );
        setXiaomiBinding(button, { mode: XIAOMI_KEY_COMBOS.MACROS_NO_DELAY, macroSize: 0 });
        emit();
      }
    },
  });
}

function readCapabilities(status?: MouseStatus): DeviceCapabilities {
  const razer = activeAs<RazerHidClient>(CM()?.RazerHidClient);
  const dm = dmClient();
  const keychron = keychronNapeClient();
  return {
    canDisableSleep: dm?.canDisableSleep === true,
    angleTuningWritable: clientHasMethod("setAngleTuning") && status?.ui?.angleTuningWritable !== false,
    // A driver that publishes a stage table without the stage-write methods
    // (the classic Razer driver: writes there are deliberately unverified)
    // renders the table read-only instead of offering edits that can never
    // apply. `setDpi` alone must not count — it edits the live DPI on the
    // active stage, not the table.
    dpiStagesWritable: clientHasMethod("setDpiStageValue"),
    activeDpiStageWritable: clientHasMethod("setActiveDpiStage"),
    // Only a per-stage axes write can change one axis and keep the other: the
    // numeric `setDpiStageValue` mirrors X into Y everywhere it appears. Lamzu
    // Luna spells it `setLunaFuryDpiStageAxes`, the SteelSeries Gen 2 families
    // take the generic name.
    dpiStageAxesWritable: dpiStageAxesWriterName() !== null
      && (status?.ui?.family !== "mchose" || status.supportsSeparateDpiAxes === true),
    dpiStageColorWritable: clientHasMethod("setDpiStageColor"),
    // Any client may publish these; the two named drivers are just the ones
    // that predate the generic lookup below.
    sleepOptions: dm
      ? [...dm.getSleepOptions()]
      : keychron
        ? [...keychron.getSleepOptions()]
        : clientNumberList("getSleepOptions"),
    debounceMaxMs: dm?.getDebounceMaxMs() ?? clientNumber("getDebounceMaxMs"),
    debounceOptions: dm && "getDebounceOptions" in dm
      ? [...dm.getDebounceOptions()]
      : clientNumberList("getDebounceOptions"),
    razerSleepOptions: razer?.getSleepOptions() ?? null,
    razerLowPowerOptions: razer?.getLowPowerOptions() ?? null,
    lowPowerPollingCeiling: razer?.getLowPowerPollingCeiling() ?? null,
    teevolutionProfile: (teevolutionClient()?.getModelProfile()
      ?? C().teevolutionProfileForCid(14)) as TeevolutionProfile | null,
  };
}

async function callClientMethod(method: string, setting: string, value: unknown): Promise<void> {
  const client = requireClientMethod(method, setting) as unknown as Record<string, (next: never) => Promise<unknown>>;
  await client[method]!(value as never);
}

function stageChange(change: PendingChange, { force = false } = {}): void {
  // stagePendingChange + onPendingChanges listener + setReadStatus each emit;
  // hold them so one edit renders once.
  batch(() => {
    if (settingInProgress) {
      setReadStatus(st("ctl.waitFlash"));
      return;
    }
    if (latestDeviceStatus?.brand === "LunaFury" && change.key !== "lunafury-receiver-light") {
      const profileSwitch = change.key === "onboard-profile";
      if (!profileSwitch && latestDeviceStatus.ui?.settingsReady === false) {
        setReadStatus(st("ctl.waitingRefresh"));
        return;
      }
      // Receiver lighting is independent of the bank; other edits use the last read profile.
      const otherEdits = profileSwitch && pendingChanges().some((pending) =>
        pending.key !== "onboard-profile" && pending.key !== "lunafury-receiver-light");
      if (otherEdits || (!profileSwitch && isPendingChange("onboard-profile"))) {
        const message = st("ctl.atkPending");
        setReadStatus(message);
        pushToast("warning", message);
        return;
      }
    }
    if (gameProfileDraft) {
      const fields = gameProfileFieldsOf(change);
      if (!fields) {
        pushToast("error", st("ctl.notInGameProfile"), change.label);
        emit();
        return;
      }
      for (const field of fields) gameProfileDraft.touched.add(field);
    }
    // Reset repairs the profile cache too, so it must run even when the current
    // hardware snapshot already appears to match the factory mapping.
    // Neither does a match count while a backup that may change the value is staged.
    if (!gameProfileDraft && !gameProfileWriting && workspaceDevice(latestDeviceStatus)
      && change.group !== PROFILE_SECTOR_GROUP && !change.key.startsWith("finalmouse-name-")
      && !change.key.startsWith("finalmouse-enabled-")) change.liveTarget = liveTarget(latestDeviceStatus);
    if (workspaceFeedback && !gameProfileDraft) {
      workspaceFeedback = { ...workspaceFeedback, results: [] };
      pendingStatusText = null;
    }
    if (!force && change.key !== "ksnake-button-reset" && change.key !== "button-defaults"
      && !(latestDeviceStatus && workspaceDevice(latestDeviceStatus) && readUnavailable(latestDeviceStatus, workspaceFeedback, change.key))
      && !isPendingChange(SAVED_SETTINGS_KEY)
      && matchesDeviceStatus(change)) {
      dropPendingChange(change.key);
      setReadStatus(st("ctl.alreadyMatches", { label: change.label }));
      return;
    }
    // Once the batch requires Apply, keep it visible through a partial flash
    // or the removal of a button edit until the entire batch is cleared.
    if (change.key === RIVAL650_BUTTON_MAP_KEY || change.key === SAVED_SETTINGS_KEY) manualFlashBatch = true;
    stagePendingChange(change);
    if (gameProfileDraft) {
      emit();
      return;
    }
    if (interfacePreferences.instantFlash && !manualFlashBatch) {
      queueInstantFlash();
      emit();
      return;
    }
    const message = isAnyPreview ? "ctl.previewLabel"
      : latestDeviceStatus?.ui?.receiverOnly ? "ctl.stagedFlashReceiver" : "ctl.stagedFlash";
    setReadStatus(st(message, { label: change.label }));
  });
}

function queueInstantFlash(): void {
  if (instantFlashQueued) return;
  instantFlashQueued = true;
  window.setTimeout(() => {
    instantFlashQueued = false;
    // The preference can be switched off before this deferred callback runs.
    // In that case leave the change staged for the Apply bar.
    // The Rival 650 writes a complete mapping and always requires Apply, as does a restored backup.
    if (interfacePreferences.instantFlash && !manualFlashBatch) void flashPendingChanges();
  });
}

// Baseline serialization of the last seen device status. stageChange calls
// matchesDeviceStatus on every edit while the status object stays identical,
// so reusing it halves the serialization cost (one stringify, not two).
let matchesBaseline: { status: MouseStatus; json: string } | null = null;

function matchesDeviceStatus(change: PendingChange): boolean {
  if (!latestDeviceStatus) return false;
  if (!change.preview) return false;
  if (matchesBaseline?.status !== latestDeviceStatus) {
    matchesBaseline = { status: latestDeviceStatus, json: JSON.stringify(latestDeviceStatus) };
  }
  const preview = structuredClone(latestDeviceStatus);
  change.preview(preview);
  return JSON.stringify(preview) === matchesBaseline.json;
}

export function revertPendingChanges(): void {
  if (settingInProgress || !hasPendingChanges()) return;
  batch(() => {
    if (workspaceFeedback) {
      workspaceFeedback = { ...workspaceFeedback, results: [] };
      pendingStatusText = null;
    }
    clearPendingChanges();
    // clearPendingChanges() notifies the onPendingChanges listener, which
    // already drops stale nape assignments — but belt-and-braces here so a
    // reverted select can never linger even if that listener ever moves.
    dropStaleNapeAssignments();
    setReadStatus(st("ctl.discarded"));
  });
  flushPendingDeviceModel();
}

// A draft change is kept only if applyGameProfileSnapshot can reproduce it
// (and write back what it replaced), which means its preview must exist and
// touch nothing but game-profile fields. Changes without a preview (Logitech
// onboard profile sectors, button remaps) live outside MouseStatus entirely.
// Returns the fields the change sets, or null when it cannot be part of one.
function gameProfileFieldsOf(change: PendingChange): string[] | null {
  if (!change.preview || !latestDeviceStatus) return null;
  // Onboard macro bodies live outside MouseStatus and cannot be saved/restored
  // by game profiles even when a preview updates buttonMappings.
  if (change.key.startsWith("redragon-macro-")) return null;
  const base = withPendingChanges(latestDeviceStatus);
  const preview = structuredClone(base);
  change.preview(preview);
  return editableProfileFields(base, preview);
}

type PendingStash = {
  changes: PendingChange[];
  logitechPersistent: Map<number, string>;
  razerLayout: Map<number, string>;
  razerLayoutHypershift: Map<number, string>;
  manualFlashBatch: boolean;
};

function stashEverything(): PendingStash {
  // Set this before stashPendingChanges(): that call notifies listeners
  // synchronously, and a queued model flush must not run in that window.
  pendingChangesStashed = true;
  const logitechPersistent = new Map(stagedLogitechPersistentButtons);
  stagedLogitechPersistentButtons.clear();
  const razerLayout = new Map(stagedRazerLayoutButtons);
  stagedRazerLayoutButtons.clear();
  const razerLayoutHypershift = new Map(stagedRazerLayoutHypershiftButtons);
  stagedRazerLayoutHypershiftButtons.clear();
  const manual = manualFlashBatch;
  return {
    changes: stashPendingChanges(),
    logitechPersistent,
    razerLayout,
    razerLayoutHypershift,
    manualFlashBatch: manual,
  };
}

function restoreEverything(stash: PendingStash): void {
  manualFlashBatch = stash.manualFlashBatch;
  restorePendingChanges(stash.changes);
  stagedLogitechPersistentButtons.clear();
  for (const [controlId, encoded] of stash.logitechPersistent) stagedLogitechPersistentButtons.set(controlId, encoded);
  stagedRazerLayoutButtons.clear();
  for (const [buttonId, encoded] of stash.razerLayout) stagedRazerLayoutButtons.set(buttonId, encoded);
  stagedRazerLayoutHypershiftButtons.clear();
  for (const [buttonId, encoded] of stash.razerLayoutHypershift) {
    stagedRazerLayoutHypershiftButtons.set(buttonId, encoded);
  }
  pendingChangesStashed = false;
  flushPendingDeviceModel();
}

function overlayHeldValues(status: MouseStatus): void {
  const held = gameProfileDraft?.held;
  if (!held) return;
  if (held.hostButtons) status.hostButtons = structuredClone(held.hostButtons);
  if (held.hostBunnyHopMs !== undefined) status.hostBunnyHopMs = held.hostBunnyHopMs;
}

/**
 * The Games page edits a game profile with the device page's own cards: every
 * `apply*` they call stages into a draft that is never flashed. The user's
 * unflashed changes are set aside and come back in `endGameProfileDraft`.
 * `initial` is the saved profile, staged so the cards open on its values.
 */
export function beginGameProfileDraft(initial: GameProfileSnapshot): boolean {
  if (gameProfileDraft) endGameProfileDraft();
  const owner = getGameProfileOwner();
  if (gameProfileDraft || settingInProgress || !latestDeviceStatus || !owner) return false;
  gameProfileDraft = { owner, stash: stashEverything(), touched: new Set(), rates: {}, held: {} };
  setStatusOverlay(overlayHeldValues);
  openGameProfileDraft(initial);
  emit();
  return true;
}

// Stages a saved profile into the draft. Its fields stay part of the profile
// when the mouse now shows the saved value, including one that already matched
// (and so staged nothing); a value this mouse refused to stage is dropped
// rather than silently replaced by whatever the mouse has.
function openGameProfileDraft(initial: GameProfileSnapshot): void {
  if (!gameProfileDraft || !latestDeviceStatus) return;
  applyGameProfileSnapshot(initial);
  const preview = withPendingChanges(latestDeviceStatus);
  for (const field of matchingProfileFields(preview, initial)) gameProfileDraft.touched.add(field);
}

/** The draft as a profile: every field it differs from the mouse on, plus every field it has touched. */
export function gameProfileDraftSnapshot(): GameProfileSnapshot {
  if (!gameProfileDraft || !latestDeviceStatus) return {};
  const preview = withPendingChanges(latestDeviceStatus);
  const snapshot = draftProfileSnapshot(latestDeviceStatus, preview, gameProfileDraft.touched);
  // The rate of the connection the mouse is not on can never be flashed, so the draft keeps both itself.
  delete snapshot.pollingRateWirelessHz;
  delete snapshot.pollingRateWiredHz;
  const { wireless, wired } = gameProfileDraft.rates;
  if (wireless !== undefined) snapshot.pollingRateWirelessHz = wireless;
  if (wired !== undefined) snapshot.pollingRateWiredHz = wired;
  return snapshot;
}

/** Replaces the draft's staged values with `snapshot` (the Clear/Revert paths). */
export function resetGameProfileDraft(snapshot: GameProfileSnapshot): void {
  if (!gameProfileDraft) return;
  clearPendingChanges();
  gameProfileDraft.touched = new Set();
  gameProfileDraft.rates = {};
  gameProfileDraft.held = {};
  openGameProfileDraft(snapshot);
  emit();
}

// Set when the draft was asked to end while "Apply now" was still writing it.
let endDraftWhenWritten = false;

export function endGameProfileDraft(owner: GameProfileOwner | null = getGameProfileOwner()): void {
  if (!gameProfileDraft || gameProfileDraft.owner !== owner || !isGameProfileOwner(owner)) return;
  // The writer drops the draft's changes by key when it finishes, which would
  // take the user's own changes with it if they were put back first.
  if (gameProfileWriting) {
    endDraftWhenWritten = true;
    return;
  }
  const { stash } = gameProfileDraft;
  gameProfileDraft = null;
  endDraftWhenWritten = false;
  setStatusOverlay(null);
  restoreEverything(stash);
  emit();
}

export function isGameProfileDraftActive(): boolean {
  return gameProfileDraft !== null;
}

/**
 * Writes `snapshot` to the mouse now (a game starting or stopping). Only the
 * snapshot is flashed: the user's own unflashed edits are set aside for the
 * write and staged again afterwards. "busy" means nothing was attempted (a
 * draft is open or another write is running) and the caller should retry;
 * "unchanged" means the mouse already had every value.
 */
export async function flashGameProfileSnapshot(
  snapshot: GameProfileSnapshot,
  owner: GameProfileOwner | null = getGameProfileOwner(),
): Promise<"written" | "unchanged" | "busy" | "stale" | "failed" | "partial"> {
  if (!isGameProfileOwner(owner)) return "stale";
  if (gameProfileDraft || settingInProgress || !latestDeviceStatus) return "busy";
  if (attackSharkValuesPending(latestDeviceStatus)) return "busy";
  const writer = activeSettingsClient();
  if (writer && sharedModelApi(writer)) {
    await reconcileSharedModelBeforeWrite(writer);
    if (!isGameProfileOwner(owner) || activeSettingsClient() !== writer) return "stale";
    if (gameProfileDraft || settingInProgress || !latestDeviceStatus) return "busy";
    if (attackSharkValuesPending(latestDeviceStatus)) return "busy";
  }
  const stash = stashEverything();
  try {
    applyGameProfileSnapshot(snapshot);
    if (!isGameProfileOwner(owner)) return "stale";
    if (!hasPendingChanges()) return "unchanged";
    recordDiagnosticCommand(`Game profile: write ${Object.keys(snapshot).join(", ") || "nothing"}`);
    gameProfileWriting = true;
    let result: FlashResult;
    try {
      result = await flashPendingChanges();
    } finally {
      gameProfileWriting = false;
    }
    if (!isGameProfileOwner(owner)) return "stale";
    return result;
  } finally {
    if (isGameProfileOwner(owner)) restoreEverything(stash);
    else {
      pendingChangesStashed = false;
      flushPendingDeviceModel();
    }
  }
}

// True while a game profile is being written, so writes that would also save to
// the mouse's stored profile (HITS tuning) stay live-only.
let gameProfileWriting = false;

// What "Apply now" replaced. WebHID and session-only Bridge keys stay on the live
// object so a replacement mouse with the same descriptors is not restored. A
// stable Bridge key survives wrapper replacement when the same unit reconnects.
const gameProfileRestores = new Map<HIDDevice | string, GameProfileSnapshot>();

function gameProfileRestoreIdentity(device: HIDDevice): string | null {
  // Lightspeed endpoints are reconstructed with a new object. The slot storage
  // key keeps two paired mice apart and still finds the Apply now baseline.
  if (device instanceof SharedLightspeedDevice) return device.storageKey;
  const persistable = persistableDeviceKey(device);
  return persistable?.startsWith("bridge:") ? persistable : null;
}

function gameProfileRestoreKey(device: HIDDevice): HIDDevice | string {
  return gameProfileRestoreIdentity(device) ?? device;
}

function gameProfileRestoreForActive(): { key: HIDDevice | string; snapshot: GameProfileSnapshot } | null {
  if (!activeDevice) return null;
  const live = gameProfileRestores.get(activeDevice);
  if (live) return { key: activeDevice, snapshot: live };
  const identity = gameProfileRestoreIdentity(activeDevice);
  if (!identity) return null;
  const snapshot = gameProfileRestores.get(identity);
  return snapshot ? { key: identity, snapshot } : null;
}

function gameProfileRestoreMatchesActive(key: HIDDevice | string): boolean {
  if (!activeDevice) return false;
  if (typeof key === "string") return gameProfileRestoreIdentity(activeDevice) === key;
  return activeDevice === key;
}

function activeDeviceKey(): string | null {
  return activeDevice ? deviceStorageKey(activeDevice) : null;
}

function attackSharkValuesPending(status: MouseStatus | null | undefined): boolean {
  if (status?.ui?.family !== "attackshark") return false;
  const { valuesVerified, x11ConfigurationAvailable } = status.ui;
  return valuesVerified === false || (status.connectionType === "Wireless" && x11ConfigurationAvailable === true && !status.dpi);
}

export async function applyGameProfileDraftNow(): Promise<"written" | "busy"> {
  const device = activeDevice;
  if (!gameProfileDraft || !device || settingInProgress || !latestDeviceStatus || !hasPendingChanges()) return "busy";
  if (attackSharkValuesPending(latestDeviceStatus)) return "busy";
  const before = pickSnapshot(latestDeviceStatus, gameProfileDraftSnapshot());
  recordDiagnosticCommand(`Game profile: apply now (replacing ${Object.keys(before).join(", ") || "nothing"})`);
  // Values from before the first apply win, so a second apply still restores the originals.
  const restoreKey = gameProfileRestoreKey(device);
  gameProfileRestores.set(restoreKey, mergeSnapshots(before, gameProfileRestores.get(restoreKey) ?? {}));
  const owner = gameProfileDraft.owner;
  gameProfileWriting = true;
  let written = false;
  try {
    // A failed or partial write leaves changes staged, and a stale one went to another session.
    written = await flashStagedChanges() === "written" && !hasPendingChanges();
  } finally {
    gameProfileWriting = false;
    if (endDraftWhenWritten) endGameProfileDraft(owner);
  }
  return written ? "written" : "busy";
}

/** True when "Apply now" changed the active mouse and that has not been put back yet. */
export function hasGameProfileApplyToRestore(): boolean {
  return gameProfileRestoreForActive() !== null;
}

/**
 * Puts back what "Apply now" replaced on the active mouse; call once the draft
 * has ended. The saved values stay until a write lands, so a mouse that stayed
 * busy is tried again by the next call.
 */
let gameProfileRestoreRun: Promise<void> | null = null;

export function restoreGameProfileApply(): Promise<void> {
  gameProfileRestoreRun ??= restoreGameProfileApplyNow().finally(() => {
    gameProfileRestoreRun = null;
  });
  return gameProfileRestoreRun;
}

async function restoreGameProfileApplyNow(): Promise<void> {
  const found = gameProfileRestoreForActive();
  if (!found) return;
  const { key, snapshot: restore } = found;
  recordDiagnosticCommand(`Game profile: restore ${JSON.stringify(restore)}`);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const result = await flashGameProfileSnapshot(restore);
    if (result === "written" || result === "unchanged") {
      gameProfileRestores.delete(key);
      if (activeDevice) gameProfileRestores.delete(activeDevice);
      return;
    }
    // Another session owns the mouse now; the values stay for the next call.
    if (result === "stale") return;
    await wait(500);
    // The write goes to whichever mouse is active now, which must still be the unit these values came from.
    if (!gameProfileRestoreMatchesActive(key)) return;
  }
}

/** Writes that bypass staging must not reach the mouse while a game profile is being edited. */
function blockedByGameProfileDraft(): boolean {
  if (!gameProfileDraft) return false;
  pushToast("info", st("ctl.notInGameProfile"), st("ctl.notInGameProfileDetail"));
  return true;
}

const HAPTIC_GROUP = "logitech-haptic";
const RATCHET_GROUP = "logitech-ratchet";
const WHEEL_MODE_GROUP = "logitech-wheel-mode";
let stagedHapticIntensity: number | null = null;
let stagedHapticEnabled: boolean | null = null;
let stagedHapticBatterySaving: boolean | null = null;
let stagedWheelMode: MouseStatus["wheelMode"] = null;
let stagedSmartShift: number | null | undefined;
let stagedHiRes: boolean | null = null;
let stagedInvertScroll: boolean | null = null;

async function writeStagedHaptics(): Promise<void> {
  const client = logitechClient();
  if (!client) throw new Error(st("ctl.gone"));
  if (stagedHapticEnabled !== null) await client.setHapticEnabled(stagedHapticEnabled);
  if (stagedHapticBatterySaving !== null) await client.setHapticBatterySaving(stagedHapticBatterySaving);
  if (stagedHapticIntensity !== null) await client.setHapticIntensity(stagedHapticIntensity);
  if (stagedHapticIntensity !== null || stagedHapticEnabled === true) {
    const effect = stagedHapticEnabled === true && stagedHapticIntensity === null
      ? C().LOGITECH_HAPTIC_EFFECTS.enableConfirmation
      : C().LOGITECH_HAPTIC_EFFECTS.strengthSample;
    await client.playHapticEffect(effect).catch(() => undefined);
  }
}

async function writeStagedRatchet(): Promise<void> {
  const client = logitechClient();
  if (!client) throw new Error(st("ctl.gone"));
  if (stagedWheelMode) await client.setWheelMode(stagedWheelMode);
  if (stagedSmartShift !== undefined) await client.setSmartShiftThreshold(stagedSmartShift);
}

async function writeStagedWheelMode(): Promise<void> {
  const client = logitechClient();
  if (!client) throw new Error(st("ctl.gone"));
  if (stagedHiRes !== null) await client.setHiResScroll(stagedHiRes);
  if (stagedInvertScroll !== null) await client.setInvertScroll(stagedInvertScroll);
}

export function applyHapticIntensity(preset: LogitechHapticPreset): void {
  if (!logitechClient()) return;
  stagedHapticIntensity = C().LOGITECH_HAPTIC_PRESETS[preset];
  stageChange({
    key: "haptic-strength", group: HAPTIC_GROUP, label: `Haptics ${preset.toLowerCase()}`,
    command: `Set haptic strength to ${preset} (${stagedHapticIntensity})`,
    progress: `Setting haptic strength to ${preset.toLowerCase()}…`,
    preview: (status) => { status.hapticIntensity = C().LOGITECH_HAPTIC_PRESETS[preset]; },
    apply: writeStagedHaptics,
  });
}

export function applyHapticEnabled(enabled: boolean): void {
  if (!logitechClient()) return;
  stagedHapticEnabled = enabled;
  stageChange({
    key: "haptic-enabled", group: HAPTIC_GROUP, label: `Haptics ${enabled ? "on" : "off"}`,
    command: `Turn haptic feedback ${enabled ? "on" : "off"}`,
    progress: `Turning haptic feedback ${enabled ? "on" : "off"}…`,
    preview: (status) => { status.hapticEnabled = enabled; }, apply: writeStagedHaptics,
  });
}

export function applyHapticBatterySaving(enabled: boolean): void {
  if (!logitechClient()) return;
  stagedHapticBatterySaving = enabled;
  stageChange({
    key: "haptic-battery-saving", group: HAPTIC_GROUP,
    label: `Haptic battery saving ${enabled ? "on" : "off"}`,
    command: `Turn haptic battery saving ${enabled ? "on" : "off"}`,
    progress: `Turning haptic battery saving ${enabled ? "on" : "off"}…`,
    preview: (status) => { status.hapticBatterySaving = enabled; }, apply: writeStagedHaptics,
  });
}

export function applyWheelMode(mode: NonNullable<MouseStatus["wheelMode"]>): void {
  if (!logitechClient()) return;
  stagedWheelMode = mode;
  const wording = mode === "Freespin" ? "free-spin" : "ratchet";
  stageChange({
    key: "wheel-mode", group: RATCHET_GROUP, label: `Wheel ${wording}`,
    command: `Set the wheel to ${wording}`, progress: `Setting the wheel to ${wording}…`,
    preview: (status) => { status.wheelMode = mode; }, apply: writeStagedRatchet,
  });
}

export function applySmartShiftThreshold(threshold: number | null): void {
  if (!logitechClient()) return;
  stagedSmartShift = threshold;
  const off = threshold === null || threshold === C().LOGITECH_SMART_SHIFT_OFF;
  stageChange({
    key: "smart-shift", group: RATCHET_GROUP, label: off ? "SmartShift off" : `SmartShift ${threshold}`,
    command: off ? "Turn SmartShift off" : `Set the SmartShift threshold to ${threshold}`,
    progress: off ? "Turning SmartShift off…" : `Setting the SmartShift threshold to ${threshold}…`,
    preview: (status) => { status.smartShiftThreshold = threshold ?? C().LOGITECH_SMART_SHIFT_OFF; },
    apply: writeStagedRatchet,
  });
}

export function applyHiResScroll(enabled: boolean): void {
  if (!logitechClient()) return;
  stagedHiRes = enabled;
  stageChange({
    key: "hi-res-scroll", group: WHEEL_MODE_GROUP,
    label: `High-resolution scrolling ${enabled ? "on" : "off"}`,
    command: `Turn high-resolution scrolling ${enabled ? "on" : "off"}`,
    progress: `Turning high-resolution scrolling ${enabled ? "on" : "off"}…`,
    preview: (status) => { status.hiResScroll = enabled; }, apply: writeStagedWheelMode,
  });
}

export function applyInvertScroll(inverted: boolean): void {
  if (!logitechClient()) return;
  stagedInvertScroll = inverted;
  stageChange({
    key: "invert-scroll", group: WHEEL_MODE_GROUP,
    label: inverted ? "Scroll inverted" : "Scroll normal",
    command: `${inverted ? "Invert" : "Restore"} the scroll direction`,
    progress: `${inverted ? "Inverting" : "Restoring"} the scroll direction…`,
    preview: (status) => { status.invertScroll = inverted; }, apply: writeStagedWheelMode,
  });
}

export function applyThumbWheelInverted(inverted: boolean): void {
  if (!logitechClient()) return;
  stageChange({
    key: "thumb-wheel-invert", label: inverted ? "Thumb wheel inverted" : "Thumb wheel normal",
    command: `${inverted ? "Invert" : "Restore"} the thumb-wheel direction`,
    progress: `${inverted ? "Inverting" : "Restoring"} the thumb wheel…`,
    preview: (status) => { status.thumbWheelInverted = inverted; },
    apply: async () => {
      const client = logitechClient();
      if (!client) throw new Error(st("ctl.gone"));
      await client.setThumbWheelInverted(inverted);
    },
  });
}

export function applyFriendlyName(name: string): void {
  const trimmed = name.trim();
  if (!logitechClient() || !trimmed) return;
  stageChange({
    key: "friendly-name", label: `Name "${trimmed}"`, command: `Rename the mouse to "${trimmed}"`,
    progress: `Renaming the mouse to "${trimmed}"…`,
    preview: (status) => { status.friendlyName = trimmed; },
    apply: async () => {
      const client = logitechClient();
      if (!client) throw new Error(st("ctl.gone"));
      await client.setFriendlyName(trimmed);
    },
  });
}

/**
 * A copy-paste key that captures the settings this module knows a generic
 * `apply*` for. Reflects `latestDeviceStatus` with any pending changes
 * mirrored on top, so a key copied right after staging edits carries them,
 * except for a mouse with its own backup.
 */
export function exportProfileKey(): string | null {
  if (!latestDeviceStatus) return null;
  // A driver's own backup holds flashed values only, so the fields next to it must match it.
  return encodeProfileKey(savedSettingsOf(latestDeviceStatus) ? latestDeviceStatus : withPendingChanges(latestDeviceStatus));
}

/**
 * Stages every setting a pasted key carries, the same as if each had been
 * edited by hand — nothing is written to the device until the pending
 * changes are flashed. Rejects a key captured from a different model.
 */
export function importProfileKey(rawKey: string): void {
  const decoded = decodeProfileKey(rawKey);
  if (!decoded.ok) {
    pushToast("error", st("ctl.badKey"), decoded.error);
    return;
  }
  if (!latestDeviceStatus) {
    pushToast("error", st("ctl.noMouse"), st("ctl.noMouseDetail"));
    return;
  }
  const payload: ProfileKeyPayload = decoded.payload;
  if (!profileKeyMatchesDevice(payload, latestDeviceStatus)) {
    pushToast(
      "error",
      st("ctl.keyMismatch"),
      st("ctl.mismatchDetail", { brand: payload.brand, name: payload.name }),
    );
    return;
  }

  // The generic fields would carry this mouse's assumed defaults as if they were known.
  const saved = payload.savedSettings;
  if (typeof saved === "string" && clientHasMethod("restoreSettings")) {
    if (settingInProgress) {
      setReadStatus(st("ctl.waitFlash"));
      return;
    }
    if (gameProfileDraft) {
      pushToast("error", st("ctl.notInGameProfile"), "Saved settings");
      return;
    }
    // The backup replaces every setting, so edits staged before it have no effect left.
    clearPendingChanges();
    stageChange({
      key: SAVED_SETTINGS_KEY,
      label: "Saved settings",
      command: "Restore saved settings",
      progress: "Restoring saved settings…",
      // Edits staged after it are written on top of it.
      priority: -2,
      preview: (status) => {
        // Only what the driver reported as known; the rest of the key can be vendor defaults.
        if (payload.dpiStages?.length) {
          status.dpiStages = [...payload.dpiStages];
          status.activeDpiStage = Math.min(status.activeDpiStage ?? 0, payload.dpiStages.length - 1);
          status.dpi = payload.dpiStages[status.activeDpiStage] ?? status.dpi;
        }
        if (payload.pollingRateHz) status.pollingRateHz = payload.pollingRateHz;
      },
      apply: () => callClientMethod("restoreSettings", "saved settings", saved),
    }, { force: true });
    // A change of its own, so the flash checks the mouse again before it and a retry does not repeat the restore.
    if (typeof payload.activeDpiStage === "number") applyActiveDpiStage(payload.activeDpiStage);
    pushToast("success", st("ctl.keyImported"), st("ctl.keyImportedDetail"));
    return;
  }

  if (payload.dpiStages && payload.dpiStages.length > 0) {
    applyDpiStageCount(payload.dpiStages.length);
    payload.dpiStages.forEach((value, index) => applyDpiStageValue(index, value));
    if (typeof payload.activeDpiStage === "number") applyActiveDpiStage(payload.activeDpiStage);
  } else if (typeof payload.dpi === "number") {
    applyDpiValue(payload.dpi);
  }
  if (typeof payload.pollingRateHz === "number") applyPollingRate(payload.pollingRateHz);
  if (payload.liftOffDistance) applyLiftOffDistance(payload.liftOffDistance);
  if (payload.wheelMode) applyWheelMode(payload.wheelMode);
  if (payload.smartShiftThreshold !== undefined) applySmartShiftThreshold(payload.smartShiftThreshold ?? null);
  if (typeof payload.hiResScroll === "boolean") applyHiResScroll(payload.hiResScroll);
  if (typeof payload.invertScroll === "boolean") applyInvertScroll(payload.invertScroll);
  if (typeof payload.thumbWheelInverted === "boolean") applyThumbWheelInverted(payload.thumbWheelInverted);
  for (const zone of payload.lighting ?? []) {
    applyLighting({ mode: zone.mode, color: zone.color, color2: zone.color2, speed: zone.speed, brightness: zone.brightness }, zone.zoneIndex);
  }

  pushToast("success", st("ctl.keyImported"), st("ctl.keyImportedDetail"));
}

const PULSAR_TOGGLE_FIELDS = [
  "motionSync", "angleSnapping", "rippleControl", "performanceMode",
  "hyperMode", "turboMode", "buttonCombination", "longRangeMode",
] as const satisfies readonly PulsarToggleSetting[];

function nearestHapticPreset(intensity: number): LogitechHapticPreset {
  const presets = Object.entries(C().LOGITECH_HAPTIC_PRESETS) as [LogitechHapticPreset, number][];
  return presets.reduce((best, entry) =>
    Math.abs(entry[1] - intensity) < Math.abs(best[1] - intensity) ? entry : best)[0];
}

/**
 * Stages every value a game profile carries through the same `apply*` the
 * cards use, so it is validated and flashed like a manual edit. Applying a
 * game's profile and restoring what the mouse had before it both go through
 * here; fields the connected mouse does not have are ignored by their setter.
 */
export function applyGameProfileSnapshot(snapshot: GameProfileSnapshot): void {
  const status = latestDeviceStatus;
  if (!status) return;
  const s = snapshot;

  if (s.asymmetricLiftOff?.enabled) applyAsymmetricLiftOff(s.asymmetricLiftOff.liftOff, s.asymmetricLiftOff.landing);
  else if (s.liftOffDistance) applyLiftOffDistance(s.liftOffDistance);
  if (s.liftOffScale) applyLiftOffScale(s.liftOffScale.value);

  // DPI follows the editor the connected mouse actually has, not the shape of
  // the snapshot: a plain DPI change on a stage-aware mouse also rewrites the
  // active entry of dpiStages, so both fields can be present.
  const stageEditor = status.ui?.dpiStageEditor;
  if (stageEditor && status.dpiStages?.length) {
    if (s.dpiStages?.length) {
      if (stageEditor.countEditable === true && s.dpiStages.length !== status.dpiStages.length) {
        applyDpiStageCount(s.dpiStages.length);
      }
      s.dpiStages.forEach((value, stage) => applyDpiStageValue(stage, value));
    } else if (s.dpi != null) {
      applyDpiValue(s.dpi);
    }
    s.dpiStageColors?.forEach((color, stage) => applyDpiStageColor(stage, color));
    if (s.activeDpiStage != null) applyActiveDpiStage(s.activeDpiStage);
  } else if (s.dpi != null) {
    if (s.dpiY != null && s.dpiY !== s.dpi && status.supportsSeparateDpiAxes) applyLogitechAxisDpi(s.dpi, s.dpiY);
    else applyDpiValue(s.dpi);
  }
  if (s.pollingRateHz != null) applyPollingRate(s.pollingRateHz);
  if (gameProfileDraft) {
    if (s.pollingRateWirelessHz != null) applyGameProfilePollingRate("wireless", s.pollingRateWirelessHz);
    if (s.pollingRateWiredHz != null) applyGameProfilePollingRate("wired", s.pollingRateWiredHz);
  } else {
    // The mouse only has the rate of the connection it is on, so only that one is applied.
    const linkRate = status.connectionType === "Wireless" ? s.pollingRateWirelessHz : s.pollingRateWiredHz;
    if (linkRate != null) applyPollingRate(linkRate);
  }
  if (typeof s.hostBunnyHopMs === "number") applyHostBunnyHopMs(s.hostBunnyHopMs);
  if (s.hostButtons && hostBunnyHopSupported(status)) stageHostButtons(s.hostButtons);

  const hits = s.analogButtonTuning?.buttons;
  const liveHits = status.analogButtonTuning?.buttons;
  if (Array.isArray(hits) && hits.length === 2 && liveHits?.length === 2) {
    analogTuning = {
      mode: JSON.stringify(hits[0]) === JSON.stringify(hits[1]) ? "both" : "independent",
      left: { ...hits[0] },
      right: { ...hits[1] },
      both: { ...hits[0] },
    };
    for (const button of [0, 1] as const) {
      if (JSON.stringify(hits[button]) !== JSON.stringify(liveHits[button])) stageAnalogButton(button, { ...hits[button] });
    }
  }

  if (s.gamingSurfaceMode) applyGamingSurfaceMode(s.gamingSurfaceMode);
  if (s.lightforceSwitchMode) applyLightforceSwitchMode(s.lightforceSwitchMode);
  if (s.sensorMode) {
    if (teevolutionClient()) applyTeevolutionSensorMode(s.sensorMode);
    else applySensorMode(s.sensorMode);
  }
  if (s.powerMode) applyPowerMode(s.powerMode);
  // An Egg mouse whose 8K mode drops Motion Sync cannot take both from one
  // profile: the driver clears Motion Sync when it writes 8,000 Hz and refuses
  // to turn it back on there, so staging both would abort the flash after the
  // rate had already landed. The hardware's answer is the only one, so the
  // request follows it rather than being refused mid-flash.
  const motionSyncAt8k = status.eggMotionSyncAt8k === false
    && (s.pollingRateHz ?? status.pollingRateHz) >= 8000;
  for (const field of PULSAR_TOGGLE_FIELDS) {
    let value = s[field];
    if (typeof value !== "boolean") continue;
    if (field === "motionSync" && motionSyncAt8k) value = false;
    applyPulsarToggle(field, value);
  }
  if (s.debounceMs != null) applyPulsarValue("debounce", s.debounceMs);
  if (s.sleepTimeout != null) applyPulsarValue("sleep", s.sleepTimeout);
  if (s.deepSleepMinutes != null) applyDeepSleep(s.deepSleepMinutes);
  if (s.trackingTrajectory) applyTrackingTrajectory(s.trackingTrajectory);
  if (s.lowBatteryWarning != null) applyLowPowerThreshold(s.lowBatteryWarning);
  const pulsarPro = isA(pulsarClient(), CM()?.PulsarProHidClient);
  if (s.angleTuning != null) {
    if (pulsarPro) applyProSetting("angleTuning", s.angleTuning);
    else applyAngleTuning(s.angleTuning);
  }
  stageLunaFuryProfile(s.lunafury, status.brand === "LunaFury" ? status.lunafury : undefined, {
    buttonRate: applyLunaFuryButtonPollingRate,
    lightning: applyLunaFuryLightningMode,
    button: applyLunaFuryButtonDebounce,
    wheel: applyLunaFuryWheelGuard,
  });
  if (typeof s.wheelAcceleration === "boolean") applyProSetting("wheelAcceleration", s.wheelAcceleration);

  if (s.wheelMode) applyWheelMode(s.wheelMode);
  if (s.smartShiftThreshold !== undefined) applySmartShiftThreshold(s.smartShiftThreshold);
  if (typeof s.hiResScroll === "boolean") applyHiResScroll(s.hiResScroll);
  if (typeof s.invertScroll === "boolean") applyInvertScroll(s.invertScroll);
  if (typeof s.thumbWheelInverted === "boolean") applyThumbWheelInverted(s.thumbWheelInverted);
  if (s.hapticIntensity != null) applyHapticIntensity(nearestHapticPreset(s.hapticIntensity));
  if (typeof s.hapticEnabled === "boolean") applyHapticEnabled(s.hapticEnabled);
  if (typeof s.hapticBatterySaving === "boolean") applyHapticBatterySaving(s.hapticBatterySaving);

  if (s.ninjutsoSystemMode) applyNinjutsoSetting("system", s.ninjutsoSystemMode);
  if (typeof s.ninjutsoHyperClick === "boolean") applyNinjutsoSetting("hyper", s.ninjutsoHyperClick);
  if (s.ninjutsoOpticalEngine) applyNinjutsoSetting("optical", s.ninjutsoOpticalEngine);
  if (s.ninjutsoSlamClick) applyNinjutsoSetting("slam", s.ninjutsoSlamClick);

  if (s.performanceDuration != null) applyTeevolutionPerformanceDuration(s.performanceDuration);
  if (s.dpiLedMode != null) applyTeevolutionDpiLighting("mode", s.dpiLedMode);
  if (s.dpiLedBrightness != null) applyTeevolutionDpiLighting("brightness", s.dpiLedBrightness);
  if (s.dpiLedSpeed != null) applyTeevolutionDpiLighting("speed", s.dpiLedSpeed);
  if (s.dpiLedSleepTimeout != null) applyDpiLightingSleepTimeout(s.dpiLedSleepTimeout);

  // Handedness is deliberately not part of a game profile: the firmware
  // rewrites both main buttons to their swapped defaults when it changes, so a
  // profile could neither keep nor restore a custom mapping — see
  // GAME_PROFILE_FIELDS and applyEggLeftHanded.
  if (typeof s.slamclickFilter === "boolean") applyEggFilter("slamclick", s.slamclickFilter);
  if (typeof s.motionJitterFilter === "boolean") applyEggFilter("motionJitter", s.motionJitterFilter);
  if (s.leftSpdtMode) applyEggSpdtMode("left", s.leftSpdtMode);
  if (s.rightSpdtMode) applyEggSpdtMode("right", s.rightSpdtMode);
  if (s.eggCpiLevels != null) applyEggCpiLevels(s.eggCpiLevels);
  s.eggCpiStages?.forEach((stage, level) => applyEggCpiStage(level, stage.x, stage.y));
  if (s.eggPollingDivider != null) applyEggPollingDivider(s.eggPollingDivider);
  s.eggMulticlickFilters?.forEach((value, button) => applyEggMulticlick(button as EggButtonIndex, value));
  s.eggButtonMappings?.forEach((mapping, button) =>
    applyEggButtonMapping(button as EggButtonIndex, mapping as EggButtonMapping));
  if (s.eggLodIndex != null) applyEggLodIndex(s.eggLodIndex);
  if (s.eggAngleTuning != null) applyEggAngleTuning(s.eggAngleTuning);
  if (typeof s.eggForceMaxFps === "boolean") applyEggForceMaxFps(s.eggForceMaxFps);
  if (typeof s.eggLedLiftOffDisabled === "boolean") applyEggLedLiftOff(s.eggLedLiftOffDisabled);
  if (s.eggCpiDownshift) applyEggCpiDownshift(s.eggCpiDownshift);
  if (s.eggSmoothingTuning) applyEggSmoothingTuning(s.eggSmoothingTuning);

  for (const [button, action] of Object.entries(s.buttonMappings ?? {})) applyDeviceButtonMapping(button, action);
  // The connected mouse's own controls and options: the Naga has its own
  // control set and offers media, DPI and tilt actions the shared list lacks.
  // Only a driver that lists its controls is filtered by them: a mapping from
  // another model's profile is skipped rather than written to an id this mouse
  // may use for something else. Other clients refuse foreign controls
  // themselves, and their mappings dict is not a list of what they have (a
  // control whose read failed is just missing from it).
  const razerControls = status.razerButtonControls;
  for (const [control, mapping] of Object.entries(s.razerButtonMappings ?? {})) {
    if (razerControls && !razerControls.includes(control)) continue;
    const razerOptions: readonly string[] = status.razerButtonOptions ?? C().RAZER_BUTTON_MAPPINGS;
    if (razerOptions.includes(mapping)) {
      applyRazerButtonMapping(control as RazerButtonControl, mapping as RazerButtonMapping);
      continue;
    }
    const key = keyChordFromLabel(mapping, C().razerKeyLabel, Object.values(C().RAZER_KEY_MODIFIERS));
    if (key) applyRazerKeyMapping(control as RazerButtonControl, key);
  }

  if (s.finalmouseDongleLedMode != null) applyFinalmouseSetting("dongleLed", s.finalmouseDongleLedMode);
  if (s.finalmouseTournamentScrollMode != null) applyFinalmouseSetting("tournamentScroll", s.finalmouseTournamentScrollMode);
  if (s.finalmouseTournamentScrollTimeoutMs != null) {
    applyFinalmouseSetting("tournamentTimeout", s.finalmouseTournamentScrollTimeoutMs);
  }
  if (s.incottReceiverLedMode != null) applyIncottReceiverLed(s.incottReceiverLedMode);
  if (s.incottFireKeyTimes != null || s.incottFireKeyIntervalMs != null) {
    const times = s.incottFireKeyTimes ?? status.incottFireKeyTimes;
    const interval = s.incottFireKeyIntervalMs ?? status.incottFireKeyIntervalMs;
    if (times != null && interval != null) applyIncottFireKey(times, interval);
  }
  if (typeof s.dongleLedEnabled === "boolean"
    && withPendingChanges(status).dongleLedEnabled !== s.dongleLedEnabled) toggleDongleLed();

  const zones = s.lightingZones ?? (s.lighting ? [s.lighting] : []);
  zones.forEach((zone, zoneIndex) => {
    if (!zone.mode) return;
    applyLighting({
      mode: zone.mode,
      color: zone.color ?? undefined,
      color2: zone.color2 ?? undefined,
      speed: zone.speed ?? undefined,
      brightness: zone.brightness ?? undefined,
    }, zoneIndex);
  });
}

export async function requestHostSwitch(slot: number): Promise<void> {
  if (blockedByGameProfileDraft()) return;
  const client = logitechClient();
  if (!client) return;
  try {
    await client.requestHostSwitch(slot);
    const message = `Switch to computer ${slot + 1} requested. Press the button underneath the mouse to bring it back.`;
    setReadStatus(message);
    pushToast("info", st("ctl.switchingHost", { n: slot + 1 }), st("ctl.switchHostDetail"));
  } catch (error) {
    setReadStatus(error instanceof Error ? error.message : st("ctl.unableSwitch"));
    toastForError("Unable to request the switch", error);
  }
}

/**
 * Reads the reprogrammable controls, if the mouse has any.
 *
 * Two round-trips per control puts this well outside what the refresh poll can
 * afford, so it runs on connect and after a write. A mouse without 0x1B04
 * answers with an empty list and the card stays hidden.
 */
async function readButtons(): Promise<void> {
  const client = logitechClient();
  if (!client) {
    buttons = null;
    return;
  }
  try {
    const controls = await client.readButtons();
    buttons = controls.length > 0 ? controls : null;
  } catch {
    // A mouse that will not answer keeps the card hidden rather than showing
    // an empty one; the next connect tries again.
    buttons = null;
  }
}

const BUTTON_GROUP = "logitech-buttons";
const stagedButtonMappings = new Map<number, number>();

/**
 * Stages a remap.
 *
 * There is no preview: the controls are not part of MouseStatus, so the card
 * renders the staged mapping itself rather than mirroring it onto a status
 * snapshot. Every staged remap shares one group and is written together, in
 * the order it was staged.
 */
export function applyButtonMapping(controlId: number, targetControlId: number): void {
  if (blockedByGameProfileDraft()) return;
  if (!logitechClient()) return;
  const control = buttons?.find((candidate) => candidate.controlId === controlId);
  if (!control) return;
  if (control.mappedTo === targetControlId) {
    stagedButtonMappings.delete(controlId);
    dropPendingChange(`button-${controlId}`);
    emit();
    return;
  }
  stagedButtonMappings.set(controlId, targetControlId);
  const target = C().logitechControlName(targetControlId);
  stageChange({
    key: `button-${controlId}`,
    group: BUTTON_GROUP,
    label: `${control.name} → ${target}`,
    command: `Remap ${control.name} (0x${controlId.toString(16).padStart(4, "0")}) to ${target}`,
    progress: `Remapping ${control.name} to ${target}…`,
    apply: writeStagedButtonMappings,
  });
}

async function writeStagedButtonMappings(): Promise<void> {
  const client = logitechClient();
  if (!client) return;
  for (const [controlId, targetControlId] of stagedButtonMappings) {
    buttons = await client.setButtonMapping(controlId, targetControlId);
  }
  // Clear only after every mapping was sent. A throw part-way leaves the map
  // intact so a retry re-sends the batch instead of letting flashPendingChanges
  // drop the staged changes as if they had been written.
  stagedButtonMappings.clear();
}

const LOGI_PERSIST_GROUP = "logitech-persistent-buttons";
const stagedLogitechPersistentButtons = new Map<number, string>();

async function readPersistentButtons(status: MouseStatus): Promise<void> {
  const client = logitechClient();
  if (!client || status.logitechPersistentButtonsSupported !== true) {
    logitechPersistentButtons = null;
    return;
  }
  try {
    const entries = await client.readPersistentButtons();
    logitechPersistentButtons = entries.length > 0 ? entries : null;
  } catch {
    logitechPersistentButtons = null;
  }
}

export function applyLogitechPersistentButton(controlId: number, encoded: string, label: string): void {
  if (blockedByGameProfileDraft()) return;
  if (!logitechClient()) return;
  const entry = logitechPersistentButtons?.find((candidate) => candidate.controlId === controlId);
  if (!entry) return;
  if (encodeLogitechPersistentAction(entry) === encoded) {
    stagedLogitechPersistentButtons.delete(controlId);
    dropPendingChange(`logi-persist-${controlId}`);
    emit();
    return;
  }
  if (encoded.startsWith("custom:")) return;
  stagedLogitechPersistentButtons.set(controlId, encoded);
  stageChange({
    key: `logi-persist-${controlId}`,
    group: LOGI_PERSIST_GROUP,
    label: `${entry.name} → ${label}`,
    command: `Remap ${entry.name} (0x${controlId.toString(16).padStart(4, "0")}) to ${label}`,
    progress: `Remapping ${entry.name} to ${label}…`,
    apply: writeStagedLogitechPersistentButtons,
  });
}

async function writeStagedLogitechPersistentButtons(): Promise<void> {
  const client = logitechClient();
  if (!client) return;
  let reread = false;
  for (const [controlId, encoded] of stagedLogitechPersistentButtons) {
    const action = decodeLogitechPersistentAction(encoded);
    const updated = action
      ? await client.setPersistentButtonAction(controlId, action)
      : await client.resetPersistentButtonAction(controlId);
    if (!updated) reread = true;
    else if (logitechPersistentButtons) {
      logitechPersistentButtons = logitechPersistentButtons.map((item) => (item.controlId === controlId ? updated : item));
    }
  }
  stagedLogitechPersistentButtons.clear();
  if (reread && latestDeviceStatus) await readPersistentButtons(latestDeviceStatus);
}

export function applyLogitechPointerSpeed(speed: number): void {
  if (blockedByGameProfileDraft()) return;
  const client = logitechClient();
  if (!client) return;
  const value = Math.max(46, Math.min(511, Math.round(speed)));
  const percent = Math.round((value / 256) * 100);
  stageChange({
    key: "logitech-pointer-speed",
    label: `Pointer speed ${percent}%`,
    command: `Set pointer speed to ${value} (${percent}%)`,
    progress: `Setting pointer speed to ${percent}%…`,
    preview: (status) => { status.logitechPointerSpeed = value; },
    apply: async () => {
      await client.setPointerSpeed(value);
    },
  });
}

export function applyLogitechForceButton(index: number, force: number): void {
  if (blockedByGameProfileDraft()) return;
  const client = logitechClient();
  if (!client) return;
  const value = Math.round(force);
  stageChange({
    key: `logitech-force-${index}`,
    label: `Force threshold ${value}`,
    command: `Set force button ${index} threshold to ${value}`,
    progress: `Setting force threshold to ${value}…`,
    preview: (status) => {
      if (!Array.isArray(status.logitechForceButtons)) return;
      status.logitechForceButtons = status.logitechForceButtons.map((item) =>
        item.index === index ? { ...item, currentForce: value } : item,
      );
    },
    apply: async () => {
      await client.setForceButton(index, value);
    },
  });
}

export function applyLogitechAngleSnapping(enabled: boolean): void {
  if (blockedByGameProfileDraft()) return;
  const client = logitechClient();
  if (!client) return;
  stageChange({
    key: "logitech-angle-snapping",
    label: `Angle snapping ${enabled ? "on" : "off"}`,
    command: `Set angle snapping ${enabled ? "on" : "off"}`,
    progress: `Turning angle snapping ${enabled ? "on" : "off"}…`,
    preview: (status) => { status.angleSnapping = enabled; },
    apply: async () => {
      await client.setAngleSnapping(enabled);
    },
  });
}

type RazerLayoutClient = Pick<RazerHidClient, "readLayoutButtonActions" | "setButtonAction">;
type RazerScrollClient = Pick<
  RazerHidClient,
  "setScrollMode" | "setScrollAcceleration" | "setScrollSmartReel" | "setScrollAccelerationLevel" | "setScrollSmartReelLevel"
>;

const RAZER_LAYOUT_GROUP = "razer-layout-buttons";
const stagedRazerLayoutButtons = new Map<number, string>();
const stagedRazerLayoutHypershiftButtons = new Map<number, string>();

function razerLayoutProfile(status: MouseStatus | null): { profile?: number } {
  return typeof status?.activeProfile === "number" ? { profile: status.activeProfile } : {};
}

async function readRazerLayoutButtons(status: MouseStatus): Promise<void> {
  const client = razerClientWith("readLayoutButtonActions") as RazerLayoutClient | null;
  if (!client || !status.razerButtonLayout || status.razerButtonMappings) {
    razerLayoutButtons = null;
    razerLayoutHypershiftButtons = null;
    razerLayoutHypershiftLoading = false;
    return;
  }
  try {
    const entries = await client.readLayoutButtonActions(razerLayoutProfile(status));
    razerLayoutButtons = entries && entries.length > 0 ? entries : null;
  } catch {
    razerLayoutButtons = null;
  }
}

/** Reads the Hypershift layer (layer 1) for structured Razer button layouts on demand. */
export function loadRazerLayoutHypershiftButtons(): void {
  if (razerLayoutHypershiftLoading || razerLayoutHypershiftButtons !== null) return;
  const client = razerClientWith("readLayoutButtonActions") as RazerLayoutClient | null;
  const status = latestDeviceStatus;
  if (!client || !status?.razerButtonLayout) return;
  razerLayoutHypershiftLoading = true;
  emit();
  void (async () => {
    try {
      const entries = await client.readLayoutButtonActions({ ...razerLayoutProfile(status), layer: 1 });
      if (razerClientWith("readLayoutButtonActions") !== client) return;
      razerLayoutHypershiftButtons = entries ?? [];
    } catch {
      if (razerClientWith("readLayoutButtonActions") === client) razerLayoutHypershiftButtons = [];
    } finally {
      if (razerClientWith("readLayoutButtonActions") === client) {
        razerLayoutHypershiftLoading = false;
        emit();
      }
    }
  })();
}

export function applyRazerLayoutButton(
  buttonId: number,
  buttonLabel: string,
  encoded: string,
  actionLabel: string,
  layer: 0 | 1 = 0,
): void {
  if (blockedByGameProfileDraft()) return;
  if (!razerClientWith("setButtonAction")) return;
  const source = layer === 1 ? razerLayoutHypershiftButtons : razerLayoutButtons;
  const stagedMap = layer === 1 ? stagedRazerLayoutHypershiftButtons : stagedRazerLayoutButtons;
  const pendingKey = layer === 1 ? `razer-layout-hs-${buttonId}` : `razer-layout-${buttonId}`;
  const entry = source?.find((candidate) => candidate.control.id === buttonId);
  if (!entry) return;
  if (encodeRazerLayoutAction(entry.action, entry.label) === encoded) {
    stagedMap.delete(buttonId);
    dropPendingChange(pendingKey);
    emit();
    return;
  }
  if (encoded.startsWith("custom:")) return;
  stagedMap.set(buttonId, encoded);
  const layerSuffix = layer === 1 ? " (Hypershift)" : "";
  stageChange({
    key: pendingKey,
    group: RAZER_LAYOUT_GROUP,
    label: `${buttonLabel}${layerSuffix} → ${actionLabel}`,
    command: `Remap ${buttonLabel}${layerSuffix} (0x${buttonId.toString(16).padStart(2, "0")}) to ${actionLabel}`,
    progress: `Remapping ${buttonLabel}${layerSuffix} to ${actionLabel}…`,
    apply: writeStagedRazerLayoutButtons,
  });
}

async function writeStagedRazerLayoutButtons(): Promise<void> {
  const client = razerClientWith("setButtonAction") as RazerLayoutClient | null;
  if (!client) return;
  const baseOptions = razerLayoutProfile(latestDeviceStatus);
  for (const [buttonId, encoded] of stagedRazerLayoutButtons) {
    const action = decodeRazerLayoutAction(encoded);
    if (!action) continue;
    const updated = await client.setButtonAction(buttonId, action, { ...baseOptions, layer: 0 });
    if (razerLayoutButtons) {
      razerLayoutButtons = razerLayoutButtons.map((item) =>
        item.control.id === buttonId ? { ...item, action: updated.action, label: updated.label } : item,
      );
    }
  }
  stagedRazerLayoutButtons.clear();
  for (const [buttonId, encoded] of stagedRazerLayoutHypershiftButtons) {
    const action = decodeRazerLayoutAction(encoded);
    if (!action) continue;
    const updated = await client.setButtonAction(buttonId, action, { ...baseOptions, layer: 1 });
    if (razerLayoutHypershiftButtons) {
      razerLayoutHypershiftButtons = razerLayoutHypershiftButtons.map((item) =>
        item.control.id === buttonId ? { ...item, action: updated.action, label: updated.label } : item,
      );
    }
  }
  stagedRazerLayoutHypershiftButtons.clear();
}

export function applyRazerScrollMode(mode: RazerScrollMode): void {
  if (blockedByGameProfileDraft()) return;
  const client = razerClientWith("setScrollMode") as RazerScrollClient | null;
  if (!client) return;
  stageChange({
    key: "razer-scroll-mode",
    label: `HyperScroll ${mode}`,
    command: `Set HyperScroll mode to ${mode}`,
    progress: `Setting HyperScroll mode to ${mode}…`,
    preview: (status) => { status.razerScrollMode = mode; },
    apply: async () => {
      await client.setScrollMode(mode);
    },
  });
}

export function applyRazerScrollAcceleration(enabled: boolean): void {
  if (blockedByGameProfileDraft()) return;
  const client = razerClientWith("setScrollAcceleration") as RazerScrollClient | null;
  if (!client) return;
  stageChange({
    key: "razer-scroll-accel",
    label: `Scroll acceleration ${enabled ? "on" : "off"}`,
    command: `Set scroll acceleration ${enabled ? "on" : "off"}`,
    progress: `Turning scroll acceleration ${enabled ? "on" : "off"}…`,
    preview: (status) => { status.razerScrollAcceleration = enabled; },
    apply: async () => {
      await client.setScrollAcceleration(enabled);
    },
  });
}

export function applyRazerScrollSmartReel(enabled: boolean): void {
  if (blockedByGameProfileDraft()) return;
  const client = razerClientWith("setScrollSmartReel") as RazerScrollClient | null;
  if (!client) return;
  stageChange({
    key: "razer-scroll-smart-reel",
    label: `Smart-Reel ${enabled ? "on" : "off"}`,
    command: `Set Smart-Reel ${enabled ? "on" : "off"}`,
    progress: `Turning Smart-Reel ${enabled ? "on" : "off"}…`,
    preview: (status) => { status.razerScrollSmartReel = enabled; },
    apply: async () => {
      await client.setScrollSmartReel(enabled);
    },
  });
}

export function applyRazerScrollAccelerationLevel(level: number): void {
  if (blockedByGameProfileDraft()) return;
  const client = razerClientWith("setScrollAccelerationLevel") as RazerScrollClient | null;
  if (!client) return;
  stageChange({
    key: "razer-scroll-accel-level",
    label: `Scroll acceleration level ${level}`,
    command: `Set scroll acceleration level to ${level}`,
    progress: `Setting scroll acceleration level to ${level}…`,
    preview: (status) => { status.razerScrollAccelerationLevel = level; },
    apply: async () => {
      await client.setScrollAccelerationLevel(level);
    },
  });
}

export function applyRazerScrollSmartReelLevel(level: number): void {
  if (blockedByGameProfileDraft()) return;
  const client = razerClientWith("setScrollSmartReelLevel") as RazerScrollClient | null;
  if (!client) return;
  stageChange({
    key: "razer-scroll-smart-reel-level",
    label: `Smart-Reel sensitivity ${level}`,
    command: `Set Smart-Reel sensitivity to ${level}`,
    progress: `Setting Smart-Reel sensitivity to ${level}…`,
    preview: (status) => { status.razerScrollSmartReelLevel = level; },
    apply: async () => {
      await client.setScrollSmartReelLevel(level);
    },
  });
}

/**
 * Hands diverted buttons back to the hardware.
 *
 * Immediate rather than staged, unlike a remap. A diversion is state another
 * application left in the mouse, not a preference this user expressed, and the
 * button does nothing at all until it is cleared — staging a repair behind a
 * flash step would leave a dead button dead for no reason.
 */
export async function restoreDivertedButtons(): Promise<void> {
  const client = logitechClient();
  if (!client || settingInProgress) return;
  settingInProgress = true;
  setReadStatus(st("ctl.restoring"));
  emit();
  try {
    buttons = await client.clearButtonDiversion();
    setReadStatus(st("ctl.restored"));
  } catch (error) {
    setReadStatus(error instanceof Error ? error.message : st("ctl.unableRestore"));
  } finally {
    settingInProgress = false;
    emit();
    flushPendingDeviceModel();
  }
}

export async function selectAtkR1Profile(profile: number): Promise<void> {
  const client = activeAs<AtkHidClient>(CM()?.AtkHidClient);
  if (!client || refreshInProgress || settingInProgress) return;
  if (hasPendingChanges()) {
    setReadStatus(st("ctl.atkPending"));
    emit();
    return;
  }
  const device = activeDevice;
  settingInProgress = true;
  setReadStatus(st("ctl.atkSwitching", { n: profile }));
  emit();
  recordDiagnosticCommand(`Select ATK R1 configuration bank ${profile}`);
  try {
    await client.setR1ActiveProfile(profile);
    if (active !== client || activeDevice !== device) return;
    const status = await statusAfterWrite(client);
    if (active !== client || activeDevice !== device) return;
    applyStatus(status);
    setReadStatus(st("ctl.atkActive", { n: profile }));
  } catch (error) {
    if (active !== client || activeDevice !== device) return;
    recordDiagnosticError(error, st("ctl.atkUnableSelect"));
    setReadStatus(error instanceof Error ? error.message : st("ctl.atkUnableBank"));
  } finally {
    settingInProgress = false;
    emit();
    flushPendingDeviceModel();
  }
}

export async function applyAtkR1ButtonAction(buttonId: string, actionId: string): Promise<void> {
  const client = activeAs<AtkHidClient>(CM()?.AtkHidClient);
  if (!client || refreshInProgress || settingInProgress) return;
  if (hasPendingChanges()) {
    setReadStatus(st("ctl.atkPending"));
    emit();
    return;
  }
  const buttonIndex = ATK_R1_BUTTONS.findIndex((button) => button.id === buttonId);
  const button = ATK_R1_BUTTONS[buttonIndex];
  const action = atkButtonAction(actionId);
  if (!button || !action) return;

  const device = activeDevice;
  settingInProgress = true;
  setReadStatus(`Setting ${button.label.toLowerCase()}…`);
  emit();
  recordDiagnosticCommand(`Set ${button.label} to ${action.label}`);
  try {
    await client.setR1ButtonAssignment(buttonIndex, actionId);
    if (active !== client || activeDevice !== device) return;
    const status = await statusAfterWrite(client);
    if (active !== client || activeDevice !== device) return;
    applyStatus(status);
    setReadStatus(`${button.label} → ${action.label}`);
  } catch (error) {
    if (active !== client || activeDevice !== device) return;
    recordDiagnosticError(error, `Unable to update ${button.label.toLowerCase()}`);
    const message = error instanceof Error ? error.message : "Unable to update the button assignment.";
    setReadStatus(message);
    pushToast("error", "Button update failed", message);
  } finally {
    settingInProgress = false;
    emit();
    flushPendingDeviceModel();
  }
}

export async function applyAtkR1ButtonMacroSlot(
  buttonId: string,
  macroId: number,
  startType: number,
): Promise<void> {
  const client = activeAs<AtkHidClient>(CM()?.AtkHidClient);
  if (!client || refreshInProgress || settingInProgress) return;
  if (hasPendingChanges()) {
    setReadStatus(st("ctl.atkPending"));
    emit();
    return;
  }
  const buttonIndex = ATK_R1_BUTTONS.findIndex((button) => button.id === buttonId);
  const button = ATK_R1_BUTTONS[buttonIndex];
  if (!button) return;

  const device = activeDevice;
  settingInProgress = true;
  setReadStatus(`Binding ${button.label.toLowerCase()} to macro ${macroId + 1}…`);
  emit();
  recordDiagnosticCommand(`Bind ${button.label} to macro ${macroId + 1}`);
  try {
    await client.setR1ButtonMacroBinding(buttonIndex, macroId, startType);
    if (active !== client || activeDevice !== device) return;
    const status = await statusAfterWrite(client);
    if (active !== client || activeDevice !== device) return;
    applyStatus(status);
    setReadStatus(`${button.label} → macro ${macroId + 1}`);
  } catch (error) {
    if (active !== client || activeDevice !== device) return;
    recordDiagnosticError(error, `Unable to bind ${button.label.toLowerCase()} to macro ${macroId + 1}`);
    const message = error instanceof Error ? error.message : "Unable to bind the macro.";
    setReadStatus(message);
    pushToast("error", "Macro binding failed", message);
  } finally {
    settingInProgress = false;
    emit();
    flushPendingDeviceModel();
  }
}

export async function applyAtkR1Macro(
  buttonId: string,
  steps: readonly AtkR1MacroStepInput[],
  options: { startType: number; runCount: number; macroId: number },
): Promise<void> {
  const client = activeAs<AtkHidClient>(CM()?.AtkHidClient);
  if (!client || refreshInProgress || settingInProgress) return;
  if (steps.length < 1) return;
  const buttonIndex = ATK_R1_BUTTONS.findIndex((button) => button.id === buttonId);
  const button = ATK_R1_BUTTONS[buttonIndex];
  if (!button) return;

  const device = activeDevice;
  settingInProgress = true;
  setReadStatus(`Saving ${button.label.toLowerCase()} macro…`);
  emit();
  recordDiagnosticCommand(`Save ${button.label} macro with ${steps.length} steps`);
  try {
    await client.setR1ButtonMacro(buttonIndex, steps, options);
    if (active !== client || activeDevice !== device) return;
    const status = await statusAfterWrite(client);
    if (active !== client || activeDevice !== device) return;
    applyStatus(status);
    setReadStatus(`${button.label} macro saved`);
  } catch (error) {
    if (active !== client || activeDevice !== device) return;
    recordDiagnosticError(error, `Unable to save ${button.label.toLowerCase()} macro`);
    const message = error instanceof Error ? error.message : "Unable to save the macro.";
    setReadStatus(message);
    pushToast("error", "Macro save failed", message);
  } finally {
    settingInProgress = false;
    emit();
    flushPendingDeviceModel();
  }
}

/** Read one ATK R1 macro slot for the macro editor. */
export async function readAtkR1Macro(macroId: number): Promise<AtkR1MacroStepInput[]> {
  const client = activeAs<AtkHidClient>(CM()?.AtkHidClient);
  if (!client) throw new Error("Connect a supported ATK mouse before reading macros.");
  recordDiagnosticCommand(`Read macro slot ${macroId + 1}`);
  try {
    return await client.readR1ButtonMacro(macroId);
  } catch (error) {
    recordDiagnosticError(error, `Unable to read macro slot ${macroId + 1}`);
    throw error;
  }
}

/**
 * Empty one ATK R1 macro slot. The slot's action count goes to zero, which is
 * the empty state the vendor's own reset leaves behind; button bindings are not
 * touched, so a button that pointed at the slot simply has nothing to play.
 */
export async function clearAtkR1Macro(macroId: number): Promise<void> {
  const client = activeAs<AtkHidClient>(CM()?.AtkHidClient);
  if (!client) throw new Error("Connect a supported ATK mouse before clearing macros.");
  if (refreshInProgress || settingInProgress) return;

  const device = activeDevice;
  settingInProgress = true;
  setReadStatus(`Clearing macro slot ${macroId + 1}…`);
  emit();
  recordDiagnosticCommand(`Clear macro slot ${macroId + 1}`);
  try {
    await client.clearR1ButtonMacro(macroId);
    if (active !== client || activeDevice !== device) return;
    const status = await statusAfterWrite(client);
    if (active !== client || activeDevice !== device) return;
    applyStatus(status);
    setReadStatus(`Macro slot ${macroId + 1} cleared`);
  } catch (error) {
    if (active !== client || activeDevice !== device) return;
    recordDiagnosticError(error, `Unable to clear macro slot ${macroId + 1}`);
    const message = error instanceof Error ? error.message : "Unable to clear the macro slot.";
    setReadStatus(message);
    pushToast("error", "Macro clear failed", message);
    throw error;
  } finally {
    settingInProgress = false;
    emit();
    flushPendingDeviceModel();
  }
}

/**
 * ATK F1 Ultimate settings (sensor mode, anti-mistouch, dongle light) use the
 * shared staged flow: edits preview instantly and join the footer Apply bar
 * like every other control.
 */
export function selectAtkSensorMode(mode: number): void {
  if (!hasActiveClient()) return;
  if (!Number.isInteger(mode) || mode < 0 || mode > 2) return;
  stageChange({
    key: "atk-sensor-mode",
    label: `Sensor mode ${["Basic", "Shard", "MAX"][mode] ?? mode}`,
    command: `Set ATK sensor mode to ${mode}`,
    progress: `Setting ATK sensor mode…`,
    preview: (status) => {
      status.atkSensorMode = mode;
    },
    apply: async () => {
      await (requireClientMethod("setAtkSensorMode", "the sensor mode") as unknown as {
        setAtkSensorMode: (mode: number) => Promise<unknown>;
      }).setAtkSensorMode(mode);
    },
  });
}

export function applyAtkAntiMistouch(milliseconds: number): void {
  if (!hasActiveClient()) return;
  if (!Number.isInteger(milliseconds) || milliseconds < 0 || milliseconds > 2550) return;
  stageChange({
    key: "atk-anti-mistouch",
    label: milliseconds === 0 ? "Anti-mistouch off" : `Anti-mistouch ${milliseconds} ms`,
    command: `Set ATK anti-mistouch to ${milliseconds} ms`,
    progress: `Setting ATK anti-mistouch…`,
    preview: (status) => {
      status.atkAntiMistouchMs = milliseconds;
    },
    apply: async () => {
      await (requireClientMethod("setAntiMistouchMs", "anti-mistouch") as unknown as {
        setAntiMistouchMs: (milliseconds: number) => Promise<unknown>;
      }).setAntiMistouchMs(milliseconds);
    },
  });
}

export function selectAtkDongleLight(mode: number): void {
  if (!hasActiveClient()) return;
  if (!Number.isInteger(mode) || mode < 0 || mode > 3) return;
  stageChange({
    key: "atk-dongle-light",
    label: `Dongle light ${["Off", "Polling", "Battery", "Low battery"][mode] ?? mode}`,
    command: `Set ATK dongle light to ${mode}`,
    progress: `Setting ATK dongle light…`,
    preview: (status) => {
      status.atkDongleLight = mode;
    },
    apply: async () => {
      await (requireClientMethod("setDongleLight", "the dongle light") as unknown as {
        setDongleLight: (mode: number) => Promise<unknown>;
      }).setDongleLight(mode);
    },
  });
}

export async function pairAtkR1SePlusReceiver(): Promise<void> {
  if (blockedByGameProfileDraft()) return;
  const client = activeAs<AtkHidClient>(CM()?.AtkHidClient);
  if (!client || !isVxeR1SePlusReceiver(activeDevice) || refreshInProgress || settingInProgress) return;
  const device = activeDevice;
  settingInProgress = true;
  setReadStatus(st("ctl.pairStarting"));
  emit();
  recordDiagnosticCommand("Pair ATK R1 SE+ receiver with CID 0x02, MID 0x20");
  try {
    const current = await client.readR1ReceiverInfo();
    if (active !== client || activeDevice !== device) return;
    if (current.pairingStatus === 1) {
      if (latestDeviceStatus) latestDeviceStatus = { ...latestDeviceStatus, atkReceiver: current };
      setReadStatus(st("ctl.pairActive"));
      pushToast("info", st("ctl.pairActiveTitle"), st("ctl.pairActiveDetail"));
      return;
    }
    await client.startR1ReceiverPairing(VXE_R1_SE_PLUS_RECEIVER.cid, VXE_R1_SE_PLUS_RECEIVER.mid);
    if (active !== client || activeDevice !== device) return;
    let observedInProgress = false;
    const deadline = Date.now() + 40_000;
    while (Date.now() < deadline) {
      const receiver = await client.readR1ReceiverInfo();
      if (active !== client || activeDevice !== device) return;
      if (latestDeviceStatus) latestDeviceStatus = { ...latestDeviceStatus, atkReceiver: receiver };
      if (receiver.pairingStatus === 1) observedInProgress = true;
      setReadStatus(receiver.pairingStatus === 1
        ? st("ctl.pairProgress", { n: receiver.pairingSecondsRemaining ?? 0 })
        : observedInProgress ? st("ctl.pairChecking") : st("ctl.pairWaiting"));
      emit();
      if (receiver.pairingStatus !== 1 && observedInProgress) {
        if (receiverPairingSucceeded(receiver, observedInProgress)) {
          setReadStatus(st("ctl.pairDone"));
          pushToast("success", st("ctl.pairDoneTitle"), st("ctl.pairDoneDetail"));
          return;
        }
        throw new Error(st("ctl.pairEnded", { s: receiver.pairingStatus ?? "unknown" }));
      }
      await wait(500);
    }
    throw new Error(st("ctl.pairExpired"));
  } catch (error) {
    if (active !== client || activeDevice !== device) return;
    recordDiagnosticError(error, st("ctl.pairUnable"));
    const message = error instanceof Error ? error.message : st("ctl.pairUnable");
    setReadStatus(message);
    pushToast("error", st("ctl.pairFailed"), message);
  } finally {
    settingInProgress = false;
    emit();
    flushPendingDeviceModel();
  }
}

async function flashPause(milliseconds = FLASH_STEP_DELAY_MS): Promise<void> {
  if (interfacePreferences.reducedMotion) return;
  await wait(milliseconds);
}

export type FlashResult = "written" | "unchanged" | "busy" | "stale" | "failed" | "partial";

export async function flashPendingChanges(): Promise<FlashResult> {
  if (gameProfileDraft) return "busy";
  return flashStagedChanges();
}

/** Restore a hardware test's temporary setting even if the device lost its write acknowledgment. */
export async function flashHardwareTestSetting(owner: GameProfileOwner | null, leg: {
  currentRaw: unknown;
  targetRaw: unknown;
  stageTarget: () => void;
  stageRestore: () => void;
  read: (status: MouseStatus | null) => unknown;
  isCancelled?: () => boolean;
}): Promise<"cancelled" | "changed" | "writeNotSent" | "writeUnconfirmed" | "restoreUnconfirmed" | "readbackMismatch" | "restored" | { writeFailed: string }> {
  if (leg.isCancelled?.()) return "cancelled";
  const readVerified = (): unknown => leg.read(verifiedDeviceSettings(latestDeviceStatus));
  const baselineMatches = (): boolean => {
    const status = verifiedDeviceSettings(latestDeviceStatus);
    return status !== null && status.ui?.settingsReady !== false && leg.read(status) === leg.currentRaw;
  };
  if (!isGameProfileOwner(owner) || settingInProgress || gameProfileDraft || hasPendingChanges()
    || !baselineMatches()) return "changed";
  leg.stageTarget();
  const [temporary] = pendingChanges();
  if (!temporary) return "writeNotSent";

  let targetDispatched = false;
  const written = await flashStagedChanges(() => {
    targetDispatched = !leg.isCancelled?.() && baselineMatches();
    return targetDispatched;
  }).catch(() => "failed" as const);
  const failure = written === "failed" ? pendingStatusText : null;
  if (!targetDispatched) {
    if (isGameProfileOwner(owner) && pendingChanges().includes(temporary)) dropPendingChange(temporary.key);
    if (leg.isCancelled?.()) {
      if (isGameProfileOwner(owner)) setReadStatus(st("hw.stateStopped"));
      return "cancelled";
    }
    if (written === "failed") return "writeNotSent";
    if (isGameProfileOwner(owner)) setReadStatus(st("hw.testSettingsChanged"));
    return "changed";
  }
  const targetRead = readVerified() === leg.targetRaw;
  if (!isGameProfileOwner(owner) || settingInProgress) return "restoreUnconfirmed";
  // The failed target may still be staged. Replace only this test's own edit.
  const staged = pendingChanges();
  if (gameProfileDraft || staged.some((change) => change !== temporary)) {
    if (staged.includes(temporary)) dropPendingChange(temporary.key);
    return "restoreUnconfirmed";
  }
  leg.stageRestore();
  const [restore] = pendingChanges();
  if (!restore || restore === temporary || restore.key !== temporary.key) {
    if (restore === temporary) dropPendingChange(temporary.key);
    return "restoreUnconfirmed";
  }
  const statusBeforeRestore = latestDeviceStatus;
  const restored = await flashPendingChanges().catch(() => "failed" as const);
  if (failure && !targetRead && restored === "failed" && isGameProfileOwner(owner)
    && latestDeviceStatus !== statusBeforeRestore && readVerified() === leg.currentRaw) {
    if (pendingChanges().includes(restore)) dropPendingChange(restore.key);
    return { writeFailed: failure };
  }
  if (restored !== "written" || !isGameProfileOwner(owner) || readVerified() !== leg.currentRaw) {
    return "restoreUnconfirmed";
  }
  if (written !== "written") return failure ? { writeFailed: failure } : "writeUnconfirmed";
  return targetRead ? "restored" : "readbackMismatch";
}

/** Writes every staged change. "Apply now" calls it directly to write a game profile draft. */
async function flashStagedChanges(canWrite?: () => boolean): Promise<FlashResult> {
  const owner = getGameProfileOwner();
  if (!owner) return "stale";
  const batches = pendingChangeBatches();
  if (batches.length === 0) return "unchanged";
  if (settingInProgress) {
    flashQueued = true;
    setReadStatus(st("ctl.waitFlash"));
    return "busy";
  }
  settingInProgress = true;
  pendingBusy = true;
  const workspace = !gameProfileWriting && workspaceDevice(latestDeviceStatus);
  const targets = batches.flat();
  const wanted = workspace && latestDeviceStatus ? withPendingChanges(latestDeviceStatus) : null;
  const sector = wanted ? editedProfileEntry()?.sector : undefined;
  const previous = wanted ? latestDeviceStatus ?? undefined : undefined;
  const previousUnavailable = previous ? targets
    .filter(c => readUnavailable(previous, workspaceFeedback, c.key)).map(c => c.key) : undefined;
  const proposed = wanted ? { status: wanted, dpiSlotPlan: structuredClone(dpiSlotPlan),
    stagedProfileRates: { ...stagedProfileRates }, stagedBunnyHopMs, stagedProfileName } : undefined;
  const sent: PendingChange[] = [];
  const results: WriteResult[] = [];
  const report = wanted ? (result: WriteResult) => { results.push(result); } : undefined;
  let attempted: PendingChange[] = [];
  if (wanted) workspaceFeedback = { ...workspaceFeedback, results: [] };
  emit();
  let written = 0;
  let skipped = false;
  let unconfirmed = false;
  const slxClick = latestDeviceStatus?.finalmouseIsSlx ? slxClickDraft() : undefined;
  let appliedClick: SlxClickChange | undefined;
  let failure: string | null = null;
  // HID++ replies are matched by feature and function only, so a profile read
  // still running in the background would take the write's sector reads and
  // fail its checksum check. Let every read finish first.
  const reading = (): boolean => refreshInProgress || onboardProfilesLoading;
  if (reading()) {
    pendingStatusText = st("ctl.waitRefresh");
    readStatus = pendingStatusText;
    emit();
    const refreshDeadline = Date.now() + REFRESH_WAIT_TIMEOUT_MS;
    while (reading() && Date.now() <= refreshDeadline) await wait(25);
    if (reading()) {
      const timeout = new Error("Timed out waiting for the device refresh.");
      recordDiagnosticError(timeout, st("ctl.unableFlash"));
      failure = timeout.message;
    }
  }
  const settingsClient = activeSettingsClient();
  if (settingsClient && sharedModelApi(settingsClient) && isGameProfileOwner(owner)) {
    try {
      await reconcileSharedModelBeforeWrite(settingsClient);
      if (!isGameProfileOwner(owner) || activeSettingsClient() !== settingsClient) {
        endDeviceWrite();
        pendingBusy = false;
        return "stale";
      }
    } catch (error) {
      recordDiagnosticError(error, st("ctl.unableFlash"));
      failure = error instanceof Error ? error.message : "Unable to flash the staged changes.";
    }
  }
  try {
    for (const group of batches) {
      if (failure) break;
      const writer = group[group.length - 1];
      if (!writer) continue;
      pendingStatusText = `${writer.progress} (${written + 1} of ${batches.length})`;
      readStatus = writer.progress;
      emit();
      await flashPause();
      if (!isGameProfileOwner(owner)) break;
      batch(() => {
        for (const change of group) recordDiagnosticCommand(change.command);
      });
      if (!isGameProfileOwner(owner)) break;
      if (canWrite?.() === false) {
        skipped = true;
        break;
      }
      // Do not start even the unrelated first write of an obsolete batch.
      if (targetChanged(targets, latestDeviceStatus)) throw new Error(st("ws.profileChanged"));
      if (wanted && (!latestDeviceStatus || workspaceFeedback?.stale
        || !verifiedDeviceSettings(latestDeviceStatus))) throw new Error(st("ws.stale"));
      if (workspace === "superstrike" && latestDeviceStatus?.deviceMode !== "Host"
        && group.some(c => ["dpi", "polling-rate", "lift-off-distance", "logitech-host-bunny-hop"].includes(c.key))) {
        throw new Error(st("ws.switchHost"));
      }
      attempted = group;
      await writer.apply(report);
      if (!isGameProfileOwner(owner)) break;
      sent.push(...group);
      attempted = [];
      if (writer === slxClick) {
        // Travel needs the new lock now. Keep the draft until the final poll.
        appliedClick = slxClick;
        slxClick.sent = slxClick.target;
        if (slxClick.readback) acceptSlxClick(slxClick.readback);
      } else {
        batch(() => {
          for (const change of group) dropPendingChange(change.key);
        });
      }
      written += group.length;
    }
  } catch (error) {
    recordDiagnosticError(error, st("ctl.unableFlash"));
    const name = (error as { name?: string } | null)?.name;
    unconfirmed = !!slxClick?.verify && name === "FinalmouseClickUnconfirmed";
    if (unconfirmed && slxClick) slxClick.sent = slxClick.target;
    failure = unconfirmed ? st("tmr.unconfirmed")
      : slxClick && name === "FinalmouseClickMismatch" ? st("tmr.mismatch")
      : error instanceof Error ? error.message : "Unable to flash the staged changes.";
  }
  if (written || !skipped) await flashPause(FLASH_SETTLE_MS);
  const client = !skipped && isGameProfileOwner(owner) ? activeSettingsClient() : null;
  const freshX3 = workspaceDevice(latestDeviceStatus) === "attack-shark-x3" && !!client && hasX3Readback(client);
  const status = client ? await (freshX3
    ? client.readX3Configuration().then(read => reconcileSharedModelAfterRead(client, read))
    : statusAfterWrite(client)).catch(() => null) : null;
  if (isGameProfileOwner(owner)) {
    if (status) applyStatus(status);
    if (appliedClick) {
      const matches = status && status.finalmouseProfileActive === appliedClick.initial.finalmouseProfileActive
        && matchesDeviceStatus(appliedClick);
      if (appliedClick.readback && status && !matches) {
        // A newer poll supersedes command 31, even if a later write also failed.
        updateSlxTravelBaseline(appliedClick.initial);
        unconfirmed = status.finalmouseClickIntentL == null || status.finalmouseClickIntentR == null;
        failure = st(unconfirmed ? "tmr.unconfirmed" : "tmr.mismatch");
        written--;
      } else if (appliedClick.readback || matches || !isPendingChange("finalmouse-tmr")) {
        // Without a matching poll, retain an ordinary click alongside failed
        // travel so a later refresh can reconcile the two on retry.
        if (!appliedClick.readback && status && matches) updateSlxTravelBaseline(status);
        dropPendingChange(appliedClick.key);
      }
    }
    if (unconfirmed && slxClick?.verify && status && isPendingChange(slxClick.key)
      && status.finalmouseProfileActive === slxClick.initial.finalmouseProfileActive
      && matchesDeviceStatus(slxClick)) {
      // The status poll can receive a late reply. The write loop stopped at
      // this entry, so no later travel or unrelated edit has been sent.
      acceptSlxClick(status);
      dropPendingChange(slxClick.key);
      written++;
      failure = hasPendingChanges() ? `${st("tmr.confirmed")} · ${st("pend.region")}` : null;
    }
  }
  if (wanted && isGameProfileOwner(owner) && !skipped) {
    // A late confirmation can leave later edits unsent without a failed receipt.
    // Keep the rest of the batch visible until the user retries or discards it.
    if (failure && hasPendingChanges() && interfacePreferences.instantFlash) manualFlashBatch = true;
    // Successful sends, independent replies, and stored writes have different
    // meanings. A HITS writer records each live side and its storage leg itself.
    const uncertain = new Set(workspaceFeedback?.uncertain);
    for (const change of [...sent, ...attempted]) {
      const { key } = change;
      const receipt = results.find(result => result.key === key);
      if (change.group === ANALOG_BUTTON_GROUP) {
        // A subsequent profile operation may have replaced the working values
        // since the driver's immediate button read. Keep storage independent.
        if (receipt?.outcome === "confirmed" && status) {
          if (liveTarget(status) !== liveTarget(wanted)) receipt.outcome = "sent";
          else if (checkWrite(change, wanted, status) === "different") {
            receipt.outcome = "different";
            failure ??= st("ws.different");
            if (sent.includes(change)) written = Math.max(0, written - 1);
          }
        }
        continue;
      }
      if (receipt) continue;
      const target = destination(change, sector);
      const verifiedClick = change === slxClick && !!slxClick.readback && !status;
      const incomplete = attempted.includes(change) || (change === slxClick && isPendingChange(key));
      let outcome: WriteResult["outcome"];
      if (incomplete && !(change === slxClick && unconfirmed && !isPendingChange(key))) {
        outcome = change === slxClick && unconfirmed ? "sent" : "failed";
      } else if (change.group === PROFILE_SECTOR_GROUP) {
        // writeActiveProfile reads and compares the bytes for the target sector.
        outcome = "saved";
      } else if (verifiedClick || (change === slxClick && slxClick.verify && !isPendingChange(key))) {
        outcome = "confirmed";
      } else {
        outcome = checkWrite(change, wanted, status, freshX3);
        if (workspace === "attack-shark-x3" && outcome === "different") {
          // Keep rejected edits available for an explicit retry.
          stagePendingChange(change);
          manualFlashBatch = true;
        }
      }
      if (outcome === "different" && !failure) {
        failure = st("ws.different");
        written = Math.max(0, written - 1);
      }
      if (!isAnyPreview && workspace === "attack-shark-x3" && !freshX3) uncertain.add(key);
      else if (!isAnyPreview && wanted.brand === "Finalmouse" && !readback(wanted)
        && !(change === slxClick && slxClick.verify && status?.finalmouseClickIntentL != null && status.finalmouseClickIntentR != null)
        && outcome !== "confirmed") uncertain.add(key);
      else uncertain.delete(key);
      results.push({ ...target, outcome });
    }
    if (!results.length && failure) results.push({ key: "write", destination: "live", outcome: "failed" });
    if (!status) lastRenderedStatusKey = null;
    workspaceFeedback = {
      results: isAnyPreview ? results.map(r => r.outcome === "failed" ? r : { ...r, outcome: "preview" }) : results,
      stale: !status && !isAnyPreview,
      uncertain: [...uncertain],
      proposed,
      previous,
      previousUnavailable,
    };
  }
  endDeviceWrite();
  pendingBusy = false;
  if (!isGameProfileOwner(owner)) {
    flashQueued = false;
    return "stale";
  }
  if (failure) {
    flashQueued = false;
    pendingStatusText = failure;
    setReadStatus(failure);
    const partial = written > 0 || results.some(r => r.outcome === "confirmed" || r.outcome === "saved");
    if (results.some(r => r.key === "hits" && r.outcome === "failed")) pushToast("warning", st("ws.partial"), failure);
    else if (unconfirmed) pushToast("warning", failure);
    else pushToast("error", st("ctl.flashFailed"), failure);
    return partial ? "partial" : "failed";
  }
  if (skipped) {
    flashQueued = false;
    pendingStatusText = null;
    return "unchanged";
  }
  if (flashQueued) {
    flashQueued = false;
    if (hasPendingChanges()) {
      const result = await flashStagedChanges();
      return written > 0 && result === "failed" ? "partial" : result;
    }
  }
  pendingStatusText = null;
  const receiverOnly = latestDeviceStatus?.ui?.receiverOnly === true;
  const flashed = slxClick?.verify && isAnyPreview ? st("ctl.previewLabel", { label: slxClick.label })
    : slxClick?.verify && written === 1 ? st("tmr.confirmed")
    : written === 1
    ? st(receiverOnly ? "ctl.flashedOneReceiver" : "ctl.flashedOne")
    : st(receiverOnly ? "ctl.flashedManyReceiver" : "ctl.flashedMany", { n: written });
  if (wanted) {
    const sentOnly = results.some(r => r.outcome === "sent");
    setReadStatus(st(isAnyPreview ? "ws.preview" : sentOnly ? "ws.sent" : "ws.applied"));
  } else {
    setReadStatus(flashed);
    pushToast("success", flashed);
  }
  track("pending_changes_applied", { change_count: written });
  return "written";
}

function endDeviceWrite(): void {
  batch(() => {
    settingInProgress = false;
    const retryProfiles = onboardReloadDeferred && onboardProfiles === null && !onboardProfilesLoading;
    onboardReloadDeferred = false;
    syncProfileDerivedState();
    emit();
    if (retryProfiles) void reloadOnboardProfiles();
  });
  flushPendingDeviceModel();
}
let localeTableRevision = 0;
let prefsSaveWarned = false;
function saveInterfacePreferences(): void {
  const saved = persistInterfacePreferences(localStorage, interfacePreferences);
  // The in-memory value still applies for this session; warn once that a
  // reload will lose it. Hardcoded English like the other edge-path toasts.
  if (!saved && !prefsSaveWarned) {
    prefsSaveWarned = true;
    pushToast("warning", "Settings will not be saved", "This browser blocked storage, so the change applies until reload.");
  }
  emit();
}

function currentSelectedDeviceModel(status: MouseStatus | null | undefined): string | null {
  const family = sharedModelFamilyOf(status);
  if (!family) return null;
  if (pendingDeviceModel && pendingDeviceModel.device === activeDevice && pendingDeviceModel.family === family) {
    return pendingDeviceModel.modelName;
  }
  return loadSelectedDeviceModel(family, activeDeviceRecordKey());
}

function rememberSelectedDeviceModel(family: string, modelName: string | null, recordKey: string | null): void {
  const saved = saveSelectedDeviceModel(family, modelName, recordKey);
  if (!saved && !prefsSaveWarned) {
    prefsSaveWarned = true;
    pushToast("warning", "Settings will not be saved", "This browser blocked storage, so the change applies until reload.");
  }
}

function stagedEditsBlockModelChange(): boolean {
  return hasPendingChanges() || gameProfileDraft !== null || pendingChangesStashed;
}

function flushPendingDeviceModel(): void {
  if (!pendingDeviceModel || settingInProgress || refreshInProgress || activationInProgress || stagedEditsBlockModelChange()) return;
  const pending = pendingDeviceModel;
  pendingDeviceModel = null;
  // Keep the identity check: applying the choice to a replacement mouse would be incorrect.
  // The preference is already stored under the original record key captured when queueing.
  if (pending.device !== activeDevice) {
    emit();
    return;
  }
  setDeviceModel(pending.family, pending.modelName);
}

export function setDeviceModel(family: string, modelName: string | null): void {
  if (settingInProgress) return;
  // Staged writes capture the active model's protocol. Switching models first
  // would leave Apply calling a callback the new model cannot run.
  if (stagedEditsBlockModelChange()) {
    setReadStatus(st("prof.ops.pendingBlock"));
    emit();
    return;
  }
  if (refreshInProgress || activationInProgress) {
    const recordKey = activeDeviceRecordKey();
    pendingDeviceModel = { family, modelName, device: activeDevice, recordKey };
    rememberSelectedDeviceModel(family, modelName, recordKey);
    emit();
    return;
  }
  // A newer accepted choice supersedes any leftover queue for this controller.
  pendingDeviceModel = null;
  const recordKey = activeDeviceRecordKey();
  const previousModelName = loadSelectedDeviceModel(family, recordKey);
  rememberSelectedDeviceModel(family, modelName, recordKey);
  const client = active;
  if (client && "setSharedModel" in client && typeof (client as { setSharedModel?: unknown }).setSharedModel === "function") {
    const sharedModelClient = client as { setSharedModel: (model: string | null) => void };
    // Call through the client so class methods keep `this`.
    sharedModelClient.setSharedModel(modelName || null);
    appliedSharedModel = { client, model: modelName || null };
    if (!settingInProgress && !refreshInProgress && !activationInProgress) {
      const device = activeDevice;
      refreshInProgress = true;
      emit();
      void (async () => {
        try {
          const status = await reconcileSharedModelAfterRead(client, await client.readStatus());
          if (active !== client || activeDevice !== device) return;
          dpiOptions = await client.getDpiOptions();
          recordDeviceStatus(client.device, status);
          capabilities = readCapabilities(status);
          applyStatus(status);
        } catch (error) {
          if (active === client && activeDevice === device) {
            // The driver already switched. Put the last confirmed model back so
            // later writes do not run against the previous model's status.
            sharedModelClient.setSharedModel(previousModelName);
            appliedSharedModel = { client, model: previousModelName };
            rememberSelectedDeviceModel(family, previousModelName, recordKey);
            toastForError(st("ctl.reading", { name: modelName || statusNameForClient(client) }), error);
          }
        } finally {
          refreshInProgress = false;
          emit();
          flushPendingDeviceModel();
        }
      })();
      return;
    }
  }
  if (latestDeviceStatus) {
    const effective = applySharedModelOverride(
      latestDeviceStatus,
      currentSelectedDeviceModel(latestDeviceStatus),
    ) ?? latestDeviceStatus;
    const withPending = withPendingChanges(effective);
    const battery = withPending.batteryPercent;
    const charging = batteryMode(withPending.batteryState) === "charging" ? "⚡" : "";
    setPageTitle(battery === null ? withPending.name : `${charging}${battery}% - ${withPending.name}`);
    if (activeDevice) {
      recordDeviceStatus(activeDevice, effective);
      const detail = `${effective.brand} · ${connectionText(interfacePreferences.locale, connectionLink(effective), "ctl.connected")}`;
      const profileDeviceId = `${latestDeviceStatus.brand}:${latestDeviceStatus.name}`;
      const profileDeviceName = latestDeviceStatus.name;
      sidebarDevices = sidebarDevices.map((entry) => (entry.selected && entry.kind !== "keyboard"
        ? { ...entry, name: effective.name, detail, profileDeviceId, profileDeviceName }
        : entry));
    }
  }
  emit();
}

export function setPreference<K extends keyof InterfacePreferences>(
  key: K,
  value: InterfacePreferences[K],
): void {
  interfacePreferences = { ...interfacePreferences, [key]: value };
  saveInterfacePreferences();
  // Locale tables load lazily; re-render once the table arrives so a switch
  // never sticks on English fallback strings. The revision bump refreshes
  // memoized components whose text depends on table contents.
  if (key === "locale" && value !== "en") {
    void ensureDisplayLocale(value as InterfaceLocale).then(() => {
      localeTableRevision += 1;
      emit();
    });
  }
}

/** Re-render subscribers without changing state (e.g. after a lazy asset
    needed by the current preferences resolves). */
export function refreshInterface(): void {
  emit();
}

export function setInterfaceTheme(value: string): void {
  setPreference("theme", value as InterfaceTheme);
}

export function resetInterfacePreferences(): void {
  interfacePreferences = { ...DEFAULT_INTERFACE_PREFERENCES };
  saveInterfacePreferences();
}

export function toggleSidebar(): void {
  sidebarHidden = !sidebarHidden;
  emit();
}

export function openInterfaceSettings(): void {
  interfaceSettingsOpen = true;
  void loadPreviewEntries();
  emit();
}

export function closeInterfaceSettings(): void {
  interfaceSettingsOpen = false;
  emit();
}

export function setWorkspaceTab(tab: WorkspaceTab): void {
  activeWorkspaceTab = tab;
  // A command confirmation belongs to the tab it was made on; an error stays until the next command.
  if (keyboardStatusText && [st("kb.updated"), st("kb.sent"), st("kb.writeOnly"), st("common.done"), st("kb.m484.keymapSubmitted")].includes(keyboardStatusText)) keyboardStatusText = null;
  emit();
}

export function setDiagnosticsOpen(open: boolean): void {
  diagnosticsOpen = open;
  if (open) renderDeviceDiagnostics(latestDiagnosticStatus);
  emit();
}

function batteryMode(state: MouseStatus["batteryState"]): BatteryMode | null {
  if (state === "Charging" || state === "Charging slowly" || state === "Almost full") return "charging";
  if (state === "Discharging") return "discharging";
  return null;
}

export function batteryDetail(status: MouseStatus, locale: InterfaceLocale = "en"): string {
  const voltage = status.batteryVoltageMv ? `${(status.batteryVoltageMv / 1000).toFixed(3)} V` : null;
  const lead = batteryNeedsCharging(status.batteryPercent, status.batteryState) ? t(locale, "bat.needsCharging") : null;
  const withVoltage = (detail: string): string => [lead, detail, voltage].filter(Boolean).join(" · ");
  if (status.batteryPercent === null) return withVoltage(batteryStateText(locale, status.batteryState));
  if (status.batteryState === "Full") return withVoltage(t(locale, "bat.full"));
  const mode = batteryMode(status.batteryState);
  if (!mode) return withVoltage(batteryStateText(locale, status.batteryState));
  const state = batteryStateText(locale, status.batteryState);
  const estimate = batteryEstimateText(status, locale);
  return withVoltage(estimate ? `${state} · ${estimate}` : state);
}

/**
 * How long the battery should last or take to fill, from this device's own
 * history once there is enough of it. Until then a mouse with a known rated
 * life shows how long the charge would last at that rate.
 */
export function batteryEstimateParts(
  status: MouseStatus,
  locale: InterfaceLocale = "en",
): { time: string; label: string } | null {
  if (status.batteryPercent === null || status.batteryState === "Full") return null;
  const mode = batteryMode(status.batteryState);
  if (!mode) return null;
  const now = Date.now();
  const samples = cachedBatterySamples(localStorage, status.name, now);
  const estimate = estimateBatteryTime(samples, status.batteryPercent, mode, now)
    ?? estimateBatteryTime(samples, status.batteryPercent, mode, now, HISTORY_ESTIMATE_MAX_AGE_MS);
  if (estimate) return { time: estimate, label: mode === "charging" ? t(locale, "bat.untilFull") : t(locale, "bat.remaining") };
  const ratedLife = mode === "discharging" ? ratedBattery(status.name) : null;
  const rated = ratedLife ? estimateFromRatedLife(status.batteryPercent, ratedLife, status.pollingRateHz) : null;
  return rated ? { time: rated, label: t(locale, "bat.remainingRated") } : null;
}

export function batteryEstimateText(status: MouseStatus, locale: InterfaceLocale = "en"): string | null {
  const parts = batteryEstimateParts(status, locale);
  return parts ? `${parts.time} ${parts.label}` : null;
}

function diagnosticErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function recordDiagnosticCommand(command: string): void {
  lastDiagnosticCommand = command;
  markHidActivity(command, { keyboard: activeKeyboard !== null });
  lastDiagnosticError = null;
  renderDeviceDiagnostics(latestDiagnosticStatus);
}

/** Numeric ids plus driver brand for analytics: never free-text names or serials. */
function activeDeviceFacts(): { vendorId: number; productId: number; brand: string } | undefined {
  return activeDevice
    ? { vendorId: activeDevice.vendorId, productId: activeDevice.productId, brand: latestDeviceStatus?.brand ?? "Unknown" }
    : undefined;
}

const recordedKeyboardErrors = new WeakSet<Error>();

function recordDiagnosticError(error: unknown, fallback: string, report = true): void {
  if (report) track("device_error", { ...deviceProps(activeDeviceFacts()), ...scrubError(error) });
  if (error instanceof Error && recordedKeyboardErrors.has(error)) return;
  const message = diagnosticErrorMessage(error, fallback);
  lastDiagnosticError = activeKeyboard ? keyboardErrorText(message) : message;
  markHidActivity(lastDiagnosticError, { failed: true, keyboard: activeKeyboard !== null });
  renderDeviceDiagnostics(latestDiagnosticStatus);
}

function configureProfileCapture(status: MouseStatus | null): void {
  const profileClient = status?.brand === "Logitech" ? logitechClient() : null;
  const formatId = status?.onboardProfileFormat?.id ?? null;
  setCaptureContext({
    device: activeDevice ? describeHidDevice(activeDevice) : status?.name ?? null,
    profileFormat: status?.onboardProfileFormat
      ? `${status.onboardProfileFormat.id} · ${status.onboardProfileFormat.name}`
      : null,
    profiles: profileClient && formatId !== null
      ? {
        read: async () => (await profileClient.readOnboardProfiles())
          .map((profile) => ({ sector: profile.sector, bytes: profile.raw })),
        readVerification: async () => {
          const verification = await profileClient.readOnboardProfileVerification();
          return {
            ...verification,
            profiles: verification.profiles.map((profile) => ({
              sector: profile.sector,
              enabled: profile.enabled,
              isCurrent: profile.isCurrent,
              crcValid: profile.crcValid,
              decoded: {
                name: profile.name,
                dpiStages: profile.dpiStages,
                defaultDpiIndex: profile.defaultDpiIndex,
                reportRateWireless: profile.reportRateWireless,
                reportRateWired: profile.reportRateWired,
                angleSnapping: profile.angleSnapping,
                powerSaveTimeoutSeconds: profile.powerSaveTimeoutSeconds,
                powerOffTimeoutSeconds: profile.powerOffTimeoutSeconds,
                bunnyHoppingMs: profile.bunnyHoppingMs,
              },
              bytes: profile.raw,
            })),
          };
        },
        describeOffset: (offset) => C().describeOffset(formatId, offset),
        reproduce: (before, after) => C().reproduceProfile(before, after, formatId),
      }
      : null,
    writeProbe: profileClient === null
      ? null
      : C().supportsProfileWriteProbe(formatId)
        ? {
          supported: true,
          reason: `Run the guarded write probe for profile format ${formatId}`,
          prepare: () => profileClient.prepareProfileContentWriteProbe(),
          run: (backup: Parameters<LogitechHidppClient["runProfileContentWriteProbe"]>[0]) =>
            profileClient.runProfileContentWriteProbe(backup),
        }
        : {
          supported: false,
          reason: formatId === null
            ? "This Logitech mouse does not report an onboard-profile format"
            : `The guarded write probe does not support profile format ${formatId}`,
        },
  });
}

function serializeCollection(collection: HIDCollectionInfo): object {
  return {
    usagePage: `0x${formatHex(collection.usagePage, 4)}`,
    usage: `0x${formatHex(collection.usage, 4)}`,
    inputReports: collection.inputReports.map((report) => `0x${formatHex(report.reportId)}`),
    outputReports: collection.outputReports.map((report) => `0x${formatHex(report.reportId)}`),
    featureReports: collection.featureReports.map((report) => `0x${formatHex(report.reportId)}`),
    children: collection.children.map(serializeCollection),
  };
}

function renderDeviceDiagnostics(status: MouseStatus | null): void {
  configureProfileCapture(status);
  if (!diagnosticsOpen) return;

  const bundle = collectDiagnosticsSnapshot(status);
  if (!bundle) {
    diagnosticsView = {
      overview: [],
      snapshot: "Connect a mouse to collect diagnostics.",
      reads: "",
      downloadReady: false,
      downloadStatus: diagnosticDownloadStatus,
    };
    emit();
    return;
  }
  diagnosticsView = {
    overview: bundle.overview,
    snapshot: JSON.stringify(bundle.snapshot, null, 2),
    reads: renderReadTable(),
    downloadReady: true,
    downloadStatus: diagnosticDownloadStatus,
  };
  emit();
}

function keyboardDiagnostics(
  keyboard: KeyboardClient,
  identity: KeyboardIdentityView | null,
  polling: KeyboardPollingView | null,
): { overview: Array<[string, string]>; snapshot: Record<string, unknown> } {
  const { device } = keyboard;
  const overview: Array<[string, string]> = [
    ["Driver", `${keyboard.brand} · ${keyboard.family}`],
    ["Firmware", identity?.firmwareVersion ?? "Not reported"],
    ["VID / PID", `0x${formatHex(device.vendorId, 4)} / 0x${formatHex(device.productId, 4)}`],
    ["Build", BUILD_LABEL],
    ["Last command", lastDiagnosticCommand ?? "None"],
  ];
  if (lastDiagnosticError) overview.push(["Last error", lastDiagnosticError]);
  return {
    overview,
    snapshot: {
      app: { build: BUILD_LABEL, userAgent: navigator.userAgent },
      driver: {
        brand: keyboard.brand,
        family: keyboard.family,
        readOk: identity !== null,
        faulted: keyboard.faulted === true,
        description: describeHidDevice(device),
      },
      webhid: {
        productName: device.productName || null,
        vendorId: `0x${formatHex(device.vendorId, 4)}`,
        productId: `0x${formatHex(device.productId, 4)}`,
        opened: device.opened,
        collections: device.collections.map(serializeCollection),
      },
      keyboard: identity ? {
        name: keyboard.family === "via" ? device.productName || "VIA keyboard" : identity.name,
        firmwareVersion: identity.firmwareVersion,
        appVersion: identity.appVersion,
        pcbVersion: identity.pcbVersion,
        boardId: identity.boardId,
        serial: identity.serial ? "(masked)" : null,
        polling,
      } : null,
      diagnostics: { lastCommand: lastDiagnosticCommand, lastError: lastDiagnosticError },
    },
  };
}

function refreshKeyboardDiagnostics(client: KeyboardClient): void {
  if (activeKeyboard === client) renderDeviceDiagnostics(null);
}

/** Builds (and caches) the diagnostic snapshot regardless of whether the
    diagnostics panel is open, so support attachments work on demand. */
function collectDiagnosticsSnapshot(status: MouseStatus | null): {
  overview: Array<[string, string]>;
  snapshot: Record<string, unknown>;
} | null {
  const device = activeDevice;
  if (activeKeyboard) {
    const collected = keyboardDiagnostics(activeKeyboard, keyboardIdentity, keyboardPolling);
    latestDiagnosticsSnapshot = collected.snapshot;
    return collected;
  }
  if (!device && !status && !lastDiagnosticError) return null;
  const driver = status
    ? (status.ui?.family ? `${status.brand} · ${status.ui.family}` : status.brand)
    : "No driver read this device";
  const overview: Array<[string, string]> = [
    ["Driver", driver],
    ["VID / PID", device ? `0x${formatHex(device.vendorId, 4)} / 0x${formatHex(device.productId, 4)}` : "Not reported"],
    ["Build", BUILD_LABEL],
    ["Last command", lastDiagnosticCommand ?? "None"],
  ];
  if (lastDiagnosticError) overview.push(["Last error", lastDiagnosticError]);

  const collected = {
    app: {
      build: BUILD_LABEL,
      userAgent: navigator.userAgent,
    },
    driver: {
      brand: status?.brand ?? null,
      family: status?.ui?.family ?? null,
      readOk: status !== null,
      description: device ? describeHidDevice(device) : null,
    },
    webhid: device ? {
      productName: device.productName || null,
      vendorId: `0x${formatHex(device.vendorId, 4)}`,
      productId: `0x${formatHex(device.productId, 4)}`,
      opened: device.opened,
      collections: device.collections.map(serializeCollection),
    } : null,
    status: status ? { ...status, unitId: status.unitId ? "(masked)" : status.unitId } : null,
    diagnostics: {
      lastCommand: lastDiagnosticCommand,
      lastError: lastDiagnosticError,
    },
  };
  latestDiagnosticsSnapshot = collected;
  return { overview, snapshot: collected };
}

function renderReadTable(): string {
  const { rows, text } = shownTraffic(hidTraffic(activeDevice), activeKeyboard);
  if (!rows.length) return "Nothing yet. Change a setting to see what gets sent.";

  const base = rows[0].at;
  const stamp = (at: number): string => `t+${((at - base) / 1000).toFixed(1)}s`.padStart(9);

  const groups: { label: string; detail: string | null; failed: boolean; at: number; items: HidTrafficEntry[] }[] = [];
  for (const row of rows) {
    if (isMark(row)) groups.push({ label: row.label, detail: row.detail, failed: row.failed, at: row.at, items: [] });
    else {
      if (!groups.length) groups.push({ label: BACKGROUND, detail: null, failed: false, at: row.at, items: [] });
      groups[groups.length - 1].items.push(row);
    }
  }

  const interesting = groups.filter((group) => group.label !== BACKGROUND || group.items.some((item) => item.error));
  const shown = interesting.slice(-15);
  const lines: string[] = [];
  const hidden = groups.length - shown.length;
  if (hidden > 0) lines.push(`… ${hidden} earlier or background entries hidden`);

  for (const group of shown) {
    lines.push(`${stamp(group.at)} ${group.failed ? "!" : ">"} ${group.label}`);
    if (group.detail) lines.push(`${stamp(group.at)}     ${group.detail}`);
    for (const row of group.items) {
      const outcome = row.error ? `FAILED ${row.error}` : text(row);
      lines.push(`${stamp(row.at)}     ${row.dir.padEnd(4)} id ${row.reportId} ${String(row.ms).padStart(4)}ms  ${outcome}`);
    }
  }
  return lines.join("\n");
}

function diagnosticsLog(): object[] {
  const { rows, text } = shownTraffic(hidTraffic(activeDevice), activeKeyboard);
  if (rows.length === 0) return [];
  const base = rows[0].at;
  const seconds = (at: number): number => Number(((at - base) / 1000).toFixed(3));
  return rows.map((row) => isMark(row)
    ? { at: seconds(row.at), kind: "event", label: row.label, detail: row.detail, failed: row.failed }
    : {
      at: seconds(row.at),
      kind: "report",
      dir: row.dir,
      reportId: row.reportId,
      ms: row.ms,
      bytes: text(row),
      error: row.error,
    });
}

/** Returns exactly the diagnostic object shown for consent before an upload. */
export function supportDiagnosticBundle(): Record<string, unknown> | null {
  if (!activeDevice) return null;
  collectDiagnosticsSnapshot(latestDiagnosticStatus);
  if (!latestDiagnosticsSnapshot) return null;
  const rows = hidTraffic(activeDevice);
  return {
    ...latestDiagnosticsSnapshot,
    logStart: rows.length > 0 ? new Date(performance.timeOrigin + rows[0].at).toISOString() : null,
    log: diagnosticsLog(),
  };
}

function diagnosticsFileName(): string {
  const device = activeDevice;
  const ids = device ? `${formatHex(device.vendorId, 4)}-${formatHex(device.productId, 4)}` : "no-device";
  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  return `openmouse-${ids}-${stamp}.json`.toLowerCase();
}

export function downloadDiagnostics(): void {
  if (activeKeyboard) collectDiagnosticsSnapshot(null);
  if (!latestDiagnosticsSnapshot) return;
  const name = diagnosticsFileName();
  const rows = hidTraffic(activeDevice);
  const report = JSON.stringify({
    ...latestDiagnosticsSnapshot,
    logStart: rows.length > 0 ? new Date(performance.timeOrigin + rows[0].at).toISOString() : null,
    log: diagnosticsLog(),
  }, null, 2);
  const url = URL.createObjectURL(new Blob([report], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
  diagnosticDownloadStatus = st("ctl.savedName", { name });
  track("diagnostics_downloaded");
  emit();
}

function setPageTitle(prefix?: string): void {
  document.title = prefix ? `${prefix} - ${DEFAULT_TITLE}` : DEFAULT_TITLE;
}

function applyStatus(deviceStatus: MouseStatus, statusKey?: string): void {
  batch(() => applyStatusInner(deviceStatus, statusKey));
}

function applyStatusInner(deviceStatus: MouseStatus, statusKey?: string): void {
  if (workspaceFeedback?.stale) workspaceFeedback = { ...workspaceFeedback, stale: false };
  if (workspaceFeedback && !settingInProgress && liveTarget(deviceStatus) !== liveTarget(latestDeviceStatus)) {
    workspaceFeedback = { results: [], uncertain: workspaceFeedback.uncertain };
  }
  if (isNativeAttackSharkX11(deviceStatus)) {
    // The firmware has no read-back command for polling rate, so show the
    // last value this app told Bridge to apply instead of the driver's 0.
    deviceStatus = {
      ...deviceStatus,
      pollingRateHz: x11PollingRateHz,
      supportedPollingRates: X11_POLLING_RATES_HZ,
      ui: {
        ...deviceStatus.ui,
        pollingNote: "Native control through OpenMouse Bridge. The displayed rate is the "
          + "last value applied here; this firmware does not expose a readable current-rate command.",
      },
    };
  }
  if (hostBunnyHopSupported(deviceStatus)) {
    deviceStatus = { ...deviceStatus, hostBunnyHopMs: sessionHostBunnyHopMs ?? savedHostBunnyHopMs()
      ?? (workspaceDevice(deviceStatus) ? undefined : 0), hostButtons: {} };
  }
  if (deviceStatus.connectionType) {
    // The rate of the connection the mouse is on, so a game profile can set the other one apart.
    deviceStatus = {
      ...deviceStatus,
      [deviceStatus.connectionType === "Wireless" ? "pollingRateWirelessHz" : "pollingRateWiredHz"]: deviceStatus.pollingRateHz,
    };
  }
  latestDeviceStatus = deviceStatus;
  latestDiagnosticStatus = deviceStatus;
  const effectiveStatus = applySharedModelOverride(
    deviceStatus,
    currentSelectedDeviceModel(deviceStatus),
  ) ?? deviceStatus;
  // Battery samples are recorded at device-update cadence; renders read the
  // cache via batteryDetail instead of touching storage on every frame.
  const sampleMode = batteryMode(effectiveStatus.batteryState);
  if (effectiveStatus.batteryPercent !== null && sampleMode) {
    recordBatterySample(localStorage, effectiveStatus.name, effectiveStatus.batteryPercent, sampleMode, Date.now());
  }
  lastRenderedStatusKey = statusKey ?? JSON.stringify(deviceStatus);
  const status = withPendingChanges(effectiveStatus);

  const battery = status.batteryPercent;
  const charging = batteryMode(status.batteryState) === "charging" ? "⚡" : "";
  setPageTitle(battery === null ? status.name : `${charging}${battery}% - ${status.name}`);

  // The sidebar lists devices, not live status: it refreshes on attach/detach
  // paths (activation, connect/disconnect), not on every status poll.
  // Refreshing it here would re-enumerate HID and rebuild entries on every
  // status poll, racing the content above which just rendered from this status.
  // Only the open entry's name follows the status, e.g. a receiver whose mouse comes back.
  if (activeDevice) {
    recordDeviceStatus(activeDevice, effectiveStatus);
    const detail = `${effectiveStatus.brand} · ${connectionText(interfacePreferences.locale, connectionLink(effectiveStatus), "ctl.connected")}`;
    const profileDeviceId = `${deviceStatus.brand}:${deviceStatus.name}`;
    const profileDeviceName = deviceStatus.name;
    const listed = sidebarDevices.find((entry) => entry.selected && entry.kind !== "keyboard");
    if (listed && (listed.name !== effectiveStatus.name || listed.detail !== detail || listed.profileDeviceId !== profileDeviceId)) {
      sidebarDevices = sidebarDevices.map((entry) => (entry === listed
        ? { ...entry, name: effectiveStatus.name, detail, profileDeviceId, profileDeviceName }
        : entry));
    }
  }
  deviceStatusText = st("ctl.connected");

  const settingsPending = status.ui?.settingsReady === false;
  if (settingsPending) {
    const summary = deviceStatus.batteryPercent === null
      ? st("ctl.connected")
      : st("ctl.batteryPct", { n: deviceStatus.batteryPercent });
    readStatus = status.ui?.valuesVerified
      ? [summary, `${deviceStatus.dpi.toLocaleString()} DPI`, `${pollingRateText(deviceStatus.pollingRateHz)} Hz`].join(" · ")
      : summary;
  } else if (!hasPendingChanges()) {
    readStatus = st("ctl.currentLine", { dpi: deviceStatus.dpi.toLocaleString(), hz: pollingRateText(deviceStatus.pollingRateHz) });
  }

  if (!customDpiEditing) customDpiText = `${status.dpi.toLocaleString()} DPI`;

  const tuning = status.brand === "Logitech" ? status.analogButtonTuning : undefined;
  if (tuning && tuning.buttons.length === 2) {
    analogTuning = {
      mode: analogTuning.mode,
      left: { ...tuning.buttons[0] },
      right: { ...tuning.buttons[1] },
      both: { ...tuning.buttons[0] },
    };
  }
  if (status.eggPollingDivider != null) eggPollingDivider = status.eggPollingDivider;

  const supportsOnboard = status.brand === "Logitech"
    && status.deviceMode !== undefined
    && status.deviceMode !== "Unknown";
  if (supportsOnboard) {
    lastDeviceMode = status.deviceMode;
    lastProfileFormat = status.onboardProfileFormat ?? null;
    // A read started mid-write would interleave with the write's sector reads,
    // so it waits for endDeviceWrite().
    if (onboardProfiles === null && !onboardProfilesLoading && settingInProgress) onboardReloadDeferred = true;
    if (onboardProfiles === null && !onboardProfilesLoading && !settingInProgress) void reloadOnboardProfiles();
    else syncProfileDerivedState();
  } else if (workspaceDevice(deviceStatus) === "superstrike") {
    lastDeviceMode = "Unknown";
    lastProfileFormat = null;
  }
  syncEditedNapeLayer(deviceStatus);

  renderDeviceDiagnostics(deviceStatus);
  emit();
}

/** Whether a client appears as a keyboard or a mouse in the sidebar. */
function sidebarEntryForm(client: SupportedClient): "mouse" | "keyboard" {
  if (isA(client, CM()?.KeychronNapeHidClient)
    || isA(client, CM()?.WallhackKeyboardHidClient)) return "keyboard";
  return "mouse";
}

/** One sidebar card per configurable device, marking the active one. */
async function sidebarEntries(groups: HIDDevice[][]): Promise<SidebarDevice[]> {
  const entries: SidebarDevice[] = [];
  for (let position = 0; position < groups.length; position += 1) {
    const group = groups[position];
    const activeMember = group.find((member) => member === activeDevice);
    const device = activeMember ?? await pickLogicalDevice(group);
    const slot = device instanceof SharedLightspeedDevice ? device : null;
    const index = slot?.listIndex ?? position;
    const transport = (device as HIDDevice & { openMouseTransport?: string }).openMouseTransport === "bridge"
      ? "bridge"
      : "webhid";
    const selected = !!activeMember && slot?.isOnline !== false;
    const client = await listingClient(device, selected ? active : null);
    if (!client) {
      const keyboard = createKeyboardClient(device);
      if (!keyboard) continue;
      const connected = selected && activeKeyboard?.device === device && keyboardIdentity !== null;
      entries.push({
        index,
        name: connected && keyboardIdentity
          ? keyboardIdentity.name
          : (device.productName || keyboard.name),
        detail: `${sidebarKeyboardBrand(keyboard.brand, connected ? keyboardIdentity : null)} · ${slot?.isOnline === false ? st("ctl.notConnected") : connected ? st("ctl.connected") : st("kb.available")}`,
        selected,
        vendorId: device.vendorId,
        productId: device.productId,
        kind: "keyboard",
        transport,
        canForget: slot === null,
      });
      continue;
    }
    const rawEntryStatus = deviceStatuses.get(device);
    const entryKey = persistableDeviceKey(device) ?? deviceStorageKey(device);
    const status = applySharedModelOverride(
      rawEntryStatus ?? null,
      device === activeDevice
        ? currentSelectedDeviceModel(rawEntryStatus)
        : loadSelectedDeviceModel(sharedModelFamilyOf(rawEntryStatus), entryKey),
    );
    // A mouse not opened since the reload keeps the name it last reported,
    // rather than its receiver's ("SCYROX 8K Dongle", "USB Receiver").
    const name = status?.name
      ?? status?.ui?.defaultDisplayName
      ?? rememberedDeviceName(device)
      ?? (C().isEggWeClient(client)
        ? C().EGG_WE_DISPLAY_NAME
        : isA(client, CM()?.FinalmouseHidClient)
          ? client.displayName()
          : (device.productName ?? `${await deviceBrand(client)} mouse`));
    const detail = slot?.isOnline === false ? `Logitech · ${st("ctl.notConnected")}`
      : status ? `${status.brand} · ${connectionText(interfacePreferences.locale, connectionLink(status), "ctl.connected")}`
      : `${await deviceBrand(client)} · Available`;
    entries.push({
      index,
      name,
      detail,
      selected,
      vendorId: device.vendorId,
      productId: device.productId,
      kind: sidebarEntryForm(client),
      transport,
      canForget: slot === null,
      ...(rawEntryStatus
        ? { profileDeviceId: `${rawEntryStatus.brand}:${rawEntryStatus.name}`, profileDeviceName: rawEntryStatus.name }
        : {}),
    });
  }
  return entries;
}

let sidebarRefresh = 0;
let sidebarGroups: HIDDevice[][] = [];

async function refreshSidebar(devices?: HIDDevice[]): Promise<void> {
  const request = ++sidebarRefresh;
  // Sidebar entries name and classify devices through the lazy driver modules;
  // make sure they are here before reading them.
  await ensureDriverModules();
  let all: HIDDevice[];
  if (devices) {
    all = devices;
  } else {
    try {
      all = await navigator.hid?.getDevices() ?? [];
    } catch {
      // A wedged transport can reject enumeration. Keep the last known list
      // rather than surfacing an unhandled rejection from a fire-and-forget call.
      return;
    }
  }
  const groups = await logicalDeviceGroups(all);
  const entries = await sidebarEntries(groups);
  if (request !== sidebarRefresh) return;
  sidebarDevices = entries;
  sidebarGroups = groups;
  emit();
}

function deviceStorageKey(device: HIDDevice): string {
  if (device instanceof SharedLightspeedDevice) return device.storageKey;
  return [device.vendorId, device.productId, device.productName || "unknown"].join(":");
}

/**
 * The key the write-only record cards (surface calibration, Harpe Ace Mini
 * button map) store under. Bridge's stable device key separates two identical
 * mice; everything else keeps the identity key the app has always used, so the
 * other per-device records and their saved data are untouched.
 */
function activeDeviceRecordKey(): string | null {
  return activeDevice ? persistableDeviceKey(activeDevice) ?? deviceStorageKey(activeDevice) : null;
}

function storedActiveDeviceKey(): string | null {
  try {
    return localStorage.getItem(ACTIVE_DEVICE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function rememberActiveDevice(device: HIDDevice): void {
  try {
    localStorage.setItem(ACTIVE_DEVICE_STORAGE_KEY, deviceStorageKey(device));
  } catch {
  }
}

const SINGLE_DPI_BACKUP_STORAGE_KEY = "openmouse.single-dpi-backup";

function singleDpiBackups(): Record<string, number[]> {
  try {
    return JSON.parse(localStorage.getItem(SINGLE_DPI_BACKUP_STORAGE_KEY) ?? "{}") as Record<string, number[]>;
  } catch {
    return {};
  }
}

/** The stage table the active mouse had before the Single DPI view gave every stage one value. */
export function dpiStagesBeforeSingle(): number[] | null {
  return activeDevice ? singleDpiBackups()[deviceStorageKey(activeDevice)] ?? null : null;
}

export function rememberDpiStagesBeforeSingle(stages: readonly number[]): void {
  if (!activeDevice) return;
  try {
    const backups = { ...singleDpiBackups(), [deviceStorageKey(activeDevice)]: [...stages] };
    localStorage.setItem(SINGLE_DPI_BACKUP_STORAGE_KEY, JSON.stringify(backups));
  } catch {
  }
}

async function waitForControllerIdle(): Promise<void> {
  while (settingInProgress || refreshInProgress || activationInProgress) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 25));
  }
}

/** The WebHID devices this origin may open, or none when WebHID is missing or refuses. */
async function authorizedHidDevices(): Promise<HIDDevice[]> {
  return await navigator.hid?.getDevices().catch(() => []) ?? [];
}

/** A wedged OpenMouse Bridge rejects getDevices(); toast it instead of failing silently. */
async function authorizedDeviceGroups(): Promise<HIDDevice[][] | null> {
  try {
    return logicalDeviceGroups(await navigator.hid?.getDevices() ?? []);
  } catch (error) {
    toastForError("Connection failed", error);
    return null;
  }
}

function groupBySidebarIndex(groups: HIDDevice[][], index: number): HIDDevice[] | undefined {
  if (index >= 0) {
    const shown = sidebarGroups[index];
    const group = shown ? groups.find((candidate) => candidate.some((device) => shown.includes(device))) : groups[index];
    return group?.[0] instanceof SharedLightspeedDevice ? undefined : group;
  }
  return groups.find(([device]) => device instanceof SharedLightspeedDevice && device.listIndex === index);
}

/** Invoke immediately before teardown. Automatic activation must never discard edits. */
function permitM484Departure(manual: boolean): boolean {
  return existingM484DraftSession(activeKeyboard)?.permitDeparture(manual,
    () => window.confirm(st("kb.m484.discardDraftConfirm"))) ?? true;
}

async function cancelM484Activation(target: SupportedClient | KeyboardClient): Promise<void> {
  if (target.device !== activeDevice) await target.close().catch(() => undefined);
  if (activeKeyboard) {
    deviceStatusText = st("ctl.connected");
    readStatus = "";
  }
  await refreshSidebar();
}

/** Activate the authorized device group the user picked in the device list. */
export async function selectAuthorizedDevice(index: number): Promise<void> {
  await ensureDriverModules();
  await waitForControllerIdle();
  const groups = await authorizedDeviceGroups();
  if (!groups) return;
  const group = groupBySidebarIndex(groups, index);
  if (!group) return;
  if (group[0] instanceof SharedLightspeedDevice && !group[0].isOnline
    && !await retrySharedLightspeedDevice(group[0])) {
    pushToast("info", st("ctl.notConnected"), st("ctl.receiverSilent"));
    return;
  }
  if (group.some((device) => device === activeDevice) && (latestDeviceStatus !== null || activeKeyboard !== null)) return;
  const candidates = (await Promise.all(group.map(async (device) => ({
    client: await createSupportedClient(device),
    score: await clientSupportScore(device),
  }))))
    .filter((entry): entry is { client: SupportedClient; score: number } => entry.client !== null)
    .sort((left, right) => right.score - left.score);
  if (candidates.length === 0) {
    const keyboard = group.map(createKeyboardClient).find((client): client is KeyboardClient => client !== null);
    if (!keyboard) return;
    deviceStatusText = st("ctl.switching");
    readStatus = st("kb.reading");
    emit();
    try {
      await activateClient(keyboard, false, undefined, true);
    } catch (error) {
      await keyboard.close().catch(() => undefined);
      deviceStatusText = st("ctl.connFailed");
      readStatus = error instanceof Error ? error.message : st("kb.readFailed");
      toastForError(st("kb.connFailed"), error);
      await refreshSidebar();
    }
    return;
  }
  deviceStatusText = st("ctl.switching");
  readStatus = st("ctl.reading", { name: statusNameForClient(candidates[0].client) });
  emit();
  let lastError: unknown = null;
  // Switching always starts with another mouse active, and a failed candidate
  // leaves itself as `active`, so unlike reconnectAuthorizedDevice this loop
  // must not stop on hasActiveClient(); activateClient closes the old client.
  for (const { client } of candidates) {
    try {
      await activateClient(client, false, undefined, true);
      return;
    } catch (error) {
      lastError = error;
      await client.close().catch(() => undefined);
    }
  }
  deviceStatusText = st("ctl.connFailed");
  readStatus = lastError instanceof Error ? lastError.message : st("ctl.unableSwitchDevices");
  toastForError("Connection failed", lastError);
  await refreshSidebar();
}

/** Open the given device's dashboard from the picker, connecting it first when needed. */
export async function openDeviceOverview(index: number): Promise<void> {
  if (isAnyPreview) {
    const key = previewMode === "list" ? previewShelfKeys[index] : undefined;
    if (key) {
      window.location.search = `?preview=${key}`;
      return;
    }
    if (latestDeviceStatus !== null || activeKeyboard !== null) {
      deviceListView = "device";
      activeWorkspaceTab = "overview";
      emit();
    }
    return;
  }
  await waitForControllerIdle();
  const groups = await authorizedDeviceGroups();
  if (!groups) return;
  const group = groupBySidebarIndex(groups, index);
  if (!group) {
    if (index >= 0) await connect();
    return;
  }
  if (group.some((device) => device === activeDevice) && (latestDeviceStatus !== null || activeKeyboard !== null)
    && (!(activeDevice instanceof SharedLightspeedDevice) || activeDevice.isOnline)) {
    deviceListView = "device";
    activeWorkspaceTab = "overview";
    emit();
    return;
  }
  await selectAuthorizedDevice(index);
  if (group.some(device => device === activeDevice) && (latestDeviceStatus !== null || activeKeyboard !== null)) {
    deviceListView = "device";
    activeWorkspaceTab = "overview";
    emit();
  }
}

export async function removeAuthorizedDevice(index: number): Promise<void> {
  if (isAnyPreview) {
    if (previewMode !== "list") return;
    const name = sidebarDevices[index]?.name ?? "";
    previewShelfKeys = previewShelfKeys.filter((_, at) => at !== index);
    sidebarDevices = sidebarDevices.filter((_, at) => at !== index).map((entry, at) => ({ ...entry, index: at }));
    pushToast("info", st("ctl.deviceForgotten"), name);
    emit();
    return;
  }
  await waitForControllerIdle();
  const groups = await authorizedDeviceGroups();
  const group = groups ? groupBySidebarIndex(groups, index) : undefined;
  if (!group || group[0] instanceof SharedLightspeedDevice) return;
  const name = sidebarDevices[index]?.name ?? group[0]?.productName ?? "";
  const isOpen = group.some((device) => device === activeDevice || C().eggWeOwnsDevice(eggWeClient(), device))
    || (activeKeyboard !== null && group.some((device) => device === activeDevice));
  if (isOpen) {
    if (!permitM484Departure(true)) return;
    const client = active;
    showDisconnectedState();
    await client?.close().catch(() => undefined);
    deviceListView = "list";
  }
  let forgotten = 0;
  for (const device of group) {
    const forget = (device as HIDDevice & { forget?: () => Promise<void> }).forget;
    if (typeof forget !== "function") continue;
    try {
      await forget.call(device);
      forgotten += 1;
    } catch {
    }
  }
  if (forgotten === 0) {
    pushToast("info", st("ctl.deviceForgetUnsupported"), name);
  } else {
    pushToast("info", st("ctl.deviceForgotten"), name);
  }
  await refreshSidebar();
}

/** Return from an opened device dashboard to the device picker. */
export function showDeviceList(): void {
  deviceListView = "list";
  emit();
}

/** Select one key for the trigger editor. */
/** Toggle a key in the performance selection without replacing other keys. */
export function toggleKeyboardKey(row: number, col: number): void {
  if (keyboardBusy || !keyboardKeys.some(key => key.row === row && key.col === col && key.keycodeName !== null)) return;
  const alreadySelected = keyboardSelectedKeys.some(key => key.row === row && key.col === col);
  if (alreadySelected) {
    keyboardSelectedKeys = keyboardSelectedKeys.filter(key => key.row !== row || key.col !== col);
    if (keyboardSelected?.row === row && keyboardSelected.col === col) {
      keyboardSelected = keyboardSelectedKeys.at(-1) ?? null;
    }
  } else {
    keyboardSelected = { row, col };
    keyboardSelectedKeys = [...keyboardSelectedKeys, keyboardSelected];
  }
  emit();
}

export function selectKeyboardKey(row: number, col: number): void {
  if (keyboardBusy || !keyboardKeys.some(k => k.row === row && k.col === col)) return;
  keyboardSelected = { row, col };
  keyboardSelectedKeys = [{ row, col }];
  emit();
}

export function setKeyboardKeys(keys: readonly { row: number; col: number }[]): void {
  if (keyboardBusy) return;
  const valid = new Set(
    keyboardKeys.filter((key) => key.keycodeName !== null).map((key) => `${key.row}:${key.col}`),
  );
  const next: { row: number; col: number }[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    const id = `${key.row}:${key.col}`;
    if (!valid.has(id) || seen.has(id)) continue;
    seen.add(id);
    next.push({ row: key.row, col: key.col });
  }
  keyboardSelectedKeys = next;
  keyboardSelected = next.length > 0 ? next[0]! : null;
  emit();
}

/** Select every key the board reported, for a bulk trigger write. */
export function selectAllKeyboardKeys(): void {
  if (keyboardBusy) return;
  const refs = keyboardKeys.filter(key => key.keycodeName !== null).map((key) => ({ row: key.row, col: key.col }));
  if (refs.length === 0) return;
  keyboardSelectedKeys = refs;
  keyboardSelected = refs[0];
  emit();
}

export function clearKeyboardSelection(): void {
  if (keyboardBusy) return;
  keyboardSelected = null;
  keyboardSelectedKeys = [];
  emit();
}

/** Serialize keyboard reads and writes and reject results after a device switch. */
export async function applyKeyboardCommand(command: KeyboardCommand): Promise<void> {
  await runKeyboardCommand(command);
}

/** Like applyKeyboardCommand, but true when the command went through and false when it failed or could not start (the status says why). */
/** The active keyboard as an opaque token, to tell whether it changed between two calls. */
export function keyboardSession(): unknown {
  return activeKeyboard;
}

/** Never let a synthetic keyboard touch the physical device's recovery record. */
export function isM484PreviewSession(session: unknown): boolean {
  return previewMode === "redragon-k721wrb" && activeKeyboard !== null && activeKeyboard === session;
}

export async function paintLogitechZones(session: unknown, colors: Extract<KeyboardCommand, { kind: "logitechLiveZones" }>["colors"], wake = true): Promise<void> {
  const client = activeKeyboard;
  if (client?.family !== "logitech" || client !== session) throw new Error("The Logitech keyboard is no longer active.");
  if (!keyboardBusy) markHidActivity(BACKGROUND, { transient: true, keyboard: true });
  await client.command({ kind: "logitechLiveZones", colors, wake });
}

/** Runs a command on the active keyboard; with `session`, only while that keyboard is still the active one. */
export async function runKeyboardCommand(command: KeyboardCommand, session?: unknown): Promise<boolean> {
  const client = activeKeyboard;
  if (!client || keyboardBusy || (session !== undefined && client !== session)) return false;
  const telemetry = command.kind === "keychronKeyTravel" || command.kind === "m484Travel" || command.kind === "m484RawHall" || command.kind === "m484CalibrateAll";
  keyboardBusy = true;
  const polled = telemetry && command.kind !== "m484CalibrateAll";
  if (!telemetry) keyboardStatusText = st("kb.applying");
  if (polled || command.kind === "refresh") markHidActivity(BACKGROUND, { transient: true, keyboard: true });
  else recordDiagnosticCommand(`Keyboard: ${command.kind}`);
  emit();
  try {
    const update = await client.command(command);
    if (activeKeyboard !== client) return false;
    keyboardWorkspace = { ...keyboardWorkspace, ...update };
    if (command.kind === "slot" && client.readPolling && client.readTrigger) {
      keyboardPolling = await client.readPolling();
      const trigger = await client.readTrigger();
      if (activeKeyboard !== client) return false;
      keyboardMatrix = trigger.matrix;
      keyboardKeys = trigger.keys;
      keyboardSelected = null;
      keyboardSelectedKeys = [];
      keyboardWorkspace = { ...keyboardWorkspace, layer: null, macro: null, higher: null, adc: null };
    }
    if (command.kind === "keycode" && command.layer === 0 && client.readTrigger) {
      const trigger = await client.readTrigger();
      if (activeKeyboard !== client) return false;
      keyboardMatrix = trigger.matrix;
      keyboardKeys = trigger.keys;
    }
    if (!telemetry) keyboardStatusText = command.kind === "m484ManagedKeymap" ? st("kb.m484.keymapSubmitted")
      : command.kind === "caps" || command.kind === "direct" || command.kind === "steelseriesColor"
      ? st("kb.sent")
      : command.kind === "razerEffect" || command.kind === "logitechRgbEffect" || command.kind === "logitechSolidColor" || command.kind === "logitechZoneColors"
        || (command.kind.startsWith("glorious") && command.kind !== "gloriousUnlock")
        ? st("kb.writeOnly")
        : st(command.kind.startsWith("logitechOnboard") || command.kind === "logitechGameModeKeys" ? "common.done" : "kb.updated");
    return true;
  } catch (error) {
    if (activeKeyboard !== client) return false;
    const problem = keyboardErrorText(diagnosticErrorMessage(error, st("kb.readFailed")));
    if (!polled || problem !== lastDiagnosticError) recordDiagnosticError(error, st("kb.readFailed"), false);
    const recovered = client.recoveredWorkspace?.();
    if (recovered) {
      const previous = keyboardWorkspace.vendorStatus?.m484 ?? keyboardWorkspace.m484FaultedStatus;
      keyboardWorkspace = { ...keyboardWorkspace, ...recovered,
        m484FaultedStatus: client.family === "redragon" && client.faulted ? keepM484FaultedStatus(previous) : undefined };
    }
    if (command.kind === "attackSharkSetKeyRelease") {
      keyboardWorkspace = { ...keyboardWorkspace, attackSharkRelease: null };
    }
    if (command.kind === "attackSharkSetActuation" || command.kind === "attackSharkSetKeyActuation") {
      keyboardWorkspace = { ...keyboardWorkspace, attackSharkActuation: null };
    }
    if (command.kind === "attackSharkReadRelease") {
      keyboardWorkspace = { ...keyboardWorkspace, attackSharkRelease: null, attackSharkReleaseReadFailed: true };
    }
    keyboardStatusText = error instanceof Error ? error.message : st("kb.readFailed");
    return false;
  } finally {
    if (activeKeyboard === client) {
      keyboardBusy = false;
      if (!polled) refreshKeyboardDiagnostics(client);
      emit();
    }
  }
}

/**
 * After a keyboard reboots itself (an MCHOSE factory reset), find it again and
 * switch to it. The reboot can finish before the reset call returns, and the
 * disconnect handler may clear the old session meanwhile, so this polls the
 * authorized devices by the ids it kept rather than waiting for an event.
 */
export async function reconnectAfterReboot(): Promise<void> {
  const previous = activeKeyboard;
  if (previewMode || !previous) return;
  const { vendorId, productId } = previous.device;
  for (let tries = 0; tries < 24; tries += 1) {
    await wait(500);
    // Stop once another keyboard is active; a cleared session is expected during the reboot.
    if (activeKeyboard && activeKeyboard !== previous) return;
    // A rebooted keyboard normally comes back as a new device object; accept the old one too after a few tries.
    const devices = ((await navigator.hid?.getDevices()) ?? [])
      .filter((entry) => entry.vendorId === vendorId && entry.productId === productId && (entry !== previous.device || tries >= 6));
    const candidates = devices.map((device) => createKeyboardClient(device)).filter((client): client is KeyboardClient => client !== null);
    // Two identical keyboards: there is no telling which one rebooted, so leave the choice to the user.
    if (candidates.length > 1) return;
    const next = candidates[0];
    if (!next) continue;
    try {
      if (activeKeyboard === previous) await activateClient(next, false, previous);
      else if (!activeKeyboard) {
        await previous.close().catch(() => undefined);
        if (!activeKeyboard) await activateClient(next);
      }
      return;
    } catch {
      await next.close().catch(() => undefined);
    }
  }
}

/** Reopen the active keyboard after its driver marked the session unusable. */
export async function reconnectKeyboard(): Promise<void> {
  const previous = activeKeyboard;
  if (!previous || keyboardBusy) return;
  const next = createKeyboardClient(previous.device);
  if (!next) return;
  const previousStatus = keyboardStatusText;
  keyboardBusy = true;
  keyboardStatusText = st("kb.applying");
  emit();
  try {
    await activateClient(next, false, previous, true);
  } finally {
    if (activeKeyboard === previous) {
      keyboardBusy = false;
      keyboardStatusText = previousStatus;
      emit();
    }
  }
}

/** Follow keys as the active keyboard reports them; a no-op where it cannot. Returns a function that stops. */
export function watchKeyboardKeys(listener: (report: KeyboardKeyReport) => void, depth = false): () => void {
  return activeKeyboard?.watchKeys?.(listener, depth) ?? (() => undefined);
}

/** The keys held down right now, or null when nothing can be read. Deliberately silent: no busy flag, status text or redraw. */
export async function probeKeyboardKeys(): Promise<readonly number[] | null> {
  const client = activeKeyboard;
  if (!client?.probeKeys || keyboardBusy) return null;
  markHidActivity(BACKGROUND, { transient: true, keyboard: true });
  try {
    const keys = await client.probeKeys();
    return activeKeyboard === client ? keys : null;
  } catch {
    return null;
  }
}

/** Write the polling rate and confirm it by re-reading the board. */
export async function applyKeyboardPolling(hz: number): Promise<void> {
  const client = activeKeyboard;
  if (!client?.setPollingRate || keyboardBusy) return;
  keyboardBusy = true;
  keyboardStatusText = st("kb.applying");
  emit();
  try {
    recordDiagnosticCommand(`Keyboard: set polling rate to ${hz} Hz`);
    const polling = await client.setPollingRate(hz);
    if (activeKeyboard !== client) return;
    keyboardPolling = polling;
    keyboardStatusText = null;
    pushToast("success", st("kb.pollingApplied"), st("kb.pollingDetail", { hz: hz.toLocaleString() }));
  } catch (error) {
    if (activeKeyboard !== client) return;
    recordDiagnosticError(error, st("kb.pollingFailed"), false);
    keyboardStatusText = error instanceof Error ? error.message : st("kb.pollingFailed");
    toastForError(st("kb.pollingFailed"), error);
  } finally {
    if (activeKeyboard === client) { keyboardBusy = false; refreshKeyboardDiagnostics(client); emit(); }
  }
}

/**
 * Apply a partial trigger edit to every selected key. Each key is written
 * read-modify-write and confirmed by re-reading, so unrelated fields keep
 * their live values and only board-confirmed values reach the snapshot.
 */
export async function applyKeyboardTrigger(patch: KeyboardTriggerPatch): Promise<void> {
  const client = activeKeyboard;
  if (!client?.writeTrigger || keyboardBusy) return;
  const targets = keyboardSelectedKeys.length > 0
    ? keyboardSelectedKeys
    : keyboardSelected ? [keyboardSelected] : [];
  if (targets.length === 0) return;
  keyboardBusy = true;
  keyboardStatusText = st("kb.applying");
  emit();
  try {
    recordDiagnosticCommand(`Keyboard: write trigger settings to ${targets.length} keys`);
    for (const target of targets) {
      const settings = await client.writeTrigger(target.row, target.col, patch);
      if (activeKeyboard !== client) return;
      keyboardKeys = keyboardKeys.map(key => key.row === target.row && key.col === target.col
        ? { ...key, ...settings, performance: { ...key.performance, normalPressMm: settings.travelMm, rtPressMm: settings.rapidTriggerPressMm, rtReleaseMm: settings.rapidTriggerReleaseMm, pressDeadStrokeMm: settings.deadBandPressMm, releaseDeadStrokeMm: settings.deadBandReleaseMm } }
        : key);
    }
    keyboardStatusText = null;
    pushToast("success", st("kb.triggerApplied"), st("kb.triggerAppliedDetail", { n: targets.length }));
  } catch (error) {
    if (activeKeyboard !== client) return;
    recordDiagnosticError(error, st("kb.triggerFailed"), false);
    keyboardStatusText = error instanceof Error ? error.message : st("kb.triggerFailed");
    toastForError(st("kb.triggerFailed"), error);
  } finally {
    if (activeKeyboard === client) { keyboardBusy = false; refreshKeyboardDiagnostics(client); emit(); }
  }
}

/** Open the connected device's dashboard from the sidebar. */
export async function showDeviceDashboard(): Promise<void> {
  await waitForControllerIdle();
  if (latestDeviceStatus === null && activeKeyboard === null) {
    deviceListView = "list";
    emit();
    return;
  }
  deviceListView = "device";
  activeWorkspaceTab = "overview";
  emit();
}

function statusNameForClient(client: SupportedClient): string {
  if (C().isEggWeClient(client)) return C().EGG_WE_DISPLAY_NAME;
  if (isA(client, CM()?.FinalmouseHidClient)) return client.displayName();
  return client.device.productName || st("ctl.selectedMouse");
}

function clearActiveClients(): void {
  workspaceFeedback = undefined;
  sessionHostBunnyHopMs = undefined;
  pendingStatusText = null;
  if (gameProfileDraft) {
    gameProfileDraft = null;
    clearPendingChanges();
  }
  pendingChangesStashed = false;
  gameProfileOwner = null;
  active = null;
  appliedSharedModel = null;
  x11ConnectionReadStarted = false;
  x11SettingsRead = null;
}

/** Close and reset the keyboard view so no stale trigger data survives a switch. */
function clearActiveKeyboard(): Promise<void> | undefined {
  stopKeyboardBrightness?.();
  stopKeyboardBrightness = undefined;
  stopKeyboardLink?.();
  stopKeyboardLink = undefined;
  const keyboard = activeKeyboard;
  const orphan = existingM484DraftSession(keyboard)?.close();
  activeKeyboard = null;
  const closing = keyboard?.close().catch(() => undefined).then(() => releaseKeyboard(keyboard.device));
  keyboardIdentity = null;
  keyboardWorkspace = emptyKeyboardWorkspace();
  keyboardPolling = null;
  keyboardMatrix = [];
  keyboardKeys = [];
  keyboardSelected = null;
  keyboardSelectedKeys = [];
  keyboardBusy = false;
  keyboardStatusText = null;
  if (orphan) {
    detachedM484Drafts.retain(orphan);
    pushToast("warning", st("pend.region"), st("kb.m484.detachedDraft"));
  }
  return closing;
}

/**
 * Reads the receiver's own firmware after a wireless Logitech connect.
 * Same HID interface, device index 0xFF — no extra permissions, no extra
 * handle. Read-only and best-effort: wired links, Bluetooth, and receivers
 * that stay silent resolve to null and never disturb the mouse status.
 */
async function probeReceiverFirmware(client: SupportedClient, connectionType: string | undefined): Promise<void> {
  latestReceiverFirmware = null;
  if (client.device instanceof SharedLightspeedDevice) return;
  if (!isA(client, CM()?.LogitechHidppClient)) {
    if (import.meta.env?.DEV === true) console.log('[firmware] receiver probe skipped: not a Logitech client');
    return;
  }
  if (connectionType !== "Wireless") {
    if (import.meta.env?.DEV === true) console.log('[firmware] receiver probe skipped: connection is ' + String(connectionType));
    return;
  }
  const hid = client.device;
  // Backgrounded: receiver index probing can take several timeouts to rule
  // out. The card re-renders via emit() when it lands; a superseded device
  // never commits.
  if (refreshTimer !== null) {
    window.clearInterval(refreshTimer);
    refreshTimer = null;
  }
  void readReceiverFromSiblings(hid)
    .then((found) => {
      if (activeDevice !== hid) return;
      try {
        latestReceiverFirmware = found;
        emit();
      } catch {
        // Identity changed mid-probe; drop it silently.
      }
    })
    .catch(() => undefined)
    .finally(() => {
      // Resume polling for the still-active device even when the probe
      // rejected, or a failed probe would leave the status poll stopped.
      if (activeDevice === hid) startAutomaticRefresh();
    });
}

/**
 * TEMPORARY local copy of LogitechHidppClient.readReceiverFirmware
 * (mouse-protocol/src/drivers/logitech/hidpp.ts): HID++ 1.0 register 0xF1
 * on device 0xFF (the receiver). Remove once the app moves past
 * @openmouse/protocol 0.30.0, whose dist predates that method — until then
 * calling it here would be a runtime TypeError. Read-only.
 */
/**
 * Tries the 0xF1 register read on the active interface first, then on every
 * other authorized HID interface from the same vendor (a Lightspeed dongle
 * exposes several; the receiver answers 1.0 register reads on its own
 * collection, not on the interface currently carrying the mouse). Read-only.
 */
/**
 * G Hub reads receiver firmware with per-MCU/index arguments ("unable to
 * retrieve from 0xf1, MCU: %i Index: %i"), so zero params are only the
 * first guess: sweep small (mcu, index) combos at device 0xFF and keep the
 * first non-error value. Every attempt logs its error code either way.
 */
async function sweepReceiverRegister(
  device: HIDDevice,
  verbose: boolean,
): Promise<Array<{ mcu: number; version: string | null; raw: number[] }>> {
  // One readout per MCU: MCU1/MPR7 and MCU2/CC14 report independently
  // (verified live: mcu=1 -> 01 07 02, mcu=2 -> 02 00 11). These bytes are
  // per-MCU BOOTLOADER identifiers, not app versions: a full G HUB flash
  // (14.3.19 -> 14.4.20) left them byte-identical, so they must never drive
  // a version verdict. First ok wins per MCU so a silent index never
  // shadows an answering one.
  const mcus: Array<{ mcu: number; version: string | null; raw: number[] }> = [];
  for (const mcu of [1, 2]) {
    for (const index of [0, 1]) {
      const attempt = await readReceiverRegisterF1(device, verbose, 0xff, [mcu, index, 0]);
      if (attempt.ok) {
        if (import.meta.env?.DEV === true) {
          console.log('[firmware] receiver probe: HIT mcu=' + mcu + ' index=' + index +
            ' raw=' + attempt.raw.map((b) => b.toString(16).padStart(2, '0')).join(' '));
        }
        mcus.push({ mcu, version: attempt.version, raw: attempt.raw });
        break;
      }
    }
  }
  return mcus;
}

async function readReceiverFromSiblings(
  active: HIDDevice,
): Promise<{ interfaceId: string; mcus: Array<{ mcu: number; version: string | null; raw: number[] }> } | null> {
  const targets = [active];
  const seen = new Set<HIDDevice>([active]);
  try {
    for (const candidate of await navigator.hid?.getDevices() ?? []) {
      if (candidate === active || candidate.vendorId !== active.vendorId || seen.has(candidate)
        || isSharedLightspeedReceiver(candidate)) continue;
      seen.add(candidate);
      targets.push(candidate);
    }
  } catch {
    // Enumeration unavailable; active interface alone still answers.
  }
  for (const target of targets) {
    const tag = target.vendorId.toString(16) + ':' + target.productId.toString(16);
    if (target !== active && import.meta.env?.DEV === true) console.log('[firmware] receiver probe: trying sibling interface ' + tag);
    let openedHere = false;
    try {
      if (!target.opened) {
        await target.open();
        openedHere = true;
      }
    } catch {
      continue;
    }
    try {
      const mcus = await sweepReceiverRegister(target, target === active);
      if (mcus.length > 0) {
        return {
          interfaceId: target.vendorId.toString(16).padStart(4, '0') + '_' + target.productId.toString(16).padStart(4, '0'),
          mcus,
        };
      }
    } finally {
      if (openedHere) await target.close().catch(() => undefined);
    }
  }
  return null;
}


type RegisterRead = { ok: true; version: string | null; raw: number[] } | { ok: false; code: number | null };

async function readReceiverRegisterF1(
  device: HIDDevice,
  verbose: boolean,
  deviceIndex = 0xff,
  params: readonly [number, number, number] = [0, 0, 0],
): Promise<RegisterRead> {
  const tag = device.vendorId.toString(16) + ':' + device.productId.toString(16) +
    ' dev=' + deviceIndex.toString(16) + ' params=[' + params.join(',') + ']';
  if (verbose && import.meta.env?.DEV === true) console.log('[firmware] receiver probe: sending 0xF1 ' + tag);
  type Outcome = { kind: 'value'; data: Uint8Array } | { kind: 'error'; code: number | null } | { kind: 'timeout' };
  const reply: Outcome = await new Promise((resolve) => {
    const cleanup = (): void => {
      window.clearTimeout(timer);
      device.removeEventListener('inputreport', onReport);
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve({ kind: 'timeout' });
    }, 2500);
    const onReport = (event: HIDInputReportEvent): void => {
      if (event.reportId !== 0x10) return;
      const data = new Uint8Array(event.data.buffer.slice(event.data.byteOffset, event.data.byteOffset + event.data.byteLength));
      if (import.meta.env?.DEV === true) {
        console.log('[firmware] rx reg (' + data.length + 'b) ' + [...data].map((b) => b.toString(16).padStart(2, '0')).join(' '));
      }
      if (data[0] === deviceIndex && data[1] === 0x81 && data[2] === 0xf1) {
        cleanup();
        resolve({ kind: 'value', data });
      } else if (data[0] === deviceIndex && data[1] === 0x8f && data[2] === 0x81 && data[3] === 0xf1) {
        cleanup();
        resolve({ kind: 'error', code: data[4] ?? null });
      }
    };
    device.addEventListener('inputreport', onReport);
    void device.sendReport(0x10, new Uint8Array([deviceIndex, 0x81, 0xf1, params[0], params[1], params[2]])).catch(() => {
      cleanup();
      resolve({ kind: 'timeout' });
    });
  });
  if (reply.kind === 'timeout') {
    if (import.meta.env?.DEV === true) console.log('[firmware] receiver probe: no reply (timeout or send failed)');
    return { ok: false as const, code: null };
  }
  if (reply.kind === 'error') {
    if (import.meta.env?.DEV === true) console.log('[firmware] receiver probe: register error ' + String(reply.code));
    return { ok: false as const, code: reply.code };
  }
  if (reply.kind !== 'value') return { ok: false as const, code: null };
  const payload = [...reply.data.subarray(3, 7)];
  return {
    ok: true as const,
    version: payload.length >= 3 ? `${payload[0]}.${payload[1]}.${payload[2]}` : null,
    raw: payload,
  };
}

type SharedModelClient = SupportedClient & {
  getSharedModelFamily?: () => string | null;
  setSharedModel?: (model: string | null) => void;
};

let appliedSharedModel: { client: SupportedClient; model: string | null } | null = null;

function sharedModelApi(client: SupportedClient): SharedModelClient | null {
  const api = client as SharedModelClient;
  if (typeof api.setSharedModel !== "function" || typeof api.getSharedModelFamily !== "function") return null;
  return api;
}

function sharedModelRecordKey(client: SupportedClient): string | null {
  if (activeDevice === client.device) return activeDeviceRecordKey();
  return persistableDeviceKey(client.device) ?? deviceStorageKey(client.device);
}

/** Model the live family allows. `undefined` means this client has no shared-model API. */
function desiredSharedModel(client: SupportedClient): string | null | undefined {
  const api = sharedModelApi(client);
  if (!api) return undefined;
  const family = api.getSharedModelFamily!();
  if (!family) return null;
  return loadSelectedDeviceModel(family, sharedModelRecordKey(client));
}

function applySharedModelToClient(client: SupportedClient, model: string | null): void {
  const api = sharedModelApi(client);
  if (!api) return;
  api.setSharedModel!(model);
  appliedSharedModel = { client, model };
}

function applySavedSharedModelToClient(client: SupportedClient): void {
  const wanted = desiredSharedModel(client);
  if (wanted === undefined) return;
  applySharedModelToClient(client, wanted);
}

/**
 * After a status read, the receiver may have identified a different mouse than
 * the saved choice. Clear a leftover X3 mode when the live family is gone, and
 * apply the saved choice when the family becomes known.
 */
async function reconcileSharedModelAfterRead(client: SupportedClient, status: MouseStatus): Promise<MouseStatus> {
  const wanted = desiredSharedModel(client);
  if (wanted === undefined) return status;
  const current = appliedSharedModel?.client === client ? appliedSharedModel.model : undefined;
  // Always push the live choice. A saved X3 selection can otherwise stay on the
  // driver after the receiver identifies a different mouse.
  applySharedModelToClient(client, wanted);
  if (current === wanted) return status;
  const next = await client.readStatus();
  if (active === client) {
    dpiOptions = await client.getDpiOptions();
    capabilities = readCapabilities(next);
  }
  return next;
}

/** Recheck the live family immediately before a write, then re-read if the protocol changed. */
async function reconcileSharedModelBeforeWrite(client: SupportedClient): Promise<void> {
  const wanted = desiredSharedModel(client);
  if (wanted === undefined) return;
  const current = appliedSharedModel?.client === client ? appliedSharedModel.model : undefined;
  applySharedModelToClient(client, wanted);
  if (current === wanted) return;
  const next = await client.readStatus();
  if (active !== client) return;
  dpiOptions = await client.getDpiOptions();
  capabilities = readCapabilities(next);
  if (activeDevice === client.device) {
    recordDeviceStatus(client.device, next);
    applyStatus(next);
  }
}

/** Activate a mouse client and remember it as the preferred device. */
/**
 * `rememberReceiver: false` connects a receiver's mouse without recording it:
 * the sibling fallback after a failed keyboard read cannot tell "no keyboard
 * paired" from a keyboard that failed to answer, so the record would push a
 * real keyboard aside on every later connect.
 */
async function activateClientNow(
  client: SupportedClient,
  options: { rememberReceiver?: boolean; silentReceiver?: "keyboard" | "show" | "fail"; manualDeparture?: boolean } = {},
): Promise<void> {
  while (refreshInProgress) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 25));
  }
  const switchingDevice = activeDevice !== client.device;
  if (active && active !== client) await active.close().catch(() => undefined);
  if (!permitM484Departure(options.manualDeparture === true)) {
    await cancelM484Activation(client);
    return;
  }
  clearPendingChanges();
  latestDeviceStatus = null;
  clearActiveClients();
  clearActiveKeyboard();
  if (switchingDevice) {
    onboardProfiles = null;
    editedNapeLayer = null;
    ksnakeMacros = null;
    stagedKsnakeMacros = null;
    ksnakeMacrosLoading = false;
    ksnakeMacrosError = null;
    wallhackMacros = null;
    wallhackMacrosLoading = false;
    wallhackMacrosError = null;
    redragonMacros = null;
    redragonMacrosLoading = false;
    redragonMacrosError = null;
    wallhackCurves = null;
    wallhackCurvesLoading = false;
    wallhackCurvesError = null;
    xiaomiMacros = null;
    xiaomiMacrosLoading = false;
    xiaomiMacrosError = null;
    m2nexProfiles = null;
    activeM2NexProfile = 0;
    m2nexProfileDirty = false;
  }
  buttons = null;
  logitechPersistentButtons = null;
  razerLayoutButtons = null;
  razerLayoutHypershiftButtons = null;
  razerLayoutHypershiftLoading = false;
  clearNapeKeymaps();
  activeDevice = client.device;
  recordDiagnosticCommand("Read device status");
  lastRenderedStatusKey = null;
  active = client;
  activeWorkspaceTab = "overview";

  try {
    if (C().isEggWeClient(client)) await C().eggWePrepare(client);
    if (needsOpenClasses().some((cls) => cls !== undefined && client instanceof cls)) await (client as { open(): Promise<unknown> }).open();

    if (pulsarClient() !== null) {
      await showPulsarExplorer(client as PulsarClient);
    } else {
      applySavedSharedModelToClient(client);
      const status = await reconcileSharedModelAfterRead(client, await client.readStatus());
      // A receiver that also carries a keyboard interface answered without a
      // mouse behind it: it is a keyboard dongle (a Keychron Link exposes
      // Launcher's mouse collection next to VIA), or its mouse is asleep. That
      // is not proof of a mouse, so drop any record of one and try the
      // keyboard. When the keyboard already failed, nothing on the receiver
      // answered: fail the connect instead of opening an empty mouse page.
      const silentReceiver = options.silentReceiver ?? "keyboard";
      if (status.ui?.settingsReady === false && silentReceiver === "fail") {
        // The keyboard fallback already found this interface as a sibling of
        // the receiver's keyboard; don't re-check it against an enumeration
        // that may come back empty.
        forgetMouseReceiver(client.device);
        await client.close().catch(() => undefined);
        throw new Error(st("ctl.receiverSilent"));
      }
      if (status.ui?.settingsReady === false && silentReceiver === "keyboard") {
        const devices = await authorizedHidDevices();
        if (await isSharedReceiver(client.device, devices)) {
          forgetMouseReceiver(client.device);
          const keyboard = siblingKeyboardClient(client.device, devices);
          if (keyboard) {
            await activateKeyboardClientNow(keyboard);
            return;
          }
        }
      }
      dpiOptions = await client.getDpiOptions();
      const dm = dmClient();
      const keychron = keychronNapeClient();
      if (dm) lastSleepSeconds = status.sleepTimeout ?? dm.getSleepOptions()[0] ?? 60;
      else if (keychron) {
        lastSleepSeconds = status.sleepTimeout ?? keychron.getSleepOptions()[0] ?? 60;
      }
      recordDeviceStatus(client.device, status);
      // A receiver the keyboard drivers claim just answered as a mouse: remember
      // it so it lists and reconnects as one from now on (#1362).
      if (options.rememberReceiver !== false && status.ui?.settingsReady !== false
        && await isSharedReceiver(client.device, await authorizedHidDevices())) {
        rememberMouseReceiver(client.device);
      }
      // Optional setters/getters are runtime capabilities of the selected
      // client. Populate them before rendering so controls such as RAWM angle
      // tuning are editable on the first status snapshot.
      capabilities = readCapabilities(status);
      applyStatus(status);
      if (isNoirProfileDevice(status) && m2nexProfiles === null) seedM2NexProfiles(status);
      if (!isNoirProfileDevice(status)) {
        m2nexProfiles = null;
        activeM2NexProfile = 0;
        m2nexProfileDirty = false;
      }
      await readButtons();
      await readPersistentButtons(status);
      await readRazerLayoutButtons(status);
      await probeReceiverFirmware(client, status.connectionType);
      await loadNapeKeymap(status.napeLayer ?? editedNapeLayer ?? 1);
      if (isA(client, CM()?.RedragonM719ProHidClient)) {
        await client.startNotifications(() => {
          void refreshStatus();
        }).catch(() => false);
      } else if (isA(client, CM()?.A4techHidClient)) {
        const startNotifications = (client as unknown as {
          startNotifications?: (onChange: () => void) => Promise<boolean>;
        }).startNotifications;
        if (typeof startNotifications === "function") {
          await startNotifications.call(client, () => {
            void refreshStatus();
          }).catch(() => false);
        }
      }
      // Its DPI button sends the current DPI and polling rate, which no request can read.
      if (status.ui?.family === "ninjutso-sora-v1" && "startNotifications" in client) {
        await client.startNotifications(() => {
          void refreshStatus();
        }).catch(() => false);
      }
      if (dm) {
        await dm.startNotifications(() => {
          void refreshStatus();
        }).catch(() => false);
      }
    }

    await refreshSidebar();
    rememberActiveDevice(client.device);
    startAutomaticRefresh();
    setConnectionButtons(false, "Add device");
    pushToast("success", st("ctl.connectedTo", { name: statusNameForClient(client) }));
  } catch (error) {
    // The receiver may carry a keyboard now; let the next connect probe that first.
    if (!(client.device instanceof SharedLightspeedDevice)) forgetMouseReceiver(client.device);
    // A failed activation must not leave the closed client as the active one:
    // that hides the empty state and blocks reconnectAuthorizedDevice.
    if (active === client) {
      showDisconnectedState();
      emit();
    }
    throw error;
  }
}

/** Activate a keyboard: identity, polling and trigger only — no mouse status. */
async function activateKeyboardClientNow(client: KeyboardClient, manualDeparture = false, expectedKeyboard?: KeyboardClient): Promise<void> {
  while (refreshInProgress) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 25));
  }
  if (expectedKeyboard && activeKeyboard !== expectedKeyboard) {
    await cancelM484Activation(client);
    return;
  }
  const previous = active;
  if (previous) await previous.close().catch(() => undefined);
  if ((expectedKeyboard && activeKeyboard !== expectedKeyboard) || !permitM484Departure(manualDeparture)) {
    await cancelM484Activation(client);
    return;
  }
  const closing = showDisconnectedState();
  // Invalidate the old session synchronously, then wait for its HID handle to close.
  if (closing) await closing;
  activeDevice = client.device;
  activeKeyboard = client;
  captureKeyboard(client.family, client.device);
  void loadKeyboardFrameRules().then(() => refreshKeyboardDiagnostics(client), () => undefined);
  recordDiagnosticCommand("Read keyboard status");
  activeWorkspaceTab = "overview";
  deviceStatusText = st("ctl.connected");
  readStatus = st("kb.reading");
  keyboardBusy = true;
  keyboardStatusText = st("kb.reading");
  emit();
  try {
    await client.open();
    keyboardIdentity = await client.readIdentity();
    keyboardPolling = client.readPolling ? await client.readPolling() : null;
  } catch (error) {
    recordDiagnosticError(error, st("kb.readFailed"), false);
    if (error instanceof Error) recordedKeyboardErrors.add(error);
    // A shared receiver with a mouse behind it: a Logitech receiver answers
    // "no supported keyboard paired" and its own interface opens as the mouse;
    // a Keychron Link-KM's mouse sits on another interface of the receiver.
    const noKeyboardPaired = error instanceof Error && /no supported keyboard paired/i.test(error.message);
    const receiverMouse = noKeyboardPaired
      ? await createMouseClient(client.device).catch(() => null)
      : await siblingMouseClient(client.device, await authorizedHidDevices()).catch(() => null);
    if (receiverMouse) {
      await client.close().catch(() => undefined);
      releaseKeyboard(client.device);
      keyboardBusy = false;
      keyboardStatusText = null;
      activeKeyboard = null;
      activeDevice = null;
      deviceStatusText = st("ctl.opening");
      readStatus = st("ctl.reading", { name: statusNameForClient(receiverMouse) });
      emit();
      // Only "no supported keyboard paired" proves there is no keyboard to find.
      // The keyboard just failed, so a silent mouse must not bounce back to it.
      // A Logitech receiver that says no keyboard is paired has a mouse behind
      // it (maybe asleep); a sibling interface that stays silent too means
      // nothing on the receiver can be read.
      await activateClientNow(receiverMouse, {
        rememberReceiver: noKeyboardPaired,
        silentReceiver: noKeyboardPaired ? "show" : "fail",
      });
      return;
    }
    await client.close().catch(() => undefined);
    releaseKeyboard(client.device);
    keyboardBusy = false;
    keyboardStatusText = null;
    activeKeyboard = null;
    activeDevice = null;
    deviceStatusText = st("ctl.connFailed");
    readStatus = error instanceof Error ? error.message : st("kb.readFailed");
    emit();
    throw error;
  }
  keyboardBusy = false;
  keyboardStatusText = null;
  if (client.device instanceof SharedLightspeedDevice) {
    stopKeyboardBrightness = client.watchBrightness?.((value) => {
      const status = keyboardWorkspace.vendorStatus;
      const brightness = status?.logitech?.brightness;
      if (activeKeyboard !== client || keyboardBusy || !status?.logitech || !brightness
        || value < brightness.min || value > brightness.max) return;
      keyboardWorkspace = {
        ...keyboardWorkspace,
        vendorStatus: { ...status, logitech: { ...status.logitech, brightness: { ...brightness, value } } },
      };
      emit();
    });
  }
  // As handleSharedLightspeedChange does for keyboards on a LIGHTSPEED receiver.
  stopKeyboardLink = client.watchLink?.((online) => {
    if (activeKeyboard !== client) return;
    if (online) void runKeyboardCommand({ kind: "refresh" }, client);
    else {
      keyboardStatusText = st("ctl.notConnected");
      emit();
    }
  });
  readStatus = keyboardIdentity.name;
  await refreshSidebar();
  rememberActiveDevice(client.device);
  setConnectionButtons(false, "Add device");
  pushToast("success", st("kb.connectedTo", { name: keyboardIdentity.name }));
  void loadKeyboardTrigger(client);
}

/** Read every live key's trigger in the background so the panel opens fast. */
async function loadKeyboardTrigger(client: KeyboardClient): Promise<void> {
  keyboardBusy = true;
  keyboardStatusText = st(client.readTrigger ? "kb.readingTrigger" : "kb.reading");
  emit();
  try {
    const trigger = client.readTrigger ? await client.readTrigger() : { matrix: [], keys: [] };
    if (activeKeyboard !== client) return;
    keyboardMatrix = trigger.matrix;
    keyboardKeys = trigger.keys;
    if (keyboardSelected === null && trigger.keys.length > 0) {
      const first = trigger.keys[0];
      keyboardSelected = { row: first.row, col: first.col };
      keyboardSelectedKeys = [{ row: first.row, col: first.col }];
    }
    const workspace = await client.command({ kind: "refresh" });
    if (activeKeyboard !== client) return;
    keyboardWorkspace = { ...keyboardWorkspace, ...workspace };
    keyboardStatusText = null;
  } catch (error) {
    if (activeKeyboard !== client) return;
    recordDiagnosticError(error, st("kb.readFailed"), false);
    keyboardStatusText = error instanceof Error ? error.message : st("kb.readFailed");
  } finally {
    if (activeKeyboard === client) {
      keyboardBusy = false;
      refreshKeyboardDiagnostics(client);
      emit();
    }
  }
}

/** Queue a device activation so only one keyboard/mouse switch runs at a time. */
function activateClient(target: SupportedClient | KeyboardClient, autoConnect = false, expectedKeyboard?: KeyboardClient, manualDeparture = false): Promise<void> {
  const run = activationQueue.then(async () => {
    // The queued body reads the lazy driver tables (accessors, preview
    // stand-ins); nothing may set `active` before they exist.
    await ensureDriverModules();
    if (expectedKeyboard && activeKeyboard !== expectedKeyboard) return;
    // Cheap automatic preflight; the actual teardown boundary checks again.
    if (!manualDeparture && !permitM484Departure(false)) {
      await cancelM484Activation(target);
      return;
    }
    activationInProgress = true;
    emit();
    try {
      if (autoConnect && !isKeyboardClient(target)) {
        if (target.device === activeDevice) {
          await refreshSidebar();
          return;
        }
        const prepared = await prepareAutoConnectClient(target);
        if (!prepared) {
          await refreshSidebar();
          return;
        }
        // A probe opens the candidate; discard it if unplugged while it answered.
        if (prepared !== target) {
          const devices = await navigator.hid?.getDevices().catch(() => []) ?? [];
          if (!devices.includes(prepared.device)) {
            if (activeDevice !== prepared.device) await prepared.close().catch(() => undefined);
            await refreshSidebar();
            return;
          }
        }
        target = prepared;
        deviceStatusText = st("ctl.newDevice");
        readStatus = st("ctl.reading", { name: statusNameForClient(target) });
        emit();
      }
      if (isKeyboardClient(target)) await activateKeyboardClientNow(target, manualDeparture, expectedKeyboard);
      else await activateClientNow(target, { manualDeparture });
    } finally {
      activationInProgress = false;
      emit();
      flushPendingDeviceModel();
    }
    maybeLoadX11ConnectionSettings();
  });
  activationQueue = run.then(() => undefined, () => undefined);
  return run;
}

async function showPulsarExplorer(client: PulsarClient): Promise<void> {
  await client.open();
  deviceStatusText = st("ctl.connected");
  readStatus = client.describeCollections();
  emit();
  await client.readDeviceInfo();
  const status = await client.readStatus();
  dpiOptions = client.getDpiOptions();
  recordDeviceStatus(client.device, status);
  capabilities = readCapabilities();
  applyStatus(status);
  startAutomaticRefresh();
}

function showDisconnectedState(): Promise<void> | undefined {
  if (refreshTimer !== null) {
    window.clearInterval(refreshTimer);
    refreshTimer = null;
  }
  clearActiveClients();
  const closing = clearActiveKeyboard();
  activeDevice = null;
  latestReceiverFirmware = null;
  onboardProfiles = null;
  editedNapeLayer = null;
  ksnakeMacros = null;
  stagedKsnakeMacros = null;
  ksnakeMacrosLoading = false;
  ksnakeMacrosError = null;
  wallhackMacros = null;
  wallhackMacrosLoading = false;
  wallhackMacrosError = null;
  redragonMacros = null;
  redragonMacrosLoading = false;
  redragonMacrosError = null;
  wallhackCurves = null;
  wallhackCurvesLoading = false;
  wallhackCurvesError = null;
  xiaomiMacros = null;
  xiaomiMacrosLoading = false;
  xiaomiMacrosError = null;
  m2nexProfiles = null;
  activeM2NexProfile = 0;
  m2nexProfileDirty = false;
  lastRenderedStatusKey = null;
  capabilities = null;
  clearPendingChanges();
  latestDeviceStatus = null;
  buttons = null;
  logitechPersistentButtons = null;
  razerLayoutButtons = null;
  razerLayoutHypershiftButtons = null;
  razerLayoutHypershiftLoading = false;
  clearNapeKeymaps();
  setPageTitle();
  deviceStatusText = st("ctl.noDevice");
  readStatus = st("ctl.addSidebar");
  setConnectionButtons(false, "Add device");
  return closing;
}

/** Refresh the sidebar when an already-active device reconnects. */
function handleHidConnect(event: HIDConnectionEvent): void {
  if (isSharedLightspeedReceiver(event.device)) {
    void refreshSidebar();
    if (!active && !activeKeyboard) void reconnectAuthorizedDevice();
    return;
  }
  if (activeDevice === event.device) {
    void refreshSidebar();
    return;
  }
  const draft = existingM484DraftSession(activeKeyboard);
  if (draft?.dirty || draft?.getSnapshot().operation) {
    void refreshSidebar();
    return;
  }
  void (async () => {
    await ensureDriverModules();
    const client = await createSupportedClient(event.device);
    if (!client) {
      void refreshSidebar();
      return;
    }

    if (C().isEggWeClient(client)) {
      const all = await navigator.hid?.getDevices() ?? [];
      await refreshSidebar(all);
      const result = await C().eggWeResolveConnect(event.device, eggWeClient(), activeDevice, all);
      if (result.action === "ignore") return;
      if (result.action === "refresh") {
        try {
          const status = await result.client.readStatus();
          recordDeviceStatus(result.client.device, status);
          applyStatus(status);
          startAutomaticRefresh();
        } catch {
        }
        return;
      }
      deviceStatusText = result.reason === "path" ? st("ctl.switchingPath") : st("ctl.newDevice");
      readStatus = result.reason === "path"
        ? st("ctl.preferUsb")
        : st("ctl.reading", { name: C().EGG_WE_DISPLAY_NAME });
      emit();
      await activateClient(result.client);
      return;
    }

    await activateClient(client, true);
  })().catch((error: unknown) => {
    deviceStatusText = st("ctl.connFailed");
    readStatus = error instanceof Error ? error.message : st("ctl.unableRead");
    toastForError("Connection failed", error);
    void refreshSidebar();
  });
}

/** Drop a removed device and switch to a replacement when one is still authorized. */
function handleHidDisconnect(event: HIDConnectionEvent): void {
  deviceStatuses.delete(event.device);
  if (isSharedLightspeedReceiver(event.device)) {
    const detached = activeDevice instanceof SharedLightspeedDevice && activeDevice.receiver.ownsInterface(event.device);
    forgetSharedLightspeedInterface(event.device);
    if (detached) {
      const client = active;
      showDisconnectedState();
      void client?.close().catch(() => undefined);
      void reconnectAuthorizedDevice();
    }
    void refreshSidebar();
    return;
  }
  // Multi-collection drivers (cmd + notify) treat either handle as the active mouse.
  if (event.device !== activeDevice && !C().eggWeOwnsDevice(eggWeClient(), event.device)) {
    void refreshSidebar();
    return;
  }
  showDisconnectedState();
  pushToast("info", st("ctl.mouseGone"), event.device.productName || st("ctl.deviceRemoved"));
  void (async () => {
    const devices = (await navigator.hid?.getDevices() ?? [])
      .filter((device) => device !== event.device);
    const logical = await listLogicalDevices(devices);
    const replacement = (await Promise.all(logical.filter(
      device => !(device instanceof SharedLightspeedDevice) || device.isOnline,
    ).map((device) => createSupportedClient(device))))
      .find((client): client is SupportedClient => client !== null);
    if (replacement) {
      await activateClient(replacement);
    } else {
      await refreshSidebar(devices);
    }
  })().catch((error: unknown) => {
    readStatus = error instanceof Error ? error.message : st("ctl.unableSwitchMouse");
    void refreshSidebar();
  });
}

function handleSharedLightspeedChange(device: SharedLightspeedDevice, removed = false): void {
  void refreshSidebar();
  if ((removed && activeDevice === device) || (activeDevice instanceof SharedLightspeedDevice
    && activeDevice.receiver === device.receiver && activeDevice.slot === device.slot && activeDevice !== device)) {
    const previous = active;
    showDisconnectedState();
    void previous?.close().catch(() => undefined);
  }
  if (!active && !activeKeyboard && (removed || device.isOnline)) {
    void reconnectAuthorizedDevice();
  } else if (activeDevice === device && activeKeyboard) {
    if (device.isOnline) void runKeyboardCommand({ kind: "refresh" }, activeKeyboard);
    else {
      keyboardStatusText = st("ctl.notConnected");
      emit();
    }
  } else if (activeDevice === device && device.isOnline) {
    void refreshStatus();
  }
}

/** Ask the browser for a device, then pick the best keyboard or mouse client. */
async function requestSupportedClient(
  onSelected?: (device: HIDDevice) => void,
): Promise<SupportedClient | KeyboardClient | null> {
  // Connect flows classify devices and read module-level tables (Razer probe,
  // egg-we control) from the lazy driver chunk below; load it before the picker.
  await ensureDriverModules();
  if (!navigator.hid) throw new Error(st("ctl.noWebHid"));
  const devices = await navigator.hid.requestDevice({ filters: HID_FILTERS });
  if (devices.length === 0) {
    // Native WebHID rejects when the picker is dismissed, so an empty list
    // only arrives from the Bridge shim — which has no picker to cancel, only
    // a native enumeration that matched nothing. Returning null here used to
    // end the attempt silently (status text flashing back with just a click
    // sound), hiding e.g. an unsupported-but-present receiver. Throw instead
    // so the attempt ends in the persistent error + toast below.
    if (isBridgeHidActive()) {
      const known = await navigator.hid.getDevices();
      throw new Error(bridgeEmptyResultMessage(known));
    }
    return null;
  }
  // Remember what was picked now, so a failure reports this device and not
  // whichever one happens to be active when the error lands.
  onSelected?.(devices[0]);

  if (devices.some((device) => C().eggWeIsSupported(device))) {
    const weClient = C().eggWeFromAuthorized(await C().eggWeAuthorizedPool(devices));
    if (weClient) return weClient;
  }

  const expanded = await expandSharedLightspeed(devices, true);
  const preferred = storedActiveDeviceKey();
  const ranked = (await Promise.all(expanded.filter(device =>
    !(device instanceof SharedLightspeedDevice) || device.isOnline,
  ).map(async (device) => ({
    device,
    client: await createSupportedClient(device) ?? (device instanceof SharedLightspeedDevice ? createKeyboardClient(device) : null),
    score: await clientSupportScore(device),
    preferred: Number(device instanceof SharedLightspeedDevice && device.storageKey === preferred),
    keyboard: Number(device instanceof SharedLightspeedDevice && device.kind === "keyboard"),
  }))))
    .filter((entry) => entry.client !== null)
    .sort((left, right) => right.preferred - left.preferred || right.score - left.score || left.keyboard - right.keyboard);
  const best = ranked[0];
  if (best?.client) {
    if (!isKeyboardClient(best.client) && C().isEggWeClient(best.client)) await C().eggWePrepare(best.client);
    return best.client;
  }

  const keyboard = expanded
    .filter(device => !(device instanceof SharedLightspeedDevice))
    .map(createKeyboardClient)
    .find((client): client is KeyboardClient => client !== null);
  if (keyboard) return keyboard;
  if (devices.some(isSharedLightspeedReceiver)) throw new Error(st("ctl.receiverSilent"));

  if (devices.some((device) => device.vendorId === BASILISK_V3_PRO_BLUETOOTH.vendorId
    && device.productId === BASILISK_V3_PRO_BLUETOOTH.productId)) {
    throw new Error(st("ctl.razerBluetooth"));
  }

  const details = devices.map((device) => describeHidDevice(device)).join(" · ");
  const nativeOnly = devices.find((device) => {
    const product = RAZER_PRODUCTS.get(device.productId) as { nativeOnly?: boolean } | undefined;
    return product?.nativeOnly === true;
  });
  if (nativeOnly) {
    // A nativeOnly model (e.g. the Viper Ultimate wireless receiver) moves its
    // control channel to a collection the browser refuses to expose, so the
    // picker filters should not offer it at all. If one was granted anyway,
    // say why it cannot work.
    const product = RAZER_PRODUCTS.get(nativeOnly.productId);
    throw new Error(
      `The ${product?.model ?? "mouse"} cannot be read in the browser: its control channel `
      + "sits on a protected HID collection. Razer only exposes it through the desktop "
      + "Synapse app, so this mouse needs a native client.",
    );
  }
  // The shape check above assumes a Razer control channel is always a single
  // Generic Desktop Mouse collection. That has held for every model verified
  // so far, but what collections a browser/OS combination actually exposes
  // over WebHID is decided below this app, by the platform — a mismatch there
  // wouldn't show up as a code difference. Rather than guess a new shape,
  // try the protocol itself against every Razer-vendor collection Chrome
  // granted before giving up.
  const razerCandidates = devices.filter((device) => device.vendorId === VENDOR_ID.razer);
  let probedRazer = false;
  if (razerCandidates.length > 0) {
    probedRazer = true;
    const probed = await C().razerProbeControlInterface(devices);
    if (probed) return probed;
  }

  // Confirmed on real hardware (issue #253): Chrome 153 (released 2026-09-08)
  // denies feature-report access to a Razer control collection that the exact
  // same machine/mouse/Windows install answers on under Chrome 152 -- an A/B
  // test with a portable pre-153 Chromium build isolated it to the browser
  // build alone, nothing OS- or driver-side. (Earlier theories in that thread
  // -- a Windows Update-reinstalled legacy Razer driver, an exclusive-handle
  // holder, a sandbox/ACL restriction -- were each tested and ruled out.) The
  // exact regressed Chromium change isn't pinned down yet, so this can only
  // warn by browser version, not detect the failure mode directly.
  const chrome153Plus = (() => {
    const match = /Chrome\/(\d+)/.exec(navigator.userAgent);
    return match !== null && Number(match[1]) >= 153;
  })();
  const chromeRegressionHint = probedRazer && chrome153Plus
    ? " This matches a Chrome 153+ regression: Chrome denies feature-report access to the Razer "
      + "control collection that older Chrome builds reach fine on the same machine (confirmed by "
      + "an A/B test against Chrome 152). Until Chromium fixes this, the workaround is running a "
      + "pre-153 Chromium build for this app instead of your regular Chrome."
    : "";

  const unsupportedMessage = (
    `Selected device is not a supported control interface (${details})`
    + (probedRazer ? ` [probed ${razerCandidates.length} Razer collection(s), none answered]` : "")
    + `. `
    + "Pick a vendor control interface (not a plain boot mouse). "
    + "If this keeps failing, note the VID/PID from this message."
    + chromeRegressionHint
  );
  if (probedRazer && chrome153Plus) throw new ChromeRazerAccessError(unsupportedMessage);
  throw new Error(unsupportedMessage);
}

/** Prompt the browser for a device, then activate the best keyboard or mouse. */
export async function connect(): Promise<void> {
  setConnectionButtons(true, "Connecting…");
  deviceStatusText = st("ctl.requesting");
  readStatus = st("ctl.choosePrompt");
  emit();

  let attempted: { vendorId: number; productId: number } | undefined;
  try {
    const client = await requestSupportedClient((device) => {
      attempted = { vendorId: device.vendorId, productId: device.productId };
    });
    if (!client) {
      deviceStatusText = st("ctl.notConnected");
      readStatus = st("ctl.noSelection");
      return;
    }
    deviceStatusText = st("ctl.opening");
    readStatus = st("ctl.reading", {
      name: isKeyboardClient(client)
        ? (client.device.productName || client.name)
        : statusNameForClient(client),
    });
    emit();
    await activateClient(client, false, undefined, true);
    if (activeDevice === client.device) track("device_connected", deviceProps(attempted));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to read the mouse.";
    const wrongDevice = isA(error, CM()?.NotAMouseError);
    if (!wrongDevice) recordDiagnosticError(error, message, false);
    track(wrongDevice ? "device_not_a_mouse" : "device_connection_failed", {
      ...deviceProps(attempted),
      ...scrubError(error),
    });
    if (eggClient() ?? eggWeClient()) {
      await active?.close().catch(() => undefined);
      active = null;
    }
    deviceStatusText = wrongDevice ? st("ctl.notMouse") : st("ctl.connFailed");
    readStatus = message;
    toastForError(wrongDevice ? "Not a mouse" : "Connection failed", error);
  } finally {
    setConnectionButtons(false, "Add device");
  }
}

/** Restore the active device after a reload, honouring the saved preference. */
async function reconnectAuthorizedDevice(): Promise<void> {
  if ((hasActiveClient() || activeKeyboard !== null) || reconnectInFlight) return;
  reconnectInFlight = true;

  let lastError: Error | null = null;
  try {
    // Browsers can restore WebHID authorization a fraction of a second after the
    // page is ready. Poll quickly at first so reloads do not feel stalled, then
    // keep a few wider retries for slower USB enumeration.
    const retryDelays = [0, 40, 60, 75, 100, 150, 225, 350, 500, 750];
    for (const delay of retryDelays) {
      if ((hasActiveClient() || activeKeyboard !== null)) return;
      if (delay) await waitForHidChange(delay);
      if ((hasActiveClient() || activeKeyboard !== null)) return;

      const devices = await navigator.hid?.getDevices() ?? [];
      const preferredKey = storedActiveDeviceKey();
      // Keyboards are not `SupportedClient`s, so rank them alongside mice here:
      // a saved keyboard preference must win even when a supported mouse is also
      // authorized, and multiple keyboards must respect the saved preference
      // too. Mice keep the first slot when nothing is preferred, which was the
      // behavior before keyboards joined the reconnect path.
      const candidates = (await Promise.all((await listLogicalDevices(devices)).map(async (device) => {
        if (device instanceof SharedLightspeedDevice && !device.isOnline) return null;
        const client = await createSupportedClient(device) ?? createKeyboardClient(device);
        return client === null ? null : {
          client,
          preferred: deviceStorageKey(device) === preferredKey,
          keyboard: isKeyboardClient(client),
          score: await clientSupportScore(device),
        };
      })))
        .filter((entry): entry is { client: SupportedClient | KeyboardClient; preferred: boolean; keyboard: boolean; score: number } => entry !== null)
        .sort((left, right) => Number(right.preferred) - Number(left.preferred)
          || Number(left.keyboard) - Number(right.keyboard)
          || right.score - left.score)
        .map((entry) => entry.client);
      await refreshSidebar(devices);
      if (candidates.length === 0) continue;

      for (const client of candidates) {
        if ((hasActiveClient() || activeKeyboard !== null)) return;
        try {
          deviceStatusText = st("ctl.reconnecting");
          readStatus = isKeyboardClient(client) ? st("kb.reading") : st("ctl.readingPrev");
          emit();
          await activateClient(client);
          return;
        } catch (error) {
          lastError = error instanceof Error ? error : new Error(st("ctl.unableReconnect"));
          await client.close().catch(() => undefined);
        }
      }
    }
    if (!(hasActiveClient() || activeKeyboard !== null)) {
      deviceStatusText = st("ctl.notConnected");
      readStatus = lastError?.message ?? st("ctl.useAdd");
      if (lastError) pushToast("error", st("ctl.couldNotReconnect"), lastError.message);
      emit();
    }
  } finally {
    reconnectInFlight = false;
  }
}

function setConnectionButtons(disabled: boolean, label: string): void {
  connectDisabled = disabled;
  connectLabel = label;
  emit();
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function waitForHidChange(milliseconds: number): Promise<void> {
  const hid = navigator.hid;
  if (!hid) return wait(milliseconds);
  return new Promise((resolve) => {
    const finish = (): void => {
      window.clearTimeout(timer);
      hid.removeEventListener("connect", finish);
      resolve();
    };
    const timer = window.setTimeout(finish, milliseconds);
    hid.addEventListener("connect", finish, { once: true });
  });
}

export function startCustomDpi(): void {
  if (customDpiEditing) return;
  customDpiEditing = true;
  customDpiText = customDpiText.replace(/[^\d]/g, "");
  emit();
}

function activeDpiOptions(): number[] {
  const stagedStatus = latestDeviceStatus ? withPendingChanges(latestDeviceStatus) : null;
  return dpiOptionsForStage(dpiOptions, stagedStatus, stagedStatus?.activeDpiStage);
}

export function setCustomDpiText(value: string): void {
  const digits = value.replace(/\D/g, "");
  const options = activeDpiOptions();
  const max = options.length > 0 ? Math.max(...options) : null;
  customDpiText = max !== null && digits !== "" && Number(digits) > max ? String(max) : digits;
  emit();
}

export function commitCustomDpi(): void {
  const dpi = Number(customDpiText.replace(/[^\d]/g, ""));
  const options = activeDpiOptions();
  if (!Number.isInteger(dpi) || !options.includes(dpi)) {
    const closest = Number.isInteger(dpi) && dpi > 0 ? closestDpiOption(options, dpi) : null;
    setReadStatus(closest === null
      ? st("ctl.dpiUnsupported")
      : st("ctl.closestStep", { dpi: dpi.toLocaleString(), closest: closest.toLocaleString() }));
    return;
  }
  if (applyDpiValue(dpi)) cancelCustomDpi(dpi);
}

export function cancelCustomDpi(dpi?: number): void {
  const fallback = dpi ?? latestDeviceStatus?.dpi ?? dpiOptions[0] ?? 800;
  customDpiEditing = false;
  customDpiText = `${fallback.toLocaleString()} DPI`;
  emit();
}

export function applyDpiValue(dpi: number, options?: { force?: boolean }): boolean {
  if (!hasActiveClient() || !activeDpiOptions().includes(dpi)) return false;
  stageChange({
    key: "dpi",
    label: `DPI ${dpi.toLocaleString()}`,
    command: `Set DPI to ${dpi.toLocaleString()}`,
    progress: `Setting ${dpi.toLocaleString()} DPI…`,
    preview: (status) => {
      status.dpi = dpi;
      if (status.dpiY !== undefined) status.dpiY = dpi;
      // Stage-aware mice: presets write the active stage; keep the table in sync.
      if (status.dpiStages && status.activeDpiStage != null && status.activeDpiStage < status.dpiStages.length) {
        status.dpiStages = status.dpiStages.map((value, index) => (
          index === status.activeDpiStage ? dpi : value
        ));
      }
    },
    apply: async () => {
      await requireClientMethod("setDpi", "DPI").setDpi(dpi);
    },
  }, options);
  return true;
}

export function applyDpiStageCount(count: number): void {
  if (!hasActiveClient()) return;
  const editor = latestDeviceStatus?.ui?.dpiStageEditor;
  if (!editor || editor.countEditable !== true) return;
  if (!Number.isInteger(count) || count < 1 || count > editor.maxStages) return;
  if (!("setDpiStageCount" in requireSettingsClient())) return;
  if (settingInProgress) {
    // Refused before the clean-up below, which would remove edits the running flash still needs.
    setReadStatus(st("ctl.waitFlash"));
    return;
  }
  // The count on the mouse when this is written: a staged backup goes first, other staged edits do not count.
  const written = structuredClone(latestDeviceStatus!);
  pendingChanges().find((change) => change.key === SAVED_SETTINGS_KEY)?.preview?.(written);
  const currentCount = written.dpiStages?.length ?? count;
  const selected = withPendingChanges(latestDeviceStatus!).activeDpiStage ?? 0;
  if (count < currentCount || selected >= count) dropPendingChange("dpi-active-stage");
  // Also when only a staged increase is taken back: the stage will not exist.
  for (const change of pendingChanges()) {
    const match = /^dpi-stage(?:-color)?-(\d+)$/.exec(change.key);
    if (match && Number(match[1]) >= count) dropPendingChange(change.key);
  }
  stageChange({
    key: "dpi-stage-count",
    priority: count > currentCount ? -1 : count < currentCount ? 1 : 0,
    label: `${count} DPI stage${count === 1 ? "" : "s"}`,
    command: `Set DPI stage count to ${count}`,
    progress: `Setting ${count} DPI stages…`,
    preview: (status) => {
      const current = status.dpiStages?.slice() ?? [];
      const stored = storedDpiStages(status);
      status.dpiStages = count <= current.length
        ? current.slice(0, count)
        : [...current, ...Array.from({ length: count - current.length }, (_, index) => stored.x?.[current.length + index] ?? current.at(-1) ?? status.dpi)];
      if (status.dpiStagesY) {
        const currentY = status.dpiStagesY;
        status.dpiStagesY = count <= currentY.length
          ? currentY.slice(0, count)
          : [...currentY, ...Array.from({ length: count - currentY.length }, (_, index) => stored.y?.[currentY.length + index] ?? currentY.at(-1) ?? status.dpiY ?? status.dpi)];
      }
      if (status.dpiStageColors) {
        status.dpiStageColors = count <= status.dpiStageColors.length
          ? status.dpiStageColors.slice(0, count)
          : [...status.dpiStageColors, ...Array.from(
            { length: count - status.dpiStageColors.length },
            () => status.dpiStageColors?.at(-1) ?? "#000000",
          )];
      }
      if ((status.activeDpiStage ?? 0) >= count) {
        status.activeDpiStage = count - 1;
        status.dpi = status.dpiStages[count - 1] ?? status.dpi;
        if (status.dpiStagesY) status.dpiY = status.dpiStagesY[count - 1] ?? status.dpiY;
      }
    },
    apply: async () => {
      await requireClientMethod("setDpiStageCount", "DPI stage count").setDpiStageCount(count);
    },
  });
}

export function applyDpiStageColor(stage: number, color: string): void {
  if (!hasActiveClient() || !/^#[0-9a-f]{6}$/i.test(color)) return;
  const colors = latestDeviceStatus ? withPendingChanges(latestDeviceStatus).dpiStageColors : undefined;
  if (!colors || !Number.isInteger(stage) || stage < 0 || stage >= colors.length) return;
  const normalized = color.toLowerCase();
  stageChange({
    key: `dpi-stage-color-${stage}`,
    label: `Stage ${stage + 1} color`,
    command: `Set DPI stage ${stage + 1} color to ${normalized}`,
    progress: `Setting DPI stage ${stage + 1} color…`,
    preview: (status) => {
      const next = status.dpiStageColors?.slice() ?? [];
      next[stage] = normalized;
      status.dpiStageColors = next;
    },
    apply: async () => {
      await requireClientMethod("setDpiStageColor", "DPI stage color").setDpiStageColor(stage, normalized);
    },
  });
}

export function applyActiveDpiStage(stage: number): void {
  if (!hasActiveClient()) return;
  const stages = latestDeviceStatus ? withPendingChanges(latestDeviceStatus).dpiStages : undefined;
  if (!stages || !Number.isInteger(stage) || stage < 0 || stage >= stages.length) return;
  stageChange({
    key: "dpi-active-stage",
    label: `DPI stage ${stage + 1}`,
    command: `Set active DPI stage to ${stage + 1}`,
    progress: `Selecting DPI stage ${stage + 1}…`,
    preview: (status) => {
      status.activeDpiStage = stage;
      status.dpi = status.dpiStages?.[stage] ?? status.dpi;
    },
    apply: async () => {
      await requireClientMethod("setActiveDpiStage", "DPI stage").setActiveDpiStage(stage);
    },
  });
}

export function applyDpiStageValue(stage: number, rawDpi: number): void {
  if (!hasActiveClient()) return;
  // A client that can address the axes separately must not take the numeric
  // route: that one mirrors X into Y and would discard the stage's Y.
  if (dpiStageAxesWriterName() !== null
    && (latestDeviceStatus?.ui?.family !== "mchose" || latestDeviceStatus.supportsSeparateDpiAxes === true)) {
    applyDpiStageAxes(stage, { x: rawDpi });
    return;
  }
  // A mouse that reports its stages but cannot rewrite them (fixed stages, as
  // on the Redgear X13 Pro) skips the value: a game profile or profile key
  // then still applies the rest instead of failing at flash time.
  if (!clientHasMethod("setDpiStageValue")) return;
  const stagedStatus = latestDeviceStatus ? withPendingChanges(latestDeviceStatus) : null;
  const stages = stagedStatus?.dpiStages ?? latestDeviceStatus?.dpiStages;
  if (!stages || !Number.isInteger(stage) || stage < 0 || stage >= stages.length) return;
  const options = dpiOptionsForStage(dpiOptions, stagedStatus, stage);
  const dpi = closestDpiOption(options, rawDpi) ?? rawDpi;
  if (!options.includes(dpi)) {
    setReadStatus(st("ctl.dpiNotSupported", { dpi: rawDpi.toLocaleString() }));
    emit();
    return;
  }
  stageChange({
    key: `dpi-stage-${stage}`,
    label: `Stage ${stage + 1} · ${dpi.toLocaleString()} DPI`,
    command: `Set DPI stage ${stage + 1} to ${dpi.toLocaleString()}`,
    progress: `Setting stage ${stage + 1} to ${dpi.toLocaleString()} DPI…`,
    preview: (status) => {
      // Pad first so a newly added stage (only present via a staged count
      // increase) still diffs against the device snapshot in matchesDeviceStatus.
      const next = status.dpiStages?.slice() ?? [];
      while (next.length <= stage) next.push(next.at(-1) ?? status.dpi);
      next[stage] = dpi;
      status.dpiStages = next;
      if ((status.activeDpiStage ?? 0) === stage) status.dpi = dpi;
    },
    apply: async () => {
      const client = requireClientMethod("setDpiStageValue", "DPI stage value") as NumericDpiStageClient;
      await client.setDpiStageValue(stage, dpi);
    },
  });
}

/**
 * Write one or both axes of a single DPI stage on a client that stores them
 * independently. The untouched axis is filled in from the stage's current
 * value, so a Y edit cannot silently move X.
 */
export function applyDpiStageAxes(stage: number, edit: { x?: number; y?: number }): void {
  if (!hasActiveClient()) return;
  const writer = dpiStageAxesWriterName();
  if (writer === null) return;
  const stagedStatus = latestDeviceStatus ? withPendingChanges(latestDeviceStatus) : null;
  const stages = stagedStatus?.dpiStages ?? latestDeviceStatus?.dpiStages;
  if (!stages || !Number.isInteger(stage) || stage < 0 || stage >= stages.length) return;
  const snap = (rawDpi: number): number | null => {
    const dpi = closestDpiOption(dpiOptions, rawDpi) ?? rawDpi;
    return dpiOptions.includes(dpi) ? dpi : null;
  };
  const x = edit.x === undefined ? null : snap(edit.x);
  const y = edit.y === undefined ? null : snap(edit.y);
  if ((edit.x !== undefined && x === null) || (edit.y !== undefined && y === null)) {
    setReadStatus(st("ctl.dpiNotSupported", { dpi: (edit.x ?? edit.y ?? 0).toLocaleString() }));
    emit();
    return;
  }
  const currentY = (stagedStatus?.dpiStagesY ?? latestDeviceStatus?.dpiStagesY)?.[stage] ?? stages[stage];
  const nextX = x ?? stages[stage];
  const nextY = y ?? currentY;
  // The change writes the resolved pair, so describe the pair — not just the
  // axis this edit moved. Two edits to one stage collapse onto the same key,
  // and the label of the second one must not hide the first one's write.
  const deviceY = latestDeviceStatus?.dpiStagesY;
  const described = [
    nextX !== latestDeviceStatus?.dpiStages?.[stage] ? `X ${nextX.toLocaleString()}` : null,
    deviceY !== undefined && nextY !== deviceY[stage] ? `Y ${nextY.toLocaleString()}` : null,
  ].filter((axis): axis is string => axis !== null);
  const axes = (described.length > 0 ? described : [
    x === null ? null : `X ${x.toLocaleString()}`,
    y === null ? null : `Y ${y.toLocaleString()}`,
  ].filter((axis): axis is string => axis !== null)).join(" · ");
  stageChange({
    key: `dpi-stage-${stage}`,
    label: `Stage ${stage + 1} · ${axes} DPI`,
    command: `Set DPI stage ${stage + 1} to ${axes} DPI`,
    progress: `Setting stage ${stage + 1} to ${axes} DPI…`,
    preview: (status) => {
      // Preview the resolved pair rather than only the axis this edit moved: a
      // later edit to the same stage replaces this change, and `matchesDeviceStatus`
      // and the editor's own row comparison both read this preview. A preview
      // that dropped the carried axis would make the editor re-issue it as a
      // fresh change on its next commit and misstate what is about to be written.
      const axesPresent = Array.isArray(status.dpiStagesY);
      const next = status.dpiStages?.slice() ?? [];
      while (next.length <= stage) next.push(next.at(-1) ?? status.dpi);
      next[stage] = nextX;
      status.dpiStages = next;
      if (axesPresent) {
        const nextY2 = status.dpiStagesY!.slice();
        while (nextY2.length <= stage) nextY2.push(nextY2.at(-1) ?? status.dpiY ?? status.dpi);
        nextY2[stage] = nextY;
        status.dpiStagesY = nextY2;
      }
      if ((status.activeDpiStage ?? 0) === stage) {
        status.dpi = nextX;
        if (axesPresent) status.dpiY = nextY;
      }
    },
    apply: async () => {
      const client = requireSettingsClient() as unknown as Record<string, ((stage: number, x: number, y: number) => Promise<unknown>) | undefined>;
      await client[writer]!(stage, nextX, nextY);
    },
  });
}

export function applyLogitechAxisDpi(dpiX: number, dpiY: number): void {
  if (!logitechClient()) return;
  if (!dpiOptions.includes(dpiX) || !dpiOptions.includes(dpiY)) {
    setReadStatus(st("ctl.axesAdvertised"));
    return;
  }
  stageChange({
    key: "dpi",
    label: `DPI X ${dpiX.toLocaleString()} · Y ${dpiY.toLocaleString()}`,
    command: `Set DPI axes to X ${dpiX.toLocaleString()} / Y ${dpiY.toLocaleString()}`,
    progress: `Setting X ${dpiX.toLocaleString()} · Y ${dpiY.toLocaleString()} DPI…`,
    preview: (status) => {
      status.dpi = dpiX;
      status.dpiY = dpiY;
    },
    apply: async () => {
      const client = logitechClient();
      if (!client) throw new Error(st("ctl.gone"));
      await client.setDpi(dpiX, dpiY);
    },
  });
}

/**
 * Live HITS press depth per button, 0 to 10. The mouse only streams it while
 * armed (see startAnalogPressStream), and stays silent otherwise even for a
 * hardware press. Nothing arrives when no Logitech mouse is connected.
 */
export function subscribeAnalogPress(listener: (left: number, right: number) => void): () => void {
  return logitechClient()?.onAnalogPress(listener) ?? (() => {});
}

/** Arms the live press-depth stream. Call while the HITS card with the meter is shown. */
export function startAnalogPressStream(): void {
  void logitechClient()?.startAnalogPressStream();
}

/** Disarms the stream. Call when the card showing the meter goes away. */
export function stopAnalogPressStream(): void {
  void logitechClient()?.stopAnalogPressStream();
}

/** A travel sample is valid only for the client that supplied it. */
export function watchButtonDepth(listener: (left: number | null, right: number | null) => void): () => void {
  const noop = () => {};
  if (isAnyPreview) return noop;
  const client = logitechClient();
  if (client && latestDeviceStatus?.analogButtonTuning && typeof client.onAnalogPress === "function"
    && typeof client.startAnalogPressStream === "function" && typeof client.stopAnalogPressStream === "function") {
    let stopped = false;
    const off = client.onAnalogPress((left, right) => {
      if (!stopped && client === logitechClient()) listener(left, right);
    });
    const arm = () => {
      if (!stopped && client === logitechClient() && !settingInProgress) {
        void client.startAnalogPressStream().catch(() => { if (!stopped) listener(null, null); });
      }
    };
    arm();
    const timer = window.setInterval(arm, 20_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      off();
      if (client === logitechClient()) void client.stopAnalogPressStream().catch(noop);
    };
  }
  type Travel = { lValid: boolean; rValid: boolean; lUm: number; rUm: number };
  const slx: { onTmrTravel?: (fn: (sample: Travel) => void) => () => void } | null =
    finalmouseClient() as { onTmrTravel?: (fn: (sample: Travel) => void) => () => void } | null;
  if (!latestDeviceStatus?.finalmouseIsSlx || !slx?.onTmrTravel) return noop;
  try {
    return slx.onTmrTravel(sample => {
      if (slx === finalmouseClient()) listener(sample.lValid ? sample.lUm : null, sample.rValid ? sample.rUm : null);
    });
  } catch {
    return noop;
  }
}

export function setAnalogTuningMode(mode: "independent" | "both"): void {
  analogTuning = { ...analogTuning, mode };
  emit();
}

export function setAnalogTuningValue(
  group: "left" | "right" | "both",
  setting: keyof AnalogTuning,
  value: number | boolean,
): void {
  analogTuning = { ...analogTuning, [group]: { ...analogTuning[group], [setting]: value } };
  emit();
  // A HITS step is only on-screen state until it is staged. With instant flash
  // on, stage it now, as every other setting does; otherwise it waits for Apply.
  if (!interfacePreferences.instantFlash) return;
  if (group === "both") applyLogitechAnalogButtons();
  else applyLogitechAnalogButton(group === "left" ? 0 : 1);
}

/**
 * Loads a preset into the HITS card. Equal buttons show on the Both tab, unequal
 * ones on Independent. With instant flash on it is written straight away (both
 * buttons staged together, so one profile write); otherwise it waits for Apply.
 */
export function loadAnalogPreset(left: AnalogTuning, right: AnalogTuning): void {
  const same = left.actuation === right.actuation
    && left.rapidTrigger === right.rapidTrigger
    && left.haptics === right.haptics
    && left.rapidTriggerEnabled === right.rapidTriggerEnabled;
  analogTuning = same
    ? { ...analogTuning, mode: "both", left: { ...left }, right: { ...right }, both: { ...left } }
    : { ...analogTuning, mode: "independent", left: { ...left }, right: { ...right } };
  emit();
  if (!interfacePreferences.instantFlash) return;
  if (same) {
    applyLogitechAnalogButtons();
  } else {
    applyLogitechAnalogButton(0);
    applyLogitechAnalogButton(1);
  }
}

/**
 * Both buttons' HITS changes share one writer, so a Both-buttons apply is one
 * profile write instead of two: the runner calls only the last change of a group.
 */
const ANALOG_BUTTON_GROUP = "logitech-analog-buttons";
type AnalogButtonChange = PendingChange & {
  button: 0 | 1;
  tuning: AnalogTuning;
  needsSave: boolean;
};

function pendingAnalogButtons(): AnalogButtonChange[] {
  return pendingChanges().filter((c): c is AnalogButtonChange => c.group === ANALOG_BUTTON_GROUP);
}

async function writeStagedAnalogButtons(report?: (result: WriteResult) => void): Promise<void> {
  const client = logitechClient();
  if (!client) throw new Error(st("ctl.gone"));
  const changes = pendingAnalogButtons().sort((a, b) => a.button - b.button);
  const staged = changes.map(({ button, tuning }) => ({ ...tuning, button }));
  // Live first, so it takes effect at once.
  const onboard = !gameProfileWriting && latestDeviceStatus?.deviceMode === "Onboard"
    && latestDeviceStatus.onboardProfileFormat?.writable === true;
  const sector = onboard && report ? latestDeviceStatus?.activeProfile ?? undefined : undefined;
  if (!onboard && changes.some(c => c.needsSave)) {
    report?.({ key: "hits", destination: "onboard", outcome: "failed" });
    throw new Error(st("ws.saveFailed"));
  }
  for (const change of changes) {
    if (client !== logitechClient()) throw new Error(st("ctl.gone"));
    try {
      // Even a lost acknowledgement can leave the live value updated.
      // Keep the save pending until the whole group succeeds or is discarded.
      change.needsSave = onboard;
      await client.setAnalogButtonTuning(change.button, change.tuning);
      // HID++ checks the returned actuation, rapid trigger, enable bit and haptics.
      report?.({ key: change.key, destination: "live", outcome: "confirmed" });
    } catch (error) {
      report?.({ key: change.key, destination: "live", outcome: "failed" });
      throw error;
    }
  }
  // Then the profile, which is what the mouse loads at power-on. Live values
  // alone are gone after a power cycle. Host mode and profiles that cannot be
  // written keep the live-only behavior, and so does a game profile: it must
  // never rewrite the mouse's stored profile each time a game starts or stops.
  if (onboard) {
    if (client !== logitechClient()) throw new Error(st("ctl.gone"));
    try {
      if (report) {
        // Each side has just passed setAnalogButtonTuning's validation and
        // readback. Pin the flash write to the original running profile, even
        // if a hardware button switches the mouse while the write is in flight.
        if (!sector || sector < 1 || !Number.isInteger(sector)) throw new Error(st("diag.notReported"));
        await client.writeActiveProfile({ sector, analogButtons: staged });
      } else {
        await client.persistAnalogButtonTuning(staged);
      }
      report?.({ key: "hits", destination: "onboard", sector, outcome: "saved" });
    } catch (error) {
      report?.({ key: "hits", destination: "onboard", sector, outcome: "failed" });
      throw error;
    }
  }
}

function stageAnalogButton(button: 0 | 1, tuning: AnalogTuning): void {
  const side = button === 0 ? "left" : "right";
  const previous = pendingAnalogButtons().find(c => c.button === button);
  if (previous && targetChanged([previous], latestDeviceStatus)) return;
  const change: AnalogButtonChange = {
    button, tuning: { ...tuning }, needsSave: previous?.needsSave ?? false,
    key: `analog-button-${button}`,
    group: ANALOG_BUTTON_GROUP,
    label: `${side === "left" ? "Left" : "Right"} HITS tuning`,
    command: `Set ${side} hall-effect button tuning`,
    progress: `Setting ${side} hall-effect button tuning…`,
    preview: (status) => {
      const buttons = status.analogButtonTuning?.buttons;
      if (buttons?.[button]) buttons[button] = { ...change.tuning };
    },
    apply: writeStagedAnalogButtons,
  };
  stageChange(change, { force: change.needsSave });
}

/** Stage a field edit without copying the other side's unrelated settings. */
export function editHits(scope: "left" | "right" | "both", values: Partial<AnalogTuning>): void {
  if (!latestDeviceStatus || !logitechClient() || settingInProgress) return;
  if (targetChanged(pendingChanges(), latestDeviceStatus)) return;
  const tuning = withPendingChanges(latestDeviceStatus).analogButtonTuning;
  if (!tuning || tuning.buttons.length !== 2) return;
  const { maxActuation, maxRapidTrigger, maxHaptics } = tuning;
  const valid = (n: number | undefined, min: number, max: number) => n === undefined || (Number.isInteger(n) && n >= min && n <= max);
  if (!valid(values.actuation, 1, maxActuation) || !valid(values.rapidTrigger, 1, maxRapidTrigger)
    || !valid(values.haptics, 0, maxHaptics)) return;
  batch(() => {
    for (const i of [0, 1] as const) {
      const side = i === 0 ? "left" : "right";
      if (scope !== "both" && scope !== side) continue;
      const next = { ...tuning.buttons[i], ...values };
      analogTuning = { ...analogTuning, [side]: next };
      stageAnalogButton(i, next);
    }
    emit();
  });
}

export function applyLogitechAnalogButton(button: 0 | 1): void {
  if (!logitechClient()) return;
  stageAnalogButton(button, button === 0 ? analogTuning.left : analogTuning.right);
}

function magneticClient(): MagneticButtonClient | null {
  const client = activeSettingsClient();
  const magnetic = CM()?.isMagneticButtonClient;
  return magnetic !== undefined && magnetic(client) ? client : null;
}

const MAGNETIC_SIDE = ["Left", "Right"] as const;

function stageMagneticButton(
  button: 0 | 1,
  setting: string,
  label: string,
  preview: (state: MagneticButtonStatus) => void,
  apply: (client: MagneticButtonClient) => Promise<unknown>,
): void {
  if (!magneticClient()) return;
  const name = `${MAGNETIC_SIDE[button]} click ${label}`;
  stageChange({
    key: `magnetic-${setting}-${button}`,
    priority: latestDeviceStatus?.brand === "Keychron" && setting === "trigger" ? -1 : 0,
    label: name,
    command: `Set the ${name.toLowerCase()}`,
    progress: `Setting the ${name.toLowerCase()}…`,
    preview: (status) => {
      const state = status.magneticButtons?.buttons[button];
      if (state) preview(state);
    },
    apply: async () => {
      const client = magneticClient();
      if (!client) throw new Error(st("ctl.gone"));
      await apply(client);
    },
  });
}

export function applyMagneticTriggerPoint(button: 0 | 1, point: number): void {
  stageMagneticButton(button, "trigger", `trigger point ${point}`, (state) => { state.triggerPoint = point; },
    (client) => client.setMagneticTriggerPoint(button, point));
}

export function applyMagneticReleasePoint(button: 0 | 1, point: number | null): void {
  const client = magneticClient();
  if (!client?.setMagneticReleasePoint) return;
  stageMagneticButton(button, "release", point === null ? "release follows trigger" : `release point ${point}`,
    (state) => { state.releasePoint = point; },
    (active) => active.setMagneticReleasePoint!(button, point));
}

export function applyMagneticRapidTrigger(button: 0 | 1, enabled: boolean, level: number, unit: string): void {
  stageMagneticButton(button, "rapid", enabled ? `rapid trigger ${level}${unit}` : "rapid trigger off",
    (state) => { state.rapidTriggerEnabled = enabled; state.rapidTrigger = level; },
    (client) => client.setMagneticRapidTrigger(button, enabled, level));
}

export function applyMagneticSwitchType(button: 0 | 1, type: "magnetic" | "optical"): void {
  const client = magneticClient();
  const buttons = latestDeviceStatus?.magneticButtons?.buttons;
  if (!client?.setMagneticSwitchTypes || !buttons) return;
  const types = stagedMagneticTypes ?? [buttons[0]?.switchType ?? "optical", buttons[1]?.switchType ?? "optical"] as ["magnetic" | "optical", "magnetic" | "optical"];
  const next: ["magnetic" | "optical", "magnetic" | "optical"] = [types[0], types[1]];
  next[button] = type;
  stagedMagneticTypes = next;
  stageChange({
    key: "magnetic-switch",
    label: `Switch: left ${next[0]}, right ${next[1]}`,
    command: "Choose the magnetic or optical switch",
    progress: "Choosing the switch type…",
    preview: (status) => {
      const state = status.magneticButtons?.buttons;
      if (state?.[0]) state[0].switchType = next[0];
      if (state?.[1]) state[1].switchType = next[1];
    },
    apply: async () => {
      const active = magneticClient();
      if (!active?.setMagneticSwitchTypes) throw new Error(st("ctl.gone"));
      await active.setMagneticSwitchTypes(stagedMagneticTypes ?? next);
    },
  });
}

export function subscribeButtonDepth(listener: (left: number, right: number) => void): () => void {
  let current: MagneticButtonClient | null = null;
  let stop = () => {};
  const bind = () => {
    const next = magneticClient();
    if (next === current) return;
    stop();
    current = next;
    listener(NaN, NaN);
    stop = next?.onButtonDepth?.(listener) ?? (() => {});
  };
  bind();
  const unsubscribe = subscribe(bind);
  return () => { unsubscribe(); stop(); };
}

export async function startMagneticCalibration(): Promise<void> {
  const client = magneticClient();
  if (!client?.calibrateMagneticButtons || settingInProgress || magneticCalibration.phase === "running") return;
  if (hasPendingChanges()) {
    pushToast("error", "Flash or discard the pending changes first", "Calibration cannot run while changes are waiting.");
    emit();
    return;
  }
  settingInProgress = true;
  magneticCalibrationAbort = new AbortController();
  magneticCalibration = { ...MAGNETIC_IDLE, phase: "running", message: "Starting…" };
  emit();
  try {
    await client.calibrateMagneticButtons((progress) => {
      magneticCalibration = { phase: "running", ...progress };
      emit();
    }, magneticCalibrationAbort.signal);
    magneticCalibration = { ...magneticCalibration, phase: "done", message: "Calibration Successful" };
  } catch (error) {
    magneticCalibration = { ...magneticCalibration, phase: "failed", message: error instanceof Error ? error.message : "Calibration Failed" };
  } finally {
    magneticCalibrationAbort = null;
    settingInProgress = false;
    emit();
    flushPendingDeviceModel();
  }
  lastRenderedStatusKey = null;
  void refreshStatus();
}

export function cancelMagneticCalibration(): void {
  magneticCalibrationAbort?.abort();
}

export function dismissMagneticCalibration(): void {
  if (magneticCalibration.phase === "running") return;
  magneticCalibration = MAGNETIC_IDLE;
  emit();
}

export function applyLogitechAnalogButtons(): void {
  if (!logitechClient()) return;
  stageAnalogButton(0, analogTuning.both);
  stageAnalogButton(1, analogTuning.both);
}

const BUNNY_HOP_KEY = "logitech-bunny-hop";
/**
 * Settings written into the active profile's sector. Flash is erased and
 * rewritten a whole sector at a time, so two of these staged together must
 * cost one erase cycle, not two.
 */
const PROFILE_SECTOR_GROUP = "logitech-profile-sector";
const DPI_SLOTS_KEY = "logitech-dpi-slots";
const PROFILE_NAME_KEY = "logitech-profile-name";
const PROFILE_RATE_KEY = "logitech-profile-rate";
const PROFILE_BUTTON_KEY_PREFIX = "logitech-profile-button";

let stagedBunnyHopMs: number | null = null;
let stagedProfileName: string | null = null;
let stagedProfileRates: { wireless: number | null; wired: number | null } = { wireless: null, wired: null };
type StagedProfileButtonEdit =
  | { kind: "assignment"; layer: "primary" | "g-shift"; button: number; binding: LogitechButtonAction | LogitechButtonBinding }
  | { kind: "macro"; layer: "primary" | "g-shift"; button: number; steps: LogitechMacroStep[]; shape: LogitechMacroShape; macro?: Macro };
const stagedProfileButtonEdits = new Map<string, StagedProfileButtonEdit>();
/**
 * DPI slots live in the active profile's stage table. The plan is edited as a
 * whole because the slot count is expressed by zeroing the stages that fall out
 * of use, so a single slot cannot be written on its own.
 */
let dpiSlotPlan: DpiStagePlan | null = null;
let dpiAxisLocks: boolean[] = [];
let editedProfile: number | "host" | null = null;
let editedNapeLayer: number | null = null;

async function writeStagedProfileSector(report?: (result: WriteResult) => void): Promise<void> {
  const client = logitechClient();
  if (!client) throw new Error(st("ctl.gone"));
  const entry = editedProfileEntry();
  if (!entry) throw new Error(st("ctl.noProfileOpen"));
  const ratesStaged = isPendingChange(PROFILE_RATE_KEY);
  const buttonEdits = [...stagedProfileButtonEdits.entries()]
    .filter(([key]) => isPendingChange(key))
    .map(([, edit]) => edit);
  const name = latestDeviceStatus?.name;
  const toggles = buttonEdits.some((edit) => edit.kind === "macro" && edit.macro?.mode === "toggle");
  let unsaved = false;
  if (toggles) await bridgeDefaultProfile().catch(() => { throw new Error(st("lgm.saveFailed")); });
  await client.writeActiveProfile({
    sector: entry.sector,
    bunnyHoppingMs: isPendingChange(BUNNY_HOP_KEY) ? stagedBunnyHopMs : null,
    dpiStages: isPendingChange(DPI_SLOTS_KEY) ? dpiSlotPlan : null,
    reportRateWirelessHz: ratesStaged ? stagedProfileRates.wireless : null,
    reportRateWiredHz: ratesStaged ? stagedProfileRates.wired : null,
    name: isPendingChange(PROFILE_NAME_KEY) ? stagedProfileName : null,
    buttonAssignments: buttonEdits
      .filter((edit): edit is Extract<StagedProfileButtonEdit, { kind: "assignment" }> => edit.kind === "assignment")
      .map(({ layer, button, binding }) => ({ layer, button, binding })),
    buttonMacros: buttonEdits
      .filter((edit): edit is Extract<StagedProfileButtonEdit, { kind: "macro" }> => edit.kind === "macro")
      .map(({ layer, button, steps, shape }) => ({ layer, button, steps, ...shape })),
  });
  if (client !== logitechClient()) return;
  if (report) {
    for (const change of pendingChanges()) {
      if (change.group === PROFILE_SECTOR_GROUP) report({ ...destination(change, entry.sector), outcome: "saved" });
    }
  }
  if (!isAnyPreview && name && buttonEdits.length && (toggles || isBridgeHidActive())) {
    await updateBridgeDefaultSnapshot(name, (snapshot) => storeButtons(snapshot, name, entry.sector, buttonEdits))
      .catch(() => { unsaved = toggles; });
    if (toggles) report?.({ key: HOST_BUTTONS_KEY, destination: "bridge", outcome: unsaved ? "failed" : "saved" });
  }
  if (!await reloadOnboardProfiles()) onboardProfiles = null;
  if (unsaved) throw new Error(st("lgm.saveFailed"));
}

export function editedProfileEntry(): OnboardProfile | null {
  if (editedProfile === "host" || editedProfile === null) return null;
  return onboardProfiles?.find((profile) => profile.sector === editedProfile) ?? null;
}

function editingStoredProfile(): boolean {
  return editedProfileEntry() !== null;
}

function syncEditedProfile(): void {
  if (!onboardProfiles) return;
  const stillThere = editedProfile !== "host"
    && onboardProfiles.some((profile) => profile.sector === editedProfile);
  if (stillThere) return;
  if (editedProfile === "host") return;
  editedProfile = lastDeviceMode === "Host"
    ? "host"
    : onboardProfiles.find((profile) => profile.isCurrent)?.sector ?? "host";
}

export function dpiSlotLimits(): DpiStageCapabilities | null {
  const format = lastProfileFormat;
  return format
    ? C().dpiStageCapabilitiesForOptions(C().capabilitiesForFormat(format.id).dpiStages, dpiOptions)
    : null;
}

export function dpiSlotsAvailable(): boolean {
  return editingStoredProfile() && dpiSlotLimits() !== null && dpiSlotPlan !== null;
}

/** True while the flash write sequence for stage tables is still unproven. */
export function dpiSlotsLocked(): boolean {
  return !(CM()?.PROFILE_DPI_WRITES_ENABLED ?? true) || lastProfileFormat?.writable !== true;
}

function syncDpiSlotPlan(): void {
  const limits = dpiSlotLimits();
  const entry = editedProfileEntry();
  if (!onboardProfiles) return;
  if (!entry || !limits || entry.dpiStages.length === 0) {
    dpiSlotPlan = null;
    return;
  }
  if (isPendingChange(DPI_SLOTS_KEY)) return;
  dpiSlotPlan = {
    stages: entry.dpiStages.slice(0, limits.maxStages).map((stage) => ({ ...stage })),
    defaultIndex: Math.min(entry.defaultDpiIndex ?? 0, entry.dpiStages.length - 1),
  };
}

function deviceDpiSlotPlan(): DpiStagePlan | null {
  const entry = editedProfileEntry();
  if (!entry || entry.dpiStages.length === 0) return null;
  return {
    stages: entry.dpiStages.map((stage) => ({ ...stage })),
    defaultIndex: Math.min(entry.defaultDpiIndex ?? 0, entry.dpiStages.length - 1),
  };
}

function syncProfileDerivedState(): void {
  syncEditedProfile();
  syncDpiSlotPlan();
  reportProfileStatus();
  emit();
}

function stageDpiSlots(): void {
  if (!logitechClient() || !dpiSlotPlan) {
    emit();
    return;
  }
  const stored = deviceDpiSlotPlan();
  if (stored && JSON.stringify(stored) === JSON.stringify(dpiSlotPlan)) {
    dropPendingChange(DPI_SLOTS_KEY);
    emit();
    return;
  }

  const count = dpiSlotPlan.stages.length;
  stageChange({
    key: DPI_SLOTS_KEY,
    group: PROFILE_SECTOR_GROUP,
    label: count === 1 ? "1 DPI slot" : `${count} DPI slots`,
    command: `Write ${count} DPI slot(s) to the active profile`,
    progress: "Writing DPI slots to the profile…",
    apply: writeStagedProfileSector,
  });
  emit();
}

export function setDpiSlotCount(count: number): void {
  if (blockedByGameProfileDraft()) return;
  const limits = dpiSlotLimits();
  if (!dpiSlotPlan || !limits || dpiSlotsLocked()) return;
  const wanted = Math.min(limits.maxStages, Math.max(1, Math.round(count)));
  const stages = dpiSlotPlan.stages.slice(0, wanted);
  while (stages.length < wanted) {
    const previous = stages[stages.length - 1] ?? { x: limits.minDpi, y: limits.minDpi, lod: 2 };
    stages.push({ ...previous });
  }
  dpiSlotPlan = { stages, defaultIndex: Math.min(dpiSlotPlan.defaultIndex, stages.length - 1) };
  stageDpiSlots();
}

function snapSlotDpi(value: number, limits: Parameters<DriverModules["clampDpi"]>[1]): number {
  if (dpiOptions.length === 0 || !Number.isFinite(value)) return C().clampDpi(value, limits);
  const target = Math.min(limits.maxDpi, Math.max(limits.minDpi, value));
  let best = dpiOptions[0];
  for (const option of dpiOptions) {
    const gap = Math.abs(option - target);
    const bestGap = Math.abs(best - target);
    if (gap < bestGap || (gap === bestGap && option > best)) best = option;
  }
  return best;
}

export function setDpiSlotAxis(index: number, axis: "x" | "y", value: number, linked?: boolean): void {
  if (blockedByGameProfileDraft()) return;
  const limits = dpiSlotLimits();
  const stage = dpiSlotPlan?.stages[index];
  if (!stage || !limits || dpiSlotsLocked()) return;
  const dpi = snapSlotDpi(value, limits);
  stage[axis] = dpi;
  if (linked ?? dpiAxisLockedAt(index)) stage[axis === "x" ? "y" : "x"] = dpi;
  stageDpiSlots();
}

const DPI_UNLINKED_STORAGE_KEY = "openmouse.dpi-unlinked";

/** A missing record can be created. An unreadable one must never be overwritten. */
function storedRecord(storageKey: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function saveDeviceValue(storageKey: string, key: string | null, value: unknown): boolean {
  if (!key) return false;
  const existing = storedRecord(storageKey);
  if (!existing) return false;
  try {
    localStorage.setItem(storageKey, JSON.stringify({ ...existing, [key]: value }));
    return true;
  } catch {
    return false;
  }
}

/** Identifies the device and profile the unlink choices belong to; two identical Bridge devices differ by session key. */
export function dpiUnlinkKey(): string | null {
  if (isAnyPreview) return previewMode && editedProfile != null ? `preview:${previewMode}#${editedProfile}` : null;
  if (!activeDevice || editedProfile === null) return null;
  const bridge = activeDevice as HIDDevice & { openMouseTransport?: string; key?: string };
  const device = bridge.openMouseTransport === "bridge" && !(activeDevice instanceof SharedLightspeedDevice)
    ? `bridge:${bridge.key ?? ""}` : deviceStorageKey(activeDevice);
  return `${device}#${editedProfile}`;
}

/** Slot rows whose X and Y were unlinked on purpose; the mouse cannot store that when the two are equal. */
export function unlinkedDpiSlots(): number[] {
  const key = dpiUnlinkKey();
  const saved = key ? storedRecord(DPI_UNLINKED_STORAGE_KEY)?.[key] : undefined;
  return Array.isArray(saved) ? saved.filter((index): index is number => Number.isInteger(index)) : [];
}

const HOST_DPI_SLOTS_STORAGE_KEY = "openmouse.host-dpi-slots";
export type HostDpiSlot = { x: number; y: number; unlinked?: boolean };

function isHostDpiSlot(value: unknown): value is HostDpiSlot {
  const slot = value as Partial<HostDpiSlot> | null;
  return typeof slot === "object" && slot !== null && Number.isFinite(slot.x) && Number.isFinite(slot.y)
    && (slot.unlinked === undefined || typeof slot.unlinked === "boolean");
}

// Bridge hands out per-session device keys (hid-1, hid-2, ...) that can change
// on every page load, so the slots are keyed by the mouse's identity instead.
function hostDpiSlotsKey(): string | null {
  if (isAnyPreview) return `preview:${previewMode}`;
  return activeDevice ? deviceStorageKey(activeDevice) : null;
}

export function loadHostDpiSlots(): HostDpiSlot[] | null {
  const key = hostDpiSlotsKey();
  const saved = key ? storedRecord(HOST_DPI_SLOTS_STORAGE_KEY)?.[key] : undefined;
  return Array.isArray(saved) && saved.length > 0 && saved.every(isHostDpiSlot) ? saved : null;
}

export function saveHostDpiSlots(slots: HostDpiSlot[]): boolean {
  return saveDeviceValue(HOST_DPI_SLOTS_STORAGE_KEY, hostDpiSlotsKey(), slots);
}

/** Replaces the whole unlinked list for the active device and profile. */
export function replaceDpiUnlinkedSlots(indices: number[]): boolean {
  return saveDeviceValue(DPI_UNLINKED_STORAGE_KEY, dpiUnlinkKey(), [...new Set(indices)].sort((a, b) => a - b));
}

export function setDpiSlotUnlinked(index: number, unlinked: boolean): boolean {
  const rows = new Set(unlinkedDpiSlots());
  if (unlinked) rows.add(index);
  else rows.delete(index);
  return replaceDpiUnlinkedSlots([...rows]);
}

export function dpiAxisLockedAt(index: number): boolean {
  return dpiAxisLocks[index] ?? true;
}

export function setDpiSlotLod(index: number, level: LiftOffLevel): void {
  if (blockedByGameProfileDraft()) return;
  const stage = dpiSlotPlan?.stages[index];
  if (!stage || dpiSlotsLocked()) return;
  stage.lod = C().PROFILE_STAGE_LOD[level];
  stageDpiSlots();
}

export function setDpiSlotDefault(index: number): void {
  if (blockedByGameProfileDraft()) return;
  if (!dpiSlotPlan || dpiSlotsLocked()) return;
  if (index < 0 || index >= dpiSlotPlan.stages.length) return;
  dpiSlotPlan.defaultIndex = index;
  stageDpiSlots();
}

export function applyDpiSlotEditor(rows: { enabled: boolean; value: number; valueY?: number; lod: number }[]): void {
  if (blockedByGameProfileDraft()) return;
  const limits = dpiSlotLimits();
  if (!dpiSlotPlan || !limits || dpiSlotsLocked()) return;
  const enabled = rows.filter((row) => row.enabled && row.value > 0);
  if (enabled.length === 0) return;
  const previous = dpiSlotPlan.stages;
  const oldDefaultIndex = dpiSlotPlan.defaultIndex;
  const oldDefault = previous[oldDefaultIndex];
  const stages = enabled.slice(0, limits.maxStages).map((row) => ({
    x: snapSlotDpi(row.value, limits),
    y: snapSlotDpi(row.valueY ?? row.value, limits),
    lod: Number.isFinite(row.lod) && row.lod >= 0 ? Math.round(row.lod) : 2,
  }));
  const matchedDefault = stages.length === previous.length
    ? oldDefaultIndex
    : stages.findIndex((stage) => stage.x === oldDefault?.x && stage.y === oldDefault?.y);
  dpiSlotPlan = {
    stages,
    defaultIndex: matchedDefault < 0 || matchedDefault >= stages.length ? 0 : matchedDefault,
  };
  stageDpiSlots();
}

export function setDpiAxisLock(index: number, locked: boolean): void {
  if (blockedByGameProfileDraft()) return;
  if (dpiSlotsLocked()) return;
  dpiAxisLocks = dpiAxisLocks.slice();
  dpiAxisLocks[index] = locked;
  const stage = dpiSlotPlan?.stages[index];
  if (locked && stage && stage.y !== stage.x) {
    stage.y = stage.x;
    stageDpiSlots();
    return;
  }
  emit();
}

function stagedProfileEdits(): PendingChange[] {
  return pendingChanges().filter((change) => change.group === PROFILE_SECTOR_GROUP);
}

function confirmDiscardingProfileEdits(target: number | "host"): boolean {
  const staged = stagedProfileEdits();
  if (staged.length === 0 || target === editedProfile) return true;

  const from = describeProfileEntry(editedProfileEntry()).name.replace(/ · .*$/, "");
  const to = target === "host"
    ? "Host"
    : onboardProfiles?.find((profile) => profile.sector === target)?.name ?? `Profile ${target}`;
  return window.confirm(displayTemplate(interfacePreferences.locale,
    "{from} has {n} change{s} you have not flashed:\n\n{changes}\n\nOpening {to} discards {pronoun}. Continue?",
    { from, n: staged.length, s: staged.length === 1 ? "" : "s",
      changes: staged.map((change) => `  • ${displayText(interfacePreferences.locale, change.label)}`).join("\n"),
      to, pronoun: staged.length === 1 ? "it" : "them" },
  ));
}

export function openOnboardProfile(sector: number | "host"): void {
  if (blockedByGameProfileDraft()) return;
  if (confirmDiscardingProfileEdits(sector)) showOnboardProfile(sector);
}

function showOnboardProfile(sector: number | "host"): void {
  if (sector === editedProfile) return;
  for (const change of stagedProfileEdits()) dropPendingChange(change.key);
  editedProfile = sector;
  stagedBunnyHopMs = null;
  stagedProfileRates = { wireless: null, wired: null };
  stagedProfileName = null;
  dpiAxisLocks = [];
  syncDpiSlotPlan();
  emit();
}

export function toggleProfilesExpanded(): void {
  profilesExpanded = !profilesExpanded;
  emit();
}

export function describeProfileEntry(entry: OnboardProfile | null): { name: string; detail: string } {
  if (!entry) {
    return {
      name: `${st("prof.hostName")}${lastDeviceMode === "Host" ? ` · ${st("prof.active")}` : ""}`,
      detail: st("prof.liveDetail"),
    };
  }
  const dpi = entry.dpiStages.length > 0
    ? st("prof.dpiSlots", { n: entry.dpiStages.length, s: entry.dpiStages.length === 1 ? "" : "s" })
    : st("prof.noSlots");
  const rate = entry.reportRateWireless ? `${entry.reportRateWireless.toLocaleString()} Hz` : "—";
  return {
    name: `${entry.name ?? st("prof.profileName", { n: entry.sector })}${entry.isCurrent && lastDeviceMode !== "Host" ? ` · ${st("prof.active")}` : ""}`,
    detail: [dpi, rate, entry.enabled ? null : st("prof.disabledTag")].filter(Boolean).join(" · "),
  };
}

/** The reload button. Skipped mid-write, which rereads the profiles itself. */
export function rereadOnboardProfiles(): void {
  if (settingInProgress) return;
  void reloadOnboardProfiles();
}

export async function reloadOnboardProfiles(): Promise<boolean> {
  const client = logitechClient();
  if (!client || onboardProfilesLoading) return false;
  onboardProfilesLoading = true;
  setOnboardStatus(st("ctl.readingProfiles"));
  try {
    const profiles = await client.readOnboardProfiles();
    if (client !== logitechClient()) return false;
    const macros = clientHasMethod("readOnboardMacroSupport")
      && await client.readOnboardMacroSupport().catch(() => null) !== null;
    if (client !== logitechClient()) return false;
    onboardProfiles = profiles;
    onboardMacros = macros;
    syncProfileDerivedState();
    return true;
  } catch (error) {
    if (client !== logitechClient()) return false;
    recordDiagnosticError(error, st("ctl.unableProfiles"));
    setOnboardStatus(error instanceof Error ? error.message : "Unable to read onboard profiles.");
    return false;
  } finally {
    onboardProfilesLoading = false;
  }
}

function reportProfileStatus(): void {
  if (!onboardProfiles) return;
  if (onboardProfiles.length === 0) {
    setOnboardStatus(st("ctl.noProfiles"));
    return;
  }
  if (lastProfileFormat?.verified !== true) {
    setOnboardStatus(`Profile format ${lastProfileFormat?.id ?? "?"} has not been verified on hardware — shown for reference only, and locked. Send a capture so it can be confirmed.`);
    return;
  }
  const active = onboardProfiles.find((profile) => profile.isCurrent);
  setOnboardStatus(editedProfile === "host"
    ? "Running live from software. Stored profiles are unchanged."
    : active
      ? `Running from ${active.name ?? `slot ${active.sector}`}. Profile contents are read-only for now.`
      : "Profile contents are read-only for now.");
}

/** A switch is a separate operation. Opening a slot is always read-only. */
export async function switchWorkspaceProfile(target: number | "host"): Promise<void> {
  const owner = getGameProfileOwner();
  if (!owner || !latestDeviceStatus || gameProfileDraft || settingInProgress || hasPendingChanges()
    || workspaceFeedback?.stale) return;
  if (latestDeviceStatus.finalmouseIsSlx) {
    const { finalmouseProfileCount: count, finalmouseProfileEnabledMask: mask } = latestDeviceStatus;
    if (target === "host" || !count || !Number.isInteger(target) || target < 0 || target >= count
      || (mask != null && !(mask & (1 << target)))) return;
    applyFinalmouseProfileActive(target);
    if (isPendingChange("finalmouse-profile")) await flashPendingChanges();
    return;
  }
  const client = logitechClient();
  if (!client || !workspaceDevice(latestDeviceStatus)) return;
  if (target !== "host" && !onboardProfiles?.some(p => p.sector === target && p.enabled)) return;
  settingInProgress = true;
  workspaceFeedback = { results: [], switching: target };
  emit();
  let sent = false;
  try {
    // HID++ sector reads and mode changes share a reply channel.
    const deadline = Date.now() + REFRESH_WAIT_TIMEOUT_MS;
    while (refreshInProgress || onboardProfilesLoading) {
      if (Date.now() >= deadline) throw new Error(st("ctl.waitRefresh"));
      await wait(25);
      if (!isGameProfileOwner(owner)) return;
    }
    if (target === "host") await client.setOnboardMode("Host");
    else {
      if (lastDeviceMode !== "Onboard") await client.setOnboardMode("Onboard");
      if (!isGameProfileOwner(owner)) return;
      await client.setCurrentProfile(target);
    }
    sent = true;
  } catch (error) {
    if (isGameProfileOwner(owner)) recordDiagnosticError(error, st("ctl.unableProfile"));
  } finally {
    if (isGameProfileOwner(owner)) {
      // Read even on failure. The mode may have switched before slot selection failed.
      const actual = await statusAfterWrite(client).catch(() => null);
      if (isGameProfileOwner(owner)) {
        if (actual) applyStatus(actual);
        else lastRenderedStatusKey = null;
        const running = !verifiedDeviceSettings(actual) || !actual ? null : actual.deviceMode === "Host" ? "host"
          : actual?.deviceMode === "Onboard" ? actual.activeProfile : null;
        const outcome = !sent ? "failed" : running == null ? "sent" : running === target ? "confirmed" : "different";
        if (running === target) showOnboardProfile(target);
        workspaceFeedback = {
          results: [{ key: "switch", destination: "live", sector: target === "host" ? undefined : target,
            outcome: isAnyPreview && sent ? "preview" : outcome }],
          stale: !actual,
        };
        readStatus = st(!sent ? "ctl.unableProfile" : isAnyPreview ? "ws.preview"
          : outcome === "sent" ? "ws.sent" : outcome === "different" ? "ws.different" : "ws.applied");
        await reloadOnboardProfiles();
      }
    }
    endDeviceWrite();
  }
}

export async function applyOnboardMode(mode: "Onboard" | "Host"): Promise<void> {
  if (blockedByGameProfileDraft()) return;
  const client = logitechClient();
  if (!client || refreshInProgress || settingInProgress) return;
  if (mode === "Host" && !confirmDiscardingProfileEdits("host")) return;
  settingInProgress = true;
  readStatus = st("ctl.switchingMode", { mode: mode.toLowerCase() });
  emit();
  recordDiagnosticCommand(`Set onboard mode to ${mode}`);
  try {
    await client.setOnboardMode(mode);
    if (mode === "Host") showOnboardProfile("host");
    applyStatus(await statusAfterWrite(client));
  } catch (error) {
    recordDiagnosticError(error, st("ctl.unableMode"));
    readStatus = error instanceof Error ? error.message : st("ctl.unableMode");
  } finally {
    endDeviceWrite();
  }
}

export async function selectOnboardProfile(sector: number): Promise<void> {
  const client = logitechClient();
  if (!client || refreshInProgress || settingInProgress) return;
  if (!confirmDiscardingProfileEdits(sector)) return;
  settingInProgress = true;
  readStatus = st("ctl.switchingProfile", { n: sector });
  emit();
  recordDiagnosticCommand(`Select onboard profile ${sector}`);
  try {
    if (lastDeviceMode !== "Onboard") await client.setOnboardMode("Onboard");
    await client.setCurrentProfile(sector);
    showOnboardProfile(sector);
    applyStatus(await statusAfterWrite(client));
    await reloadOnboardProfiles();
  } catch (error) {
    recordDiagnosticError(error, "Unable to select that profile.");
    readStatus = error instanceof Error ? error.message : st("ctl.unableProfile");
  } finally {
    endDeviceWrite();
  }
}

const NAPE_REMAP_GROUP = "keychron-nape-remap";

function napeAssignmentKey(layer: number, control: NapeAssignmentControl): string {
  if (control.kind === "orientation") return `nape-${layer}-orientation`;
  return control.kind === "key"
    ? `nape-${layer}-col-${control.col}`
    : `nape-${layer}-wheel-${control.clockwise ? "cw" : "ccw"}`;
}

function napeControlLabel(control: NapeAssignmentControl): string {
  if (control.kind === "orientation") return "Orientation";
  if (control.kind === "wheel") return control.clockwise ? "Scroll wheel CW" : "Scroll wheel CCW";
  return C().KEYCHRON_NAPE_KEY_CONTROLS.find((entry) => entry.col === control.col)?.name ?? `0${control.col}`;
}

function previewNapeKeymap(layer: number): KeychronNapeLayerKeymap {
  return C().keychronLayerKeymapFromCodes(
    layer,
    [
      C().KEYCHRON_NAPE_KEYCODE.leftClick,
      C().KEYCHRON_NAPE_KEYCODE.scrollMode,
      C().KEYCHRON_NAPE_KEYCODE.rightClick,
      C().KEYCHRON_NAPE_KEYCODE.dpiCycle,
      C().KEYCHRON_NAPE_KEYCODE.forward,
      C().KEYCHRON_NAPE_KEYCODE.backward,
    ],
    C().KEYCHRON_NAPE_KEYCODE.volumeDown,
    C().KEYCHRON_NAPE_KEYCODE.volumeUp,
    2,
  );
}

function clearNapeKeymaps(): void {
  napeKeymaps.clear();
  napeKeymap = null;
  stagedNapeAssignments.clear();
}

function rememberNapeKeymap(map: KeychronNapeLayerKeymap): void {
  napeKeymaps.set(map.layer, map);
  if (editedNapeLayer == null || editedNapeLayer === map.layer) {
    napeKeymap = map;
  }
}

function installPreviewNapeKeymap(layer: number, force = false): void {
  const existing = force ? undefined : napeKeymaps.get(layer);
  rememberNapeKeymap(existing ?? previewNapeKeymap(layer));
}

function currentNapeKeycode(layer: number, control: NapeAssignmentControl): number | null {
  const map = napeKeymaps.get(layer) ?? (napeKeymap?.layer === layer ? napeKeymap : null);
  if (!map) return null;
  if (control.kind === "orientation") return map.orientationIndex;
  if (control.kind === "key") return map.keys.find((entry) => entry.col === control.col)?.keycode ?? null;
  return control.clockwise ? map.wheel.cw.keycode : map.wheel.ccw.keycode;
}

function patchNapeKeymap(layer: number, control: NapeAssignmentControl, keycode: number): void {
  const map = napeKeymaps.get(layer);
  if (!map) return;
  if (control.kind === "orientation") {
    const next = { ...map, orientationIndex: keycode };
    napeKeymaps.set(layer, next);
    if (napeKeymap?.layer === layer) napeKeymap = next;
    return;
  }
  const columns = C().KEYCHRON_NAPE_KEY_CONTROLS.map((entry) => {
    if (control.kind === "key" && entry.col === control.col) return keycode;
    return map.keys.find((key) => key.col === entry.col)?.keycode ?? 0;
  });
  const next = C().keychronLayerKeymapFromCodes(
    layer,
    columns,
    control.kind === "wheel" && !control.clockwise ? keycode : map.wheel.ccw.keycode,
    control.kind === "wheel" && control.clockwise ? keycode : map.wheel.cw.keycode,
    map.orientationIndex,
  );
  napeKeymaps.set(layer, next);
  if (napeKeymap?.layer === layer) napeKeymap = next;
}

async function loadNapeKeymap(layer: number, force = false): Promise<void> {
  if (!Number.isInteger(layer) || layer < 1) return;
  if (isAnyPreview) {
    installPreviewNapeKeymap(layer, force);
    emit();
    return;
  }
  const client = keychronNapeClient();
  if (!client) return;
  if (!force) {
    const cached = napeKeymaps.get(layer);
    if (cached) {
      napeKeymap = cached;
      emit();
      return;
    }
  }
  const token = ++keymapReadToken;
  try {
    const map = await client.readLayerKeymap(layer);
    if (token !== keymapReadToken) return;
    rememberNapeKeymap(map);
  } catch (error) {
    if (token !== keymapReadToken) return;
    if (napeKeymap?.layer !== layer) napeKeymap = null;
    recordDiagnosticError(error, st("ctl.unableKeychron"));
  }
  emit();
}

function dropStaleNapeAssignments(): void {
  for (const [key, staged] of stagedNapeAssignments) {
    if (!isPendingChange(napeAssignmentKey(staged.layer, staged.control))) {
      stagedNapeAssignments.delete(key);
    }
  }
}

export function applyNapeAssignment(
  layer: number,
  control: NapeAssignmentControl,
  action: KeychronNapeButtonAction,
): void {
  if (blockedByGameProfileDraft()) return;
  if (!isAnyPreview && !keychronNapeClient()) return;
  const keycode = C().keychronKeycodeForAction(action);
  applyNapeAssignmentValue(layer, control, C().keychronActionForKeycode(keycode), keycode);
}

export function applyNapeOrientation(layer: number, index: number): void {
  if (blockedByGameProfileDraft()) return;
  if (!isAnyPreview && !keychronNapeClient()) return;
  const next = C().keychronOrientationIndex(index);
  applyNapeAssignmentValue(layer, { kind: "orientation" }, C().keychronOrientationLabel(next), next);
}

function applyNapeAssignmentValue(
  layer: number,
  control: NapeAssignmentControl,
  action: string,
  keycode: number,
): void {
  const current = currentNapeKeycode(layer, control);
  const key = napeAssignmentKey(layer, control);
  if (current === keycode) {
    stagedNapeAssignments.delete(key);
    dropPendingChange(key);
    emit();
    return;
  }
  stagedNapeAssignments.set(key, { layer, control, action, keycode });
  const name = napeControlLabel(control);
  const verb = control.kind === "orientation" ? "Set" : "Remap";
  const gerund = control.kind === "orientation" ? "Setting" : "Remapping";
  stageChange({
    key,
    group: NAPE_REMAP_GROUP,
    label: `${layerLabel(interfacePreferences.locale, C().keychronLayerLabel(layer))} · ${name} → ${action}`,
    command: `${verb} ${C().keychronLayerLabel(layer)} ${name} to ${action}`,
    progress: `${gerund} ${C().keychronLayerLabel(layer)} ${name} to ${action}…`,
    apply: writeStagedNapeAssignments,
  });
}

async function writeStagedNapeAssignments(): Promise<void> {
  const edits = [...stagedNapeAssignments.values()];
  if (isAnyPreview) {
    for (const edit of edits) patchNapeKeymap(edit.layer, edit.control, edit.keycode);
    stagedNapeAssignments.clear();
    return;
  }
  const client = keychronNapeClient();
  if (!client) return;
  for (const edit of edits) {
    if (edit.control.kind === "orientation") {
      await client.setLayerOrientation(edit.layer, edit.keycode);
    } else if (edit.control.kind === "key") {
      await client.setKeycode(edit.layer, edit.control.col, edit.keycode);
    } else {
      await client.setEncoder(edit.layer, edit.control.clockwise, edit.keycode);
    }
    patchNapeKeymap(edit.layer, edit.control, edit.keycode);
  }
  const layer = editedNapeLayer ?? napeKeymap?.layer;
  if (layer != null) {
    rememberNapeKeymap(await client.readLayerKeymap(layer));
  }
  // Clear only after every assignment landed; a throw leaves the map for a
  // retry (see writeStagedButtonMappings).
  stagedNapeAssignments.clear();
}

function syncEditedNapeLayer(status: MouseStatus): void {
  const count = status.napeLayerCount;
  if (count == null || count < 1) {
    editedNapeLayer = null;
    return;
  }
  if (editedNapeLayer == null) profilesExpanded = true;
  if (editedNapeLayer == null || editedNapeLayer < 1 || editedNapeLayer > count) {
    editedNapeLayer = status.napeLayer ?? 1;
  }
  const active = status.napeLayer ?? 1;
  onboardStatus = st("ctl.runningFrom", { label: layerLabel(interfacePreferences.locale, C().keychronLayerLabel(active)), layers: st("ctl.layersCount", { n: count, s: count === 1 ? "" : "s" }) });
}

export function openNapeLayer(layer: number): void {
  const count = latestDeviceStatus?.napeLayerCount;
  if (count == null || layer < 1 || layer > count) return;
  editedNapeLayer = layer;
  const cached = napeKeymaps.get(layer);
  if (cached) napeKeymap = cached;
  emit();
  void loadNapeKeymap(layer);
}

export async function reloadNapeLayers(): Promise<void> {
  if (isAnyPreview) {
    const layer = editedNapeLayer ?? latestDeviceStatus?.napeLayer ?? 1;
    installPreviewNapeKeymap(layer, true);
    emit();
    return;
  }
  const client = keychronNapeClient();
  if (!client || refreshInProgress || settingInProgress) return;
  settingInProgress = true;
  onboardStatus = st("ctl.readingLayers");
  emit();
  recordDiagnosticCommand("Read Keychron layers");
  try {
    applyStatus(await statusAfterWrite(client));
    const count = latestDeviceStatus?.napeLayerCount;
    onboardStatus = count != null
      ? st("ctl.layersCount", { n: count, s: count === 1 ? "" : "s" })
      : st("ctl.noLayers");
    napeKeymaps.clear();
    const layer = editedNapeLayer ?? latestDeviceStatus?.napeLayer ?? 1;
    await loadNapeKeymap(layer, true);
  } catch (error) {
    recordDiagnosticError(error, st("ctl.unableLayers"));
    onboardStatus = error instanceof Error ? error.message : st("ctl.unableLayers");
  } finally {
    endDeviceWrite();
  }
}

export async function switchNapeLayer(layer: number): Promise<void> {
  const count = latestDeviceStatus?.napeLayerCount;
  if (count == null || layer < 1 || layer > count) return;
  if (isAnyPreview) {
    const status = latestDeviceStatus;
    if (!status) return;
    editedNapeLayer = layer;
    applyStatus({ ...status, napeLayer: layer });
    installPreviewNapeKeymap(layer);
    setReadStatus(st("ctl.previewSwitched", { label: layerLabel(interfacePreferences.locale, C().keychronLayerLabel(layer)) }));
    return;
  }
  const client = keychronNapeClient();
  if (!client || refreshInProgress || settingInProgress) return;
  settingInProgress = true;
  readStatus = st("ctl.switchingLayer", { label: layerLabel(interfacePreferences.locale, C().keychronLayerLabel(layer)) });
  emit();
  recordDiagnosticCommand(`Select Keychron layer ${layer}`);
  try {
    await client.setLayer(layer);
    editedNapeLayer = layer;
    applyStatus(await statusAfterWrite(client));
    onboardStatus = st("ctl.runningFromLabel", { label: layerLabel(interfacePreferences.locale, C().keychronLayerLabel(layer)) });
    await loadNapeKeymap(layer);
  } catch (error) {
    recordDiagnosticError(error, st("ctl.unableLayer"));
    readStatus = error instanceof Error ? error.message : "Unable to switch layer.";
  } finally {
    endDeviceWrite();
  }
}

/**
 * Enabling or disabling a slot rewrites the directory sector, so it costs a
 * flash erase/write cycle and uses a write sequence not yet proven on hardware.
 * Confirm explicitly rather than treating the icon as a cheap toggle.
 */
export async function toggleOnboardProfileEnabled(sector: number, enabled: boolean): Promise<void> {
  if (blockedByGameProfileDraft()) return;
  const client = logitechClient();
  if (!client || refreshInProgress || settingInProgress) return;

  const confirmed = window.confirm(displayTemplate(interfacePreferences.locale,
    enabled
      ? "Enable profile {sector}?\n\nThis writes to the mouse's flash memory — one write cycle per change. OpenMouse has not yet verified this write sequence on hardware; G HUB can restore the profiles if anything goes wrong."
      : "Disable profile {sector}?\n\nThis writes to the mouse's flash memory — one write cycle per change. OpenMouse has not yet verified this write sequence on hardware; G HUB can restore the profiles if anything goes wrong.",
    { sector },
  ));
  if (!confirmed) return;

  settingInProgress = true;
  if (workspaceDevice(latestDeviceStatus)) workspaceFeedback = { results: [] };
  setOnboardStatus(`${enabled ? "Enabling" : "Disabling"} profile ${sector}…`);
  recordDiagnosticCommand(`${enabled ? "Enable" : "Disable"} onboard profile ${sector}`);
  try {
    await client.setProfileEnabled(sector, enabled);
    if (client !== logitechClient()) return;
    if (workspaceDevice(latestDeviceStatus)) {
      workspaceFeedback = { results: [{ key: "enabled", sector, destination: "onboard", outcome: isAnyPreview ? "preview" : "saved" }] };
    }
    if (!await reloadOnboardProfiles() && client === logitechClient()) onboardProfiles = null;
  } catch (error) {
    if (client !== logitechClient()) return;
    if (workspaceDevice(latestDeviceStatus)) {
      workspaceFeedback = { results: [{ key: "enabled", sector, destination: "onboard", outcome: "failed" }] };
    }
    recordDiagnosticError(error, st("ctl.unableProfileState"));
    setOnboardStatus(error instanceof Error ? error.message : "Unable to change the profile state.");
  } finally {
    endDeviceWrite();
  }
}

export async function applyLogitechButtonAssignment(
  layer: "primary" | "g-shift",
  button: number,
  binding: LogitechButtonAction | LogitechButtonBinding,
): Promise<void> {
  if (blockedByGameProfileDraft()) return;
  const entry = editedProfileEntry();
  if (!logitechClient() || !entry || settingInProgress) return;
  const label = typeof binding === "string" ? binding : binding.kind === "keyboard" ? "keyboard shortcut" : "media key";
  const displayButton = engravedButtonNumberForProfileSlot(
    button,
    activeDevice?.vendorId,
    activeDevice?.productId,
    latestDeviceStatus?.name,
  );
  const key = `${PROFILE_BUTTON_KEY_PREFIX}-${layer}-${button}`;
  stagedProfileButtonEdits.set(key, { kind: "assignment", layer, button, binding });
  stageChange({
    key,
    group: PROFILE_SECTOR_GROUP,
    label: `Button ${displayButton} ${label}`,
    command: `Map ${layer} button ${displayButton} to ${label}`,
    progress: `Assigning button ${displayButton} to ${label}…`,
    apply: writeStagedProfileSector,
  });
  setOnboardStatus(`Button ${displayButton} assignment staged.`);
}

export function applyLogitechConsumerAssignment(layer: "primary" | "g-shift", button: number, usage: number): void {
  void applyLogitechButtonAssignment(layer, button, { kind: "consumer", usage });
}

export function applyLogitechKeyboardShortcut(
  layer: "primary" | "g-shift",
  button: number,
  key: number,
  modifiers: number,
): void {
  void applyLogitechButtonAssignment(layer, button, { kind: "keyboard", key, modifiers });
}

export async function applyLogitechKeyboardSequence(
  layer: "primary" | "g-shift",
  button: number,
  steps: LogitechMacroStep[],
  shape: LogitechMacroShape = {},
  macro?: Macro,
): Promise<void> {
  if (blockedByGameProfileDraft()) return;
  const entry = editedProfileEntry();
  if (!logitechClient() || !entry || settingInProgress || !(steps.length || shape.release?.length)) return;
  const displayButton = engravedButtonNumberForProfileSlot(
    button,
    activeDevice?.vendorId,
    activeDevice?.productId,
    latestDeviceStatus?.name,
  );
  const key = `${PROFILE_BUTTON_KEY_PREFIX}-${layer}-${button}`;
  stagedProfileButtonEdits.set(key, { kind: "macro", layer, button, steps, shape, macro });
  stageChange({
    key,
    group: PROFILE_SECTOR_GROUP,
    label: `Button ${displayButton} ${steps.length}-step macro`,
    command: `Map ${layer} button ${displayButton} to a ${steps.length}-step onboard macro`,
    progress: `Saving ${steps.length}-step macro to button ${displayButton}…`,
    apply: writeStagedProfileSector,
  });
  setOnboardStatus(`Button ${displayButton} macro staged.`);
}

function keysSentByMouse(layer: "primary" | "g-shift", button: number): number[] {
  const stored = (onboardProfiles ?? [])
    .flatMap((profile) => [...profile.buttonAssignments, ...profile.gShiftAssignments])
    .flatMap(({ raw }) => (raw[0] === 0x80 && raw[1] === 0x02 ? [raw[3]!] : []));
  const staged = [...stagedProfileButtonEdits]
    .filter(([key, edit]) => isPendingChange(key) && (edit.layer !== layer || edit.button !== button))
    .flatMap(([, edit]) => (edit.kind === "macro" ? edit.steps.map((step) => step.key)
      : typeof edit.binding === "object" && edit.binding.kind === "keyboard" ? [edit.binding.key] : []));
  return [...stored, ...staged];
}

export async function applyLogitechToggle(layer: "primary" | "g-shift", button: number, macro: Macro): Promise<void> {
  const sector = editedProfileEntry()?.sector;
  const name = latestDeviceStatus?.name;
  if (sector === undefined || !name) return;
  const base = await bridgeDefaultProfile().catch(() => { throw new Error("lgm.saveFailed"); });
  if (editedProfileEntry()?.sector !== sector || latestDeviceStatus?.name !== name) return;
  const triggers = base?.settings.snapshot?.triggerMacros ?? {};
  const key = triggerKeyFor(triggers, triggerOwners(name, sector, layer, button), keysSentByMouse(layer, button));
  if (key === null) throw new Error("lgm.noTriggerKey");
  await applyLogitechKeyboardSequence(layer, button, [{ key, modifiers: 0, delayMs: 0 }], { kind: "once" }, macro);
}

export function renameOnboardProfile(sector: number, proposed?: string): void {
  if (blockedByGameProfileDraft()) return;
  const entry = onboardProfiles?.find((profile) => profile.sector === sector);
  if (!entry || !logitechClient()) return;
  const maxLength = lastProfileFormat ? C().capabilitiesForFormat(lastProfileFormat.id).maxNameLength : null;
  if (maxLength === null) {
    setOnboardStatus(st("ctl.noNameField"));
    return;
  }
  if (editedProfile !== sector) openOnboardProfile(sector);
  if (editedProfile !== sector) return;

  const current = stagedProfileName ?? entry.name ?? "";
  const input = proposed ?? window.prompt(displayText(interfacePreferences.locale, `Profile name (up to ${maxLength} characters)`), current);
  if (input === null) return;

  const invalid = C().validateProfileName(input, maxLength);
  if (invalid) {
    setOnboardStatus(invalid);
    return;
  }
  const name = input.trim();
  if (name === entry.name) {
    stagedProfileName = null;
    dropPendingChange(PROFILE_NAME_KEY);
    emit();
    return;
  }

  stagedProfileName = name;
  stageChange({
    key: PROFILE_NAME_KEY,
    group: PROFILE_SECTOR_GROUP,
    label: `Rename to "${name}"`,
    command: `Rename profile ${sector} to "${name}"`,
    progress: "Writing the profile name…",
    apply: writeStagedProfileSector,
  });
}

export async function resetLogitechProfiles(): Promise<void> {
  if (blockedByGameProfileDraft()) return;
  const client = logitechClient();
  if (!client || settingInProgress || !C().supportsFactoryReset(lastProfileFormat?.id)) return;

  const stagedWarning = hasPendingChanges()
    ? "\n\nYour staged, unflashed changes will also be discarded."
    : "";
  const confirmed = window.confirm(
    displayText(interfacePreferences.locale, "Delete every onboard profile and restore Logitech defaults?\n\n"
    + "This permanently erases all stored DPI stages, polling rates, lift-off distances, button assignments, G-Shift mappings, lighting, names, timeouts and every other byte in onboard profile memory. Fresh default profiles will be written back, with profile 1 as the only enabled profile. This cannot be undone in OpenMouse."
    + stagedWarning),
  );
  if (!confirmed) return;

  settingInProgress = true;
  clearPendingChanges();
  readStatus = st("ctl.resetting");
  onboardStatus = st("ctl.writingDefaults");
  emit();
  recordDiagnosticCommand("Reset every Logitech onboard profile to factory defaults");
  try {
    const name = latestDeviceStatus?.name;
    await client.resetAllOnboardProfiles();
    if (name && isBridgeHidActive()) {
      await updateBridgeDefaultSnapshot(name, (snapshot) => freeTriggers(snapshot, (owner) => owner.startsWith(`${name}:`))).catch(() => null);
    }
    onboardProfiles = await client.readOnboardProfiles();
    editedProfile = onboardProfiles[0]?.sector ?? "host";
    lastDeviceMode = "Onboard";
    const status = await client.readStatus();
    recordDeviceStatus(client.device, status);
    applyStatus(status);
    readStatus = st("ctl.resetDone");
    onboardStatus = st("ctl.resetComplete");
  } catch (error) {
    recordDiagnosticError(error, st("ctl.unableReset"));
    const message = error instanceof Error ? error.message : "Unable to reset every onboard profile.";
    readStatus = message;
    onboardStatus = message;
    onboardProfiles = null;
    await reloadOnboardProfiles();
  } finally {
    endDeviceWrite();
  }
}

/**
 * Gives a Logitech mouse with no stored profiles (G HUB has never linked it)
 * the factory set, so G HUB is not needed first. Only offered where a complete
 * factory image was captured, and only while the profile list is empty.
 */
export async function setUpLogitechProfiles(): Promise<void> {
  if (blockedByGameProfileDraft()) return;
  const client = logitechClient();
  if (!client || settingInProgress || !hasCapturedFactoryProfiles(lastProfileFormat)) return;
  if (onboardProfiles === null || onboardProfiles.length > 0) return;

  const confirmed = window.confirm(
    displayText(interfacePreferences.locale, "This mouse has no onboard profiles yet.\n\n"
    + "Set them up now? OpenMouse will write the Logitech factory profiles into the mouse's memory, with profile 1 active, without G HUB having to link it first.\n\n"
    + "This replays the sequence captured from G HUB's own reset. It has not been confirmed on a mouse G HUB has never linked."),
  );
  if (!confirmed) return;

  settingInProgress = true;
  readStatus = st("ctl.resetting");
  onboardStatus = st("ctl.writingDefaults");
  emit();
  recordDiagnosticCommand("Set up Logitech onboard profiles on a mouse with none");
  try {
    await client.initializeBlankOnboardProfiles();
    onboardProfiles = await client.readOnboardProfiles();
    editedProfile = onboardProfiles[0]?.sector ?? "host";
    lastDeviceMode = "Onboard";
    const status = await client.readStatus();
    recordDeviceStatus(client.device, status);
    applyStatus(status);
    readStatus = st("ctl.resetDone");
    onboardStatus = st("ctl.resetComplete");
  } catch (error) {
    recordDiagnosticError(error, st("ctl.unableReset"));
    const message = error instanceof Error ? error.message : "Unable to set up the onboard profiles.";
    readStatus = message;
    onboardStatus = message;
    onboardProfiles = null;
    await reloadOnboardProfiles();
  } finally {
    endDeviceWrite();
  }
}

export function bunnyHopSupported(): boolean {
  return editedProfileEntry() !== null && C().capabilitiesForFormat(lastProfileFormat?.id).bunnyHop;
}

/**
 * Bunny hop lives in the active onboard profile, so applying it writes flash.
 * The encoding is confirmed on hardware but the write sequence is not, hence
 * the confirmation this rides on.
 */
export function applyBunnyHopMs(milliseconds: number): void {
  if (blockedByGameProfileDraft()) return;
  if (!logitechClient()) return;

  const invalid = C().validateBunnyHoppingMs(milliseconds);
  if (invalid) {
    setOnboardStatus(invalid);
    return;
  }

  const stored = editedProfileEntry()?.bunnyHoppingMs ?? null;
  if (stored === milliseconds) {
    stagedBunnyHopMs = null;
    dropPendingChange(BUNNY_HOP_KEY);
    emit();
    return;
  }

  stagedBunnyHopMs = milliseconds;
  stageChange({
    key: BUNNY_HOP_KEY,
    group: PROFILE_SECTOR_GROUP,
    label: milliseconds === 0 ? "Bunny hop off" : `Bunny hop ${milliseconds} ms`,
    command: `Set bunny hop to ${milliseconds} ms`,
    progress: milliseconds === 0 ? "Turning bunny hop off…" : `Setting bunny hop to ${milliseconds} ms…`,
    apply: writeStagedProfileSector,
  });
}

const HOST_BUNNY_HOP_STORAGE_KEY = "openmouse.host-bunny-hop";
const HOST_BUNNY_HOP_KEY = "logitech-host-bunny-hop";

/** Whether the mouse has a Host mode bunny hop setting (the profile format that has bunny hop). */
export function hostBunnyHopSupported(status: MouseStatus | null): boolean {
  // The write only exists in protocol releases from mouse-protocol#246 on; older ones leave the Host features off.
  return status?.brand === "Logitech"
    && C().capabilitiesForFormat(status.onboardProfileFormat?.id).bunnyHop
    && clientHasMethod("setHostBunnyHopMs");
}

/**
 * The Host bunny hop time last written to this mouse. The mouse cannot report it
 * back. Absence of a local record is different from an explicit zero.
 */
function savedHostBunnyHopMs(): number | undefined {
  const key = hostDpiSlotsKey();
  const value = key ? storedRecord(HOST_BUNNY_HOP_STORAGE_KEY)?.[key] : undefined;
  return typeof value === "number" && C().validateBunnyHoppingMs(value) === null ? value : undefined;
}

function saveHostBunnyHopMs(milliseconds: number): boolean {
  return saveDeviceValue(HOST_BUNNY_HOP_STORAGE_KEY, hostDpiSlotsKey(), milliseconds);
}

const HOST_BUTTONS_KEY = "logitech-host-buttons";

function stageHostButtons(buttons: NonNullable<MouseStatus["hostButtons"]>): void {
  const holdInDraft = gameProfileDraft !== null && !settingInProgress;
  stageChange({
    key: HOST_BUTTONS_KEY,
    label: "Side buttons",
    command: "Set the side button assignments",
    progress: "Saving the side button assignments…",
    preview: (status) => { status.hostButtons = structuredClone(buttons); },
    apply: async () => {},
  });
  // Bridge presses these keys while the game runs; the mouse has nothing to write. Held only once staging has
  // marked the field as touched, which compares against what was held before.
  if (holdInDraft && gameProfileDraft) {
    gameProfileDraft.held.hostButtons = structuredClone(buttons);
    emit();
  }
}

/** Assigns a side button (bit 8 back, 16 front) a key or media key, or null for its normal click. */
export function applyHostButton(bit: number, action: NonNullable<MouseStatus["hostButtons"]>[number] | HostMacro | null): void {
  if (!latestDeviceStatus || !hostBunnyHopSupported(latestDeviceStatus)) return;
  const next = { ...(withPendingChanges(latestDeviceStatus).hostButtons ?? {}) };
  if (action) next[bit] = action as NonNullable<MouseStatus["hostButtons"]>[number];
  else delete next[bit];
  stageHostButtons(next);
}

/** Sets bunny hop while the mouse runs from software (the Host profile); 0 turns it off. */
export function applyHostBunnyHopMs(milliseconds: number): void {
  if (!logitechClient()) return;
  const invalid = C().validateBunnyHoppingMs(milliseconds);
  if (invalid) {
    setReadStatus(invalid);
    return;
  }
  const holdInDraft = gameProfileDraft !== null && !settingInProgress;
  stageChange({
    key: HOST_BUNNY_HOP_KEY,
    label: milliseconds === 0 ? "Bunny hop off" : `Bunny hop ${milliseconds} ms`,
    command: `Set Host mode bunny hop to ${milliseconds} ms`,
    progress: milliseconds === 0 ? "Turning bunny hop off…" : `Setting bunny hop to ${milliseconds} ms…`,
    preview: (status) => { status.hostBunnyHopMs = milliseconds; },
    apply: async (report) => {
      const client = logitechClient();
      if (!client) throw new Error(st("ctl.gone"));
      if (lastDeviceMode !== "Host") {
        if (report) throw new Error(st("ws.switchHost"));
        recordDiagnosticCommand("Bunny hop skipped: the mouse is not on the Host profile");
        return;
      }
      // Typed loosely: protocols before mouse-protocol#246 have no such method, and then nothing is written.
      const writer = client as unknown as { setHostBunnyHopMs?: (milliseconds: number) => Promise<void> };
      if (typeof writer.setHostBunnyHopMs !== "function") {
        throw new Error("This protocol version cannot set the Host bunny hop yet.");
      }
      await writer.setHostBunnyHopMs(milliseconds);
      if (client !== logitechClient()) return;
      sessionHostBunnyHopMs = milliseconds;
      const stored = saveHostBunnyHopMs(milliseconds);
      report?.({ key: HOST_BUNNY_HOP_KEY, destination: "host", outcome: "sent" });
      report?.({ key: HOST_BUNNY_HOP_KEY, destination: "browser", outcome: stored ? "saved" : "failed" });
    },
  }, { force: !!workspaceDevice(latestDeviceStatus) && !holdInDraft });
  // Kept in the draft as well: on Onboard the mouse cannot take it, and after "Apply now" the staged change is gone.
  // Held only once staging has marked the field as touched, which compares against what was held before.
  if (holdInDraft && gameProfileDraft) {
    gameProfileDraft.held.hostBunnyHopMs = milliseconds;
    emit();
  }
}

/** Sets the rate a game profile uses on one connection. */
export function applyGameProfilePollingRate(link: "wireless" | "wired", hz: number): void {
  if (!gameProfileDraft || !profileReportRateOptions(link).includes(hz)) return;
  // The draft must not take a rate that staging refuses while a write is running.
  if (settingInProgress) {
    setReadStatus(st("ctl.waitFlash"));
    return;
  }
  const field = link === "wireless" ? "pollingRateWirelessHz" : "pollingRateWiredHz";
  gameProfileDraft.rates[link] = hz;
  stageChange({
    key: `polling-rate-${link}`,
    label: `${hz.toLocaleString()} Hz ${link}`,
    command: `Set the ${link} polling rate to ${hz.toLocaleString()} Hz`,
    progress: `Setting ${hz.toLocaleString()} Hz…`,
    preview: (status) => { status[field] = hz; },
    // "Apply now" flashes the draft as it is, and the mouse only has the rate of the connection it is on.
    apply: async () => {
      if ((latestDeviceStatus?.connectionType === "Wireless") !== (link === "wireless")) return;
      await requireClientMethod("setPollingRate", "the polling rate").setPollingRate(hz);
    },
  });
}

export function profileReportRateOptions(link: "wireless" | "wired"): number[] {
  const format = lastProfileFormat;
  // The snapshot build runs before the lazy driver chunk has landed (this is
  // also called during the boot render); with no module there are no rate
  // options to compute yet, which matches the no-device state.
  const mods = CM();
  if (!mods) return [];
  const rates = format ? mods.reportRateCapabilitiesFor(format.id, latestDeviceStatus?.transportIds?.USB) : null;
  const activeLink = latestDeviceStatus?.connectionType === "Wireless" ? "wireless" : "wired";
  return mods.reportRatesForDevice(
    rates,
    link,
    latestDeviceStatus?.supportedPollingRates ?? [],
    activeLink,
    (format?.id ?? 6) < 6,
  );
}

export function setProfileReportRate(link: "wireless" | "wired", hz: number): void {
  if (blockedByGameProfileDraft()) return;
  const entry = editedProfileEntry();
  if (!entry || !logitechClient()) return;
  const selectedLink = (lastProfileFormat?.id ?? 6) < 6 ? "wired" : link;
  const allowed = profileReportRateOptions(selectedLink);
  if (!allowed.includes(hz)) {
    setReadStatus(st("ctl.rateSupport", { rates: allowed.join(", ") }));
    return;
  }
  stagedProfileRates = { ...stagedProfileRates, [selectedLink]: hz };

  const stored = { wireless: entry.reportRateWireless, wired: entry.reportRateWired };
  const wanted = {
    wireless: stagedProfileRates.wireless ?? stored.wireless,
    wired: stagedProfileRates.wired ?? stored.wired,
  };
  if (wanted.wireless === stored.wireless && wanted.wired === stored.wired) {
    stagedProfileRates = { wireless: null, wired: null };
    dropPendingChange(PROFILE_RATE_KEY);
    emit();
    return;
  }

  stageChange({
    key: PROFILE_RATE_KEY,
    group: PROFILE_SECTOR_GROUP,
    label: `${selectedLink === "wired" && (lastProfileFormat?.id ?? 6) >= 6 ? "Wired " : selectedLink === "wireless" ? "Wireless " : ""}${hz.toLocaleString()} Hz`,
    command: `Set profile ${selectedLink} report rate to ${hz} Hz`,
    progress: "Writing the report rate to the profile…",
    apply: writeStagedProfileSector,
  });
}

export function applyPollingRate(rate: number, options?: { force?: boolean }): void {
  if (!hasActiveClient()) return;
  // The slider only offers device-advertised rates (or RATE_STEPS_HZ); anything
  // else arrives from an imported profile key, so reject it before staging.
  const allowed = latestDeviceStatus?.supportedPollingRates ?? RATE_STEPS_HZ;
  if (!Number.isInteger(rate) || !allowed.includes(rate)) return;
  const nativeX11 = isNativeAttackSharkX11(latestDeviceStatus);
  stageChange({
    key: "polling-rate",
    label: `${rate.toLocaleString()} Hz`,
    command: `Set polling rate to ${rate.toLocaleString()} Hz`,
    progress: `Setting ${rate.toLocaleString()} Hz…`,
    preview: (status) => {
      status.pollingRateHz = rate;
      if (status.brand === "Attack Shark" && status.sensorMode != null) {
        if (rate >= 2000 || status.connectionType === "Wired") {
          status.sensorMode = "Ultra";
          status.sensorModeEditable = false;
        } else {
          status.sensorModeEditable = true;
          if (status.sensorMode === "Ultra") status.sensorMode = "High";
        }
      }
    },
    apply: async () => {
      if (nativeX11) {
        await applyBridgeNativeSettings({ brand: "Attack Shark", pollingRateHz: rate });
        x11PollingRateHz = rate;
        window.localStorage.setItem(X11_POLLING_STORAGE_KEY, String(rate));
      } else {
        await requireClientMethod("setPollingRate", "the polling rate").setPollingRate(rate);
      }
    },
  }, options);
}

export function applyLiftOffDistance(lod: LiftOffLevel, options?: { force?: boolean }): void {
  if (!hasActiveClient()) return;
  stageChange({
    key: "lift-off-distance",
    label: `${lod} lift-off`,
    command: `Set lift-off distance to ${lod}`,
    progress: `Setting ${lod.toLowerCase()} lift-off distance…`,
    preview: (status) => {
      status.liftOffDistance = lod;
      if (status.asymmetricLiftOff) status.asymmetricLiftOff = { ...status.asymmetricLiftOff, enabled: false };
    },
    apply: async () => {
      const client = finalmouseClient();
      if (client && latestDeviceStatus?.finalmouseIsSlx && latestDeviceStatus.finalmousePawLodMm != null
        && typeof client.setPawLodMm === "function" && (lod === "Medium" || lod === "High")) {
        await client.setPawLodMm(lod === "Medium" ? 1 : 2);
      } else {
        await requireClientMethod("setLiftOffDistance", "the lift-off distance").setLiftOffDistance(lod);
      }
    },
  }, options);
}

/**
 * Gear Link's manual surface calibration. Unlike a setting change this is an
 * action: the firmware only answers after the user has moved the mouse, and the
 * driver commits the result with `50 03` once it does. It runs inside the
 * shared write lock so status polling and other writes queue behind it instead
 * of interleaving with the sampling window.
 */
export async function calibrateSurface(): Promise<Uint8Array> {
  const client = requireClientMethod("calibrateSurface", "surface calibration");
  if (settingInProgress) throw new Error(st("ctl.waitFlash"));
  if (hasPendingChanges()) throw new Error(st("calib.pendingBlock"));
  settingInProgress = true;
  readStatus = st("calib.running");
  emit();
  try {
    return await client.calibrateSurface();
  } finally {
    // The driver writes Low lift-off before sampling, so the card's read-back
    // numbers are stale even when the sample fails; refresh once it is free.
    settingInProgress = false;
    lastRenderedStatusKey = null;
    emit();
    flushPendingDeviceModel();
    void refreshStatus();
  }
}

export function applyLiftOffMode(mode: "single" | "asymmetric"): void {
  if (!latestDeviceStatus) return;
  const status = withPendingChanges(latestDeviceStatus);
  const pair = status.asymmetricLiftOff;
  if (!pair) return;
  if (mode === "asymmetric") applyAsymmetricLiftOff(pair.liftOff, pair.landing);
  else applyLiftOffDistance(status.liftOffDistance ?? "Medium");
}

export function applyAsymmetricLiftOff(liftOff: number, requested: number): void {
  if (!hasActiveClient()) return;
  const landing = Math.min(requested, liftOff - 1);
  stageChange({
    key: "lift-off-distance",
    label: `Lift-off ${liftOff} / landing ${landing}`,
    command: `Set lift-off to ${liftOff} and landing to ${landing}`,
    progress: `Setting lift-off ${liftOff} and landing ${landing}…`,
    preview: (status) => {
      if (!status.asymmetricLiftOff) return;
      status.asymmetricLiftOff = { ...status.asymmetricLiftOff, enabled: true, liftOff, landing };
    },
    apply: async () => {
      await requireClientMethod("setLiftOff", "the lift-off distance").setLiftOff(liftOff, landing);
    },
  });
}

/**
 * Gaming surface and LightForce are two fields of one 0x8090 byte, so they are
 * staged as a group and written together. Each apply sends the whole group's
 * staged state; whichever runs is the last one staged.
 */
const MODE_STATUS_GROUP = "logitech-mode-status";
let stagedGamingSurface: MouseStatus["gamingSurfaceMode"] = null;
let stagedLightforce: MouseStatus["lightforceSwitchMode"] = null;

async function writeStagedModeStatus(): Promise<void> {
  const client = logitechClient();
  if (!client) throw new Error(st("ctl.gone"));
  await client.setModeStatus({
    gamingSurface: stagedGamingSurface,
    lightforce: stagedLightforce,
  });
}

export function applyGamingSurfaceMode(mode: NonNullable<MouseStatus["gamingSurfaceMode"]>): void {
  if (!logitechClient()) return;
  stagedGamingSurface = mode;
  stageChange({
    key: "gaming-surface",
    group: MODE_STATUS_GROUP,
    label: `Gaming surface ${mode.toLowerCase()}`,
    command: `Set gaming surface to ${mode}`,
    progress: `Setting gaming surface to ${mode.toLowerCase()}…`,
    preview: (status) => { status.gamingSurfaceMode = mode; },
    apply: writeStagedModeStatus,
  });
}

export function applyLightforceSwitchMode(mode: NonNullable<MouseStatus["lightforceSwitchMode"]>): void {
  if (!logitechClient()) return;
  stagedLightforce = mode;
  stageChange({
    key: "lightforce-switch-mode",
    group: MODE_STATUS_GROUP,
    label: `LightForce ${mode.toLowerCase()}`,
    command: `Set LightForce switches to ${mode}`,
    progress: `Setting LightForce switches to ${mode.toLowerCase()}…`,
    preview: (status) => { status.lightforceSwitchMode = mode; },
    apply: writeStagedModeStatus,
  });
}

export function toggleDongleLed(): void {
  if (!hasActiveClient()) return;
  const enabled = withPendingChanges(latestDeviceStatus!).dongleLedEnabled !== true;
  stageChange({
    key: "dongle-led",
    label: `Receiver LED ${enabled ? "on" : "off"}`,
    command: `${enabled ? "Enable" : "Disable"} receiver LED`,
    progress: `${enabled ? "Enabling" : "Disabling"} the receiver LED…`,
    preview: (status) => {
      status.dongleLedEnabled = enabled;
    },
    apply: async () => {
      const client = activeSettingsClient();
      if (!client) throw new Error(st("ctl.receiverGone"));
      if (!("setDongleLed" in client)) {
        throw new Error(st("ctl.noLedControl"));
      }
      await client.setDongleLed(enabled);
    },
  });
}

function settingLabel(setting: PulsarToggleSetting): string {
  const vendorLabel = lunafurySettingLabel(latestDeviceStatus, interfacePreferences.locale, setting);
  if (vendorLabel !== undefined) return vendorLabel;
  return ({
    motionSync: "Motion Sync",
    angleSnapping: "angle snapping",
    rippleControl: "ripple control",
    performanceMode: teevolutionClient() ? "highest performance" : "performance mode",
    hyperMode: "Hyper mode",
    turboMode: "turbo mode",
    buttonCombination: "button combinations",
    longRangeMode: "ultra long range",
  } as const)[setting];
}

const PULSAR_TOGGLE_METHOD: Record<PulsarToggleSetting, string> = {
  motionSync: "setMotionSync",
  angleSnapping: "setAngleSnapping",
  rippleControl: "setRippleControl",
  performanceMode: "setPerformanceMode",
  hyperMode: "setHyperMode",
  turboMode: "setTurboMode",
  buttonCombination: "setButtonCombination",
  longRangeMode: "setLongRangeMode",
};

export function applyPulsarToggle(setting: PulsarToggleSetting, enabled: boolean): void {
  if (!hasActiveClient()) return;
  const label = settingLabel(setting);
  const method = PULSAR_TOGGLE_METHOD[setting];
  stageChange({
    key: setting,
    priority: lunafurySettingPriority(latestDeviceStatus, setting, enabled),
    label: `${label} ${enabled ? "on" : "off"}`,
    command: `${enabled ? "Enable" : "Disable"} ${label}`,
    progress: `${enabled ? "Enabling" : "Disabling"} ${label}…`,
    preview: (status) => {
      status[setting] = enabled;
    },
    apply: () => callClientMethod(method, label, enabled),
  });
}

export function applyPulsarValue(setting: "debounce" | "sleep", value: number): void {
  const client = setting === "sleep"
    ? activeSettingsClient()
    : (activeSettingsClient() && "setDebounceTime" in (activeSettingsClient() ?? {}))
      ? activeSettingsClient()
      : pulsarClient() ?? dmClient() ?? orbitalClient() ?? razerClient()
        ?? viperClient() ?? teevolutionClient() ?? vgnClient() ?? keychronNapeClient() ?? keychron8kClient() ?? keychron1kClient() ?? keychron4kClient() ?? wallhackMouseClient()
        ?? incottClient() ?? wlmouse4kClient();
  if (!client || (setting === "sleep" && !("setSleepTimeout" in client)) || (setting === "debounce" && !("setDebounceTime" in client))) return;
  const asleep = value !== WLMOUSE_SLEEP_NEVER;
  stageChange({
    key: setting,
    label: setting === "debounce"
      ? `${value} ms debounce`
      : asleep ? st("ctl.autoSleep", { v: sleepLabel(value, interfacePreferences.locale) }) : st("ctl.autoSleepOff"),
    command: setting === "debounce" ? `Set debounce to ${value} ms` : `Set auto sleep to ${value} seconds`,
    progress: `Setting ${setting === "debounce" ? `${value} ms debounce` : "auto sleep"}…`,
    preview: (status) => {
      if (setting === "debounce") status.debounceMs = value;
      else status.sleepTimeout = asleep ? value : null;
    },
    apply: async () => {
      if (setting === "debounce") await requireClientMethod("setDebounceTime", "the debounce time").setDebounceTime(value);
      else await requireClientMethod("setSleepTimeout", "auto sleep").setSleepTimeout(value);
    },
  });
}

export function toggleSleep(enabled: boolean): void {
  applyPulsarValue("sleep", enabled ? lastSleepSeconds : WLMOUSE_SLEEP_NEVER);
}

export function applyDeepSleep(minutes: number): void {
  if (latestDeviceStatus?.deepSleepMinutes == null || !Number.isInteger(minutes) || minutes < 1 || minutes > 60) return;
  const label = `${st("x11.deepSleep")} ${sleepLabel(minutes * 60, interfacePreferences.locale)}`;
  stageChange({
    key: "deep-sleep",
    label,
    command: label,
    progress: label,
    preview: (status) => { status.deepSleepMinutes = minutes; },
    apply: () => callClientMethod("setDeepSleepTimeout", label, minutes),
  });
}

export function applyKeychronDynamicDpi(value: NonNullable<NonNullable<MouseStatus["keychronMouse"]>["dynamicDpi"]>): void {
  if (!latestDeviceStatus?.keychronMouse?.dynamicDpi) return;
  const next = structuredClone(value);
  stageChange({ key: "keychron-dynamic-dpi", label: t(interfacePreferences.locale, "perf.dynSens"),
    command: "Set Keychron dynamic DPI", progress: "Setting Keychron dynamic DPI...",
    preview: status => { if (status.keychronMouse) status.keychronMouse.dynamicDpi = structuredClone(next); },
    apply: () => callClientMethod("setKeychronDynamicDpi", "dynamic DPI", next),
  });
}

export function applyKeychronReceiverButton(button: string, action: string): void {
  if (!latestDeviceStatus?.keychronReceiver) return;
  stageChange({ key: `keychron-receiver-${button}`, label: `${button}: ${action}`,
    command: `Set receiver ${button}`, progress: `Setting receiver ${button}...`,
    preview: status => { if (status.keychronReceiver) status.keychronReceiver.buttonMappings[button] = action; },
    apply: () => callClientMethod("setKeychronReceiverButton", "receiver button", { button, action }),
  });
}

export async function refreshKeychronReceiver(): Promise<void> {
  await waitForControllerIdle();
  const client = keychron8kClient();
  if (!client || refreshInProgress || settingInProgress || activationInProgress) return;
  const device = activeDevice;
  refreshInProgress = true;
  snapshot = null;
  try {
    const status = await reconcileSharedModelAfterRead(client, await client.readStatus());
    if (activeSettingsClient() !== client || activeDevice !== device) return;
    applyStatus(status);
  }
  catch (error) {
    if (activeSettingsClient() === client && activeDevice === device) {
      toastForError("Receiver", error);
      emit();
    }
  }
  finally {
    refreshInProgress = false;
    // Drop the cached busy flag without a second page redraw.
    snapshot = null;
    flushPendingDeviceModel();
  }
}

function maybeLoadX11ConnectionSettings(): void {
  // A wireless receiver may identify the mouse after the first status read.
  if (!x11ConnectionReadStarted && latestDeviceStatus?.ui?.x11AutoReadReady) {
    void loadX11Settings();
  }
}

export function loadX11Settings(): Promise<boolean> {
  if (x11SettingsRead) return x11SettingsRead;
  const client = activeSettingsClient();
  if (!client || !("readX11Configuration" in client) || !latestDeviceStatus?.ui?.x11ConfigurationAvailable
    || settingInProgress || activationInProgress || hasPendingChanges() || gameProfileDraft) return Promise.resolve(false);
  const device = activeDevice;
  const label = st(latestDeviceStatus.name === "Attack Shark X11" ? "x11.loadSettings" : "localApps.refresh");
  const stillActive = (): boolean => x11SettingsRead === result && activeSettingsClient() === client && activeDevice === device;
  const show = async (status: MouseStatus): Promise<boolean> => {
    const options = await client.getDpiOptions();
    if (!stillActive()) return false;
    capabilities = readCapabilities(status);
    dpiOptions = options;
    applyStatus(status);
    return true;
  };
  const load = async (): Promise<boolean> => {
    const deadline = Date.now() + REFRESH_WAIT_TIMEOUT_MS;
    while (refreshInProgress && stillActive() && Date.now() <= deadline) await wait(25);
    if (!stillActive() || refreshInProgress || settingInProgress || activationInProgress
      || hasPendingChanges() || gameProfileDraft) return false;
    // Count the read attempt before sending reports, including if it times out.
    x11ConnectionReadStarted = true;
    refreshInProgress = true;
    settingInProgress = true;
    setReadStatus(label);
    try {
      const status = await client.readX11Configuration();
      return stillActive() && await show(status);
    } catch (error) {
      if (stillActive()) {
        // Earlier reports in a stopped scan can still contain valid settings.
        const partial = await client.readStatus().catch(() => null);
        if (stillActive() && (!partial || await show(partial))) toastForError(label, error);
      }
      return false;
    } finally {
      refreshInProgress = false;
      settingInProgress = false;
      emit();
      flushPendingDeviceModel();
    }
  };
  const request = async (): Promise<boolean> => {
    try {
      if (!navigator.locks) return await load();
      return await navigator.locks.request("openmouse.x11-settings", { ifAvailable: true }, async (lock) => {
        if (lock) return load();
        if (stillActive()) setReadStatus(st("ctl.waitRefresh"));
        return false;
      });
    } catch (error) {
      if (stillActive()) toastForError(label, error);
      return false;
    }
  };
  const result = Promise.resolve().then(request).finally(() => {
    if (x11SettingsRead === result) x11SettingsRead = null;
  });
  x11SettingsRead = result;
  return result;
}

export function applyKeychronReceiverLighting(value: MouseLighting): void {
  if (!latestDeviceStatus?.keychronReceiver) return;
  const next = structuredClone(value);
  stageChange({ key: "keychron-receiver-lighting", label: t(interfacePreferences.locale, "light.receiverTitle"),
    command: "Set receiver lighting", progress: "Setting receiver lighting...",
    preview: status => { if (status.keychronReceiver) status.keychronReceiver.lighting = structuredClone(next); },
    apply: () => callClientMethod("setKeychronReceiverLighting", "receiver lighting", next),
  });
}

export function applyKeychronPairing(value: NonNullable<NonNullable<MouseStatus["keychronMouse"]>["pairing"]>): void {
  if (!latestDeviceStatus?.keychronMouse?.pairing) return;
  stageChange({ key: "keychron-pairing", label: t(interfacePreferences.locale, "magnetic.pairing"),
    command: "Set Keychron pairing shortcut", progress: "Setting Keychron pairing shortcut...",
    preview: status => { if (status.keychronMouse) status.keychronMouse.pairing = { ...value }; },
    apply: () => callClientMethod("setKeychronPairingShortcut", "pairing shortcut", value),
  });
}

export function stageKeychronReset(): void {
  if (!latestDeviceStatus?.keychronMouse?.factoryReset) return;
  if (!window.confirm(t(interfacePreferences.locale, "magnetic.factoryHint"))) return;
  stageChange({ key: "keychron-reset", label: t(interfacePreferences.locale, "magnetic.factoryReset"),
    command: "Reset Keychron mouse", progress: "Resetting Keychron mouse...",
    apply: async () => { await requireClientMethod("resetKeychronMouse", "factory reset").resetKeychronMouse(); },
  });
}

function stageExtraSetting(key: string, label: string, apply: () => Promise<unknown>, preview?: (status: MouseStatus) => void): void {
  stageChange({ key, label, command: `Change ${label}`, progress: st("extra.progress", { label }), preview, apply: async () => { await apply(); } });
}

export function applyUsbSpeed(speed: NonNullable<MouseStatus["usbSpeed"]>): void {
  if (latestDeviceStatus?.usbSpeed == null || !clientWithMethod("setUsbSpeed")) return;
  stageExtraSetting("usb-speed", st("extra.usbSpeed"), () => requireClientMethod("setUsbSpeed", "USB speed").setUsbSpeed(speed),
    (status) => { status.usbSpeed = speed; if (speed === "Full") status.pollingRateHz = 1000; });
}

export function applyPrimaryButton(button: NonNullable<MouseStatus["primaryButton"]>): void {
  if (latestDeviceStatus?.primaryButton == null || !clientWithMethod("setPrimaryButton")) return;
  stageExtraSetting("primary-button", st("extra.primaryButton"), () => requireClientMethod("setPrimaryButton", "primary button").setPrimaryButton(button),
    (status) => { status.primaryButton = button; });
}

export function applyRemoteLedMode(channel: 0 | 1, mode: number): void {
  if (!clientWithMethod("setRemoteLedMode")) return;
  const field = channel === 0 ? "remoteLedMode1" : "remoteLedMode2";
  if (latestDeviceStatus?.[field] == null) return;
  stageExtraSetting(`remote-led-${channel}`, st("extra.remoteLed", { n: channel + 1 }),
    () => requireClientMethod("setRemoteLedMode", "remote LED").setRemoteLedMode(channel, mode),
    (status) => { status[field] = mode; });
}

export function supportsBacklightLevel(): boolean {
  return clientWithMethod("setBacklight") !== null;
}

export function applyBacklightLevel(level: number): void {
  if (!supportsBacklightLevel()) return;
  stageExtraSetting("backlight-level", st("extra.backlight"), () => requireClientMethod("setBacklight", "backlight").setBacklight(level));
}

export function supportsOmniPairing(): boolean {
  return clientWithMethod("setOmniPairingMode")?.isOmni === true;
}

export function startOmniPairing(): void {
  if (!supportsOmniPairing()) return;
  stageExtraSetting("omni-pairing", st("extra.omniPairing"), () => requireClientMethod("setOmniPairingMode", "receiver pairing").setOmniPairingMode(true));
}

export function applyHitscanSpdt(left: boolean, right: boolean): void {
  if (latestDeviceStatus?.hitscanSpdt == null || !hitscanXviClient()) return;
  stageExtraSetting("hitscan-spdt", st("extra.spdt"), async () => {
    const client = hitscanXviClient();
    if (!client) throw new Error(st("ctl.gone"));
    await client.setSpdt(left, right);
  }, (status) => { status.hitscanSpdt = { left, right }; });
}

export function applyHitscanTournamentScroll(enabled: boolean): void {
  if (latestDeviceStatus?.hitscanTournamentScroll == null || !hitscanXviClient()) return;
  stageExtraSetting("hitscan-tournament-scroll", st("extra.tournamentScroll"), async () => {
    const client = hitscanXviClient();
    if (!client) throw new Error(st("ctl.gone"));
    await client.setScrollHighPerformance(enabled);
  }, (status) => { status.hitscanTournamentScroll = enabled; });
}

const MAINTENANCE = {
  resetProfile: () => requireClientMethod("resetProfile", "profile reset").resetProfile(),
  clearPairing: () => requireClientMethod("clearPairing", "receiver pairing").clearPairing(),
  resetButtonMap: () => requireClientMethod("resetButtonMap", "button map").resetButtonMap(),
  resetFirmware: () => requireClientMethod("resetFirmware", "firmware reset").resetFirmware(),
} satisfies Partial<Record<ClientMethod, () => Promise<void>>>;

export type MaintenanceAction = keyof typeof MAINTENANCE;

function maintenanceAvailable(action: MaintenanceAction): boolean {
  if (action === "resetProfile" && latestDeviceStatus?.ui?.family === "attackshark"
    && (latestDeviceStatus.deepSleepMinutes == null || latestDeviceStatus.liftOffDistance == null)) {
    return false;
  }
  return clientWithMethod(action) !== null && (action !== "clearPairing" || finalmouseClient()?.isSlx !== false);
}

export function maintenanceActions(): MaintenanceAction[] {
  return (Object.keys(MAINTENANCE) as MaintenanceAction[]).filter(maintenanceAvailable);
}

export function stageMaintenanceAction(action: MaintenanceAction): void {
  if (!maintenanceAvailable(action)) return;
  if (!window.confirm(st(`extra.${action}Confirm`))) return;
  stageExtraSetting(`maintenance-${action}`, st(`extra.${action}`), MAINTENANCE[action]);
}

export function applyKsnakeScrollDirection(
  direction: NonNullable<MouseStatus["scrollDirection"]>,
): void {
  if (activeSettingsClient() === null || latestDeviceStatus?.scrollDirection == null) return;
  if (direction !== "Forward" && direction !== "Reverse") return;
  stageChange({
    key: "ksnake-scroll-direction",
    label: `Scroll direction ${direction.toLowerCase()}`,
    command: `Set scroll direction to ${direction.toLowerCase()}`,
    progress: `Setting scroll direction to ${direction.toLowerCase()}…`,
    preview: (status) => { status.scrollDirection = direction; },
    apply: () => callClientMethod("setScrollDirection", "scroll direction", direction),
  });
}

export function applyLowPowerThreshold(percent: number): void {
  if (!razerClient()) return;
  stageChange({
    key: "low-power",
    label: `Low power below ${percent}%`,
    command: `Set low power mode to ${percent}%`,
    progress: "Setting low power mode…",
    preview: (status) => {
      status.lowBatteryWarning = percent;
    },
    apply: async () => {
      await requireClientMethod("setLowPowerThreshold", "low power mode").setLowPowerThreshold(percent);
    },
  });
}

/**
 * Gear Link's power page writes the whole block (sleep, warning, charge effect)
 * in one command. The driver keeps whatever field is not being changed, and the
 * mouse takes all three in one write, so they share a single pending entry:
 * every edit must re-send the values staged by the earlier edits or switching
 * one field would silently revert another.
 */
const POWER_CONFIG_KEY = "power-config";
let stagedPowerConfig: {
  sleepMinutes?: number | null;
  lowBatteryWarning?: number;
  fullChargeEffect?: boolean;
  batteryType?: 0 | 1;
} = {};

export function applyPowerConfig(change: {
  sleepMinutes?: number | null;
  lowBatteryWarning?: number;
  fullChargeEffect?: boolean;
  batteryType?: 0 | 1;
}, force = false): void {
  if (!latestDeviceStatus?.ui?.powerSettings) return;

  stagedPowerConfig = { ...stagedPowerConfig, ...change };
  stageChange({
    key: POWER_CONFIG_KEY,
    label: "Power settings",
    command: "Set power settings",
    progress: "Setting power settings…",
    preview: (status) => {
      const staged = stagedPowerConfig;
      if (staged.sleepMinutes !== undefined) {
        status.sleepTimeout = staged.sleepMinutes === null ? 0 : staged.sleepMinutes * 60;
      }
      if (staged.lowBatteryWarning !== undefined) status.lowBatteryWarning = staged.lowBatteryWarning;
      if (staged.fullChargeEffect !== undefined) status.fullChargeEffect = staged.fullChargeEffect;
    },
    apply: async () => {
      await requireClientMethod("setPowerConfig", "power settings").setPowerConfig(stagedPowerConfig);
    },
  }, { force });
}

/**
 * Any Razer client that carries the class `0x02` button commands.
 *
 * Checked by capability, not by class: the base `RazerHidClient` was the only
 * driver with them for a long time, but the Viper Mini's own client now
 * implements `setButtonMapping` too. A class check silently dropped it, so the
 * Buttons card rendered from `razerButtonMappings` while every dropdown in it
 * staged nothing — the row looked editable and did nothing.
 */
type ButtonMappingClient = {
  setButtonMapping(control: RazerButtonControl, mapping: RazerButtonMapping, layer?: number): Promise<RazerButtonMapping>;
};
type ToggleControlClient = Pick<RazerHidClient, "setToggleControl">;

function razerClientWith(method: string): Record<string, unknown> | null {
  const client = razerClient();
  if (!client) return null;
  const candidate = client as unknown as Record<string, unknown>;
  return typeof candidate[method] === "function" ? candidate : null;
}

function razerButtonClient(): ButtonMappingClient | null {
  return razerClientWith("setButtonMapping") as ButtonMappingClient | null;
}

function razerToggleClient(): ToggleControlClient | null {
  return razerClientWith("setToggleControl") as ToggleControlClient | null;
}

/** The Viper Mini's and the Naga V2 HyperSpeed's clients carry the keyboard-mapping write; others do not. */
type KeyboardMappingClient = {
  setKeyboardMapping(control: RazerButtonControl, key: RazerKeyAction, layer?: number): Promise<string>;
};

function razerKeyClient(): KeyboardMappingClient | null {
  return razerClientWith("setKeyboardMapping") as KeyboardMappingClient | null;
}

/** Whether the connected Razer client can write a keyboard key to a button. */
export function supportsRazerKeyMapping(): boolean {
  return razerKeyClient() !== null;
}

export function applyRazerButtonMapping(
  control: RazerButtonControl,
  mapping: RazerButtonMapping,
  layer: number = 0,
): void {
  if (!razerButtonClient()) return;
  const base = C().RAZER_BUTTON_CONTROL_LABEL[control];
  const name = layer === 1 ? `${base} (Hypershift)` : base;
  stageChange({
    key: `razer-button-${control}${layer === 1 ? "-hypershift" : ""}`,
    label: `${name} → ${mapping}`,
    command: `Change ${name} mapping`,
    progress: `Changing ${name} mapping…`,
    preview: (status) => {
      if (layer === 1) status.razerHypershiftMappings = { ...status.razerHypershiftMappings, [control]: mapping };
      else if (status.razerButtonMappings) status.razerButtonMappings[control] = mapping;
    },
    apply: async () => {
      const client = razerButtonClient();
      if (!client) throw new Error(st("ctl.gone"));
      await client.setButtonMapping(control, mapping, layer);
    },
  });
}

/**
 * Assigns a keyboard key to a Razer control. Only models whose firmware has
 * been checked for the encoding get here: the Viper Mini and the Naga V2
 * HyperSpeed store `02 02 <mods> <usage>` and physically send it.
 */
export function applyRazerKeyMapping(
  control: RazerButtonControl,
  key: RazerKeyAction,
  layer: number = 0,
): void {
  if (!razerKeyClient()) return;
  const base = C().RAZER_BUTTON_CONTROL_LABEL[control];
  const name = layer === 1 ? `${base} (Hypershift)` : base;
  const label = C().razerKeyLabel(key);
  stageChange({
    key: `razer-button-${control}${layer === 1 ? "-hypershift" : ""}`,
    label: `${name} → ${label}`,
    command: `Change ${name} mapping`,
    progress: `Changing ${name} mapping…`,
    preview: (status) => {
      if (layer === 1) status.razerHypershiftMappings = { ...status.razerHypershiftMappings, [control]: label };
      else if (status.razerButtonMappings) status.razerButtonMappings[control] = label;
    },
    apply: async () => {
      const client = razerKeyClient();
      if (!client) throw new Error(st("ctl.gone"));
      await client.setKeyboardMapping(control, key, layer);
    },
  });
}

export function applyRazerToggleControl(control: RazerToggleControl, label: string): void {
  if (!razerToggleClient()) return;
  const name = C().RAZER_TOGGLE_CONTROL_INFO[control].label;
  stageChange({
    key: `razer-toggle-${control}`,
    label: `${name} → ${label}`,
    command: `Change ${name}`,
    progress: `Changing ${name}…`,
    preview: (status) => {
      if (status.razerButtonMappings) status.razerButtonMappings[control] = label;
    },
    apply: async () => {
      const client = razerToggleClient();
      if (!client) throw new Error(st("ctl.gone"));
      await client.setToggleControl(control, label);
    },
  });
}

/**
 * Sensor angle in degrees. Pulsar Pro reaches the same setting through
 * `applyProSetting`, which also carries settings only that protocol has.
 */
export function applyAngleTuning(degrees: number): void {
  if (!hasActiveClient()) return;
  stageChange({
    key: "angle-tuning",
    label: `Angle tune ${degrees}°`,
    command: `Set the sensor angle to ${degrees}°`,
    progress: `Setting the sensor angle to ${degrees}°…`,
    preview: (status) => {
      status.angleTuning = degrees;
    },
    apply: async () => {
      await requireClientMethod("setAngleTuning", "angle tuning").setAngleTuning(degrees);
    },
  });
}

export function describeLighting(lighting: MouseLighting, locale: InterfaceLocale = "en"): string {
  if (!lighting.mode) return t(locale, "light.noEffect");
  const parts: string[] = [lighting.mode];
  if (lighting.colorModes.includes(lighting.mode) && lighting.color) parts.push(lighting.color.toUpperCase());
  if (lighting.dualColorModes.includes(lighting.mode) && lighting.color2) parts.push(lighting.color2.toUpperCase());
  if (lighting.reactiveModes.includes(lighting.mode) && lighting.speed !== null) parts.push(tp(locale, "light.speedN", { n: lighting.speed }));
  if (lighting.brightness != null) parts.push(`${lighting.brightness}%`);
  return parts.join(" · ");
}

export function applyLighting(
  patch: Partial<Pick<MouseLighting, "mode" | "color" | "color2" | "speed" | "brightness">>,
  zoneIndex = 0,
): void {
  const deviceStatus = latestDeviceStatus;
  const source = deviceStatus?.lightingZones?.[zoneIndex] ?? (zoneIndex === 0 ? deviceStatus?.lighting : undefined);
  if (!hasActiveClient() || !deviceStatus || !source) {
    setReadStatus(st("ctl.noLighting"));
    return;
  }
  const pendingStatus = withPendingChanges(deviceStatus);
  const stagedSource = pendingStatus.lightingZones?.[zoneIndex] ?? pendingStatus.lighting!;
  const staged = { ...stagedSource, ...patch } as MouseLighting;
  if (!staged.mode) {
    setReadStatus(st("ctl.pickEffect"));
    return;
  }
  stageChange({
    // Keyed by zone name: the zone list can change under a staged edit (a receiver whose mouse comes back).
    key: `lighting-${staged.zone}`,
    label: `${staged.zone} lighting ${staged.mode.toLowerCase()}`,
    command: `Set ${staged.zone} lighting to ${describeLighting(staged)}`,
    progress: `Setting ${staged.mode.toLowerCase()} lighting…`,
    preview: (status) => {
      const at = status.lightingZones?.findIndex((zone) => zone.zone === staged.zone) ?? -1;
      if (at >= 0) status.lightingZones![at] = { ...staged };
      if (status.lighting?.zone === staged.zone) status.lighting = { ...status.lighting, ...staged } as MouseLighting;
    },
    apply: async () => {
      await requireClientMethod("setLighting", "the lighting").setLighting(staged as MouseLighting & GloriousLighting);
    },
  });
}

export function setLightingSync(enabled: boolean, force = false, onApplied?: () => void): void {
  if (!hasActiveClient() || latestDeviceStatus?.lighting?.sync === undefined) return;
  stageChange({
    key: "lighting-sync",
    label: `Lighting sync ${enabled ? "on" : "off"}`,
    command: `Turn lighting sync ${enabled ? "on" : "off"}`,
    progress: `Turning lighting sync ${enabled ? "on" : "off"}…`,
    preview: (status) => {
      if (status.lighting) status.lighting = { ...status.lighting, sync: enabled };
      if (status.lightingZones) {
        status.lightingZones = status.lightingZones.map((zone) => ({ ...zone, sync: enabled }));
      }
    },
    apply: async () => {
      await callClientMethod("setLightingSync", "lighting sync", enabled);
      onApplied?.();
    },
  }, { force });
}

export function setLightsOffWhileMoving(enabled: boolean): void {
  if (!hasActiveClient() || latestDeviceStatus?.lighting?.lightsOffWhileMoving === undefined) return;
  stageChange({
    key: "lights-off-while-moving",
    label: `Turn off light when moving ${enabled ? "on" : "off"}`,
    command: `Turn off light when moving ${enabled ? "on" : "off"}`,
    progress: `Setting turn off light when moving ${enabled ? "on" : "off"}…`,
    preview: (status) => {
      if (status.lighting) status.lighting = { ...status.lighting, lightsOffWhileMoving: enabled };
    },
    apply: async () => {
      await callClientMethod("setLightsOffWhileMoving", "turn off light when moving", enabled);
    },
  });
}

export function applyNinjutsoSetting(
  setting: "system" | "hyper" | "optical" | "slam",
  value: string | boolean,
): void {
  if (!hasActiveClient() || latestDeviceStatus?.brand !== "Ninjutso") return;
  const config = {
    system: ["ninjutso-system", "System mode", "ninjutsoSystemMode", "setNinjutsoSystemMode"],
    hyper: ["ninjutso-hyper", "HyperClick", "ninjutsoHyperClick", "setNinjutsoHyperClick"],
    optical: ["ninjutso-optical", "Optical Engine", "ninjutsoOpticalEngine", "setNinjutsoOpticalEngine"],
    slam: ["ninjutso-slam", "Slam-Click", "ninjutsoSlamClick", "setNinjutsoSlamClick"],
  }[setting]!;
  const [key, label, field, method] = config;
  stageChange({
    key,
    label: `${label} ${String(value)}`,
    command: `Set ${label} to ${String(value)}`,
    progress: `Setting ${label}…`,
    preview: (status) => { (status as unknown as Record<string, unknown>)[field] = value; },
    apply: () => callClientMethod(method, label, value),
  });
}

export function applyTeevolutionSensorMode(mode: NonNullable<MouseStatus["sensorMode"]>): void {
  if (!teevolutionClient()) return;
  stageChange({
    key: "teevolution-sensor-mode",
    label: `Sensor mode ${mode}`,
    command: `Set sensor mode to ${mode}`,
    progress: `Setting sensor mode to ${mode}…`,
    preview: (status) => {
      status.sensorMode = mode;
      status.sensorModeStored = mode === "High" ? 1 : 0;
    },
    apply: async () => {
      await requireClientMethod("setSensorMode", "sensor mode").setSensorMode(mode);
    },
  });
}

/**
 * Sensor sampling mode for drivers outside the Teevolution profile, where the
 * mode is a plain device setting rather than one the polling rate can lock.
 */
/**
 * The height a lift-off scale code stands for. A driver whose steps are uneven
 * lists every code's height; otherwise the two ends are interpolated.
 */
export function liftOffScaleMillimetres(scale: NonNullable<MouseStatus["liftOffScale"]>, code: number): number {
  const listed = scale.millimetresByCode?.[code - scale.min];
  if (listed !== undefined) return listed;
  return scale.minMillimetres
    + ((code - scale.min) * (scale.maxMillimetres - scale.minMillimetres)) / Math.max(1, scale.max - scale.min);
}

/**
 * Lift-off for mice that tune it continuously rather than in three stops. The
 * value is a raw device code; the driver owns what it means in millimetres.
 */
export function applyLiftOffScale(code: number): void {
  const scale = latestDeviceStatus?.liftOffScale;
  if (!hasActiveClient() || !scale) return;
  if (!Number.isInteger(code) || code < scale.min || code > scale.max) return;
  const millimetres = liftOffScaleMillimetres(scale, code);
  const label = `Lift-off ${millimetres.toFixed(1)} mm`;
  stageChange({
    key: "lift-off-scale",
    label,
    command: `Set lift-off to ${millimetres.toFixed(1)} mm`,
    progress: `Setting lift-off to ${millimetres.toFixed(1)} mm…`,
    preview: (status) => {
      if (!status.liftOffScale) return;
      status.liftOffScale = { ...status.liftOffScale, value: code, millimetres };
    },
    apply: async () => {
      await requireClientMethod("setLiftOffScale", "lift-off distance").setLiftOffScale(code);
    },
  });
}

export function applySensorMode(mode: NonNullable<MouseStatus["sensorMode"]>): void {
  if (!hasActiveClient()) return;
  stageChange({
    key: "sensor-mode",
    label: `Sensor mode ${mode}`,
    command: `Set sensor mode to ${mode}`,
    progress: `Setting sensor mode to ${mode}…`,
    preview: (status) => {
      status.sensorMode = mode;
    },
    apply: async () => {
      await requireClientMethod("setSensorMode", "the sensor mode").setSensorMode(mode);
    },
  });
}

export function applyTrackingTrajectory(value: NonNullable<MouseStatus["trackingTrajectory"]>): void {
  if (!hasActiveClient() || !clientHasMethod("setTrackingTrajectory")) return;
  const valueLabel = value === "Smooth" ? st("kb.mchRtSmooth") : st("kb.mchRtStable");
  stageChange({
    key: "tracking-trajectory",
    label: `${st("vaxee.trajectory")}: ${valueLabel}`,
    command: st("vaxee.trajectorySet", { value: valueLabel }),
    progress: st("vaxee.trajectorySetting", { value: valueLabel }),
    preview: (status) => {
      status.trackingTrajectory = value;
    },
    apply: async () => {
      await requireClientMethod("setTrackingTrajectory", "the trajectory").setTrackingTrajectory(value);
    },
  });
}
export function applyTeevolutionPerformanceDuration(duration: number): void {
  if (!teevolutionClient()) return;
  const label = sleepLabel(duration * 10, interfacePreferences.locale);
  stageChange({
    key: "teevolution-performance-duration",
    label: st("ctl.highestPref", { v: label }),
    command: `Set highest-performance duration to ${label}`,
    progress: "Setting highest-performance duration…",
    preview: (status) => {
      status.performanceDuration = duration;
    },
    apply: async () => {
      await requireClientMethod("setPerformanceDuration", "highest-performance duration").setPerformanceDuration(duration);
    },
  });
}

const TEEVOLUTION_DPI_LIGHT_GROUP = "teevolution-dpi-lighting";

async function writeStagedTeevolutionDpiLighting(): Promise<void> {
  const client = dpiLightingClient();
  if (!client || !latestDeviceStatus) {
    throw new Error("The DPI-lighting device is no longer connected.");
  }
  const status = withPendingChanges(latestDeviceStatus);
  const hint = status.ui?.dpiLighting;
  await client.setDpiLighting(
    status.dpiLedMode ?? hint?.modes[0] ?? 0,
    status.dpiLedBrightness ?? hint?.brightness[0] ?? 5,
    status.dpiLedSpeed ?? hint?.speed[0] ?? 3,
  );
}

export function applyTeevolutionDpiLighting(setting: "mode" | "brightness" | "speed", value: number): void {
  if (!dpiLightingClient()) return;
  const hint = latestDeviceStatus?.ui?.dpiLighting;
  const allowed = setting === "mode" ? hint?.modes : setting === "brightness" ? hint?.brightness : hint?.speed;
  if (allowed && !allowed.includes(value)) return;
  const names = { mode: "effect", brightness: "brightness", speed: "speed" } as const;
  const display = setting === "mode" ? (["Off", "Steady", "Breathing"][value] ?? `${value}`) : `${value}`;
  stageChange({
    key: `teevolution-dpi-light-${setting}`,
    group: TEEVOLUTION_DPI_LIGHT_GROUP,
    label: `DPI light ${names[setting]} ${display}`,
    command: `Set DPI light ${names[setting]} to ${display}`,
    progress: `Setting DPI light ${names[setting]}…`,
    preview: (status) => {
      if (setting === "mode") status.dpiLedMode = value;
      if (setting === "brightness") status.dpiLedBrightness = value;
      if (setting === "speed") status.dpiLedSpeed = value;
    },
    apply: writeStagedTeevolutionDpiLighting,
  });
}

export function applyDpiLightingSleepTimeout(seconds: number): void {
  const allowed = latestDeviceStatus?.ui?.dpiLighting?.sleepTimeouts;
  if (!allowed?.includes(seconds)) return;
  stageChange({
    key: "dpi-light-sleep",
    label: `DPI indicator sleep ${sleepLabel(seconds, interfacePreferences.locale)}`,
    command: `Set DPI indicator sleep to ${sleepLabel(seconds, interfacePreferences.locale)}`,
    progress: "Setting DPI indicator sleep…",
    preview: (status) => { status.dpiLedSleepTimeout = seconds; },
    apply: async () => {
      const client = requireClientMethod("setDpiLedSleepTimeout", "DPI indicator sleep") as unknown as {
        setDpiLedSleepTimeout(value: number): Promise<unknown>;
      };
      await client.setDpiLedSleepTimeout(seconds);
    },
  });
}

export function applyEggFilter(setting: "slamclick" | "motionJitter", enabled: boolean): void {
  if (!eggClient()) return;
  const label = setting === "slamclick" ? "slamclick filter" : "motion-jitter filter";
  stageChange({
    key: `egg-${setting}`,
    label: `${label} ${enabled ? "on" : "off"}`,
    command: `${enabled ? "Enable" : "Disable"} ${label}`,
    progress: `${enabled ? "Enabling" : "Disabling"} ${label}…`,
    preview: (status) => {
      if (setting === "slamclick") status.slamclickFilter = enabled;
      else status.motionJitterFilter = enabled;
    },
    apply: async () => {
      const client = eggClient();
      if (!client) throw new Error(st("ctl.gone"));
      if (setting === "slamclick") await client.setSlamclickFilter(enabled);
      else await client.setMotionJitterFilter(enabled);
    },
  });
}

export function applyEggSpdtMode(button: "left" | "right", mode: EggSpdtMode): void {
  if (!eggClient()) return;
  stageChange({
    key: `egg-spdt-${button}`,
    label: `${button === "left" ? "Left" : "Right"} GX ${mode}`,
    command: `Set ${button} button GX mode to ${mode}`,
    progress: `Setting the ${button} button to ${mode}…`,
    preview: (status) => {
      if (button === "left") status.leftSpdtMode = mode;
      else status.rightSpdtMode = mode;
    },
    apply: async () => {
      const client = eggClient();
      if (!client) throw new Error(st("ctl.gone"));
      await client.setSpdtMode(button, mode);
    },
  });
}

function stageEggChange(options: {
  key: string;
  label: string;
  what: string;
  preview: PendingChange["preview"];
  change: (client: EggOp1HidClient) => Promise<void>;
}): void {
  if (!eggClient()) return;
  stageChange({
    key: options.key,
    label: options.label,
    command: `Change ${options.what}`,
    progress: `Changing ${options.what}…`,
    preview: options.preview,
    apply: async () => {
      const client = eggClient();
      if (!client) throw new Error(st("ctl.gone"));
      await options.change(client);
    },
  });
}

export function applyEggCpiLevels(levels: number): void {
  stageEggChange({
    key: "egg-cpi-levels",
    label: `${levels} CPI stage${levels === 1 ? "" : "s"}`,
    what: "CPI stage count",
    preview: (status) => {
      status.eggCpiLevels = levels;
    },
    change: async (client) => client.setCpiLevels(levels),
  });
}

export function applyEggCpiStage(level: number, x: number, y: number): void {
  stageEggChange({
    key: `egg-cpi-stage-${level}`,
    label: `CPI stage ${level + 1} → ${x === y ? x.toLocaleString() : `${x.toLocaleString()}/${y.toLocaleString()}`}`,
    what: `CPI stage ${level + 1}`,
    preview: (status) => {
      const stage = status.eggCpiStages?.[level];
      if (stage) {
        stage.x = x;
        stage.y = y;
      }
    },
    change: async (client) => client.setCpiStage(level, x, y),
  });
}

export function setEggPollingDivider(divider: number | null): void {
  eggPollingDivider = divider;
  emit();
}

export function applyEggPollingDivider(divider: number): void {
  stageEggChange({
    key: "egg-polling-divider",
    label: `Polling divider ${divider}`,
    what: "custom polling divider",
    preview: (status) => {
      status.eggPollingDivider = divider;
    },
    change: async (client) => client.setCustomPollingDivider(divider),
  });
}

export function applyEggGlassMode(enabled: boolean): void {
  stageEggChange({
    key: "egg-glass-mode",
    label: `Glass mode ${enabled ? "on" : "off"}`,
    what: "glass mode",
    preview: (status) => {
      status.eggGlassMode = enabled;
    },
    change: async (client) => client.setGlassMode(enabled),
  });
}

export function applyEggMulticlick(button: EggButtonIndex, value: number): void {
  stageEggChange({
    key: `egg-multiclick-${button}`,
    label: `${C().EGG_BUTTON_NAMES[button]} multiclick ${value}`,
    what: `${C().EGG_BUTTON_NAMES[button]} multiclick filter`,
    preview: (status) => {
      if (status.eggMulticlickFilters) status.eggMulticlickFilters[button] = value;
    },
    change: async (client) => client.setMulticlickFilter(button, value),
  });
}

export function applyEggButtonMapping(button: EggButtonIndex, mapping: EggButtonMapping): void {
  stageEggChange({
    key: `egg-mapping-${button}`,
    label: `${C().EGG_BUTTON_NAMES[button]} → ${mapping}`,
    what: `${C().EGG_BUTTON_NAMES[button]} mapping`,
    preview: (status) => {
      if (status.eggButtonMappings) status.eggButtonMappings[button] = mapping;
    },
    change: async (client) => client.setButtonMapping(button, mapping),
  });
}

/**
 * Lift-off by the mouse's own list index, so the millimetre values the driver
 * publishes (0.7–1.7 mm on a v2 mouse) can be picked directly instead of being
 * squeezed into the three shared Low/Medium/High stops — only three of which
 * any v2 millimetre value even maps to.
 */
export function applyEggLodIndex(index: number): void {
  // A profile can name an entry this mouse does not have: the v2 list is eleven
  // long and a v1's three, and switching glass mode on shrinks it to two. The
  // driver rejects such an index outright, so it follows the rule every other
  // field the connected mouse cannot hold follows — ignored, not flashed into a
  // failed write that stops a profile half-applied.
  const label = latestDeviceStatus?.eggLodOptions?.[index];
  if (label === undefined) return;
  stageEggChange({
    key: "egg-lod",
    label: `Lift-off ${label}`,
    what: "lift-off distance",
    preview: (status) => {
      status.eggLodIndex = index;
      status.liftOffDistance = eggLodLevel(label);
    },
    change: async (client) => client.setEggLodIndex(index),
  });
}

/** The driver's own mapping from its millimetre labels to the shared stops. */
function eggLodLevel(label: string | undefined): MouseStatus["liftOffDistance"] {
  if (label === "0.7 mm") return "Low";
  if (label === "1 mm" || label === "1.0 mm") return "Medium";
  if (label === "2 mm" || label === "2.0 mm") return "High";
  return null;
}

/** v2 mice only: a raw signed sensor-angle offset. */
export function applyEggAngleTuning(value: number): void {
  stageEggChange({
    key: "egg-angle-tuning",
    label: `Sensor angle tuning ${value}`,
    what: "sensor angle tuning",
    preview: (status) => {
      status.eggAngleTuning = value;
    },
    change: async (client) => client.setSensorAngleTuning(value),
  });
}

/** v2 mice only: keeps the sensor at its highest frame rate. */
export function applyEggForceMaxFps(enabled: boolean): void {
  stageEggChange({
    key: "egg-force-max-fps",
    label: `Force max sensor FPS ${enabled ? "on" : "off"}`,
    what: "max sensor FPS",
    preview: (status) => {
      status.eggForceMaxFps = enabled;
    },
    change: async (client) => client.setForceMaxSensorFps(enabled),
  });
}

/** v2 mice only: turns the LED off while the mouse is lifted. */
export function applyEggLedLiftOff(enabled: boolean): void {
  stageEggChange({
    key: "egg-led-lift-off",
    label: `LED on lift-off ${enabled ? "off" : "on"}`,
    what: "lift-off LED",
    preview: (status) => {
      status.eggLedLiftOffDisabled = enabled;
    },
    change: async (client) => client.setLedLiftOffDisabled(enabled),
  });
}

/** EL1: 4-way CPI downshift timer preset packed in report[27] bits 2..3. */
export function applyEggCpiDownshift(mode: EggCpiDownshift): void {
  stageEggChange({
    key: "egg-cpi-downshift",
    label: `CPI downshift ${mode}`,
    what: "CPI downshift tuning",
    preview: (status) => {
      status.eggCpiDownshift = mode;
    },
    change: async (client) => client.setCpiDownshift(mode),
  });
}

/** EL1: 3-way smoothing / ripple preset packed in report[27] bits 0..1. */
export function applyEggSmoothingTuning(mode: EggSmoothingTuning): void {
  stageEggChange({
    key: "egg-smoothing-tuning",
    label: `Smoothing ${mode}`,
    what: "smoothing tuning",
    preview: (status) => {
      status.eggSmoothingTuning = mode;
    },
    change: async (client) => client.setSmoothingTuning(mode),
  });
}

export function applyEggLeftHanded(enabled: boolean): void {
  stageEggChange({
    key: "egg-handed",
    label: `Left-handed mode ${enabled ? "on" : "off"}`,
    what: "handedness",
    preview: (status) => {
      status.eggLeftHanded = enabled;
    },
    change: async (client) => client.setLeftHanded(enabled),
  });
}

/**
 * Select a named power/performance mode on any driver that exposes
 * `setPowerMode`.
 */
export function applyPowerMode(mode: string): void {
  stageChange({
    key: "power-mode",
    label: mode,
    command: st("ctl.cmdPower"),
    progress: st("ctl.progPower"),
    preview: (status) => { status.powerMode = mode; },
    apply: async () => {
      await requireClientMethod("setPowerMode", "the performance mode").setPowerMode(mode);
    },
  });
}

export function stageRival650Button(button: string, action: string): void {
  const status = getSnapshot().status;
  if (status?.ui?.family !== "steelseries-rival650" || !status.buttonMappings
    || !Object.hasOwn(status.buttonMappings, button) || !status.buttonMappings[button]
    || rival650ButtonLocked(button, status.buttonMappings)
    || !status.buttonOptions?.includes(action)) return;
  if (!latestDeviceStatus) return;
  const pending = pendingChanges().find((change): change is PendingChange & { buttonDraft: Rival650ButtonDraft } =>
    change.key === RIVAL650_BUTTON_MAP_KEY && "buttonDraft" in change);
  const draft = editRival650ButtonDraft(latestDeviceStatus, pending?.buttonDraft, button, action);
  if (draft) stageRival650ButtonDraft(draft);
}

export function resetRival650ButtonMappings(): void {
  stageRival650ButtonDraft({ kind: "replace", mapping: RIVAL650_FACTORY_MAPPING });
}

function stageRival650ButtonDraft(draft: Rival650ButtonDraft): void {
  const client = activeSettingsClient();
  if (!activeDevice || latestDeviceStatus?.ui?.family !== "steelseries-rival650" || gameProfileDraft
    || !client || !("updateVerifiedButtonsMapping" in client) || typeof client.updateVerifiedButtonsMapping !== "function"
    || !("setVerifiedButtonsMapping" in client) || typeof client.setVerifiedButtonsMapping !== "function") return;
  const change: PendingChange & { buttonDraft: Rival650ButtonDraft } = {
    key: RIVAL650_BUTTON_MAP_KEY,
    buttonDraft: draft,
    label: st("tab.buttons"),
    command: st("map.remap"),
    progress: st("ctl.progRemap"),
    preview: status => previewRival650Buttons(status, draft),
    apply: async () => {
      if (draft.kind === "replace") await client.setVerifiedButtonsMapping(draft.mapping);
      else await client.updateVerifiedButtonsMapping(current => mergeRival650ButtonEdits(
        current, draft.edits, st("map.rival650KeepLeftClick"),
      ));
    },
  };
  // Loading factory defaults explicitly requests a full replacement, even
  // when the settings currently displayed already match.
  stageChange(change, { force: draft.kind === "replace" });
}

/**
 * Reassign a physical button on any driver that exposes `setButtonMapping`.
 * Named for the device-level map to keep it distinct from `applyButtonMapping`
 * above, which reassigns a Logitech control by id.
 */
export function applyDeviceButtonMapping(button: string, action: string, onApplied?: () => void): void {
  // A staged Incott macro upload ends by binding the button to Macro. A later
  // remap to anything else supersedes it, and must do so even when stageChange
  // drops the remap as "already matches", or Apply would still bind Macro.
  if (action !== "Macro") dropPendingChange(`incott-macro-${button}`);
  if (action !== "Macro") dropPendingChange(`redragon-macro-${button}`);
  // A staged Xiaomi combo/macro write is superseded by any preset remap. The
  // combo/macro keys use the wire button index, not the display name.
  const xiaomiButtonIndex = XIAOMI_BUTTON_NAMES.indexOf(button as (typeof XIAOMI_BUTTON_NAMES)[number]);
  if (xiaomiButtonIndex !== -1) {
    dropPendingChange(`xiaomi-combo-${xiaomiButtonIndex}`);
    dropPendingChange(`xiaomi-macro-${xiaomiButtonIndex}`);
  }
  stageChange({
    key: `button-${button}`,
    label: `${button}: ${action}`,
    command: st("ctl.cmdRemap", { button }),
    progress: st("ctl.progRemap"),
    preview: (status) => {
      if (status.buttonMappings) {
        status.buttonMappings = { ...status.buttonMappings, [button]: action };
      }
    },
    apply: async () => {
      // Endgame's client also has a setButtonMapping, with its own parameter
      // types, so the extracted union narrows the arguments to `never`. The
      // cast keeps this path device-agnostic; requireClientMethod has already
      // established the method exists.
      const client = requireClientMethod("setButtonMapping", "button assignments") as unknown as {
        setButtonMapping(button: string, action: string): Promise<unknown>;
      };
      await client.setButtonMapping(button, action);
      // The Xiaomi macro card caches every button's binding; a preset remap
      // rewrites one behind its back, so drop the cache and let it reload.
      if (xiaomiButtonIndex !== -1 && xiaomiMacroClient()) {
        invalidateXiaomiCache();
        emit();
      }
      if (latestDeviceStatus?.ui?.aresonMacros === true) {
        if (latestDeviceStatus.buttonMappings) {
          latestDeviceStatus = {
            ...latestDeviceStatus,
            buttonMappings: { ...latestDeviceStatus.buttonMappings, [button]: action },
          };
        }
        if (action !== "Macro" && redragonMacros) {
          const index = redragonMacroIndex(button);
          if (index >= 0) {
            redragonMacros = redragonMacros.map((entry, at) => (at === index ? null : entry));
            emit();
          }
        }
      }
      // S1's firmware acknowledges SET_KEYS but returns an all-0xff map on
      // the next GET_KEYS. Keep the selected local profile in sync with the
      // confirmed write so the profile overlay does not put the old value
      // back into the editor after the status refresh.
      syncActiveM2NexProfileButton(button, action);
      onApplied?.();
    },
  });
}

/** Restore the verified K-snake/Noir button table. This is intentionally
 * separate from the unverified full factory-reset command in the vendor UI. */
export function resetKsnakeButtonMappings(): void {
  if (!isNoirProfileDevice()) return;
  const client = active as unknown as Partial<{
    resetButtonMappings(): Promise<unknown>;
  }> | null;
  if (typeof client?.resetButtonMappings !== "function") {
    setReadStatus("Button defaults are not available on this firmware.");
    emit();
    return;
  }
  stageChange({
    key: "ksnake-button-reset",
    label: "Default button map",
    command: "Restore default button mapping",
    progress: "Restoring default button mapping…",
    preview: (status) => {
      if (!status.buttonMappings) return;
      status.buttonMappings = Object.fromEntries(
        Object.keys(status.buttonMappings).map((button) => [
          button,
          KSNAKE_DEFAULT_BUTTON_MAPPINGS[button] ?? status.buttonMappings?.[button] ?? "Unknown",
        ]),
      );
    },
    apply: async () => {
      await client.resetButtonMappings!();
      // Firmware write acknowledgement is usable, but its map read-back is
      // not trustworthy; keep the selected local profile aligned with reset.
      syncActiveM2NexProfileButtonDefaults();
    },
  });
}

/**
 * Restore the factory button assignments on any driver that publishes them
 * (`status.defaultButtonMappings`) and implements `resetButtonMappings()`.
 * Distinct from the K-snake reset above, which also repairs the local profile
 * cache; a device with no readable table has nothing to cache.
 */
export function restoreDefaultButtonMappings(): void {
  const defaults = latestDeviceStatus?.defaultButtonMappings;
  if (!defaults) {
    setReadStatus("Button defaults are not available on this firmware.");
    emit();
    return;
  }
  const client = active as unknown as Partial<{
    resetButtonMappings(): Promise<unknown>;
  }> | null;
  if (typeof client?.resetButtonMappings !== "function") {
    setReadStatus("Button defaults are not available on this firmware.");
    emit();
    return;
  }
  stageChange({
    key: "button-defaults",
    label: "Default button map",
    command: "Restore default button mapping",
    progress: "Restoring default button mapping…",
    preview: (status) => {
      if (!status.buttonMappings) return;
      status.buttonMappings = { ...status.buttonMappings, ...defaults };
    },
    apply: async () => {
      await client.resetButtonMappings!();
    },
  });
}

/** Wires the ASUS actions to this module's state; rebuilt per call so it cannot hold a stale client. */
function asusDeps(): AsusDeps {
  return {
    active,
    settingInProgress,
    setSettingInProgress: (value) => { settingInProgress = value; },
    setLastRenderedStatusKey: (value) => { lastRenderedStatusKey = value; },
    writeReadStatus: (text) => { readStatus = text; },
    setReadStatus,
    emit,
    pushToast,
    st,
    hasPendingChanges,
    gameProfileDraft: gameProfileDraft !== null,
    refreshStatus,
    bumpDeviceRecordsRevision: () => { deviceRecordsRevision += 1; },
    activeDeviceKey,
    activeDeviceRecordKey,
    copyAsusProfile,
    resetActiveAsusProfile,
    factoryResetAsusProfiles: resetAllAsusProfiles,
  };
}

export function applyAsusButtonBinding(button: AsusButtonName, action: AsusButtonAction): Promise<boolean> {
  return runAsusCommand(asusDeps(), { kind: "asusButtonBind", button, action });
}

export function resetAsusButtonBindings(): Promise<boolean> {
  return runAsusCommand(asusDeps(), { kind: "asusButtonReset" });
}

export function copyAsusProfileTo(target: number): Promise<boolean> {
  return runAsusCommand(asusDeps(), { kind: "asusProfileCopy", target });
}

export function resetAsusProfileDefaults(): Promise<boolean> {
  return runAsusCommand(asusDeps(), { kind: "asusProfileResetDefaults" });
}

export function factoryResetAsusProfiles(): Promise<boolean> {
  return runAsusCommand(asusDeps(), { kind: "asusFactoryReset" });
}

/**
 * Switch a numbered onboard profile on any driver that exposes `setProfile`.
 * The device's DPI and polling belong to the profile, so the panel re-reads
 * rather than previewing a value that is about to be replaced wholesale.
 */
export function applyProfileSelection(profile: number): void {
  stageChange({
    key: "onboard-profile",
    label: st("adv.profileOpt", { n: profile }),
    command: st("ctl.cmdProfile"),
    progress: st("ctl.progProfile"),
    preview: (status) => { status.activeProfile = profile; },
    apply: async () => {
      const client = requireClientMethod("setProfile", "the active profile");
      const refreshProfile = latestDeviceStatus?.brand === "LunaFury";
      if (refreshProfile && latestDeviceStatus) {
        applyStatus({ ...latestDeviceStatus, ui: { ...latestDeviceStatus.ui, settingsReady: false } });
      }
      await client.setProfile(profile);
      // Keep the switch pending, and stale controls locked, until its bank is read back.
      if (refreshProfile) applyStatus(await statusAfterWrite(client));
    },
  });
}

export function applyProSetting(
  setting: "wheelAcceleration" | "angleTuning" | "profile",
  value: boolean | number,
): void {
  if (!isA(pulsarClient(), CM()?.PulsarProHidClient)) return;
  const what = setting === "wheelAcceleration"
    ? "wheel acceleration"
    : setting === "angleTuning" ? "angle tuning" : "onboard profile";
  stageChange({
    key: `pro-${setting}`,
    label: setting === "wheelAcceleration"
      ? `Wheel acceleration ${value ? "on" : "off"}`
      : setting === "angleTuning" ? `Angle tuning ${value}°` : `Profile ${value}`,
    command: `Change ${what}`,
    progress: `Changing ${what}…`,
    preview: (status) => {
      if (setting === "wheelAcceleration") status.wheelAcceleration = Boolean(value);
      if (setting === "angleTuning") status.angleTuning = Number(value);
      if (setting === "profile") status.activeProfile = Number(value);
    },
    apply: async () => {
      const client = pulsarClient();
      if (!isA(client, CM()?.PulsarProHidClient)) throw new Error(st("ctl.gone"));
      if (setting === "wheelAcceleration") await client.setWheelAcceleration(Boolean(value));
      if (setting === "angleTuning") await client.setAngleTuning(Number(value));
      if (setting === "profile") await client.setProfile(Number(value));
    },
  });
}

const FINALMOUSE_SETTINGS = {
  dongleLed: ["finalmouse-dongle-led", "dongle LED mode", "finalmouseDongleLedMode", "setDongleLedMode"],
  tournamentScroll: ["finalmouse-tournament-scroll", "tournament scroll mode", "finalmouseTournamentScrollMode", "setTournamentScrollMode"],
  tournamentTimeout: ["finalmouse-tournament-timeout", "tournament scroll timeout", "finalmouseTournamentScrollTimeoutMs", "setTournamentScrollTimeout"],
} as const;

export function applyFinalmouseSetting(
  setting: keyof typeof FINALMOUSE_SETTINGS,
  value: number,
): void {
  if (!finalmouseClient()) return;
  const [key, label, field, method] = FINALMOUSE_SETTINGS[setting];
  stageChange({
    key,
    label: `Finalmouse ${label}`,
    command: `Change Finalmouse ${label}`,
    progress: `Changing Finalmouse ${label}…`,
    preview: (status) => { (status as unknown as Record<string, unknown>)[field] = value; },
    apply: () => callClientMethod(method, label, value),
  });
}

type SlxWriteClient = {
  setClickMode(modeL: number, modeR: number, relL?: number, relR?: number, intL?: number, intR?: number): Promise<unknown>;
  getClickReadback?(): SlxClickReport | null;
  setTmrActuation(actuationMmL: number, actuationMmR: number, rtUmL?: number, rtUmR?: number): Promise<unknown>;
  setActiveProfile(index: number): Promise<unknown>;
  setProfileName(index: number, name: string): Promise<unknown>;
  setProfileEnabled(index: number, enabled: boolean): Promise<unknown>;
  setIndicatorColor(r: number, g: number, b: number): Promise<unknown>;
};

function slxStatus(): SlxStatus | null {
  if (!finalmouseClient() || !latestDeviceStatus?.finalmouseIsSlx || settingInProgress
    || slxButtonWritesBlocked(latestDeviceStatus)) return null;
  const status = withPendingChanges(latestDeviceStatus) as SlxStatus;
  if (status.finalmouseProfileActive !== latestDeviceStatus.finalmouseProfileActive
    || slxButtonBaseline()?.finalmouseProfileActive !== latestDeviceStatus.finalmouseProfileActive) {
    pushToast("warning", st("tmr.profileFirst"));
    return null;
  }
  return status;
}

function requireSlxWrite(
  method: "setClickMode" | "setTmrActuation" | "setActiveProfile" | "setProfileName" | "setProfileEnabled" | "setIndicatorColor",
  label: string,
): SlxWriteClient {
  return requireClientMethod(method, label) as unknown as SlxWriteClient;
}

type SlxClickState = {
  modeL: number;
  modeR: number;
  relL: number | null | undefined;
  relR: number | null | undefined;
  intL: number | null | undefined;
  intR: number | null | undefined;
};

const slxClickFields = ["finalmouseClickModeL", "finalmouseClickModeR", "finalmouseClickReleaseL",
  "finalmouseClickReleaseR", "finalmouseClickIntentL", "finalmouseClickIntentR"] as const;
type SlxClickReport = Pick<SlxStatus, typeof slxClickFields[number]>;
type SlxButtonChange = PendingChange & { initial: SlxStatus };

type SlxClickChange = SlxButtonChange & {
  // Manual edits live only in this draft while the preset owns a button.
  manual: Partial<Record<"left" | "right", { threshold: number; intent: number }>>;
  verify: boolean;
  target: SlxClickReport;
  sent?: SlxClickReport;
  readback?: SlxClickReport | null;
};

function slxClickDraft(): SlxClickChange | undefined {
  return pendingChanges().find(change => change.key === "finalmouse-click-mode") as SlxClickChange | undefined;
}

/** A staged pair is based on the first device report, even after a background refresh. */
function slxButtonBaseline(): SlxStatus | null {
  const first = pendingChanges().find(change => change.key === "finalmouse-click-mode" || change.key === "finalmouse-tmr");
  return (first as SlxButtonChange | undefined)?.initial ?? latestDeviceStatus;
}

function sameSlxClick(a: SlxClickReport, b: SlxClickReport): boolean {
  return slxClickFields.every(key => a[key] === b[key]);
}

/** Carry only the six click fields into a dependent travel edit. Other
 * settings and the original profile must still match if the user retries. */
function updateSlxTravelBaseline(report: SlxClickReport): void {
  const travel = pendingChanges().find(change => change.key === "finalmouse-tmr") as SlxButtonChange | undefined;
  if (!travel) return;
  travel.initial = { ...travel.initial };
  for (const key of slxClickFields) travel.initial[key] = report[key];
}

function acceptSlxClick(report: SlxClickReport): void {
  if (!latestDeviceStatus) return;
  const click: SlxClickReport = {};
  for (const key of slxClickFields) click[key] = report[key];
  latestDeviceStatus = { ...latestDeviceStatus, ...click };
  latestDiagnosticStatus = latestDeviceStatus;
  lastRenderedStatusKey = null;
  updateSlxTravelBaseline(click);
}

function slxClickState(status: SlxStatus): SlxClickState {
  return {
    modeL: status.finalmouseClickModeL ?? 0,
    modeR: status.finalmouseClickModeR ?? 0,
    relL: status.finalmouseClickReleaseL,
    relR: status.finalmouseClickReleaseR,
    intL: status.finalmouseClickIntentL,
    intR: status.finalmouseClickIntentR,
  };
}

function stageFinalmouseClick(
  state: SlxClickState,
  text: { label: string; command: string; progress: string; what: string },
  manual: SlxClickChange["manual"] = slxClickDraft()?.manual ?? {},
): void {
  const initial = slxButtonBaseline();
  if (!initial) return;
  const { modeL, modeR, relL, relR, intL, intR } = state;
  const sent = slxClickDraft()?.sent;
  const target: SlxClickReport = {
    finalmouseClickModeL: modeL, finalmouseClickModeR: modeR,
    finalmouseClickReleaseL: relL, finalmouseClickReleaseR: relR,
    finalmouseClickIntentL: intL, finalmouseClickIntentR: intR,
  };
  const relKnown = relL != null && relR != null;
  const intentKnown = relKnown && intL != null && intR != null;
  const preset = [intL, intR].some(raw => raw != null && (raw & SLX_ULTRACLICK_FLAG) !== 0)
    || slxHasUltraclick(latestDeviceStatus, "both");
  if (preset && (!intentKnown || slxUltraclickBlock(latestDeviceStatus))) return;
  const change: SlxClickChange = {
    key: "finalmouse-click-mode",
    initial, manual, target, sent, verify: preset,
    // Resolve the preset lock before changing actuation or reset distance.
    priority: -1,
    label: text.label,
    command: text.command,
    progress: text.progress,
    preview: (next) => {
      next.finalmouseClickModeL = modeL;
      next.finalmouseClickModeR = modeR;
      if (relL != null) next.finalmouseClickReleaseL = relL;
      if (relR != null) next.finalmouseClickReleaseR = relR;
      if (intL != null) next.finalmouseClickIntentL = intL;
      if (intR != null) next.finalmouseClickIntentR = intR;
    },
    apply: async () => {
      const live = latestDeviceStatus;
      if (!live || initial.finalmouseProfileActive !== live.finalmouseProfileActive) throw new Error(st("tmr.profileFirst"));
      // A previous Ultraclick write can take effect after a replacement was staged.
      change.verify = preset || slxHasUltraclick(live, "both");
      if (slxButtonWritesBlocked(live) || (change.verify && (!intentKnown || slxUltraclickBlock(live)))) throw new Error(st("tmr.missing"));
      const client = requireSlxWrite("setClickMode", text.what);
      if (change.verify) {
        // The mouse may have sent a newer paired report between status polls.
        const current = client.getClickReadback?.();
        if (!current || !sameSlxClick(current, live)) throw new Error(st("tmr.changed"));
      }
      // A late report may match the previous send while the user edits a new
      // pair. Advance just the click baseline, keeping the travel/profile guards.
      if (change.sent && sameSlxClick(change.sent, live)) {
        change.initial = { ...change.initial, ...change.sent };
        updateSlxTravelBaseline(change.sent);
        if (sameSlxClick(change.target, live)) {
          change.readback = live;
          return;
        }
      }
      if (!sameSlxClick(change.initial, live)) throw new Error(st("tmr.changed"));
      change.readback = null;
      await client.setClickMode(
        modeL, modeR,
        relKnown ? relL : undefined, relKnown ? relR : undefined,
        intentKnown ? intL : undefined, intentKnown ? intR : undefined,
      );
      if (change.verify) {
        const report = client.getClickReadback?.();
        if (!report || slxClickFields.some(key => report[key] == null)) {
          throw Object.assign(new Error(st("tmr.unconfirmed")), { name: "FinalmouseClickUnconfirmed" });
        }
        const expected = { ...live };
        change.preview!(expected);
        if (!sameSlxClick(report, expected)) throw new Error(st("tmr.mismatch"));
        change.readback = report;
      }
    },
  };
  stageChange(change);
}

function slxSideLabel(scope: SlxClickScope): string {
  return st(scope === "both" ? "super.both" : scope === "left" ? "tmr.leftClick" : "tmr.rightClick");
}

function stageFinalmouseMode(scope: SlxClickScope, choice: SlxClickChoice): void {
  const status = slxStatus();
  if (!status || status.finalmouseClickModeL == null || status.finalmouseClickModeR == null) return;
  if (choice === "ultraclick" && slxUltraclickBlock(latestDeviceStatus)) return;
  if (choice === SLX_CLICK_ANALOG && ((scope !== "right" && status.finalmouseTmrThrL === 0)
    || (scope !== "left" && status.finalmouseTmrThrR === 0))) return;
  if (choice !== "ultraclick" && choice !== SLX_CLICK_ANALOG && choice !== SLX_CLICK_MECHANICAL) return;
  const state = slxClickState(status);
  const mode = choice === "ultraclick" ? SLX_CLICK_ANALOG : choice;
  const manual = { ...slxClickDraft()?.manual };
  const travel = { ...status };
  let restore = false;
  for (const hand of ["left", "right"] as const) {
    if (scope !== "both" && scope !== hand) continue;
    const intent = hand === "left" ? "intL" : "intR";
    const threshold = hand === "left" ? "finalmouseTmrThrL" : "finalmouseTmrThrR";
    const raw = state[intent];
    state[hand === "left" ? "modeL" : "modeR"] = mode;
    if (raw == null) continue;
    if (choice === "ultraclick") {
      const stored = hand === "left" ? latestDeviceStatus?.finalmouseClickIntentL : latestDeviceStatus?.finalmouseClickIntentR;
      if (stored == null || status[threshold] == null) return;
      manual[hand] ??= { threshold: status[threshold], intent: raw & ~SLX_ULTRACLICK_FLAG };
      state[intent] = stored | SLX_ULTRACLICK_FLAG;
    } else {
      state[intent] = manual[hand]?.intent ?? (raw & ~SLX_ULTRACLICK_FLAG);
      if (manual[hand]) {
        travel[threshold] = manual[hand].threshold;
        delete manual[hand];
        restore = true;
      }
    }
  }
  const name = st(choice === "ultraclick" ? "tmr.ultraclick" : mode === SLX_CLICK_ANALOG ? "tmr.analog" : "tmr.mechanical");
  batch(() => {
    stageFinalmouseClick(state, {
      label: `${slxSideLabel(scope)} · ${name}`,
      command: `Change Finalmouse ${scope} click mode`,
      progress: `${name} · ${st("pend.applying")}`,
      what: "click mode",
    }, manual);
    if (restore || (choice === "ultraclick" && isPendingChange("finalmouse-tmr"))) {
      // Exclude newly locked thresholds, retaining the other side and both reset distances.
      const next = slxStatus();
      if (next) stageFinalmouseTravel({
        ...next, finalmouseTmrThrL: travel.finalmouseTmrThrL, finalmouseTmrThrR: travel.finalmouseTmrThrR,
      });
    }
  });
}

export function applyFinalmouseClickMode(side: "left" | "right", mode: SlxClickChoice): void {
  stageFinalmouseMode(side, mode);
}

const SLX_RELEASE_NAMES = ["tmr.releaseNormal", "tmr.releaseEarly", "tmr.releaseLate"] as const;

function stageFinalmouseRelease(scope: SlxClickScope, rel: number): void {
  const status = slxStatus();
  const name = SLX_RELEASE_NAMES[rel];
  if (!status || !name || status.finalmouseClickReleaseL == null || status.finalmouseClickReleaseR == null) return;
  const state = slxClickState(status);
  stageFinalmouseClick({
    ...state,
    relL: scope === "right" ? state.relL : rel,
    relR: scope === "left" ? state.relR : rel,
  }, {
    label: `${slxSideLabel(scope)} · ${st("tmr.release")} · ${st(name)}`,
    command: `Change Finalmouse ${scope} release point`,
    progress: `${st("tmr.release")} · ${st("pend.applying")}`,
    what: "release point",
  });
}

export function applyFinalmouseRelease(side: "left" | "right", rel: number): void {
  stageFinalmouseRelease(side, rel);
}

function stageFinalmouseIntent(scope: "left" | "right" | "both", enabled: boolean): void {
  const status = slxStatus();
  if (!status || slxHasUltraclick(status, scope)) return;
  const state = slxClickState(status);
  const next = enabled ? SLX_CLICK_INTENT_ON : SLX_CLICK_INTENT_OFF;
  const intL = scope === "right" ? state.intL : next;
  const intR = scope === "left" ? state.intR : next;
  if (intL == null || intR == null || state.relL == null || state.relR == null) return;
  const name = st("tmr.intentTrigger");
  stageFinalmouseClick({ ...state, intL, intR }, {
    label: `${slxSideLabel(scope)} · ${name} · ${st(enabled ? "common.on" : "common.off")}`,
    command: `Change Finalmouse ${scope} Intent Trigger`,
    progress: `${name} · ${st("pend.applying")}`,
    what: "Intent Trigger",
  });
}

export function applyFinalmouseIntent(side: "left" | "right", enabled: boolean): void {
  stageFinalmouseIntent(side, enabled);
}

export function applyFinalmouseIntentBoth(enabled: boolean): void {
  stageFinalmouseIntent("both", enabled);
}

export function applyFinalmouseIndicatorColor(r: number, g: number, b: number): void {
  if (!finalmouseClient()) return;
  stageChange({
    key: "finalmouse-indicator-color",
    label: `Finalmouse indicator colour rgb(${r}, ${g}, ${b})`,
    command: "Change Finalmouse indicator colour",
    progress: "Changing Finalmouse indicator colour…",
    preview: (next) => {
      (next as unknown as Record<string, unknown>).finalmouseIndicatorColor = { r, g, b };
    },
    apply: async () => {
      await requireSlxWrite("setIndicatorColor", "indicator colour").setIndicatorColor(r, g, b);
    },
  });
}

/** Command 53 combines both thresholds and both reset distances. Always stage
 * the full proposal so editing reset cannot erase a pending threshold and vice versa. */
function stageFinalmouseTravel(status: SlxStatus): void {
  const base = slxButtonBaseline();
  if (!base || !slxTravelKnown(base) || !slxTravelKnown(status)) return;
  const profile = base.finalmouseProfileActive;
  const left = slxHasUltraclick(status, "left") ? base.finalmouseTmrThrL : status.finalmouseTmrThrL;
  const right = slxHasUltraclick(status, "right") ? base.finalmouseTmrThrR : status.finalmouseTmrThrR;
  const rtL = status.finalmouseTmrHystL;
  const rtR = status.finalmouseTmrHystR;
  if (left == null || right == null || left <= 0 || right <= 0) return;
  const reset = rtL != null && rtR != null && slxResetKnown(status) && slxResetKnown(base);
  const label = st("tmr.title");
  const change: SlxButtonChange = {
    key: "finalmouse-tmr",
    initial: base,
    label,
    command: "Change Finalmouse button travel",
    progress: `${label} · ${st("pend.applying")}`,
    preview: (next) => {
      next.finalmouseTmrThrL = left;
      next.finalmouseTmrThrR = right;
      if (reset) {
        next.finalmouseTmrHystL = rtL;
        next.finalmouseTmrHystR = rtR;
      }
    },
    apply: async () => {
      const live = latestDeviceStatus;
      if (!live || profile !== live.finalmouseProfileActive) throw new Error(st("tmr.profileFirst"));
      if (slxButtonWritesBlocked(live) || !slxTravelKnown(live)) throw new Error(st("tmr.missing"));
      if (!sameSlxClick(change.initial, live)
        || base.finalmouseTmrThrL !== live.finalmouseTmrThrL || base.finalmouseTmrThrR !== live.finalmouseTmrThrR
        || base.finalmouseTmrHystL !== live.finalmouseTmrHystL || base.finalmouseTmrHystR !== live.finalmouseTmrHystR) {
        throw new Error(st("tmr.changed"));
      }
      await requireSlxWrite("setTmrActuation", "button travel").setTmrActuation(
        left / 100, right / 100, reset ? rtL : undefined, reset ? rtR : undefined,
      );
    },
  };
  stageChange(change);
}

function editFinalmouseTravel(scope: SlxClickScope, kind: "actuation" | "reset", value: number): void {
  const status = slxStatus();
  if (!status || !slxTravelKnown(status) || !Number.isFinite(value)) return;
  const { finalmouseTmrThrL: left, finalmouseTmrThrR: right, finalmouseTmrHystL: rtL, finalmouseTmrHystR: rtR } = status;
  if (left == null || right == null || left <= 0 || right <= 0) return;
  if (kind === "actuation") {
    const steps = Math.round(value * 100);
    if (steps < SLX_TMR.actuationMinSteps || steps > SLX_TMR.actuationMaxSteps || slxHasUltraclick(status, scope)) return;
    stageFinalmouseTravel({
      ...status,
      finalmouseTmrThrL: scope === "right" ? left : steps,
      finalmouseTmrThrR: scope === "left" ? right : steps,
    });
  } else {
    if (rtL == null || rtR == null || !slxResetKnown(status)
      || value < SLX_TMR.rtMinUm || value > SLX_TMR.rtMaxUm || value % SLX_TMR.rtStepUm) return;
    stageFinalmouseTravel({
      ...status,
      finalmouseTmrHystL: scope === "right" ? rtL : value,
      finalmouseTmrHystR: scope === "left" ? rtR : value,
    });
  }
}

export function applyFinalmouseTmrActuation(side: "left" | "right", mm: number): void {
  editFinalmouseTravel(side, "actuation", mm);
}

export function applyFinalmouseRtSensitivity(side: "left" | "right", um: number): void {
  editFinalmouseTravel(side, "reset", um);
}

export function applyFinalmouseClickModeBoth(mode: SlxClickChoice): void {
  stageFinalmouseMode("both", mode);
}

/** Starlight X release point for both switches together. */
export function applyFinalmouseReleaseBoth(rel: number): void {
  stageFinalmouseRelease("both", rel);
}

export function applyFinalmouseTmrActuationBoth(mm: number): void {
  editFinalmouseTravel("both", "actuation", mm);
}

export function applyFinalmouseRtSensitivityBoth(um: number): void {
  editFinalmouseTravel("both", "reset", um);
}

/** Starlight X active profile by 0-based index. */
export function applyFinalmouseProfileActive(index: number): void {
  if (!finalmouseClient()) return;
  if (isPendingChange("finalmouse-click-mode") || isPendingChange("finalmouse-tmr")) {
    pushToast("warning", st("tmr.profileFirst"));
    return;
  }
  stageChange({
    key: "finalmouse-profile",
    label: `Finalmouse profile ${index + 1}`,
    command: "Change Finalmouse active profile",
    progress: "Changing Finalmouse active profile…",
    preview: (next) => {
      (next as unknown as Record<string, unknown>).finalmouseProfileActive = index;
    },
    apply: async () => {
      await requireSlxWrite("setActiveProfile", "active profile").setActiveProfile(index);
    },
  });
}

/** Starlight X profile enable flag. */
export function applyFinalmouseProfileEnabled(index: number, enabled: boolean): void {
  const live = latestDeviceStatus;
  if (!finalmouseClient() || !live?.finalmouseIsSlx || live.finalmouseProfileEnabledMask == null
    || !Number.isInteger(index) || index < 0 || index >= (live.finalmouseProfileCount ?? 0)
    || (!enabled && index === live.finalmouseProfileActive)) return;
  stageChange({
    key: `finalmouse-enabled-${index}`,
    label: `Finalmouse profile ${index + 1} ${enabled ? "enabled" : "disabled"}`,
    command: `Change Finalmouse profile ${index + 1} state`,
    progress: `Changing Finalmouse profile ${index + 1}…`,
    preview: (next) => {
      const slx = next as unknown as SlxStatus;
      const base = slx.finalmouseProfileEnabledMask;
      if (base == null) return;
      const mask = enabled ? base | (1 << index) : base & ~(1 << index);
      (next as unknown as Record<string, unknown>).finalmouseProfileEnabledMask = mask;
    },
    apply: async () => {
      if (latestDeviceStatus?.finalmouseProfileEnabledMask == null
        || (!enabled && index === latestDeviceStatus.finalmouseProfileActive)) throw new Error(st("tmr.changed"));
      await requireSlxWrite("setProfileEnabled", "profile state").setProfileEnabled(index, enabled);
    },
  });
}

/** Starlight X reserves one of 31 bytes for the terminating zero. */
export function applyFinalmouseProfileName(index: number, name: string): void {
  if (!finalmouseClient() || !latestDeviceStatus?.finalmouseIsSlx) return;
  const trimmed = name.trim();
  if (!trimmed || trimmed.includes("\0") || new TextEncoder().encode(trimmed).length > 30
    || !Number.isInteger(index) || index < 0 || index >= (latestDeviceStatus.finalmouseProfileCount ?? 0)) return;
  stageChange({
    key: `finalmouse-name-${index}`,
    label: `Finalmouse profile ${index + 1} renamed`,
    command: `Rename Finalmouse profile ${index + 1}`,
    progress: `Renaming Finalmouse profile ${index + 1}…`,
    preview: (next) => {
      const names = { ...((next as unknown as SlxStatus).finalmouseProfileNames ?? {}) };
      names[index] = trimmed;
      (next as unknown as Record<string, unknown>).finalmouseProfileNames = names;
    },
    apply: async () => {
      await requireSlxWrite("setProfileName", "profile name").setProfileName(index, trimmed);
    },
  });
}

/**
 * Uploads one Incott macro into the buffer belonging to its button.
 *
 * The buffer is not a free choice: a button runs the buffer carrying its own
 * index and no other, so the caller passes the button and `uploadMacro` is
 * given the matching `bufferId` (see `incottMacroSlotForButton`).
 *
 * The device accepts a macro buffer and offers no command to return one, so
 * this stages and applies like the rest but carries no preview. A macro is not
 * part of MouseStatus, and matchesDeviceStatus treats a preview that changes
 * nothing as "already matches" and drops the change, which silently discarded
 * every upload before it reached the mouse. Without a preview it also cannot
 * join a game profile draft, which is right: a profile cannot restore a macro.
 *
 * The button is re-bound after every upload, even when it already runs its
 * macro. HARDWARE-CONFIRMED 2026-11-06: the loop mode takes effect when the
 * binding is written, and the separate binding change is dropped as "already
 * matches" once a button is on Macro, so without this new steps played under
 * the OLD loop mode. The vendor writes the binding after every upload too
 * (`captures/incott-8k-wireless/macro-loop-modes-2026-09-14.hex`).
 */
export function applyIncottMacro(button: string, macro: IncottMacro, onApplied?: () => void): void {
  stageChange({
    key: `incott-macro-${button}`,
    label: `${button} macro: ${macro.steps.length} steps`,
    command: `Save the ${button} button's macro to the mouse`,
    progress: `Saving the ${button} macro…`,
    apply: async () => {
      const client = incottClient();
      if (!client) throw new Error(st("ctl.gone"));
      await client.uploadMacro(macro);
      await client.setButtonMapping(button, "Macro");
      // The caller records "this button runs this macro" only once the mouse
      // has it, so a discarded or failed change leaves nothing stale behind.
      onApplied?.();
    },
  });
}

/**
 * The key a saved macro assignment is filed under: the connected mouse, so one
 * Incott mouse's assignments are never read as another's. Null with no device.
 */
export function incottMacroDeviceKey(): string | null {
  return activeDevice ? receiverKey(activeDevice) : null;
}

/** Redragon M913 macro-assignment scoping key (one M913 per receiver/cable). */
export function redragonMacroDeviceKey(): string | null {
  return activeDevice ? receiverKey(activeDevice) : null;
}

export function applyX11Macro(
  button: string,
  name: string,
  events: readonly { usage: number; down: boolean; delayMs: number }[],
  playback: number,
  repeats: number,
): void {
  if (!latestDeviceStatus?.ui?.x11MacroBindings || (!activeDevice && !isAnyPreview) || gameProfileDraft
    || latestDeviceStatus.fixedButtons?.includes(button)) return;
  const device = activeDevice;
  const steps = events.map((event) => ({ ...event }));
  const label = `${displayText(interfacePreferences.locale, button)} → ${name}`;
  stageChange({
    key: `button-${button}`,
    label,
    command: label,
    progress: label,
    preview: (status) => { if (status.buttonMappings) status.buttonMappings[button] = "Macro"; },
    apply: async () => {
      if (activeDevice !== device) throw new Error(st("ctl.gone"));
      await requireClientMethod("assignX11Macro", "the X11 macro").assignX11Macro(button, steps, playback, repeats, name);
    },
  }, { force: true });
}

export function applyX11Shortcut(button: string, modifiers: number, usage: number, shortcut: string): void {
  if (!latestDeviceStatus?.ui?.x11MacroBindings || (!activeDevice && !isAnyPreview) || gameProfileDraft
    || latestDeviceStatus.fixedButtons?.includes(button)) return;
  const device = activeDevice;
  const label = `${button}: ${shortcut}`;
  stageChange({
    key: `button-${button}`,
    label,
    command: label,
    progress: label,
    preview: (status) => { if (status.buttonMappings) status.buttonMappings[button] = shortcut; },
    apply: async () => {
      if (activeDevice !== device) throw new Error(st("ctl.gone"));
      await requireClientMethod("setX11KeyboardShortcut", "the X11 keyboard shortcut").setX11KeyboardShortcut(button, modifiers, usage);
    },
  });
}

/**
 * Incott's 2.4 GHz receiver LED (0 connect & polling rate, 1 battery status,
 * 2 battery warning). Wireless only — the driver omits the field entirely
 * over the cable, so the card that calls this is not rendered there.
 */
export function applyIncottReceiverLed(mode: number): void {
  stageChange({
    key: "incott-receiver-led",
    label: `Receiver LED ${mode}`,
    command: "Change receiver LED mode",
    progress: "Changing receiver LED mode…",
    preview: (status) => { status.incottReceiverLedMode = mode; },
    apply: () => callClientMethod("setReceiverLed", "receiver LED mode", mode),
  });
}

/**
 * Attack Shark 3-LED wireless receiver status indication modes (LED1 / LED2 /
 * LED3, each 0..3). Absent over USB, so the card is hidden when wired.
 */
export function applyReceiverLedModes(modes: readonly [number, number, number]): void {
  const next: [number, number, number] = [modes[0], modes[1], modes[2]];
  stageChange({
    key: "dongle-led",
    label: `${st("adv.dongleLed")} ${[next[2], next[1], next[0]].join("/")}`,
    command: st("adv.dongleLed"),
    progress: `${st("adv.dongleLed")}…`,
    preview: (status) => { status.receiverLedModes = next; },
    apply: () => callClientMethod("setReceiverLedModes", "receiver LED modes", next),
  });
}

/**
 * Incott's "Fire Key" rapid-fire settings. Both values ride in one command,
 * so a change to either sends both — the caller passes the pair it wants,
 * and the card fills the unchanged half from the current status.
 */
export function applyIncottFireKey(times: number, intervalMs: number): void {
  stageChange({
    key: "incott-fire-key",
    label: `Rapid fire ${times}x @ ${intervalMs} ms`,
    command: "Change rapid fire",
    progress: "Changing rapid fire…",
    preview: (status) => {
      status.incottFireKeyTimes = times;
      status.incottFireKeyIntervalMs = intervalMs;
    },
    apply: async () => {
      const client = requireClientMethod("setFireKey", "rapid fire") as unknown as {
        setFireKey(times: number, intervalMs: number): Promise<unknown>;
      };
      await client.setFireKey(times, intervalMs);
    },
  });
}

export function applyLunaFuryButtonPollingRate(hertz: 1000 | 2000 | 4000 | 8000): void {
  const settings = latestDeviceStatus?.lunafury;
  if (latestDeviceStatus?.brand !== "LunaFury" || settings?.buttonPollingRateHz == null
    || !settings.supportedButtonPollingRates?.includes(hertz)) return;
  stageChange({
    key: "lunafury-button-rate",
    label: `${st("luna.buttonPollingRate")} · ${hertz} Hz`,
    command: `Set button polling rate to ${hertz} Hz`,
    progress: `Setting button polling rate to ${hertz} Hz…`,
    preview: (status) => { if (status.lunafury) status.lunafury.buttonPollingRateHz = hertz; },
    apply: () => callClientMethod("setLunaFuryButtonPollingRate", "button polling rate", hertz),
  });
}

export function applyLunaFuryBottomButtonMode(mode: 1 | 2): void {
  if (gameProfileDraft || latestDeviceStatus?.brand !== "LunaFury"
    || latestDeviceStatus.lunafury?.bottomButtonMode == null || (mode !== 1 && mode !== 2)) return;
  const label = st(mode === 1 ? "luna.bottomPower" : "luna.bottomPowerDpi");
  stageChange({
    key: "lunafury-bottom-button",
    label: `${st("luna.bottomButton")} · ${label}`,
    command: `Set bottom-button mode to ${mode}`,
    progress: "Setting bottom-button mode…",
    preview: (status) => { if (status.lunafury) status.lunafury.bottomButtonMode = mode; },
    apply: () => callClientMethod("setLunaFuryBottomButtonMode", "bottom-button behavior", mode),
  });
}

export function applyLunaFuryReceiverLightMode(mode: 0 | 2 | 6 | 11): void {
  if (gameProfileDraft || latestDeviceStatus?.brand !== "LunaFury"
    || latestDeviceStatus.lunafury?.receiverLightMode == null || ![0, 2, 6, 11].includes(mode)) return;
  const label = st(mode === 2 ? "luna.lightMixed" : mode === 6 ? "luna.lightBattery" : mode === 11 ? "luna.lightDpi" : "common.off");
  stageChange({
    key: "lunafury-receiver-light",
    label: `${st("luna.receiverLight")} · ${label}`,
    command: `Set receiver light mode to ${mode}`,
    progress: "Setting receiver light mode…",
    preview: (status) => { if (status.lunafury) status.lunafury.receiverLightMode = mode; },
    apply: () => callClientMethod("setLunaFuryReceiverLightMode", "receiver lighting", mode),
  });
}

export function applyLunaFuryLightningMode(mode: 0 | 1 | 2): void {
  if (latestDeviceStatus?.lunafury?.lightningMode == null) return;
  stageChange({
    key: "lunafury-lightning",
    label: `Lightning Trigger ${mode === 0 ? "off" : mode === 1 ? "left priority" : "right priority"}`,
    command: "Change Lightning Trigger mode",
    progress: "Changing Lightning Trigger mode…",
    priority: lunaFuryLightningPriority(mode),
    preview: (status) => { if (status.lunafury) status.lunafury.lightningMode = mode; },
    apply: () => callClientMethod("setLunaFuryLightningMode", "Lightning Trigger", mode),
  });
}

export function applyLunaFuryButtonDebounce(button: "left" | "right" | "middle", milliseconds: number): void {
  const field = `${button}DebounceMs` as const;
  if (latestDeviceStatus?.lunafury?.[field] == null) return;
  stageChange({
    key: `lunafury-button-${button}`,
    label: `${button} button latency ${milliseconds} ms`,
    command: `Set ${button} button latency`,
    progress: `Setting ${button} button latency…`,
    preview: (status) => { if (status.lunafury) status.lunafury[field] = milliseconds; },
    apply: async () => {
      const client = requireClientMethod("setLunaFuryButtonDebounce", "button latency") as unknown as {
        setLunaFuryButtonDebounce(button: "left" | "right" | "middle", milliseconds: number): Promise<unknown>;
      };
      await client.setLunaFuryButtonDebounce(button, milliseconds);
    },
  });
}

export function applyLunaFuryWheelGuard(guard: { enabled: boolean; windowMs: number }): void {
  if (!latestDeviceStatus?.lunafury?.wheelGuard) return;
  stageChange({
    key: "lunafury-wheel-guard",
    label: `Wheel guard ${guard.enabled ? `${guard.windowMs} ms` : "off"}`,
    command: "Change wheel anti-mistouch settings",
    progress: "Changing wheel anti-mistouch settings…",
    preview: (status) => { if (status.lunafury) status.lunafury.wheelGuard = { ...guard }; },
    apply: () => callClientMethod("setLunaFuryWheelGuard", "wheel anti-mistouch", guard),
  });
}

export function applyWLMouseLodMode(mode: "standard" | "precise"): void {
  const wl = latestDeviceStatus?.wlmouse;
  if (!wl || wl.lodMm == null) return;
  const mm = wlmouseStandardLodMm(mode, wl.lodMm);
  stageChange({
    key: "wlmouse-lod-mode",
    label: `LOD ${mode} (${mm} mm)`,
    command: "Change lift-off precision mode",
    progress: "Changing lift-off precision mode…",
    preview: (status) => { if (status.wlmouse) { status.wlmouse.lodMode = mode; status.wlmouse.lodMm = mm; } },
    apply: async () => {
      const client = activeSettingsClient() as { setLiftOffHeight?: (mm: number, mode: "standard" | "precise") => Promise<unknown> } | null;
      if (typeof client?.setLiftOffHeight !== "function") throw new Error("This mouse does not support lift-off precision mode.");
      await client.setLiftOffHeight(mm, mode);
    },
  });
}

export function applyWLMouseBhopWheel(settings: { enabled: boolean; direction: "both" | "up" | "down"; windowMs: number }): void {
  if (!latestDeviceStatus?.wlmouse?.bhopWheel) return;
  stageChange({
    key: "wlmouse-bhop-wheel",
    label: `BHop wheel ${settings.enabled ? `${settings.direction} ${settings.windowMs} ms` : "off"}`,
    command: "Change BHop wheel settings",
    progress: "Changing BHop wheel settings…",
    preview: (status) => { if (status.wlmouse) status.wlmouse.bhopWheel = { ...settings }; },
    apply: () => callClientMethod("setBhopWheel", "BHop wheel", settings),
  });
}

export function applyWLMouseSensorPosition(position: { x: number; y: number }): void {
  if (!latestDeviceStatus?.wlmouse?.sensorPosition) return;
  stageChange({
    key: "wlmouse-sensor-position",
    label: `Sensor position (${position.x}, ${position.y})`,
    command: "Change sensor position",
    progress: "Changing sensor position…",
    preview: (status) => { if (status.wlmouse) status.wlmouse.sensorPosition = { ...position }; },
    apply: async () => {
      const client = activeSettingsClient() as { setSensorPosition?: (x: number, y: number) => Promise<unknown> } | null;
      if (typeof client?.setSensorPosition !== "function") throw new Error("This mouse does not support sensor position.");
      await client.setSensorPosition(position.x, position.y);
    },
  });
}

export function applyWLMouseDynamicDpi(settings: { enabled: boolean; points: Array<{ speed: number; ratio: number }> }): void {
  if (!latestDeviceStatus?.wlmouse?.dynamicDpi) return;
  const next = { enabled: settings.enabled, points: settings.points.map((point) => ({ ...point })) };
  stageChange({
    key: "wlmouse-dynamic-dpi",
    label: `Dynamic DPI ${next.enabled ? "on" : "off"}`,
    command: "Change Dynamic DPI curve",
    progress: "Changing Dynamic DPI curve…",
    preview: (status) => { if (status.wlmouse) status.wlmouse.dynamicDpi = structuredClone(next); },
    apply: () => callClientMethod("setDynamicDpi", "Dynamic DPI", next),
  });
}

export function applyWLMouseDongleScreenEnabled(enabled: boolean): void {
  if (!latestDeviceStatus?.wlmouse?.dongleScreen) return;
  stageChange({
    key: "wlmouse-dongle-screen-enabled",
    label: `Dongle screen ${enabled ? "on" : "off"}`,
    command: "Toggle dongle screen",
    progress: "Updating dongle screen…",
    preview: (status) => { if (status.wlmouse?.dongleScreen) status.wlmouse.dongleScreen.enabled = enabled; },
    apply: () => callClientMethod("setDongleScreenEnabled", "dongle screen", enabled),
  });
}

export function applyWLMouseDongleDefaultScreen(screen: "mouse-stats" | "usb-monitor" | "media"): void {
  if (!latestDeviceStatus?.wlmouse?.dongleScreen) return;
  stageChange({
    key: "wlmouse-dongle-default-screen",
    label: `Default screen ${screen}`,
    command: "Change dongle default screen",
    progress: "Updating dongle default screen…",
    preview: (status) => { if (status.wlmouse?.dongleScreen) status.wlmouse.dongleScreen.defaultScreen = screen; },
    apply: () => callClientMethod("setDongleDefaultScreen", "dongle default screen", screen),
  });
}

export function applyWLMouseDongleDoubleTap(enabled: boolean): void {
  if (!latestDeviceStatus?.wlmouse?.dongleScreen) return;
  stageChange({
    key: "wlmouse-dongle-double-tap",
    label: `Dongle double-tap ${enabled ? "on" : "off"}`,
    command: "Toggle dongle touchscreen double-tap",
    progress: "Updating dongle double-tap…",
    preview: (status) => { if (status.wlmouse?.dongleScreen) status.wlmouse.dongleScreen.doubleTapEnabled = enabled; },
    apply: () => callClientMethod("setDongleDoubleTap", "dongle double-tap", enabled),
  });
}

const wlmouseDirectLock = {
  busy: () => refreshInProgress || settingInProgress,
  hold: (label: string) => {
    settingInProgress = true;
    recordDiagnosticCommand(label);
    setReadStatus(`${label}…`);
    emit();
  },
  release: () => {
    settingInProgress = false;
    emit();
    flushPendingDeviceModel();
  },
};

function wlmouseDirect<T>(label: string, work: () => Promise<T>, refresh = true): Promise<T> {
  const client = activeSettingsClient();
  const device = activeDevice;
  return runWLMouseDirect(wlmouseDirectLock, st("ctl.waitFlash"), label, work, refresh && client ? async () => {
    if (active !== client || activeDevice !== device) return;
    try {
      const status = await statusAfterWrite(client);
      if (active === client && activeDevice === device) applyStatus(status);
      setReadStatus(`${label} done`);
    } catch (error) {
      recordDiagnosticError(error, `Unable to read the mouse after: ${label}`, false);
    }
  } : undefined);
}

export async function uploadWLMouseDongleImages(
  images: readonly WLMouseDongleImage[],
  onProgress?: (progress: number) => void,
): Promise<void> {
  const client = requireClientMethod("uploadDongleImages", "dongle screen images");
  await wlmouseDirect("Upload dongle screen images", () => client.uploadDongleImages(images, onProgress));
}

export async function deleteWLMouseDongleImages(): Promise<void> {
  const client = requireClientMethod("deleteDongleImages", "dongle screen images");
  await wlmouseDirect("Delete dongle screen images", () => client.deleteDongleImages());
}

export async function loadWLMouseMacros(): Promise<Array<WLMouseMacro | null>> {
  const client = requireClientMethod("readMacros", "onboard macros");
  return await wlmouseDirect("Read onboard macros", () => client.readMacros(), false);
}

export async function saveWLMouseMacro(slot: number, name: string, events: readonly WLMouseMacroEvent[]): Promise<void> {
  const client = requireClientMethod("saveMacro", "onboard macros");
  await wlmouseDirect(`Save onboard macro ${slot}`, () => client.saveMacro(slot, name, events));
}

export async function deleteWLMouseMacro(slot: number): Promise<void> {
  const client = requireClientMethod("deleteMacro", "onboard macros");
  await wlmouseDirect(`Delete onboard macro ${slot}`, () => client.deleteMacro(slot));
}

export function stageWLMouseResetProfile(): void {
  if (!latestDeviceStatus?.wlmouse) return;
  stageChange({
    key: "wlmouse-reset-profile",
    label: "Reset active profile",
    command: "Reset active profile",
    progress: "Resetting active profile…",
    apply: async () => {
      const client = activeSettingsClient() as { resetProfile?: () => Promise<void> } | null;
      if (typeof client?.resetProfile !== "function") throw new Error("This mouse does not support profile reset.");
      await client.resetProfile();
    },
  });
}

export function stageWLMouseFactoryReset(): void {
  if (!latestDeviceStatus?.wlmouse) return;
  if (!window.confirm(t(interfacePreferences.locale, "wl.factoryConfirm"))) return;
  stageChange({
    key: "wlmouse-factory-reset",
    label: "Factory reset",
    command: "Factory reset",
    progress: "Resetting device…",
    apply: async () => {
      const client = activeSettingsClient() as { factoryReset?: () => Promise<void> } | null;
      if (typeof client?.factoryReset !== "function") throw new Error("This mouse does not support factory reset.");
      await client.factoryReset();
    },
  });
}

export function stageAqirysFactoryReset(): void {
  if (latestDeviceStatus?.brand !== "AQIRYS") return;
  if (!window.confirm(t(interfacePreferences.locale, "magnetic.factoryHint"))) return;
  stageChange({
    key: "aqirys-factory-reset",
    label: "Factory reset",
    command: "Factory reset",
    progress: "Resetting device…",
    apply: async () => {
      const client = activeSettingsClient() as { factoryReset?: () => Promise<void> } | null;
      if (typeof client?.factoryReset !== "function") throw new Error("This mouse does not support factory reset.");
      await client.factoryReset();
    },
  });
}

function startAutomaticRefresh(): void {
  if (refreshTimer !== null) window.clearInterval(refreshTimer);
  const client = activeSettingsClient();
  const interval = client && "pollIntervalMs" in client
    ? Number((client as { pollIntervalMs: number }).pollIntervalMs)
    : 5000;
  if (!interval || interval <= 0) {
    refreshTimer = null;
    return;
  }
  refreshTimer = window.setInterval(() => {
    void refreshStatus();
  }, interval);
}

function hasX3Readback(client: SupportedClient): client is SupportedClient & { readX3Configuration(): Promise<MouseStatus> } {
  return "readX3Configuration" in client && typeof client.readX3Configuration === "function";
}

async function refreshStatus(manual = false): Promise<MouseStatus | null> {
  const client = activeSettingsClient();
  if (!client || refreshInProgress || settingInProgress || activationInProgress) return null;
  if ("pollIntervalMs" in client && Number((client as { pollIntervalMs: number }).pollIntervalMs) <= 0) return null;
  refreshInProgress = true;
  snapshot = null;
  markHidActivity(BACKGROUND, { transient: true });
  let result: MouseStatus | null = null;
  let publishError = false;
  try {
    const dm = dmClient();
    let status = manual && workspaceDevice(latestDeviceStatus) === "attack-shark-x3"
      && hasX3Readback(client) && latestDeviceStatus?.ui?.settingsReady !== false
      ? await client.readX3Configuration()
      : dm && client === dm ? await dm.readStatus(true) : await client.readStatus();
    const currentClient = activeSettingsClient();
    if (client !== currentClient || client.device !== activeDevice) return null;
    status = await reconcileSharedModelAfterRead(client, status);
    if (client !== activeSettingsClient() || client.device !== activeDevice) return null;
    const key = JSON.stringify(status);
    if (key !== lastRenderedStatusKey) {
      if ((isA(client, CM()?.MchoseHidClient)
          && (status.name !== latestDeviceStatus?.name
            || status.supportsSeparateDpiAxes !== latestDeviceStatus?.supportsSeparateDpiAxes))
        || (status.ui?.family === "attackshark" && status.name !== latestDeviceStatus?.name)
        || status.ui?.family !== latestDeviceStatus?.ui?.family
        || status.ui?.settingsReady !== latestDeviceStatus?.ui?.settingsReady) {
        const options = await client.getDpiOptions();
        if (client !== activeSettingsClient() || client.device !== activeDevice) return null;
        capabilities = readCapabilities(status);
        dpiOptions = options;
      }
      applyStatus(status, key);
    }
    result = status;
  } catch (error) {
    if (client !== activeSettingsClient()) return null;
    if (workspaceDevice(latestDeviceStatus)) workspaceFeedback = { results: [], ...workspaceFeedback, stale: true };
    lastRenderedStatusKey = null;
    deviceStatusText = st("ctl.waitingRefresh");
    readStatus = error instanceof Error ? error.message : st("ctl.unableRefresh");
    publishError = true;
  } finally {
    refreshInProgress = false;
    // Drop the cached busy flag without redrawing the page a second time.
    snapshot = null;
    if (publishError) emit();
    flushPendingDeviceModel();
  }
  maybeLoadX11ConnectionSettings();
  return result;
}

/** Re-reads the active device on demand, used by the firmware card's Check button. */
export async function refreshDeviceStatus(): Promise<MouseStatus | null> {
  return refreshStatus(true);
}

async function loadPreviewEntries(): Promise<void> {
  if (!previewModeEnabled || previewEntries.length > 0) return;
  const { PREVIEW_FIXTURES } = await import("./preview/preview-fixtures");
  previewEntries = [
    ["slots", "Logitech G502 X PLUS"],
    ["superstrike", "Logitech PRO X 2 Superstrike"],
    ["superstrike-x3", "Logitech PRO X 3 Superstrike"],
    ...Object.entries(PREVIEW_FIXTURES).map(([key, fixture]) => [key, fixture.label] as [string, string]),
  ];
  emit();
}

function magneticPreviewClient(initial: MouseStatus): SupportedClient {
  const status = structuredClone(initial);
  const buttons = (): MagneticButtonStatus[] => status.magneticButtons!.buttons;
  let depthListener: ((left: number, right: number) => void) | null = null;
  const client = {
    device: {} as HIDDevice,
    pollIntervalMs: 0,
    open: async () => undefined,
    close: async () => undefined,
    readStatus: async () => structuredClone(status),
    setScrollDirection: async (direction: "Forward" | "Reverse") => { status.scrollDirection = direction; },
    setKeychronReceiverButton: async ({ button, action }: { button: string; action: string }) => { if (status.keychronReceiver) status.keychronReceiver.buttonMappings[button] = action; },
    setKeychronReceiverLighting: async (value: MouseLighting) => { if (status.keychronReceiver) status.keychronReceiver.lighting = structuredClone(value); },
    setKeychronPairingShortcut: async (value: { mask: number; holdTime: number }) => { if (status.keychronMouse) status.keychronMouse.pairing = { ...value }; },
    setKeychronDynamicDpi: async (value: NonNullable<NonNullable<MouseStatus["keychronMouse"]>["dynamicDpi"]>) => { if (status.keychronMouse) status.keychronMouse.dynamicDpi = structuredClone(value); },
    resetKeychronMouse: async () => undefined,
    setButtonMapping: async (button: string, action: string) => { if (status.buttonMappings) status.buttonMappings[button] = action; },
    setMagneticTriggerPoint: async (button: 0 | 1, point: number) => { buttons()[button]!.triggerPoint = point; return point; },
    setMagneticReleasePoint: async (button: 0 | 1, point: number | null) => { buttons()[button]!.releasePoint = point; return point; },
    setMagneticRapidTrigger: async (button: 0 | 1, enabled: boolean, level: number) => {
      Object.assign(buttons()[button]!, { rapidTriggerEnabled: enabled, rapidTrigger: level });
      return { enabled, level };
    },
    setMagneticSwitchTypes: async (types: readonly ["magnetic" | "optical", "magnetic" | "optical"]) => {
      buttons().forEach((entry, index) => { entry.switchType = types[index]!; });
    },
    calibrateMagneticButtons: async (onProgress: (progress: { left: number; right: number; message: string; step: number; steps: number }) => void) => {
      const frames = [[0, 0, "Press and hold both buttons fully"], [60, 40, "Press and hold both buttons fully"], [100, 100, "Release both buttons"], [0, 0, "Calibration Successful"]] as const;
      for (const [index, [left, right, message]] of frames.entries()) {
        onProgress({ left, right, message, step: index + 1, steps: frames.length });
        await new Promise((resolve) => window.setTimeout(resolve, 700));
      }
      status.magneticButtons!.calibration = "calibrated";
    },
    onButtonDepth: (listener: (left: number, right: number) => void) => {
      depthListener = listener;
      let tick = 0;
      const timer = window.setInterval(() => {
        tick += 1;
        const wave = Math.abs(Math.sin(tick / 8)) * 100;
        depthListener?.(Math.round(wave), Math.round(Math.abs(Math.cos(tick / 11)) * 100));
      }, 120);
      return () => { window.clearInterval(timer); depthListener = null; };
    },
  };
  return client as unknown as SupportedClient;
}

/**
 * In-memory Finalmouse stand-in for driver previews. It speaks the same
 * method surface as FinalmouseHidClient (so `instanceof` gates and every
 * `applyFinalmouse*` staging path work) but keeps all state in a cloned
 * status — nothing reaches hardware, matching the preview banner.
 */
function finalmousePreviewClient(initial: MouseStatus): FinalmouseHidClient {
  const status = structuredClone(initial) as SlxStatus & MouseStatus;
  // The demo keeps each slot's settings independent just like its name.
  const banks = new Map<number, Partial<MouseStatus>>();
  const slx = (status as SlxStatus).finalmouseIsSlx === true;
  const count = (): number => (status as SlxStatus).finalmouseProfileCount ?? 5;
  const client = Object.assign(Object.create(C().FinalmouseHidClient.prototype) as FinalmouseHidClient, {
    device: {} as HIDDevice,
    open: async () => undefined,
    close: async () => undefined,
    displayName: () => status.name,
    readStatus: async () => structuredClone(status),
    setDpi: async (dpi: number) => { status.dpi = dpi; return dpi; },
    setPollingRate: async (rate: number) => { status.pollingRateHz = rate; return rate; },
    setMotionSync: async (enabled: boolean) => { status.motionSync = enabled; return enabled; },
    setLiftOffDistance: async (value: NonNullable<MouseStatus["liftOffDistance"]>) => {
      status.liftOffDistance = value;
      return value;
    },
    setLiftOffScale: async (code: number) => {
      const mm = code / 10;
      (status as SlxStatus).finalmousePawLodMm = mm;
      (status as SlxStatus).finalmousePawLodCustom = true;
      if (status.liftOffScale) status.liftOffScale = { ...status.liftOffScale, value: code, millimetres: mm };
      return code;
    },
    setIndicatorColor: async (r: number, g: number, b: number) => {
      status.finalmouseIndicatorColor = { r, g, b };
    },
    setDongleLedMode: async (mode: number) => {
      (status as unknown as Record<string, unknown>).finalmouseDongleLedMode = mode;
      return mode;
    },
    setTournamentScrollMode: async (mode: number) => {
      (status as unknown as Record<string, unknown>).finalmouseTournamentScrollMode = mode;
      return mode;
    },
    setTournamentScrollTimeout: async (milliseconds: number) => {
      (status as unknown as Record<string, unknown>).finalmouseTournamentScrollTimeoutMs = milliseconds;
      return milliseconds;
    },
    getClickReadback: () => structuredClone(status),
    setClickMode: async (modeL: number, modeR: number, relL?: number, relR?: number, intL?: number, intR?: number) => {
      const slxStatus = status as unknown as Record<string, unknown>;
      slxStatus.finalmouseClickModeL = modeL;
      slxStatus.finalmouseClickModeR = modeR;
      if (relL !== undefined && relR !== undefined) {
        slxStatus.finalmouseClickReleaseL = relL;
        slxStatus.finalmouseClickReleaseR = relR;
      }
      if (intL !== undefined && intR !== undefined) {
        slxStatus.finalmouseClickIntentL = intL;
        slxStatus.finalmouseClickIntentR = intR;
      }
    },
    setTmrActuation: async (mmL: number, mmR: number, umL?: number, umR?: number) => {
      const slxStatus = status as unknown as Record<string, unknown>;
      slxStatus.finalmouseTmrThrL = Math.round(mmL * 100);
      slxStatus.finalmouseTmrThrR = Math.round(mmR * 100);
      if (umL !== undefined && umR !== undefined) {
        slxStatus.finalmouseTmrHystL = umL;
        slxStatus.finalmouseTmrHystR = umR;
      }
    },
    setPawLodMm: async (mm: number) => {
      const slxStatus = status as unknown as Record<string, unknown>;
      slxStatus.finalmousePawLodMm = mm;
      slxStatus.finalmousePawLodCustom = mm !== 1 && mm !== 2;
      return mm;
    },
    setActiveProfile: async (index: number) => {
      const current = status.finalmouseProfileActive;
      if (current != null) {
        const { dpi, finalmouseClickModeL, finalmouseClickModeR, finalmouseClickReleaseL, finalmouseClickReleaseR,
          finalmouseClickIntentL, finalmouseClickIntentR, finalmouseTmrThrL, finalmouseTmrThrR,
          finalmouseTmrHystL, finalmouseTmrHystR, finalmouseTournamentScrollMode, finalmouseTournamentScrollTimeoutMs,
          finalmousePawLodCustom, finalmousePawLodMm, liftOffScale } = status;
        const values = { dpi, finalmouseClickModeL, finalmouseClickModeR, finalmouseClickReleaseL, finalmouseClickReleaseR,
          finalmouseClickIntentL, finalmouseClickIntentR, finalmouseTmrThrL, finalmouseTmrThrR,
          finalmouseTmrHystL, finalmouseTmrHystR, finalmouseTournamentScrollMode, finalmouseTournamentScrollTimeoutMs,
          finalmousePawLodCustom, finalmousePawLodMm, liftOffScale };
        banks.set(current, structuredClone(values));
        const defaults = Object.fromEntries(Object.keys(values).map(k => [k, initial[k as keyof MouseStatus]]));
        Object.assign(status, structuredClone(banks.get(index) ?? { ...defaults, dpi: (index + 1) * 400 }));
      }
      status.finalmouseProfileActive = index;
      return index;
    },
    setProfileName: async (index: number, name: string) => {
      const slxStatus = status as unknown as SlxStatus;
      slxStatus.finalmouseProfileNames = { ...slxStatus.finalmouseProfileNames, [index]: name };
      return name;
    },
    setProfileEnabled: async (index: number, enabled: boolean) => {
      const slxStatus = status as unknown as SlxStatus;
      const base = slxStatus.finalmouseProfileEnabledMask ?? (1 << count()) - 1;
      slxStatus.finalmouseProfileEnabledMask = enabled ? base | (1 << index) : base & ~(1 << index);
      return enabled;
    },
  });
  // pollIntervalMs/isSlx are getter-only on the driver prototype, so they
  // need own properties instead of assigned ones.
  Object.defineProperties(client, {
    pollIntervalMs: { value: 0 },
    isSlx: { value: slx },
  });
  return client;
}

function previewClient(): LogitechHidppClient {
  const refuse = async (): Promise<never> => {
    throw new Error(st("ctl.previewNoMouse"));
  };
  // Real prototype: the driver accessors test with instanceof.
  return Object.assign(Object.create(C().LogitechHidppClient.prototype) as LogitechHidppClient, {
    writeActiveProfile: async () => undefined,
    setBunnyHoppingMs: refuse,
    setProfileDpiStages: refuse,
    setModeStatus: refuse,
    readOnboardProfiles: async () => onboardProfiles ?? [],
  });
}

function steelseriesStagePreviewClient(initial: MouseStatus): SupportedClient {
  const status = structuredClone(initial);
  const stages = (): number[] => status.dpiStages ?? [];
  const stagesY = (): number[] => status.dpiStagesY ?? [];
  const write = (stage: number, x: number | null, y: number | null): void => {
    if (x !== null) stages()[stage] = x;
    if (y !== null) stagesY()[stage] = y;
    if ((status.activeDpiStage ?? 0) === stage) {
      status.dpi = stages()[stage] ?? status.dpi;
      status.dpiY = stagesY()[stage] ?? status.dpiY;
    }
  };
  const client = {
    device: {} as HIDDevice,
    pollIntervalMs: 0,
    open: async () => undefined,
    close: async () => undefined,
    readStatus: async () => structuredClone(status),
    setDpi: async (dpi: number) => {
      write(status.activeDpiStage ?? 0, dpi, dpi);
      return dpi;
    },
    setDpiStageValue: async (stage: number, dpi: number) => {
      write(stage, dpi, dpi);
      return dpi;
    },
    setDpiStageAxes: async (stage: number, x: number, y: number) => {
      write(stage, x, y);
      return { x, y };
    },
    setActiveDpiStage: async (stage: number) => {
      status.activeDpiStage = stage;
      status.dpi = stages()[stage] ?? status.dpi;
      status.dpiY = stagesY()[stage] ?? status.dpiY;
      return stage;
    },
    setPollingRate: async (hz: number) => {
      status.pollingRateHz = hz;
      return hz;
    },
  };
  return client as unknown as SupportedClient;
}

/**
 * Angry Miao Infinity .100 preview: the real AM30 prototype supplies the driver's own option lists
 * (DPI steps, debounce stops, sleep presets); writes land on an in-memory status instead of the mouse.
 */
function angryMiaoPreviewClient(initial: MouseStatus): SupportedClient {
  const status = structuredClone(initial);
  // The mouse keeps all eight stages; the count only picks how many the DPI button cycles.
  const table = [...(status.dpiStages ?? [])];
  const colors = [...(status.dpiStageColors ?? [])];
  let count = table.length;
  const sync = (): void => {
    status.dpiStages = table.slice(0, count);
    status.dpiStageColors = colors.slice(0, count);
    const activeStage = Math.min(status.activeDpiStage ?? 0, count - 1);
    status.activeDpiStage = activeStage;
    status.dpi = table[activeStage] ?? status.dpi;
    status.dpiY = status.dpi;
  };
  const writeStage = (stage: number, dpi: number): number => {
    table[stage] = dpi;
    sync();
    return dpi;
  };
  const set = <K extends keyof MouseStatus>(key: K) => async (value: MouseStatus[K]): Promise<MouseStatus[K]> => {
    status[key] = value;
    return value;
  };
  const setLighting = async (lighting: MouseLighting): Promise<void> => {
    status.lightingZones = status.lightingZones?.map((zone) => (zone.zone === lighting.zone ? { ...lighting } : zone));
    if (status.lighting?.zone === lighting.zone) status.lighting = { ...lighting };
  };
  return Object.assign(Object.create(C().AngryMiaoAm30HidClient.prototype) as object, {
    device: {} as HIDDevice,
    open: async () => undefined,
    close: async () => undefined,
    readStatus: async () => structuredClone(status),
    setPollingRate: set("pollingRateHz"),
    setReportRate: set("pollingRateHz"),
    setLiftOffDistance: set("liftOffDistance"),
    setAngleSnapping: set("angleSnapping"),
    setRippleControl: set("rippleControl"),
    setMotionSync: set("motionSync"),
    setTurboMode: set("turboMode"),
    setDebounceTime: set("debounceMs"),
    setSleepTimeout: set("sleepTimeout"),
    setDpi: async (dpi: number) => writeStage(status.activeDpiStage ?? 0, dpi),
    setDpiStageValue: async (stage: number, dpi: number) => writeStage(stage, dpi),
    setDpiForStage: async (x: number, _y: number, stage: number) => writeStage(stage, x),
    setActiveDpiStage: async (stage: number) => {
      status.activeDpiStage = stage;
      sync();
      return stage;
    },
    setDpiStageCount: async (next: number) => {
      count = next;
      sync();
      return next;
    },
    setDpiStageColor: async (stage: number, color: string) => {
      colors[stage] = color.toLowerCase();
      sync();
      return colors[stage];
    },
    setLighting,
    setReceiverLight: setLighting,
  }) as unknown as SupportedClient;
}

/** .97 / .100R2 preview on the real read-only AM35 prototype: its option lists, and no write reaches anything. */
function angryMiaoReadOnlyPreviewClient(
  cls: DriverModules["AngryMiaoAm35HidClient"],
  initial: MouseStatus,
): SupportedClient {
  const status = structuredClone(initial);
  return Object.assign(Object.create(cls.prototype) as object, {
    device: {} as HIDDevice,
    queue: Promise.resolve(),
    settingsQueue: Promise.resolve(),
    open: async () => undefined,
    close: async () => undefined,
    readStatus: async () => structuredClone(status),
    send: async (): Promise<never> => {
      throw new Error(st("ctl.previewNoMouse"));
    },
  }) as unknown as SupportedClient;
}

function showSlotsPreview(): void {
  dpiOptions = [100, 200, 400, 800, 1600, 3200, 6400, 8000, 16000, 32000];
  const stages = [
    { x: 800, y: 800, lod: 1 },
    { x: 1200, y: 1200, lod: 2 },
    { x: 1600, y: 1600, lod: 2 },
    { x: 2400, y: 2400, lod: 2 },
    { x: 3200, y: 3200, lod: 3 },
  ];
  const normalActions = ["Left click", "Right click", "Middle click", "Back", "Forward", "DPI Shift", "Next DPI", "Cycle profiles"] as const;
  const shiftedActions = ["Previous profile", "Next profile", "Battery indicator", "Tilt left", "Tilt right", "Default DPI", "Previous DPI", "Disabled"] as const;
  onboardProfiles = [1, 2, 3].map((index) => ({
    sector: index,
    enabled: index !== 3,
    isCurrent: index === 1,
    name: `Profile ${index}`,
    dpiStages: stages.slice(0, index === 1 ? 5 : 2),
    defaultDpiIndex: 0,
    reportRateWireless: 8000,
    reportRateWired: 1000,
    angleSnapping: false,
    powerSaveTimeoutSeconds: 60,
    powerOffTimeoutSeconds: 300,
    bunnyHoppingMs: 100,
    buttonAssignments: normalActions.map((action, button) => ({ button, action, raw: [0x90, 0, 0, 0] })),
    gShiftAssignments: shiftedActions.map((action, button) => ({ button, action, raw: [0x90, 0, 0, 0] })),
    crcValid: true,
    raw: new Uint8Array(255),
  } as OnboardProfile));
  active = previewClient();
  applyStatus({
    brand: "Logitech",
    name: "G502 X PLUS",
    ui: { family: "logitech-hidpp", lodRequiresSurface: true },
    batteryPercent: 72,
    batteryState: "Discharging",
    dpi: 800,
    dpiY: 800,
    supportsSeparateDpiAxes: true,
    pollingRateHz: 8000,
    supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000],
    liftOffDistance: "Low",
    supportedLiftOffDistances: ["Low", "Medium", "High"],
    onboardProfileFormat: { id: 7, name: "unnamed (v6 + bunny hopping)", base: "v6", supported: true, verified: true, writable: true },
    gamingSurfaceMode: "Auto",
    lightforceSwitchMode: "Hybrid",
    lighting: {
      zone: "Combined", modes: ["Off", "Static", "Cycling", "Wave", "Breathing single"], mode: "Static",
      color: "#7c5cff", color2: null, colorModes: ["Static", "Breathing single"], dualColorModes: [],
      reactiveModes: ["Cycling", "Wave", "Breathing single"], speeds: [1000, 2000, 3000, 5000, 10000], speed: 5000,
      writeOnly: true,
    },
    lightingZones: [
      {
        zone: "Combined", modes: ["Off", "Static", "Cycling", "Wave", "Breathing single"], mode: "Static",
        color: "#7c5cff", color2: null, colorModes: ["Static", "Breathing single"], dualColorModes: [],
        reactiveModes: ["Cycling", "Wave", "Breathing single"], speeds: [1000, 2000, 3000, 5000, 10000], speed: 5000,
        writeOnly: true,
      },
      ...["#7c5cff", "#5f78ff", "#39a7ff", "#2bc8d4", "#35d59a", "#a0dc55", "#f0c247", "#ff744f"].map((color, index) => ({
        zone: `LED ${index + 1}`,
        group: "Lightstrip",
        hardwareZoneId: index + 1,
        modes: ["Off", "Static"] as const,
        mode: "Static" as const,
        color,
        color2: null,
        colorModes: ["Static"] as const,
        dualColorModes: [] as const,
        reactiveModes: [] as const,
        speeds: [] as const,
        speed: null,
        writeOnly: true,
      })),
    ],
    activeProfile: 1,
    deviceMode: "Onboard",
    connectionType: "Wireless",
    firmware: ["MPM 39.00.B0004"],
  });
  setConnectionButtons(true, "Preview mode");
  setReadStatus(st("ctl.previewG502"));
}

async function showSuperstrikePreview(x3: boolean): Promise<void> {
  await ensureDriverModules();
  const { superstrikePreview } = await import("./preview/superstrike");
  const demo = superstrikePreview(x3);
  const client = Object.assign(Object.create(C().LogitechHidppClient.prototype) as LogitechHidppClient, demo.methods);
  Object.defineProperty(client, "pollIntervalMs", { value: 0 });
  active = client;
  dpiOptions = demo.dpiOptions;
  onboardProfiles = demo.profiles;
  sidebarDevices = [previewShelfEntry(0, demo.status.name, true)];
  capabilities = readCapabilities(demo.status);
  applyStatus(demo.status);
  setConnectionButtons(true, "Preview mode");
  setReadStatus(st("ws.preview"));
  deviceListView = "device";
  emit();
  await loadPreviewEntries();
}

function showG703PreviewProfiles(): void {
  const actions = ["Left click", "Right click", "Middle click", "Back", "Forward", "DPI Shift", "Next DPI"] as const;
  const currentStages = [450, 800, 1600, 12000].map((dpi) => ({ x: dpi, y: dpi, lod: 0 }));
  onboardProfiles = [1, 2, 3].map((index) => ({
    sector: index,
    enabled: true,
    isCurrent: index === 3,
    name: `Profile ${index}`,
    dpiStages: index === 3 ? currentStages : currentStages.slice(0, 2),
    defaultDpiIndex: 0,
    reportRateWireless: 1000,
    reportRateWired: 1000,
    angleSnapping: false,
    powerSaveTimeoutSeconds: 60,
    powerOffTimeoutSeconds: 300,
    bunnyHoppingMs: null,
    buttonAssignments: actions.map((action, button) => ({ button, action, raw: [0x80, 0, 0, 0] })),
    gShiftAssignments: actions.map((action, button) => ({ button, action, raw: [0x80, 0, 0, 0] })),
    crcValid: true,
    raw: new Uint8Array(255),
  } as OnboardProfile));
  dpiOptions = [50, 100, 200, 400, 450, 800, 1600, 3200, 6400, 12000];
  active = previewClient();
}

const PREVIEW_SHELF: readonly FixturePreviewMode[] = [
  "razer", "pulsar-pro", "g703", "egg-op1", "nape-pro",
  "angry-miao-infinity-100", "angry-miao-infinity-97", "angry-miao-infinity-100r2",
];
let previewShelfKeys: readonly FixturePreviewMode[] = [];

function previewShelfEntry(index: number, name: string, selected: boolean): SidebarDevice {
  return { index, name, detail: "", selected, vendorId: 0, productId: 0, kind: "mouse", transport: "webhid" };
}

/** Show a keyboard from invented data; nothing is read from or written to a device. */
async function showKeyboardPreview(name: KeyboardPreviewMode): Promise<void> {
  let client: KeyboardClient;
  let label: string;
  if (name === "mchose-ace68-air") {
    const { MchosePreviewClient, MCHOSE_PREVIEW_LABEL } = await import("./preview/mchose-preview");
    client = new MchosePreviewClient();
    label = MCHOSE_PREVIEW_LABEL;
  } else if (name === "redragon-k721wrb") {
    const { M484PreviewClient } = await import("./preview/m484-preview");
    client = new M484PreviewClient();
    label = client.name;
  } else if (name === "glorious-gmmk2-65-iso" || name === "glorious-gmmk3-he-75") {
    const { gloriousPreviewClient, gloriousPreviewLabel } = await import("./preview/glorious-preview");
    client = gloriousPreviewClient(name);
    label = gloriousPreviewLabel(name);
  } else {
    const { ArbiterPreviewClient, arbiterPreviewLabel } = await import("./preview/arbiter-preview");
    client = new ArbiterPreviewClient(name);
    label = arbiterPreviewLabel(name);
  }
  activeDevice = client.device;
  activeKeyboard = client;
  keyboardIdentity = await client.readIdentity();
  keyboardWorkspace = { ...keyboardWorkspace, ...await client.command({ kind: "refresh" }) };
  sidebarDevices = [{ index: 0, name: client.name, detail: "", selected: true, vendorId: client.device.vendorId, productId: client.device.productId, kind: "keyboard", transport: "webhid" }];
  setConnectionButtons(true, "Preview mode");
  setReadStatus(st("ctl.previewLabel", { label: displayText(interfacePreferences.locale, label) }));
  deviceListView = "device";
  emit();
}

async function showFixturePreview(name: Exclude<PreviewMode, KeyboardPreviewMode>): Promise<void> {
  // Fixture previews build stand-in clients from the real driver prototypes;
  // the module has to be here before the fixture activates.
  await ensureDriverModules();
  const { PREVIEW_FIXTURES } = await import("./preview/preview-fixtures");
  await loadPreviewEntries();
  const fixture = name === "list" || name === "slots" || name === "superstrike" || name === "superstrike-x3"
    ? undefined
    : PREVIEW_FIXTURES[name];
  if (!fixture) {
    previewListMessage = name === "list" ? "Pick a driver preview." : `Unknown preview "${name}".`;
    if (name === "list") {
      previewShelfKeys = PREVIEW_SHELF.filter((key) => PREVIEW_FIXTURES[key]);
      sidebarDevices = previewShelfKeys.map((key, index) => previewShelfEntry(index, PREVIEW_FIXTURES[key]!.status.name, false));
      emit();
    }
    setReadStatus(previewListMessage);
    return;
  }
  sidebarDevices = [previewShelfEntry(0, fixture.status.name, true)];
  dpiOptions = fixture.dpiOptions ?? [100, 200, 400, 800, 1600, 3200, 6400, 12800, 25600, 32000];
  if (name === "g703") showG703PreviewProfiles();
  if (name === "attack-shark-x3") {
    const { x3PreviewClient } = await import("./preview/attack-shark-x3");
    active = x3PreviewClient() as unknown as SupportedClient;
  }
  if (name === "steelseries-gen2") active = steelseriesStagePreviewClient(fixture.status);
  if (name === "angry-miao-infinity-100") {
    active = angryMiaoPreviewClient(fixture.status);
    dpiOptions = await active.getDpiOptions();
  }
  if (name === "angry-miao-infinity-97" || name === "angry-miao-infinity-100r2") {
    const cls = name === "angry-miao-infinity-97" ? C().AngryMiaoAm35HidClient : C().AngryMiaoAm30R2HidClient;
    active = angryMiaoReadOnlyPreviewClient(cls, fixture.status);
    dpiOptions = await active.getDpiOptions();
  }
  // Populate brand capabilities so preview cards that gate on capabilities still render.
  capabilities = readCapabilities();
  if (name === "finalmouse" || name === "finalmouse-slx") {
    active = finalmousePreviewClient(fixture.status);
    dpiOptions = active.getDpiOptions();
  }
  else if (name === "asus-mini") active = asusButtonPreviewClient(fixture.status);
  else if (fixture.status.magneticButtons) active = magneticPreviewClient(fixture.status);
  applyStatus(fixture.status);
  if (name === "nape-pro") {
    const layer = fixture.status.napeLayer ?? 1;
    editedNapeLayer = layer;
    installPreviewNapeKeymap(layer, true);
  }
  setConnectionButtons(true, "Preview mode");
  setReadStatus(st("ctl.previewLabel", { label: displayText(interfacePreferences.locale, fixture.label) }));
}

export function start(): void {
  startHidCapture();
  onPendingChanges(() => {
    if (!hasPendingChanges()) manualFlashBatch = false;
    if (!isPendingChange(BUNNY_HOP_KEY)) stagedBunnyHopMs = null;
    if (!isPendingChange(PROFILE_RATE_KEY)) stagedProfileRates = { wireless: null, wired: null };
    if (!isPendingChange(PROFILE_NAME_KEY)) stagedProfileName = null;
    // Applying or reverting the power entry must forget the merged fields, or a
    // later edit would re-send a value the user already took back.
    if (!isPendingChange(POWER_CONFIG_KEY)) stagedPowerConfig = {};
    // A remap dropped from the pending bar (reverted, or the group flashed)
    // must leave the side map, or its select stays on the staged value and a
    // later flash would write a mapping the user took back.
    for (const controlId of stagedButtonMappings.keys()) {
      if (!isPendingChange(`button-${controlId}`)) stagedButtonMappings.delete(controlId);
    }
    for (const controlId of stagedLogitechPersistentButtons.keys()) {
      if (!isPendingChange(`logi-persist-${controlId}`)) stagedLogitechPersistentButtons.delete(controlId);
    }
    for (const buttonId of stagedRazerLayoutButtons.keys()) {
      if (!isPendingChange(`razer-layout-${buttonId}`)) stagedRazerLayoutButtons.delete(buttonId);
    }
    for (const buttonId of stagedRazerLayoutHypershiftButtons.keys()) {
      if (!isPendingChange(`razer-layout-hs-${buttonId}`)) stagedRazerLayoutHypershiftButtons.delete(buttonId);
    }
    dropStaleNapeAssignments();
    if (!isPendingChange(DPI_SLOTS_KEY)) {
      syncDpiSlotPlan();
    }
    if (!isPendingChange("gaming-surface")) stagedGamingSurface = null;
    if (!isPendingChange("lightforce-switch-mode")) stagedLightforce = null;
    if (!isPendingChange(KSNAKE_MACROS_KEY)) stagedKsnakeMacros = null;
    if (!isPendingChange("haptic-strength")) stagedHapticIntensity = null;
    if (!isPendingChange("haptic-enabled")) stagedHapticEnabled = null;
    if (!isPendingChange("haptic-battery-saving")) stagedHapticBatterySaving = null;
    if (!isPendingChange("wheel-mode")) stagedWheelMode = null;
    if (!isPendingChange("magnetic-switch")) stagedMagneticTypes = null;
    if (!isPendingChange("smart-shift")) stagedSmartShift = undefined;
    if (!isPendingChange("hi-res-scroll")) stagedHiRes = null;
    if (!isPendingChange("invert-scroll")) stagedInvertScroll = null;
    emit();
    if (!hasPendingChanges()) flushPendingDeviceModel();
  });

  if (previewMode === "superstrike" || previewMode === "superstrike-x3") {
    void showSuperstrikePreview(previewMode === "superstrike-x3");
  } else if (previewMode === "slots") {
    showSlotsPreview();
    deviceListView = "device";
    emit();
  } else if (previewMode === "arbiter-polar-65-pro" || previewMode === "arbiter-polar-65" || previewMode === "mchose-ace68-air"
    || previewMode === "glorious-gmmk2-65-iso" || previewMode === "glorious-gmmk3-he-75" || previewMode === "redragon-k721wrb") {
    void showKeyboardPreview(previewMode);
  } else if (previewMode !== null && previewMode !== "list") {
    void showFixturePreview(previewMode).then(() => {
      if (latestDeviceStatus !== null) deviceListView = "device";
      emit();
    });
  } else if (previewMode === "list") {
    void showFixturePreview("list");
  }

  if (!isAnyPreview) {
    onSharedLightspeedChange(handleSharedLightspeedChange);
    navigator.hid?.addEventListener("connect", handleHidConnect);
    navigator.hid?.addEventListener("disconnect", handleHidDisconnect);
    void reconnectAuthorizedDevice();
  }

  window.addEventListener("beforeunload", (event) => {
    if (hasPendingChanges()) event.preventDefault();
    if (refreshTimer !== null) window.clearInterval(refreshTimer);
    navigator.hid?.removeEventListener("connect", handleHidConnect);
    navigator.hid?.removeEventListener("disconnect", handleHidDisconnect);
    void active?.close();
  });
  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) void closeSharedLightspeedReceivers();
  });
}
