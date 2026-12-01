import type { LabelChange, LabelEvent } from './types.ts';

function sameLabel(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function labelChanges(
  events: readonly LabelEvent[],
  label: string,
): LabelChange[] {
  return events
    .filter((event) => sameLabel(event.label, label))
    .map(({ added, at }) => ({ added, at }))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}
