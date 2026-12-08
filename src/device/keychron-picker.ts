import { keychronKeycodeCatalog } from "@openmouse/keyboard-protocol/keychron";
import type { KeychronCatalogCategory, KeychronCatalogEntry, KeychronKeycodeContext } from "@openmouse/keyboard-protocol/keychron";
import { assignmentGroups, assignmentMatches } from "../shared/assignment-search.ts";

export type PickerGroup = Pick<KeychronCatalogCategory, "id" | "label"> & { entries: readonly KeychronCatalogEntry[] };

/** The keycodes this board's firmware can be set to, grouped for the picker. */
export function pickerCatalog(context: Required<KeychronKeycodeContext>, layerCount: number): KeychronCatalogCategory[] {
  return keychronKeycodeCatalog({ ...context, layerCount });
}

/** Every search word must appear in the entry's label or title, ignoring case. */
export function entryMatches(entry: KeychronCatalogEntry, query: string): boolean {
  return assignmentMatches(entry, query);
}

/**
 * What the picker lists. With a search, every category is searched and only
 * those with hits are shown; without one, the chosen category is shown.
 */
export function pickerGroups(catalog: readonly KeychronCatalogCategory[], categoryId: string, query: string): PickerGroup[] {
  return assignmentGroups(catalog, categoryId, query);
}
