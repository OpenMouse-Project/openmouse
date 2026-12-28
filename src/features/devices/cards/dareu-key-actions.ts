import {
  DAREU_EXTENSION_ACTIONS,
  describeDareuKeyBinding,
  type DareuMacroInfo,
} from "@openmouse/keyboard-protocol/dareu";

type KeyData = readonly [number, number, number, number, number];

export const DAREU_KEY_MOUSE_BUTTONS: readonly { label: string; data: KeyData }[] = [
  { label: "Left Click", data: [1, 0, 0, 0, 0] },
  { label: "Right Click", data: [2, 0, 0, 0, 0] },
  { label: "Middle Click", data: [3, 0, 0, 0, 0] },
  { label: "Mouse Back", data: [4, 0, 0, 0, 0] },
  { label: "Mouse Forward", data: [5, 0, 0, 0, 0] },
];

const FUNCTION_LABELS: Readonly<Record<number, string>> = {
  32: "Move cursor",
  45: "Windows / Mac",
  46: "Show battery level",
  53: "LED Effect",
  54: "LED Brightness",
};

export const DAREU_LED_EFFECT_ACTION: [number, KeyData] = [53, [1, 1, 0, 0, 0]];

export const DAREU_KEY_EXTRA_ACTIONS: readonly { label: string; functionId: number; data: KeyData }[] =
  DAREU_EXTENSION_ACTIONS
    .map((action) => ({ ...action, label: FUNCTION_LABELS[action.functionId] ?? action.label }))
    .sort((a, b) => a.functionId - b.functionId);

export function dareuBindingLabel(
  functionId: number,
  data: readonly number[],
  macros?: readonly DareuMacroInfo[],
): string {
  if (functionId === 1) {
    return DAREU_KEY_MOUSE_BUTTONS.find((button) => button.data[0] === data[0])?.label ?? "Mouse";
  }
  if (functionId === 7) {
    const id = data[0] ?? 0;
    const match = macros?.find((m) => m.id === id);
    return match ? `${match.name} (#${id})` : `Macro #${id}`;
  }
  return FUNCTION_LABELS[functionId]
    ?? describeDareuKeyBinding(functionId, data as Parameters<typeof describeDareuKeyBinding>[1]);
}
