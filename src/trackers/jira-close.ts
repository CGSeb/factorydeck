import {
  type Json,
  field,
  isJson,
  jsonOf,
  list,
  text,
} from '../git-host/parse.ts';
import {
  JIRA_UNREACHABLE,
  type JiraAnswer,
  type JiraCall,
  type JiraStatus,
  type JiraTarget,
  isJiraSuccess,
  jiraSend,
  jiraStatusOf,
} from './jira.ts';
import { jiraTicketFailure } from './jira-issue-host.ts';

export const JIRA_CLOSE_TIMEOUT_MS = 30_000;
export const MAX_JIRA_CLOSED_TICKETS = 20;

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
  target: JiraTarget,
  reference: string,
  request: JiraCall,
): Promise<JiraAnswer> {
  const sent = await jiraSend(
    { timeoutMs: JIRA_CLOSE_TIMEOUT_MS, ...target },
    request,
    {
      unreachable: unreadable(),
      of: (answer) =>
        isJiraSuccess(answer)
          ? undefined
          : new JiraCloseFailure(
              jiraTicketFailure(reference, answer),
              stops(answer),
            ),
    },
  );
  if (!sent.ok) throw sent.failure;
  return sent.answer;
}

function ticketPath(reference: string, part = ''): string {
  return `/rest/api/3/issue/${encodeURIComponent(reference)}${part}`;
}

function statusOf(value: unknown): JiraStatus | undefined {
  const status = jiraStatusOf(value);
  return status?.type === null ? undefined : status;
}

function matches(to: JiraStatus | undefined, done: string | null): boolean {
  if (to === undefined) return false;
  return done === null ? to.type === 'done' : to.name === done;
}

function targetOf(transitions: readonly Json[], done: string | null) {
  return transitions.find((transition) =>
    matches(statusOf(transition['to']), done),
  );
}

export async function readJiraTicket(
  target: JiraTarget,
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
  if (status.type === 'done' || status.name === done) {
    return { kind: 'skip' };
  }
  const found = targetOf(list(transitions), done);
  if (found === undefined) return { kind: 'unclosable' };
  const id = text(found['id']);
  if (id === '') throw unreadable();
  return { kind: 'move', transition: id };
}

export async function transitionJiraTicket(
  target: JiraTarget,
  reference: string,
  transition: string,
): Promise<void> {
  await send(target, reference, {
    method: 'POST',
    path: ticketPath(reference, '/transitions'),
    body: { transition: { id: transition } },
  });
}
