import { isM484ManagedOrdinaryAction, REDRAGON_K721WRB_LAYOUT, type M484OrdinaryAction } from "@openmouse/keyboard-protocol/redragon";
import { assignmentGroups } from "../../../shared/assignment-search.ts";

/** Shared physical-key and extended function-key catalog for ordinary and advanced assignments. */
export const m484KeyboardUsages = [
  ...REDRAGON_K721WRB_LAYOUT.keys.flatMap(key => key.factoryUsage === null ? []
    : [{ value: key.factoryUsage, label: key.label, code: key.code }]),
  ...Array.from({ length: 12 }, (_, i) => ({ value: 0x68 + i, label: `F${13 + i}`, code: `F${13 + i}` })),
];

export const m484AssignmentCategories = [
  "letters", "numbers", "function", "symbols", "navigation", "modifiers", "media", "mouse", "other",
] as const;
export type M484AssignmentCategory = typeof m484AssignmentCategories[number];

export interface M484AssignmentOption {
  value: string;
  label: string;
  action: M484OrdinaryAction;
}

export function m484AssignmentCategory(action: M484OrdinaryAction): M484AssignmentCategory | null {
  if (!isM484ManagedOrdinaryAction(action)) return null;
  if (action.kind === "disabled") return "other";
  if (action.kind === "media") return "media";
  if (action.kind === "wheel" || action.kind === "mouse") return "mouse";
  if (action.kind !== "keyboard") return null;
  const usage = action.usage;
  if (usage >= 0x04 && usage <= 0x1d) return "letters";
  if (usage >= 0x1e && usage <= 0x27) return "numbers";
  if ((usage >= 0x3a && usage <= 0x45) || (usage >= 0x68 && usage <= 0x73)) return "function";
  if (usage >= 0xe0 && usage <= 0xe7) return "modifiers";
  if (usage >= 0x2d && usage <= 0x38) return "symbols";
  if ((usage >= 0x28 && usage <= 0x2c) || (usage >= 0x46 && usage <= 0x52)) return "navigation";
  return "other";
}

/** Only supported outputs, with duplicate labels for one binding collapsed. */
export function m484AssignmentCatalog(options: readonly M484AssignmentOption[]) {
  const seen = new Set<string>();
  const entries = options.filter(option => {
    if (m484AssignmentCategory(option.action) === null || seen.has(option.value)) return false;
    seen.add(option.value);
    return true;
  });
  return m484AssignmentCategories.map(id => ({ id, label: id, entries: entries.filter(option => m484AssignmentCategory(option.action) === id) }))
    .filter(group => group.entries.length > 0);
}

export function groupM484Assignments(options: readonly M484AssignmentOption[], category: M484AssignmentCategory, query: string) {
  return assignmentGroups(m484AssignmentCatalog(options), category, query, false);
}
