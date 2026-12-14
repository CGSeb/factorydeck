import { isJson, jsonOf } from '../git-host/parse.ts';
import {
  type JiraFailure,
  type JiraStatus,
  type JiraTarget,
  UNREACHABLE,
  jiraCheckFailures,
  jiraProjectPath,
  jiraSend,
  jiraStatusesOf,
} from './jira.ts';

export type JiraRead<T> = { status: 'ok'; value: T } | JiraFailure;

export async function readJiraStatuses(
  reader: JiraTarget,
  projectKey: string,
): Promise<JiraRead<JiraStatus[]>> {
  const key = projectKey.toUpperCase();
  const sent = await jiraSend(
    reader,
    { method: 'GET', path: `${jiraProjectPath(key)}/statuses` },
    jiraCheckFailures(key),
  );
  if (!sent.ok) return sent.failure;
  const statuses = jiraStatusesOf(jsonOf(sent.answer.body));
  return statuses === undefined
    ? UNREACHABLE
    : { status: 'ok', value: statuses };
}

export const JIRA_OPTIONS_LIMIT = 1_000;

export interface JiraList<T> {
  path: string;
  pageSize: number;
  query: Record<string, string>;
  itemOf: (value: unknown) => T | null | undefined;
}

interface JiraPage {
  values: unknown[];
  isLast: boolean;
}

function pageOf(body: string): JiraPage | undefined {
  const page = jsonOf(body);
  if (!isJson(page)) return undefined;
  const { values, isLast } = page;
  return Array.isArray(values) && typeof isLast === 'boolean'
    ? { values, isLast }
    : undefined;
}

export async function readJiraList<T>(
  reader: JiraTarget,
  { path, pageSize, query, itemOf }: JiraList<T>,
): Promise<JiraRead<T[]>> {
  const items: T[] = [];
  let startAt = 0;
  for (;;) {
    const sent = await jiraSend(
      reader,
      {
        method: 'GET',
        path,
        query: {
          startAt: String(startAt),
          maxResults: String(pageSize),
          ...query,
        },
      },
      jiraCheckFailures(),
    );
    if (!sent.ok) return sent.failure;
    const page = pageOf(sent.answer.body);
    if (page === undefined) return UNREACHABLE;
    const read = page.values.map((value) => itemOf(value));
    if (read.includes(undefined)) return UNREACHABLE;
    items.push(...read.flatMap((item) => item ?? []));
    const done =
      page.isLast ||
      page.values.length === 0 ||
      items.length >= JIRA_OPTIONS_LIMIT;
    if (done) break;
    startAt += page.values.length;
  }
  return { status: 'ok', value: items.slice(0, JIRA_OPTIONS_LIMIT) };
}
