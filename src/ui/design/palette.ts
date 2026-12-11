import { ORCHESTRATION_ROLE } from '../../features/types.ts';
import { UNASSIGNED_ROLE } from '../../roles/types.ts';

export const CATEGORY_COLORS = [
  '#108178',
  '#c27a12',
  '#c54b30',
  '#3d8bd4',
  '#7c9a5a',
  '#8a6fb8',
  '#b5592b',
  '#2f8f9d',
] as const;

export const PROJECT_COLORS = [
  '#894eef',
  '#cc440d',
  '#3c71cc',
  '#108178',
  '#ba5609',
  '#dc1c6c',
  '#4f800f',
  '#0379b9',
] as const;

export const ORCHESTRATION_COLOR = '#617396';
export const UNASSIGNED_COLOR = '#8a9894';

function cycle(colors: readonly string[], index: number): string {
  const position = Number.isInteger(index) && index > 0 ? index : 0;
  return colors[position % colors.length] ?? colors[0] ?? '';
}

export function categoryColor(index: number): string {
  return cycle(CATEGORY_COLORS, index);
}

export function projectColor(index: number): string {
  return cycle(PROJECT_COLORS, index);
}

export function roleColors(roles: string[]): Map<string, string> {
  const colors = new Map<string, string>();
  let position = 0;
  for (const role of roles) {
    if (colors.has(role)) continue;
    if (role === ORCHESTRATION_ROLE) colors.set(role, ORCHESTRATION_COLOR);
    else if (role === UNASSIGNED_ROLE) colors.set(role, UNASSIGNED_COLOR);
    else colors.set(role, categoryColor(position++));
  }
  return colors;
}

export function projectColors(projects: string[]): Map<string, string> {
  const colors = new Map<string, string>();
  for (const project of projects) {
    if (!colors.has(project)) colors.set(project, projectColor(colors.size));
  }
  return colors;
}
