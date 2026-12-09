import { type Json, field, isJson, list, text } from '../git-host/parse.ts';
import {
  JIRA_UNREACHABLE,
  type JiraAnswer,
  type JiraClock,
  type JiraCredentials,
  type JiraRequest,
  type JiraTransport,
  askJira,
  jsonOf,
  realJiraClock,
} from './jira.ts';
import { jiraTicketFailure } from './jira-issue-host.ts';

export const JIRA_CLOSE_TIMEOUT_MS = 30_000;
export const MAX_JIRA_CLOSED_TICKETS = 20;

export interface JiraCloseTarget {
  transport: JiraTransport;
  credentials: JiraCredentials;
  clock?: JiraClock;
  timeoutMs?: number;
}

export class JiraCloseFailure extends Error {
  readonly stops: boolean;

  constructor(message: string, stops: boolean) {
    super(message);
    this.stops = stops;
  }
}

export type JiraTicketRead =
  | { kind: 'skip' }
  | { kind: 'unclosable' }
  | { kind: 'move'; transition: string };

function stops(answer: JiraAnswer): boolean {
  const { status } = answer;
  return status === 401 || status === 403 || status === 429 || status >= 500;
}

const unreadable = () => new JiraCloseFailure(JIRA_UNREACHABLE, true);

async function send(
  target: JiraCloseTarget,
  reference: string,
  request: Pick<JiraRequest, 'method' | 'path' | 'query' | 'body'>,
): Promise<JiraAnswer> {
  const answer = await askJira(
    target.transport,
    { ...target.credentials, ...request },
    target.clock ?? realJiraClock,
    target.timeoutMs ?? JIRA_CLOSE_TIMEOUT_MS,
  );
  if (answer === undefined) throw unreadable();
  if (answer.status < 200 || answer.status >= 300) {
    throw new JiraCloseFailure(
      jiraTicketFailure(reference, answer),
      stops(answer),
    );
  }
  return answer;
}

function ticketPath(reference: string, part = ''): string {
  return `/rest/api/3/issue/${encodeURIComponent(reference)}${part}`;
}

interface Status {
  name: string;
  category: string;
}

function statusOf(value: unknown): Status | undefined {
  if (!isJson(value)) return undefined;
  const name = value['name'];
  const category = field(value['statusCategory'], 'key');
  return typeof name === 'string' && typeof category === 'string'
    ? { name, category }
    : undefined;
}

function matches(to: Status | undefined, done: string | null): boolean {
  if (to === undefined) return false;
  return done === null ? to.category === 'done' : to.name === done;
}

function targetOf(transitions: readonly Json[], done: string | null) {
  return transitions.find((transition) =>
    matches(statusOf(transition['to']), done),
  );
}

export async function readJiraTicket(
  target: JiraCloseTarget,
  reference: string,
  done: string | null,
): Promise<JiraTicketRead> {
  const answer = await send(target, reference, {
    method: 'GET',
    path: ticketPath(reference),
    query: { fields: 'status', expand: 'transitions' },
  });
  const parsed = jsonOf(answer.body);
  if (!isJson(parsed)) throw unreadable();
  const key = parsed['key'];
  const status = statusOf(field(parsed['fields'], 'status'));
  const transitions = parsed['transitions'];
  if (typeof key !== 'string' || status === undefined) throw unreadable();
  if (!Array.isArray(transitions)) throw unreadable();
  if (key !== reference) return { kind: 'skip' };
  if (status.category === 'done' || status.name === done) {
    return { kind: 'skip' };
  }
  const found = targetOf(list(transitions), done);
  if (found === undefined) return { kind: 'unclosable' };
  const id = text(found['id']);
  if (id === '') throw unreadable();
  return { kind: 'move', transition: id };
}

export async function transitionJiraTicket(
  target: JiraCloseTarget,
  reference: string,
  transition: string,
): Promise<void> {
  await send(target, reference, {
    method: 'POST',
    path: ticketPath(reference, '/transitions'),
    body: { transition: { id: transition } },
  });
}
