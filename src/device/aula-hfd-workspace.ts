import type {
  AulaHfdCustomLedEntry,
  AulaHfdGameModePatch,
  AulaHfdKeyBinding,
  AulaHfdKeyboardState,
  AulaHfdLightingPatch,
  AulaHfdMagneticRtEntry,
  AulaHfdMagneticRtPatch,
  AulaHfdProduct,
  AulaHfdSocdPair,
} from "@openmouse/keyboard-protocol/aula-hfd";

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
