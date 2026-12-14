import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import type {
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
