import { field, isJson, list, text } from '../git-host/parse.ts';
import type { MilestoneRecord } from '../git-host/types.ts';
import { JIRA_UNREACHABLE } from './jira.ts';
import { type JiraClient, JiraReadFailure } from './jira-client.ts';

export const JIRA_VERSION_PAGE_SIZE = 50;
export const MAX_VERSION_ID = 2_147_483_647;

export interface JiraVersion {
  id: number;
  name: string;
  open: boolean;
  releaseDate: string | null;
}

export function versionsPath(key: string): string {
  return `/rest/api/3/project/${encodeURIComponent(key)}/version`;
}

function versionId(value: unknown): number | undefined {
  const digits = typeof value === 'number' ? String(value) : text(value).trim();
  if (!/^[0-9]{1,10}$/.test(digits)) return undefined;
  const id = Number(digits);
  return id > 0 && id <= MAX_VERSION_ID ? id : undefined;
}

export function releaseDateOf(value: unknown): string | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(value));
  if (day === null) return null;
  const at = new Date(`${day[0]}T00:00:00Z`);
  return Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== day[0]
    ? null
    : day[0];
}

export function jiraVersion(value: unknown): JiraVersion | undefined {
  if (!isJson(value)) return undefined;
  const id = versionId(value['id']);
  if (id === undefined) return undefined;
  return {
    id,
    name: text(value['name']),
    open: value['released'] !== true && value['archived'] !== true,
    releaseDate: releaseDateOf(value['releaseDate']),
  };
}

function byCodeUnit(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function soonestOpen(left: JiraVersion, right: JiraVersion): number {
  if (left.releaseDate !== right.releaseDate) {
    if (left.releaseDate === null) return 1;
    if (right.releaseDate === null) return -1;
    return byCodeUnit(left.releaseDate, right.releaseDate);
  }
  return byCodeUnit(left.name, right.name);
}

function latestClosed(left: JiraVersion, right: JiraVersion): number {
  if (left.releaseDate !== right.releaseDate) {
    if (left.releaseDate === null) return 1;
    if (right.releaseDate === null) return -1;
    return byCodeUnit(right.releaseDate, left.releaseDate);
  }
  return byCodeUnit(right.name, left.name);
}

export function fixVersionMilestone(fixVersions: unknown): number | null {
  const versions = list(fixVersions).flatMap(
    (value) => jiraVersion(value) ?? [],
  );
  const open = versions.filter((version) => version.open);
  const [chosen] =
    open.length > 0 ? open.sort(soonestOpen) : versions.sort(latestClosed);
  return chosen?.id ?? null;
}

function versionMilestone(version: JiraVersion): MilestoneRecord {
  return {
    id: version.id,
    title: version.name,
    state: version.open ? 'open' : 'closed',
    dueOn: version.releaseDate,
  };
}

function versionsPage(value: unknown): { values: unknown[]; last: boolean } {
  const values = field(value, 'values');
  const last = field(value, 'isLast');
  if (!Array.isArray(values) || typeof last !== 'boolean') {
    throw new JiraReadFailure(JIRA_UNREACHABLE);
  }
  return { values, last };
}

export async function projectVersions(
  client: JiraClient,
  key: string,
): Promise<MilestoneRecord[]> {
  const found = new Map<number, MilestoneRecord>();
  let startAt = 0;
  let last = false;
  while (!last) {
    const page = versionsPage(
      await client.read({
        method: 'GET',
        path: versionsPath(key),
        query: {
          startAt: String(startAt),
          maxResults: String(JIRA_VERSION_PAGE_SIZE),
          orderBy: 'sequence',
        },
      }),
    );
    for (const value of page.values) {
      const version = jiraVersion(value);
      if (version !== undefined && !found.has(version.id)) {
        found.set(version.id, versionMilestone(version));
      }
    }
    last = page.last || page.values.length === 0;
    startAt += page.values.length;
  }
  return [...found.values()];
}
