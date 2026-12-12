import type { LogitechPersistentAction, LogitechPersistentRemapEntry } from "@openmouse/protocol/logitech";
import type { RazerButtonAction } from "@openmouse/protocol/razer";

export interface RemapPresetOption {
  value: string;
  label: string;
}

const MEDIA_PRESETS: readonly [string, number][] = [
  ["Play / pause", 0xcd],
  ["Next track", 0xb5],
  ["Previous track", 0xb6],
  ["Mute", 0xe2],
  ["Volume up", 0xe9],
  ["Volume down", 0xea],
];

export const LOGITECH_PERSISTENT_OPTIONS: readonly RemapPresetOption[] = [
  { value: "reset", label: "Default (reset)" },
  { value: "mouse:1", label: "Left click" },
  { value: "mouse:2", label: "Right click" },
  { value: "mouse:4", label: "Middle click" },
  { value: "mouse:8", label: "Back" },
  { value: "mouse:16", label: "Forward" },
  { value: "hScroll:left", label: "Scroll left" },
  { value: "hScroll:right", label: "Scroll right" },
  { value: "key:1:6", label: "Copy (Ctrl+C)" },
  { value: "key:1:25", label: "Paste (Ctrl+V)" },
  { value: "key:1:27", label: "Cut (Ctrl+X)" },
  { value: "key:1:29", label: "Undo (Ctrl+Z)" },
  { value: "key:1:28", label: "Redo (Ctrl+Y)" },
  { value: "key:0:40", label: "Enter" },
  { value: "key:0:41", label: "Esc" },
  { value: "key:0:44", label: "Space" },
  { value: "key:0:43", label: "Tab" },
  ...[13, 14, 15, 16].map((n) => ({ value: `key:0:${0x68 + n - 13}`, label: `F${n}` })),
  ...MEDIA_PRESETS.map(([label, code]) => ({ value: `consumer:${code}`, label })),
  { value: "empty", label: "Disabled" },
];

export function encodeLogitechPersistentAction(entry: Pick<LogitechPersistentRemapEntry, "remapped" | "action" | "label">): string {
  if (!entry.remapped) return "reset";
  const action = entry.action;
  if (action.kind === "empty") return "empty";
  if (action.kind === "mouse") return `mouse:${action.buttonMask}`;
  if (action.kind === "hScroll" && (action.direction === "left" || action.direction === "right")) {
    return `hScroll:${action.direction}`;
  }
  if (action.kind === "key") return `key:${action.modifiers ?? 0}:${action.usage}`;
  if (action.kind === "consumer") return `consumer:${action.usage}`;
  return `custom:${entry.label || "Custom"}`;
}

export function decodeLogitechPersistentAction(value: string): LogitechPersistentAction | null {
  if (value === "reset" || value.startsWith("custom:")) return null;
  if (value === "empty") return { kind: "empty" };
  const [kind, a, b] = value.split(":");
  if (kind === "mouse") return { kind: "mouse", buttonMask: Number(a) };
  if (kind === "hScroll") return { kind: "hScroll", direction: a === "left" ? "left" : "right" };
  if (kind === "key") return { kind: "key", modifiers: Number(a), usage: Number(b) };
  if (kind === "consumer") return { kind: "consumer", usage: Number(a) };
  throw new Error(`Unsupported Logitech persistent action: ${value}`);
}

export const RAZER_LAYOUT_ACTION_OPTIONS: readonly RemapPresetOption[] = [
  { value: "mouse:1", label: "Left click" },
  { value: "mouse:2", label: "Right click" },
  { value: "mouse:3", label: "Middle click" },
  { value: "mouse:4", label: "Back" },
  { value: "mouse:5", label: "Forward" },
  { value: "mouse:9", label: "Scroll up" },
  { value: "mouse:10", label: "Scroll down" },
  { value: "mouse:104", label: "Tilt left" },
  { value: "mouse:105", label: "Tilt right" },
  { value: "mouseDoubleClick:1", label: "Double click" },
  { value: "dpiStep:up", label: "DPI up" },
  { value: "dpiStep:down", label: "DPI down" },
  { value: "dpiStep:cycleUp", label: "Cycle DPI up" },
  { value: "dpiStep:cycleDown", label: "Cycle DPI down" },
  { value: "dpiClutch:400", label: "DPI clutch (400 DPI)" },
  { value: "profileStep:cycleNext", label: "Cycle profile" },
  { value: "hypershift", label: "Hypershift" },
  { value: "scrollModeSwitch", label: "Scroll mode switch" },
  { value: "keyboard:1:6", label: "Copy (Ctrl+C)" },
  { value: "keyboard:1:25", label: "Paste (Ctrl+V)" },
  { value: "keyboard:1:27", label: "Cut (Ctrl+X)" },
  { value: "keyboard:1:29", label: "Undo (Ctrl+Z)" },
  { value: "keyboard:0:40", label: "Enter" },
  { value: "keyboard:0:41", label: "Esc" },
  { value: "keyboard:0:44", label: "Space" },
  { value: "keyboard:0:43", label: "Tab" },
  ...[13, 14, 15, 16].map((n) => ({ value: `keyboard:0:${0x68 + n - 13}`, label: `F${n}` })),
  ...MEDIA_PRESETS.map(([label, code]) => ({ value: `consumer:${code}`, label })),
  { value: "disabled", label: "Disabled" },
];

export function encodeRazerLayoutAction(action: RazerButtonAction, label: string): string {
  switch (action.kind) {
    case "disabled": return "disabled";
    case "mouse": return `mouse:${action.button}`;
    case "mouseDoubleClick": return `mouseDoubleClick:${action.button}`;
    case "keyboard": return `keyboard:${action.mods ?? 0}:${action.usage}`;
    case "consumer": return `consumer:${action.usage}`;
    case "dpiStep": return `dpiStep:${action.op}`;
    case "dpiClutch": return action.x === action.y ? `dpiClutch:${action.x}` : `dpiClutch:${action.x}:${action.y}`;
    case "profileStep": return `profileStep:${action.op}`;
    case "hypershift": return "hypershift";
    case "scrollModeSwitch": return "scrollModeSwitch";
    default: return `custom:${label || action.kind}`;
  }
}

export function decodeRazerLayoutAction(value: string): RazerButtonAction | null {
  if (value.startsWith("custom:")) return null;
  if (value === "disabled") return { kind: "disabled" };
  if (value === "hypershift") return { kind: "hypershift" };
  if (value === "scrollModeSwitch") return { kind: "scrollModeSwitch" };
  const [kind, a, b] = value.split(":");
  if (kind === "mouse") return { kind: "mouse", button: Number(a) };
  if (kind === "mouseDoubleClick") return { kind: "mouseDoubleClick", button: Number(a) };
  if (kind === "keyboard") return { kind: "keyboard", mods: Number(a), usage: Number(b) };
  if (kind === "consumer") return { kind: "consumer", usage: Number(a) };
  if (kind === "dpiStep") {
    return { kind: "dpiStep", op: a as "up" | "down" | "cycleUp" | "cycleDown" };
  }
  if (kind === "dpiClutch") {
    const x = Number(a) || 400;
    return { kind: "dpiClutch", x, y: Number(b) || x };
  }
  if (kind === "profileStep") {
    return { kind: "profileStep", op: a as "next" | "previous" | "cycleNext" | "cyclePrevious" };
  }
  throw new Error(`Unsupported Razer button action: ${value}`);
}

export function optionsWithCustom(
  options: readonly RemapPresetOption[],
  current: string,
  label: string,
): RemapPresetOption[] {
  return options.some((option) => option.value === current)
    ? [...options]
    : [{ value: current, label: label || "Custom" }, ...options];
}
