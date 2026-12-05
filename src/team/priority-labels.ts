export const MAX_PRIORITY_LABELS = 10;
export const MAX_PRIORITY_LABEL_LENGTH = 50;

export function priorityLabels(entries: readonly string[]): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    for (const piece of entry.split(',')) {
      const label = piece.trim();
      const key = label.toLowerCase();
      if (label === '' || seen.has(key)) continue;
      seen.add(key);
      found.push(label);
    }
  }
  return found;
}

export function priorityOf(
  labels: readonly string[],
  priority: readonly string[],
): number {
  const held = new Set(labels.map((label) => label.toLowerCase()));
  const index = priority.findIndex((label) => held.has(label.toLowerCase()));
  return index === -1 ? priority.length : index;
}
