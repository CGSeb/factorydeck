import type { TokenCounts } from '../overview/types.ts';
import type { RoleUsage } from '../roles/types.ts';
import { categoryColor, roleColors } from './design/palette.ts';
import { MISSING, formatTokens } from './format.ts';
import {
  type ProjectOption,
  UNASSIGNED_PROJECT,
  projectText,
} from '../projects/label.ts';
import { withProject } from './project-param.ts';
import { projectLabel } from './ProjectSelect.tsx';
import { projectSettingsPath } from './projects-view.ts';

export const EACH_PROJECT_RULES = 'Rules of each project';

export function roleSourceText(
  project: string | undefined,
  projects: ProjectOption[],
): string {
  return project === undefined
    ? EACH_PROJECT_RULES
    : `Rules of ${projectLabel(project, projects)}`;
}

export function roleSourceTitle(
  project: string | undefined,
  projects: ProjectOption[],
): string | undefined {
  const option = projects.find((candidate) => candidate.project === project);
  if (option === undefined) return undefined;
  const { text, title } = projectText(option.project, option.name);
  return text === option.name ? undefined : title?.split('\n')[0];
}

export function roleSourceSettings(
  project: string | undefined,
): string | undefined {
  return project === undefined || project === UNASSIGNED_PROJECT
    ? undefined
    : withProject(projectSettingsPath(project), project);
}

export interface RoleTotals {
  threads: number;
  apiCalls: number;
  tokens: number;
  tokenCounts: TokenCounts;
  costUsd: number | null;
}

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

/** Colours models in the order given, most tokens first. */
export function colorsOfModels(
  models: readonly { model: string }[],
): Map<string, string> {
  return new Map(
    models.map((row, index) => [row.model, categoryColor(index)] as const),
  );
}

export function tokensPerThread({ tokens, threads }: RoleUsage): string {
  return threads > 0 ? formatTokens(Math.round(tokens / threads)) : MISSING;
}

export function roleTotals(roles: readonly RoleUsage[]): RoleTotals {
  const totals: RoleTotals = {
    threads: 0,
    apiCalls: 0,
    tokens: 0,
    tokenCounts: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    costUsd: null,
  };
  for (const row of roles) {
    totals.threads += row.threads;
    totals.apiCalls += row.apiCalls;
    totals.tokens += row.tokens;
    totals.tokenCounts.input += row.tokenCounts.input;
    totals.tokenCounts.output += row.tokenCounts.output;
    totals.tokenCounts.cacheRead += row.tokenCounts.cacheRead;
    totals.tokenCounts.cacheWrite += row.tokenCounts.cacheWrite;
    if (row.costUsd !== null) {
      totals.costUsd = (totals.costUsd ?? 0) + row.costUsd;
    }
  }
  return totals;
}
