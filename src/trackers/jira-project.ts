import {
  type JiraClock,
  type JiraCredentials,
  type JiraFailure,
  type JiraTransport,
  UNREACHABLE,
  answerFailure,
  askJira,
  jsonOf,
  realJiraClock,
} from './jira.ts';
import { isRecord } from './linear.ts';

export interface JiraReader {
  transport: JiraTransport;
  credentials: JiraCredentials;
  clock?: JiraClock;
}

export interface JiraStatus {
  name: string;
  type: string | null;
}

export type JiraRead<T> = { status: 'ok'; value: T } | JiraFailure;

function ask(
  reader: JiraReader,
  path: string,
  query?: Record<string, string>,
): ReturnType<typeof askJira> {
  return askJira(
    reader.transport,
    {
      ...reader.credentials,
      method: 'GET',
      path,
      ...(query === undefined ? {} : { query }),
    },
    reader.clock ?? realJiraClock,
  );
}

function statusOf(value: unknown): JiraStatus | undefined {
  if (!isRecord(value) || typeof value['name'] !== 'string') return undefined;
  const category = value['statusCategory'];
  const key = isRecord(category) ? category['key'] : undefined;
  return { name: value['name'], type: typeof key === 'string' ? key : null };
}

function statusesOf(body: string): JiraStatus[] | undefined {
  const types = jsonOf(body);
  if (!Array.isArray(types)) return undefined;
  const found: JiraStatus[] = [];
  for (const type of types) {
    const statuses = isRecord(type) ? type['statuses'] : undefined;
    if (!Array.isArray(statuses)) return undefined;
    for (const value of statuses) {
      const status = statusOf(value);
      if (status === undefined) return undefined;
      found.push(status);
    }
  }
  return found;
}

export async function readJiraStatuses(
  reader: JiraReader,
  projectKey: string,
): Promise<JiraRead<JiraStatus[]>> {
  const key = projectKey.toUpperCase();
  const answer = await ask(
    reader,
    `/rest/api/3/project/${encodeURIComponent(key)}/statuses`,
  );
  const failure = answerFailure(answer, key);
  if (failure !== undefined || answer === undefined) {
    return failure ?? UNREACHABLE;
  }
  const statuses = statusesOf(answer.body);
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
  if (!isRecord(page)) return undefined;
  const { values, isLast } = page;
  return Array.isArray(values) && typeof isLast === 'boolean'
    ? { values, isLast }
    : undefined;
}

export async function readJiraList<T>(
  reader: JiraReader,
  { path, pageSize, query, itemOf }: JiraList<T>,
): Promise<JiraRead<T[]>> {
  const items: T[] = [];
  let startAt = 0;
  for (;;) {
    const answer = await ask(reader, path, {
      startAt: String(startAt),
      maxResults: String(pageSize),
      ...query,
    });
    const failure = answerFailure(answer);
    if (failure !== undefined || answer === undefined) {
      return failure ?? UNREACHABLE;
    }
    const page = pageOf(answer.body);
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
