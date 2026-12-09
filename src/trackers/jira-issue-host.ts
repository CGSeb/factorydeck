import {
  type HostOutcome,
  type IssueComment,
  type IssueHost,
  MAX_COMMENT_BODY,
} from '../git-host/issue-host.ts';
import {
  type Json,
  field,
  isJson,
  list,
  text,
  time,
} from '../git-host/parse.ts';
import {
  JIRA_RATE_LIMITED,
  JIRA_UNREACHABLE,
  type JiraAnswer,
  type JiraClock,
  type JiraCredentials,
  type JiraRequest,
  type JiraTransport,
  jsonOf,
  realJiraClock,
} from './jira.ts';
import { adfFromText, adfToText } from './jira-adf.ts';
import { jiraRefusal, jiraRefused } from './jira-client.ts';
import { BULK_ISSUES_PATH } from './jira-issues.ts';

export const JIRA_TICKET_TIMEOUT_MS = 30_000;
export const JIRA_COMMENT_PAGE = 100;

export const JIRA_TICKET_CREDENTIALS_REFUSED =
  "Jira refused the project's email and API token.";

export function jiraCannotWrite(projectKey: string): string {
  return `The project's Jira account cannot write to ${projectKey}'s tickets.`;
}

export function jiraNoTicket(reference: string): string {
  return `Jira has no ticket ${reference}.`;
}

export function jiraNoTransition(reference: string, status: string): string {
  return `No Jira transition moves ${reference} to ${status}.`;
}

export interface JiraTicketTarget {
  transport: JiraTransport;
  credentials: JiraCredentials;
  reference: string;
  clock?: JiraClock;
  timeoutMs?: number;
}

class JiraTicketFailure extends Error {}

interface Limit {
  signal: AbortSignal;
  elapsed: Promise<undefined>;
  clear: () => void;
}

function limitOf(target: JiraTicketTarget): Limit {
  const controller = new AbortController();
  const timer = (target.clock ?? realJiraClock)(
    target.timeoutMs ?? JIRA_TICKET_TIMEOUT_MS,
  );
  return {
    signal: controller.signal,
    elapsed: timer.elapsed.then(() => {
      controller.abort();
      return undefined;
    }),
    clear: timer.clear,
  };
}

function projectKeyOf(reference: string): string {
  const dash = reference.lastIndexOf('-');
  return dash < 0 ? reference : reference.slice(0, dash);
}

export function jiraTicketFailure(
  reference: string,
  answer: JiraAnswer,
): string {
  const { status } = answer;
  if (status === 401) return JIRA_TICKET_CREDENTIALS_REFUSED;
  if (status === 403) return jiraCannotWrite(projectKeyOf(reference));
  if (status === 404) return jiraNoTicket(reference);
  if (status === 429) return JIRA_RATE_LIMITED;
  if (status < 400 || status >= 500) return JIRA_UNREACHABLE;
  return jiraRefused(jiraRefusal(answer));
}

type Sent = Pick<JiraRequest, 'method' | 'path' | 'query' | 'body'>;

async function send(
  target: JiraTicketTarget,
  limit: Limit,
  request: Sent,
): Promise<JiraAnswer> {
  let answer: JiraAnswer | undefined;
  if (!limit.signal.aborted) {
    try {
      answer = await Promise.race([
        target.transport({
          ...target.credentials,
          ...request,
          signal: limit.signal,
        }),
        limit.elapsed,
      ]);
    } catch {
      answer = undefined;
    }
  }
  if (answer === undefined) throw new JiraTicketFailure(JIRA_UNREACHABLE);
  if (answer.status < 200 || answer.status >= 300) {
    throw new JiraTicketFailure(jiraTicketFailure(target.reference, answer));
  }
  return answer;
}

async function read(
  target: JiraTicketTarget,
  limit: Limit,
  request: Sent,
): Promise<Json> {
  const parsed = jsonOf((await send(target, limit, request)).body);
  if (!isJson(parsed)) throw new JiraTicketFailure(JIRA_UNREACHABLE);
  return parsed;
}

async function within<T>(
  target: JiraTicketTarget,
  run: (limit: Limit) => Promise<T>,
): Promise<T> {
  const limit = limitOf(target);
  try {
    return await run(limit);
  } finally {
    limit.clear();
  }
}

async function outcome<T>(run: () => Promise<T>): Promise<HostOutcome<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (error) {
    if (error instanceof JiraTicketFailure) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

function ticketPath(target: JiraTicketTarget, part = ''): string {
  return `/rest/api/3/issue/${encodeURIComponent(target.reference)}${part}`;
}

const DIGITS = /^[0-9]+$/;

function commentUrl(target: JiraTicketTarget, id: string): string {
  return `${target.credentials.site}/browse/${target.reference}?focusedCommentId=${id}`;
}

const PEOPLE = new Set(['atlassian', 'customer']);

function authorOf(author: unknown): string | null {
  if (!PEOPLE.has(text(field(author, 'accountType')))) return null;
  const name = text(field(author, 'displayName'));
  return name === '' ? null : name;
}

function commentOf(target: JiraTicketTarget, row: Json): IssueComment[] {
  const id = row['id'];
  const createdAt = time(row['created']);
  if (typeof id !== 'string' || !DIGITS.test(id) || createdAt === null) {
    return [];
  }
  const visibility = row['visibility'];
  if (visibility !== undefined && visibility !== null) return [];
  if (row['jsdPublic'] === false) return [];
  return [
    {
      url: commentUrl(target, id),
      author: authorOf(row['author']),
      createdAt,
      body: adfToText(row['body']).slice(0, MAX_COMMENT_BODY),
    },
  ];
}

function countOf(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new JiraTicketFailure(JIRA_UNREACHABLE);
  }
  return value;
}

async function comments(
  target: JiraTicketTarget,
  limit: Limit,
): Promise<IssueComment[]> {
  const found: IssueComment[] = [];
  let startAt = 0;
  for (;;) {
    const page = await read(target, limit, {
      method: 'GET',
      path: ticketPath(target, '/comment'),
      query: {
        orderBy: 'created',
        startAt: String(startAt),
        maxResults: String(JIRA_COMMENT_PAGE),
      },
    });
    const rows = page['comments'];
    if (!Array.isArray(rows)) throw new JiraTicketFailure(JIRA_UNREACHABLE);
    const total = countOf(page['total']);
    found.push(
      ...rows.flatMap((row) => (isJson(row) ? commentOf(target, row) : [])),
    );
    startAt += rows.length;
    if (rows.length === 0 || startAt >= total) return found;
  }
}

async function post(
  target: JiraTicketTarget,
  limit: Limit,
  body: string,
): Promise<string> {
  const answer = await read(target, limit, {
    method: 'POST',
    path: ticketPath(target, '/comment'),
    body: { body: adfFromText(body) },
  });
  const id = answer['id'];
  if (typeof id !== 'string' || !DIGITS.test(id)) {
    throw new JiraTicketFailure(JIRA_UNREACHABLE);
  }
  return commentUrl(target, id);
}

async function statusOf(target: JiraTicketTarget): Promise<string> {
  const answer = await within(target, (limit) =>
    read(target, limit, {
      method: 'POST',
      path: BULK_ISSUES_PATH,
      body: { issueIdsOrKeys: [target.reference], fields: ['status'] },
    }),
  );
  if (!Array.isArray(answer['issues'])) {
    throw new JiraTicketFailure(JIRA_UNREACHABLE);
  }
  const ticket = list(answer['issues']).find(
    (issue) => issue['key'] === target.reference,
  );
  if (ticket === undefined) {
    throw new JiraTicketFailure(jiraNoTicket(target.reference));
  }
  return text(field(field(ticket['fields'], 'status'), 'name'));
}

async function transitionTo(
  target: JiraTicketTarget,
  status: string,
): Promise<string> {
  const answer = await within(target, (limit) =>
    read(target, limit, {
      method: 'GET',
      path: ticketPath(target, '/transitions'),
    }),
  );
  if (!Array.isArray(answer['transitions'])) {
    throw new JiraTicketFailure(JIRA_UNREACHABLE);
  }
  const transition = list(answer['transitions']).find(
    (each) => field(each['to'], 'name') === status,
  );
  const id = text(transition?.['id']);
  if (transition === undefined) {
    throw new JiraTicketFailure(jiraNoTransition(target.reference, status));
  }
  if (id === '') throw new JiraTicketFailure(JIRA_UNREACHABLE);
  return id;
}

async function move(target: JiraTicketTarget, to: string): Promise<null> {
  if ((await statusOf(target)) === to) return null;
  const id = await transitionTo(target, to);
  await within(target, (limit) =>
    send(target, limit, {
      method: 'POST',
      path: ticketPath(target, '/transitions'),
      body: { transition: { id } },
    }),
  );
  return null;
}

export function jiraIssueHost(target: JiraTicketTarget): IssueHost {
  return {
    comments: () =>
      outcome(() => within(target, (limit) => comments(target, limit))),
    post: (body) =>
      outcome(() => within(target, (limit) => post(target, limit, body))),
    moveLabels: (_from, to) => outcome(() => move(target, to)),
  };
}
