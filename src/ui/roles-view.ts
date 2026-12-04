import type { RoleUsage } from '../roles/types.ts';
import { roleColors } from './design/palette.ts';

export function byTokensDescending<T extends { tokens: number }>(
  rows: readonly T[],
  name: (row: T) => string,
): T[] {
  return [...rows].sort(
    (a, b) => b.tokens - a.tokens || name(a).localeCompare(name(b)),
  );
}

export function colorsOfRoles(
  order: readonly string[],
  roles: readonly RoleUsage[],
): Map<string, string> {
  const configured = new Set(order);
  const others = roles
    .map((row) => row.role)
    .filter((role) => !configured.has(role))
    .sort((a, b) => a.localeCompare(b));
  return roleColors([...order, ...others]);
}
