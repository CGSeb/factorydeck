import type { TrackerConnection } from './connection-types.ts';

export function byConnectionName(
  left: TrackerConnection,
  right: TrackerConnection,
): number {
  const leftName = left.name.toLowerCase();
  const rightName = right.name.toLowerCase();
  if (leftName !== rightName) return leftName < rightName ? -1 : 1;
  return left.id - right.id;
}
