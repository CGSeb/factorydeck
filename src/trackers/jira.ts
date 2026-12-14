import { field, isJson, jsonOf, text } from '../git-host/parse.ts';
import {
  type Clock,
  type Deadline,
  realClock,
  withDeadline,
  withinDeadline,
} from './deadline.ts';

export const JIRA_TIMEOUT_MS = 10_000;

export interface JiraRequest {
  site: string;
  email: string;
  token: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  query?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
}

export interface JiraAnswer {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export type JiraTransport = (request: JiraRequest) => Promise<JiraAnswer>;

export function jiraAuthorization(email: string, token: string): string {
  return `Basic ${Buffer.from(`${email}:${token}`, 'utf8').toString('base64')}`;
}

export function jiraUrl(
  site: string,
  path: string,
  query: Record<string, string> = {},
): string {
  const search = Object.entries(query)
    .map(
      ([name, value]) =>
        `${encodeURIComponent(name)}=${encodeURIComponent(value)}`,
    )
    .join('&');
  return `${site}${path}${search === '' ? '' : `?${search}`}`;
}

export function fetchJira(): JiraTransport {
  return async ({ site, email, token, method, path, query, body, signal }) => {
    const response = await fetch(jiraUrl(site, path, query), {
      method,
      headers: {
        authorization: jiraAuthorization(email, token),
        accept: 'application/json',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      redirect: 'manual',
      ...(signal === undefined ? {} : { signal }),
    });
    return {
      status: response.status,
      headers: Object.fromEntries(response.headers.entries()),
      body: await response.text(),
    };
  };
}

export interface JiraCredentials {
  site: string;
  email: string;
  token: string;
}

export type JiraRefusal = 'BAD_TOKEN' | 'NO_TEAM' | 'RATE_LIMITED';

export type JiraCheck =
  | { status: 'ok' }
  | {
      status: 'refused';
      error: JiraRefusal;
      message: string;
      field?: 'token' | 'team';
    }
  | { status: 'unreachable'; error: 'TRACKER_UNREACHABLE'; message: string };

export type JiraFailure = Exclude<JiraCheck, { status: 'ok' }>;

export const BAD_JIRA_TOKEN = 'Jira refused this email and API token.';
export const JIRA_RATE_LIMITED =
  "Jira's rate limit is reached; try again in a few minutes.";
export const JIRA_UNREACHABLE = 'Jira did not answer.';

export function noJiraProject(key: string): string {
  return `Jira has no project ${key} that this account can read.`;
}

export const UNREACHABLE: JiraFailure = {
  status: 'unreachable',
  error: 'TRACKER_UNREACHABLE',
  message: JIRA_UNREACHABLE,
};

const BAD_TOKEN: JiraFailure = {
  status: 'refused',
  error: 'BAD_TOKEN',
  message: BAD_JIRA_TOKEN,
  field: 'token',
};

const RATE_LIMITED: JiraFailure = {
  status: 'refused',
  error: 'RATE_LIMITED',
  message: JIRA_RATE_LIMITED,
};

export function noJiraProjectFailure(key: string): JiraFailure {
  return {
    status: 'refused',
    error: 'NO_TEAM',
    message: noJiraProject(key),
    field: 'team',
  };
}

export function jiraProjectPath(key: string): string {
  return `/rest/api/3/project/${encodeURIComponent(key)}`;
}

export function isJiraSuccess({ status }: JiraAnswer): boolean {
  return status >= 200 && status < 300;
}

export interface JiraTarget {
  transport: JiraTransport;
  credentials: JiraCredentials;
  clock?: Clock;
  timeoutMs?: number;
}

export type JiraCall = Pick<JiraRequest, 'method' | 'path' | 'query' | 'body'>;

/** What a failed request means in the caller's context: `unreachable` when no answer came in time, `of` for an answer, `undefined` when it succeeded. */
export interface JiraFailures<F> {
  unreachable: F;
  of: (answer: JiraAnswer) => F | undefined;
}

export type JiraSent<F> =
  { ok: true; answer: JiraAnswer } | { ok: false; failure: F };

/** Sends one request within `deadline`, or within a deadline of its own of `target.timeoutMs`, and answers the answer or its failure. */
export async function jiraSend<F>(
  { transport, credentials, clock, timeoutMs = JIRA_TIMEOUT_MS }: JiraTarget,
  { method, path, query, body }: JiraCall,
  failures: JiraFailures<F>,
  deadline?: Deadline,
): Promise<JiraSent<F>> {
  const call = (signal: AbortSignal) =>
    transport({
      ...credentials,
      method,
      path,
      ...(query === undefined ? {} : { query }),
      ...(body === undefined ? {} : { body }),
      signal,
    });
  const answer =
    deadline === undefined
      ? await withDeadline(call, timeoutMs, clock)
      : await withinDeadline(deadline, call);
  if (answer === undefined) return { ok: false, failure: failures.unreachable };
  const failure = failures.of(answer);
  return failure === undefined ? { ok: true, answer } : { ok: false, failure };
}

function answerFailure(
  { status }: JiraAnswer,
  projectKey?: string,
): JiraFailure | undefined {
  if (status === 401) return BAD_TOKEN;
  if (projectKey !== undefined && (status === 403 || status === 404)) {
    return noJiraProjectFailure(projectKey);
  }
  if (status === 429) return RATE_LIMITED;
  return status === 200 ? undefined : UNREACHABLE;
}

/** The failures of a check or an options read, a 403 or 404 meaning no project `projectKey` when it is given. */
export function jiraCheckFailures(
  projectKey?: string,
): JiraFailures<JiraFailure> {
  return {
    unreachable: UNREACHABLE,
    of: (answer) => answerFailure(answer, projectKey),
  };
}

function myselfFailure({ status }: JiraAnswer): JiraFailure | undefined {
  if (status === 401 || status === 403) return BAD_TOKEN;
  if (status === 429) return RATE_LIMITED;
  return status === 200 ? undefined : UNREACHABLE;
}

export interface JiraStatus {
  id: string;
  name: string;
  type: string | null;
}

export function jiraStatusOf(value: unknown): JiraStatus | undefined {
  if (!isJson(value) || typeof value['name'] !== 'string') return undefined;
  const type = field(value['statusCategory'], 'key');
  return {
    id: text(value['id']),
    name: value['name'],
    type: typeof type === 'string' ? type : null,
  };
}

/** Reads the answer of the project statuses endpoint, `undefined` when it is not one. */
export function jiraStatusesOf(types: unknown): JiraStatus[] | undefined {
  if (!Array.isArray(types)) return undefined;
  const found: JiraStatus[] = [];
  for (const type of types) {
    const statuses = field(type, 'statuses');
    if (!Array.isArray(statuses)) return undefined;
    for (const value of statuses) {
      const status = jiraStatusOf(value);
      if (status === undefined) return undefined;
      found.push(status);
    }
  }
  return found;
}

export async function checkJiraCredentials(
  transport: JiraTransport,
  credentials: JiraCredentials,
  projectKey: string,
  clock: Clock = realClock,
): Promise<JiraCheck> {
  const key = projectKey.toUpperCase();
  const target: JiraTarget = { transport, credentials, clock };
  const myself = await jiraSend(
    target,
    { method: 'GET', path: '/rest/api/3/myself' },
    { unreachable: UNREACHABLE, of: myselfFailure },
  );
  if (!myself.ok) return myself.failure;
  if (typeof field(jsonOf(myself.answer.body), 'accountId') !== 'string') {
    return UNREACHABLE;
  }
  const project = await jiraSend(
    target,
    { method: 'GET', path: jiraProjectPath(key) },
    jiraCheckFailures(key),
  );
  if (!project.ok) return project.failure;
  const found = field(jsonOf(project.answer.body), 'key');
  if (typeof found !== 'string') return UNREACHABLE;
  return found === key ? { status: 'ok' } : noJiraProjectFailure(key);
}
