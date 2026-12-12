/** Protocol-independent keyboard action search. */
export function assignmentMatches(entry: { label: string; title?: string }, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const text = `${entry.label} ${entry.title ?? ""}`.toLowerCase();
  return words.every(word => text.includes(word));
}

export function assignmentGroups<E extends { label: string; title?: string }, Id extends string>(
  catalog: readonly { id: Id; label: string; entries: readonly E[] }[],
  category: string, query: string, fallback = true,
): { id: Id; label: string; entries: readonly E[] }[] {
  if (!query.trim()) {
    const group = catalog.find(entry => entry.id === category) ?? (fallback ? catalog[0] : undefined);
    return group ? [group] : [];
  }
  return catalog.map(group => ({ ...group, entries: group.entries.filter(entry => assignmentMatches(entry, query)) }))
    .filter(group => group.entries.length > 0);
}
