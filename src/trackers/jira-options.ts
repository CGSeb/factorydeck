import { TEAM_KEY } from './connection-fields.ts';
import { isJson } from '../git-host/parse.ts';
import { type JiraStatus, type JiraTarget, UNREACHABLE } from './jira.ts';
import {
  type JiraRead,
  readJiraList,
  readJiraStatuses,
} from './jira-project.ts';
import type { LinearOptions } from './linear-options.ts';

export const JIRA_PROJECT_PAGE = 100;
export const JIRA_LABEL_PAGE = 1_000;

type Team = LinearOptions['teams'][number];

function teamOf(value: unknown): Team | null | undefined {
  if (!isJson(value)) return undefined;
  const { key, name } = value;
  if (typeof key !== 'string' || typeof name !== 'string') return undefined;
  return TEAM_KEY.test(key) ? { key, name } : null;
}

function labelOf(value: unknown): { name: string } | undefined {
  return typeof value === 'string' ? { name: value } : undefined;
}

function compareNames(left: string, right: string): number {
  return left.localeCompare(right, 'en', { sensitivity: 'base' });
}

function byName<T extends { name: string }>(items: T[]): T[] {
  return items.sort((left, right) => compareNames(left.name, right.name));
}

function teamsByName(teams: Team[]): Team[] {
  return teams.sort(
    (left, right) =>
      compareNames(left.name, right.name) ||
      (left.key < right.key ? -1 : left.key > right.key ? 1 : 0),
  );
}

function statesOf(statuses: JiraStatus[]): LinearOptions['states'] | undefined {
  const states = new Map<string, string>();
  for (const { name, type } of statuses) {
    if (type === null) return undefined;
    if (!states.has(name)) states.set(name, type);
  }
  return byName([...states].map(([name, type]) => ({ name, type })));
}

export async function readJiraOptions(
  reader: JiraTarget,
  projectKey: string,
): Promise<JiraRead<LinearOptions>> {
  const teams = await readJiraList(reader, {
    path: '/rest/api/3/project/search',
    pageSize: JIRA_PROJECT_PAGE,
    query: { orderBy: 'key' },
    itemOf: teamOf,
  });
  if (teams.status !== 'ok') return teams;
  const labels = await readJiraList(reader, {
    path: '/rest/api/3/label',
    pageSize: JIRA_LABEL_PAGE,
    query: {},
    itemOf: labelOf,
  });
  if (labels.status !== 'ok') return labels;
  const statuses = await readJiraStatuses(reader, projectKey);
  if (statuses.status !== 'ok') return statuses;
  const states = statesOf(statuses.value);
  if (states === undefined) return UNREACHABLE;
  return {
    status: 'ok',
    value: {
      teams: teamsByName(teams.value),
      projects: [],
      labels: byName(labels.value),
      states,
    },
  };
}
