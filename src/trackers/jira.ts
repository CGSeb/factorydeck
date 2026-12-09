import { isRecord } from './linear.ts';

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

export interface JiraTimer {
  elapsed: Promise<void>;
  clear: () => void;
}

export type JiraClock = (ms: number) => JiraTimer;

export const realJiraClock: JiraClock = (ms) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const elapsed = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  return { elapsed, clear: () => clearTimeout(timer) };
};

export async function askJira(
  transport: JiraTransport,
  request: Omit<JiraRequest, 'signal'>,
  clock: JiraClock = realJiraClock,
  timeoutMs: number = JIRA_TIMEOUT_MS,
): Promise<JiraAnswer | undefined> {
  const controller = new AbortController();
  const timer = clock(timeoutMs);
  const timedOut = timer.elapsed.then(() => {
    controller.abort();
    return undefined;
  });
  try {
    return await Promise.race([
      transport({ ...request, signal: controller.signal }),
      timedOut,
    ]);
  } catch {
    return undefined;
  } finally {
    timer.clear();
  }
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

export function jsonOf(body: string): unknown {
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return undefined;
  }
}

function jsonObject(body: string): Record<string, unknown> | undefined {
  const parsed = jsonOf(body);
  return isRecord(parsed) ? parsed : undefined;
}

export function noJiraProjectFailure(key: string): JiraFailure {
  return {
    status: 'refused',
    error: 'NO_TEAM',
    message: noJiraProject(key),
    field: 'team',
  };
}

export function answerFailure(
  answer: JiraAnswer | undefined,
  projectKey?: string,
): JiraFailure | undefined {
  if (answer === undefined) return UNREACHABLE;
  if (answer.status === 401) return BAD_TOKEN;
  if (
    projectKey !== undefined &&
    (answer.status === 403 || answer.status === 404)
  ) {
    return noJiraProjectFailure(projectKey);
  }
  if (answer.status === 429) return RATE_LIMITED;
  return answer.status === 200 ? undefined : UNREACHABLE;
}

function myselfFailure(
  answer: JiraAnswer | undefined,
): JiraFailure | undefined {
  if (answer === undefined) return UNREACHABLE;
  if (answer.status === 401 || answer.status === 403) return BAD_TOKEN;
  if (answer.status === 429) return RATE_LIMITED;
  if (answer.status !== 200) return UNREACHABLE;
  const myself = jsonObject(answer.body);
  return typeof myself?.['accountId'] === 'string' ? undefined : UNREACHABLE;
}

function projectFailure(
  answer: JiraAnswer | undefined,
  key: string,
): JiraFailure | undefined {
  const failure = answerFailure(answer, key);
  if (failure !== undefined || answer === undefined) return failure;
  const found = jsonObject(answer.body)?.['key'];
  if (typeof found !== 'string') return UNREACHABLE;
  return found === key ? undefined : noJiraProjectFailure(key);
}

export async function checkJiraCredentials(
  transport: JiraTransport,
  credentials: JiraCredentials,
  projectKey: string,
  clock: JiraClock = realJiraClock,
): Promise<JiraCheck> {
  const key = projectKey.toUpperCase();
  const myself = await askJira(
    transport,
    { ...credentials, method: 'GET', path: '/rest/api/3/myself' },
    clock,
  );
  const notMe = myselfFailure(myself);
  if (notMe !== undefined) return notMe;
  const project = await askJira(
    transport,
    {
      ...credentials,
      method: 'GET',
      path: `/rest/api/3/project/${encodeURIComponent(key)}`,
    },
    clock,
  );
  return projectFailure(project, key) ?? { status: 'ok' };
}
