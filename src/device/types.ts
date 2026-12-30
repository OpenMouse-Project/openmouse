import type { KeyboardWorkspace } from "./keyboard-workspace.ts";
import type { AsusWorkspace } from "./asus-workspace.ts";
import type { WuqueDeviceFeature, WuquePerformanceBlock } from "@openmouse/keyboard-protocol/wuque";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import type { KsnakeMacroProfile } from "@openmouse/protocol/ksnake";
import type { KeychronNapeLayerKeymap } from "@openmouse/protocol/keychron";
import type { LogitechPersistentRemapEntry, LogitechReprogrammableControl } from "@openmouse/protocol/logitech";
import type { RazerHidClient } from "@openmouse/protocol/drivers/razer/hid";
import type { WallhackCurvePoint, WallhackMacroStep } from "@openmouse/protocol/wallhack";
import type { RedragonM913Macro } from "@openmouse/protocol/redragon";
import type { XiaomiBinding, XiaomiMacroEvent } from "@openmouse/protocol/xiaomi";
import type { DpiStageCapabilities, DpiStagePlan, OnboardProfile } from "@openmouse/protocol/drivers/logitech/onboard-profiles";
import type { InterfacePreferences } from "../features/settings/interface-preferences";
import type { Macro } from "../features/buttons/logitech-macros";
import type { PreviewMode } from "./preview/preview-modes";
import type { DriverTraits } from "./traits";
import type { M2NexProfile } from "./m2nex-profiles";

export type RazerLayoutButtonEntry = NonNullable<Awaited<ReturnType<RazerHidClient["readLayoutButtonActions"]>>>[number];

export type WorkspaceTab = "overview" | "performance" | "buttons" | "macro" | "lighting" | "gameMode" | "receiver" | "profiles" | "advanced";

export const WORKSPACE_TAB_ORDER: readonly WorkspaceTab[] = [
  "overview",
  "performance",
  "buttons",
  "macro",
  "lighting",
  "receiver",
  "profiles",
  "advanced",
];

export type LiftOffLevel = NonNullable<MouseStatus["liftOffDistance"]>;
export type PulsarToggleSetting =
  | "motionSync"
  | "angleSnapping"
  | "rippleControl"
  | "performanceMode"
  | "hyperMode"
  | "turboMode"
  | "buttonCombination"
  | "longRangeMode";

export interface TeevolutionProfile {
  sleepOptions: readonly number[];
  debounce: { max: number };
  performanceTimeOptions: readonly number[];
  sensorModes: readonly ("Eco" | "High")[];
  dpiLighting: {
    modes: readonly (0 | 1 | 2)[];
    brightness: { min: number; max: number };
    speed: { min: number; max: number };
  };
}

export interface DeviceCapabilities {
  canDisableSleep: boolean;
  angleTuningWritable: boolean;
  dpiStagesWritable: boolean;
  activeDpiStageWritable: boolean;
  dpiStageAxesWritable: boolean;
  /** The client can recolour a DPI stage (`setDpiStageColor`). */
  dpiStageColorWritable?: boolean;
  sleepOptions: number[] | null;
  debounceMaxMs: number | null;
  debounceOptions?: number[] | null;
  razerSleepOptions: number[] | null;
  razerLowPowerOptions: number[] | null;
  lowPowerPollingCeiling: number | null;
  teevolutionProfile: TeevolutionProfile | null;
}

export interface SidebarDevice {
  index: number;
  name: string;
  detail: string;
  selected: boolean;
  vendorId: number;
  productId: number;
  kind: "mouse" | "keyboard";
  transport: "bridge" | "webhid";
  canForget?: boolean;
  /** Stable hardware identity for game-profile matching when display name/brand is overridden. */
  profileDeviceId?: string;
  profileDeviceName?: string;
}

export interface DiagnosticsView {
  overview: Array<[string, string]>;
  snapshot: string;
  reads: string;
  downloadReady: boolean;
  downloadStatus: string;
}

export interface PendingView {
  count: number;
  labels: string[];
  busy: boolean;
  statusText: string | null;
  suppressed: boolean;
  keys: readonly string[];
}

export interface MagneticCalibrationView {
  phase: "idle" | "running" | "done" | "failed";
  message: string;
  left: number;
  right: number;
  step: number;
  steps: number;
}

export interface AnalogTuning {
  actuation: number;
  rapidTrigger: number;
  haptics: number;
  rapidTriggerEnabled?: boolean;
}

export interface AnalogTuningState {
  mode: "independent" | "both";
  left: AnalogTuning;
  right: AnalogTuning;
  both: AnalogTuning;
}

export interface StagedProfileButtonAssignment {
  layer: "primary" | "g-shift";
  button: number;
  value: string;
  macro?: Macro;
}

export type NapeAssignmentControl =
  | { kind: "key"; col: number }
  | { kind: "wheel"; clockwise: boolean }
  | { kind: "orientation" };

export interface StagedNapeAssignment {
  layer: number;
  control: NapeAssignmentControl;
  action: string;
  keycode: number;
}

export interface ProfileView {
  entry: OnboardProfile | null;
  summary: { name: string; detail: string };
  slotsAvailable: boolean;
  slotsLocked: boolean;
  slotLimits: DpiStageCapabilities | null;
  lodLevels: readonly string[];
  rateOptions: { wireless: number[]; wired: number[] };
  ratesPerProfile: boolean;
  ratesShared: boolean;
  ratesLocked: boolean;
  bunnyHopSupported: boolean;
}

export type ToastKind = "success" | "error" | "warning" | "info";

export interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  detail?: string;
  action?: {
    label: string;
    href: string;
  };
  prominent?: boolean;
  persistent?: boolean;
  leaving?: boolean;
}

/**
 * Keyboard-shaped view of the active device. A keyboard is not a mouse: while
 * this is populated the mouse `status` stays null and every mouse card stays
 * unavailable, so the two never mix.
 */
export interface KeyboardIdentityView {
  boardId: number | null;
  capabilities: WuqueDeviceFeature | null;
  brand: string;
  name: string;
  firmwareVersion: string | null;
  appVersion: string | null;
  pcbVersion: string | null;
  serial: string | null;
}

export interface KeyboardPollingView {
  currentHz: number | null;
  supportedHz: number[];
}

export interface KeyboardTriggerSettings {
  travelMm: number;
  rtFirstTouchMm: number;
  rapidTriggerPressMm: number;
  rapidTriggerReleaseMm: number;
  deadBandPressMm: number;
  deadBandReleaseMm: number;
}

export interface KeyboardTriggerKey extends KeyboardTriggerSettings {
  performance: WuquePerformanceBlock;
  row: number;
  col: number;
  keycode: number;
  keycodeName: string | null;
}

/** A partial trigger edit; untouched fields keep the board's live values. */
export interface KeyboardTriggerPatch {
  travelMm?: number;
  rapidTriggerPressMm?: number;
  rapidTriggerReleaseMm?: number;
  deadBandPressMm?: number;
  deadBandReleaseMm?: number;
}

export interface KeyboardKeyRef {
  row: number;
  col: number;
}

export interface KeyboardTriggerView {
  /** Raw 6×21 keycode matrix; 0 marks an empty slot. */
  matrix: readonly (readonly number[])[];
  keys: readonly KeyboardTriggerKey[];
  /** Anchor key the trigger controls display, or null when nothing is selected. */
  selected: KeyboardKeyRef | null;
  selectedKeys: readonly KeyboardKeyRef[];
  busy: boolean;
  statusText: string | null;
}

export interface KeyboardView {
  family?: "wuque" | "kochi" | "wooting" | "razer" | "logitech" | "steelseries" | "keychron" | "arbiter" | "glorious" | "mchose" | "aula" | "aula-f99pro" | "aula-hfd" | "redragon" | "holtek" | "ajazz" | "via" | "attackshark" | "attackshark-r82" | "dareu";
  /** True when the driver marked the session unusable; reconnect before retrying. */
  faulted?: boolean;
  name: string;
  vendorId: number;
  productId: number;
  identity: KeyboardIdentityView;
  polling: KeyboardPollingView;
  trigger: KeyboardTriggerView;
  workspace: KeyboardWorkspace;
}

export interface ControlSnapshot {
  deviceStatus: MouseStatus | null;
  workspaceFeedback?: import("./workspace-feedback.ts").WorkspaceFeedback;
  status: MouseStatus | null;
  selectedDeviceModel?: string | null;
  /** Un-overridden hardware device name for stable game-profile matching. */
  profileDeviceName?: string | null;
  /** Populated only while a keyboard device is active; mouse `status` stays null then. */
  keyboard: KeyboardView | null;
  /**
   * Gear Link's ASUS surfaces for the active mouse, projected from the real
   * device status. Optional: most devices have none, and the ASUS card is the
   * only reader.
   */
  asus?: AsusWorkspace;
  traits: DriverTraits;
  capabilities: DeviceCapabilities | null;
  settingsPending: boolean;

  deviceStatusText: string;
  readStatus: string;
  onboardStatus: string;
  connectDisabled: boolean;
  connectLabel: string;

  toasts: Toast[];

  devices: SidebarDevice[];
  hasActiveDevice: boolean;
  /** Identity of the active device (vendorId:productId:name), or null. */
  activeDeviceKey: string | null;
  /**
   * Key for the write-only records the app keeps on the user's behalf (surface
   * calibration, Harpe Ace Mini button map). It follows the device path when
   * Bridge exposes a stable one, so identical mice keep separate records; the
   * other per-device storage stays on `activeDeviceKey`.
   */
  activeDeviceRecordKey: string | null;
  /** Bumps when profile actions rewrite the browser-local write-only records. */
  deviceRecordsRevision: number;
  deviceArtwork: string | null;
  settingInProgress: boolean;
  refreshInProgress?: boolean;
  activationInProgress?: boolean;
  atkR1SePlusPairingAvailable: boolean;

  /**
   * Receiver's own firmware (HID++ 1.0 register 0xF1), read once per
   * wireless Logitech connection on the same interface (device 0xFF).
   * Null when wired, non-Logitech, or unreadable — the mouse card is
   * unaffected either way.
   */
  /**
   * Per-MCU firmware readouts from the receiver (HID++ 1.0 register 0xF1,
   * one (mcu, index) combo each). MCU numbering follows the dfu package
   * target entities (MCU1/MPR7, MCU2/CC14). Versions are dotted-decimal
   * triplets of the raw reply bytes; their mapping to package versions is
   * established empirically (see firmware-updates.ts).
   */
  receiverFirmware: { interfaceId: string; mcus: Array<{ mcu: number; version: string | null; raw: number[] }> } | null;

  preferences: InterfacePreferences;
  sidebarHidden: boolean;
  interfaceSettingsOpen: boolean;
  workspaceTab: WorkspaceTab;
  deviceView: "list" | "device";

  dpiOptions: number[];
  customDpiEditing: boolean;
  customDpiText: string;

  onboardProfiles: OnboardProfile[] | null;
  /**
   * Reprogrammable controls, or null on a mouse that has none. Two round-trips
   * per control is too much for the refresh poll, so this is read on connect
   * and after a write rather than alongside the status.
   */
  buttons: LogitechReprogrammableControl[] | null;
  logitechPersistentButtons: LogitechPersistentRemapEntry[] | null;
  razerLayoutButtons: RazerLayoutButtonEntry[] | null;
  razerLayoutHypershiftButtons?: RazerLayoutButtonEntry[] | null;
  razerLayoutHypershiftLoading?: boolean;
  editedProfile: number | "host" | null;
  profilesExpanded: boolean;
  deviceMode: MouseStatus["deviceMode"];
  profileFormat: MouseStatus["onboardProfileFormat"];
  onboardMacros: boolean;
  profile: ProfileView;
  dpiSlotPlan: DpiStagePlan | null;
  dpiAxisLocks: boolean[];
  stagedBunnyHopMs: number | null;
  stagedProfileRates: { wireless: number | null; wired: number | null };
  stagedProfileName: string | null;
  stagedButtonMappings: Record<number, number>;
  stagedLogitechPersistentButtons: Record<number, string>;
  stagedRazerLayoutButtons: Record<number, string>;
  stagedRazerLayoutHypershiftButtons?: Record<number, string>;
  /** M2-NEX/K-snake onboard macro slots, prepared locally for a full-table write. */
  ksnakeMacros: KsnakeMacroProfile[] | null;
  ksnakeMacrosLoading: boolean;
  ksnakeMacrosError: string | null;
  /**
   * WALLHACK M-001 onboard macro slots (4, up to 30 steps each), read from
   * the device. Empty slots are null. Macros are saved per slot, so unlike
   * ksnake there is no staged draft: the card edits a local copy and writes
   * it through applyWallhackMacroSlot.
   */
  wallhackMacros: (WallhackMacroStep[] | null)[] | null;
  wallhackMacrosLoading: boolean;
  wallhackMacrosError: string | null;
  /**
   * Redragon Impact Elite per-button macros (16, in physical button order).
   * Each button owns one 384-byte region, so a macro is bound by saving it to
   * its button; empty regions are null.
   */
  redragonMacros: (RedragonM913Macro | null)[] | null;
  redragonMacrosLoading: boolean;
  redragonMacrosError: string | null;
  /**
   * Xiaomi Mi Gaming Mouse per-button macro slots (8), read from the device.
   * A slot is null when the button is not bound to a macro mode. Macros are
   * saved per button through applyXiaomiMacro.
   */
  xiaomiMacros: (XiaomiMacroEvent[] | null)[] | null;
  /** Per-button binding state (mode/modifiers/key) for the eight Xiaomi buttons. */
  xiaomiBindings: (XiaomiBinding | null)[] | null;
  xiaomiMacrosLoading: boolean;
  xiaomiMacrosError: string | null;
  wallhackCurves: Record<"classic" | "natural" | "jump" | "custom", WallhackCurvePoint[]> | null;
  stagedCustomCurve: WallhackCurvePoint[] | null;
  wallhackCurvesLoading: boolean;
  wallhackCurvesError: string | null;
  m2nexProfiles: M2NexProfile[] | null;
  activeM2NexProfile: number;
  m2nexProfileDirty: boolean;
  stagedProfileButtonAssignments: StagedProfileButtonAssignment[];
  napeKeymap: KeychronNapeLayerKeymap | null;
  /** Unflashed Nape Pro button and wheel remaps, including other layers. */
  stagedNapeAssignments: StagedNapeAssignment[];
  editedNapeLayer: number | null;
  analogTuning: AnalogTuningState;
  magneticCalibration: MagneticCalibrationView;
  eggPollingDivider: number | null;

  pending: PendingView;
  /** True while the Games page is editing a game profile: edits are staged into a draft that is never flashed. */
  gameProfileDraft: boolean;
  /** Settings supplied by the draft, including values that already match the mouse. */
  gameProfileKeys?: readonly string[];
  /** The report rate a game profile being edited keeps for each connection. */
  gameProfileRates: { wireless?: number; wired?: number };
  diagnostics: DiagnosticsView;
  diagnosticsOpen: boolean;
  captureAvailable: boolean;
  resetProfilesAvailable: boolean;
  setupProfilesAvailable: boolean;

  previewMode: PreviewMode | null;
  previewEnabled: boolean;
  previewEntries: Array<[string, string]>;
  previewListMessage: string | null;
  buildLabel: string;
  /** Bumps each time a lazy locale table resolves, so memoized components
      whose text depends on table contents (not just the locale code) refresh. */
  localeTableRevision: number;
}
