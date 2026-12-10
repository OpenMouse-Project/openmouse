import type {} from "@openmouse/protocol/drivers/mouse-types";

export interface LogitechForceButtonStatus {
  index: number;
  changeable: boolean;
  defaultForce: number;
  minForce: number;
  maxForce: number;
  currentForce: number;
}

export type LogitechPersistentAction =
  | { kind: "empty" }
  | { kind: "key"; usage: number; modifiers: number }
  | { kind: "mouse"; buttonMask: number }
  | { kind: "hScroll"; direction: "left" | "right" | number }
  | { kind: "vScroll"; amount: number }
  | { kind: "xDisp"; amount: number }
  | { kind: "yDisp"; amount: number }
  | { kind: "consumer"; usage: number }
  | { kind: "internal"; code: number }
  | { kind: "power"; code: number }
  | { kind: "raw"; actionId: number; value: number; modifiers: number };

export interface LogitechPersistentButtonEntry {
  controlId: number;
  name: string;
  actionId: number;
  value: number;
  modifiers: number;
  status: number;
  remapped: boolean;
  action: LogitechPersistentAction;
  label: string;
}

export type RazerButtonLayoutId = "standard5" | "standard6" | "basiliskV3" | "basilisk" | "naga12";
export type RazerScrollMode = "tactile" | "freespin" | "precisionTactile";

export interface RazerLayoutControl {
  id: number;
  key: string;
  label: string;
}

export type RazerStructuredButtonAction =
  | { kind: "disabled" }
  | { kind: "mouse"; button: number }
  | { kind: "mouseDoubleClick"; button: number }
  | { kind: "mouseTurbo"; button: number; intervalMs: number }
  | { kind: "keyboard"; mods: number; usage: number }
  | { kind: "keyboardTurbo"; mods: number; usage: number; intervalMs: number }
  | { kind: "systemPower"; action: number }
  | { kind: "consumer"; usage: number }
  | { kind: "dpiStep"; op: "up" | "down" | "cycleUp" | "cycleDown" }
  | { kind: "dpiStage"; stage: number }
  | { kind: "dpiClutch"; x: number; y: number }
  | { kind: "profileStep"; op: "next" | "previous" | "cycleNext" | "cyclePrevious" }
  | { kind: "profileSelect"; profile: number }
  | { kind: "hypershift" }
  | { kind: "scrollModeSwitch" }
  | { kind: "macroFixed"; macroId: number; repeats: number }
  | { kind: "macroHold"; macroId: number }
  | { kind: "macroToggle"; macroId: number }
  | { kind: "macroSequence"; macroId: number }
  | { kind: "unknown"; raw: readonly number[] };

export interface RazerLayoutButtonEntry {
  control: RazerLayoutControl;
  action: RazerStructuredButtonAction;
  label: string;
}

/**
 * Forward declarations for Logitech Options+ and Razer remapping / HyperScroll
 * status fields introduced in `@openmouse/protocol` PR #406 so the web app
 * type-checks cleanly before and after the protocol package bump.
 */
declare module "@openmouse/protocol/drivers/mouse-types" {
  interface MouseStatus {
    logitechPersistentButtonsSupported?: boolean;
    logitechForceButtons?: LogitechForceButtonStatus[];
    logitechPointerSpeed?: number;
    razerButtonLayout?: RazerButtonLayoutId;
    razerScrollMode?: RazerScrollMode;
    razerScrollAcceleration?: boolean;
    razerScrollSmartReel?: boolean;
    razerOnboardProfiles?: number[];
  }
}
