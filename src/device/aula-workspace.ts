import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import type {
  AulaF99ProLightingPatch,
  AulaHfdCustomLedEntry,
  AulaHfdGameModePatch,
  AulaHfdKeyBinding,
  AulaHfdKeyboardState,
  AulaHfdLightingPatch,
  AulaHfdMagneticRtEntry,
  AulaHfdMagneticRtPatch,
  AulaHfdProduct,
  AulaHfdSocdPair,
  AulaKeyDeadzoneEntry,
  AulaKeyRapidTriggerEntry,
  AulaKeyRgbEntry,
  AulaKeyTravelEntry,
  AulaKeyboardState,
  AulaKeymapEntry,
  AulaLightingState,
  AulaLightingZone,
  AulaProduct,
  AulaSystemMode,
} from "@openmouse/keyboard-protocol/aula";

/** The AULA Bytech V3 workspace as the keyboard last confirmed it. */
export interface AulaWorkspace {
  product: AulaProduct;
  state: AulaKeyboardState;
  connectionType: KeyboardStatus["connectionType"];
  connectionDetail: KeyboardStatus["connectionDetail"];
  activeProfile: number | null;
  profileCount: number;
  travel: readonly AulaKeyTravelEntry[];
  rapidTrigger: readonly AulaKeyRapidTriggerEntry[];
  deadzone: readonly AulaKeyDeadzoneEntry[];
  keymapLayer: number;
  keymap: readonly AulaKeymapEntry[];
  perKeyRgb: readonly AulaKeyRgbEntry[];
}

export type AulaCommand =
  | { kind: "aulaPolling"; hz: number }
  | { kind: "aulaProfile"; profile: number }
  | { kind: "aulaSystem"; mode: AulaSystemMode }
  | { kind: "aulaLighting"; zone: AulaLightingZone; state: AulaLightingState }
  | { kind: "aulaTravel"; entries: readonly AulaKeyTravelEntry[] }
  | { kind: "aulaRapidTrigger"; entries: readonly AulaKeyRapidTriggerEntry[] }
  | { kind: "aulaDeadzone"; entries: readonly AulaKeyDeadzoneEntry[] }
  | { kind: "aulaKeymapLayer"; layer: number }
  | { kind: "aulaKeymap"; layer: number; entries: readonly AulaKeymapEntry[] }
  | { kind: "aulaPerKeyRgb"; entries: readonly AulaKeyRgbEntry[] };

/** Everything the AULA HFD (MINI60HE MAX) panel shows, as the keyboard last confirmed it. */
export interface AulaHfdWorkspace {
  product: AulaHfdProduct;
  state: AulaHfdKeyboardState;
  connectionType: string;
  connectionDetail: string;
  magneticRt: readonly AulaHfdMagneticRtEntry[];
  keymapLayer: "main" | "fn";
  keymap: readonly AulaHfdKeyBinding[];
  mainKeymap: readonly AulaHfdKeyBinding[];
  customLed: readonly AulaHfdCustomLedEntry[];
}

export type AulaHfdCommand =
  | { kind: "aulaHfdPolling"; hz: number }
  | { kind: "aulaHfdGameMode"; patch: AulaHfdGameModePatch }
  | { kind: "aulaHfdLighting"; patch: AulaHfdLightingPatch }
  | {
    kind: "aulaHfdCustomLed";
    entries: readonly AulaHfdCustomLedEntry[];
    lightingPatch?: Omit<AulaHfdLightingPatch, "mode">;
  }
  | { kind: "aulaHfdMagneticRt"; updates: readonly AulaHfdMagneticRtPatch[] }
  | { kind: "aulaHfdKeymapLayer"; layer: "main" | "fn" }
  | { kind: "aulaHfdKeymap"; layer: "main" | "fn"; bindings: readonly AulaHfdKeyBinding[] }
  | { kind: "aulaHfdSocdPair"; pair: AulaHfdSocdPair }
  | { kind: "aulaHfdClearSocd" };

export type AulaF99ProKeyboardCommand =
  | ({ kind: "aulaF99ProLighting" } & AulaF99ProLightingPatch);
