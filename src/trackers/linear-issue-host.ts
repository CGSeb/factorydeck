import {
  type HostOutcome,
  type IssueComment,
  type IssueHost,
  MAX_COMMENT_BODY,
} from '../git-host/issue-host.ts';
import {
  type Json,
  field,
  list,
  text,
  time,
  isJson,
} from '../git-host/parse.ts';
import {
  LINEAR_KEY_REFUSED,
  LINEAR_PAGE_SIZE,
  LinearFailure,
  linearTeamGone,
} from './linear-client.ts';
import { PAGE_INFO, pageOf } from './linear-pages.ts';
import {
  LINEAR_UNREACHABLE,
  LINEAR_RATE_LIMITED,
  type LinearAnswer,
  type LinearTransport,
  askLinear,
  refusalOf,
} from './linear.ts';

export const LINEAR_TICKET_TIMEOUT_MS = 30_000;

export function linearCannotWrite(team: string): string {
  return `The project's Linear API key cannot write to ${team}'s tickets.`;
}

export function linearNoTicket(reference: string): string {
  return `Linear has no ticket ${reference}.`;
}

export function linearNoStatus(team: string, status: string): string {
  return `Linear team ${team} has no status ${status}.`;
}

export const ISSUE_COMMENTS_QUERY = [
  'query FactoryDeckIssueComments($id: String!, $first: Int!, $after: String) {',
  `  issue(id: $id) { comments(first: $first, after: $after) { nodes { url body createdAt user { displayName } } ${PAGE_INFO} } }`,
  '}',
].join('\n');

export const COMMENT_CREATE_MUTATION = [
  'mutation FactoryDeckCommentCreate($issue: String!, $body: String!) {',
  '  commentCreate(input: { issueId: $issue, body: $body }) { success comment { url } }',
  '}',
].join('\n');

export const TEAM_STATUSES_QUERY = [
  'query FactoryDeckTeamStatuses($team: String!) {',
  '  teams(filter: { key: { eq: $team } }, first: 1) { nodes { states(first: 250) { nodes { id name } } } }',
  '}',
].join('\n');

export const ISSUE_STATE_MUTATION = [
  'mutation FactoryDeckIssueState($id: String!, $state: String!) {',
  '  issueUpdate(id: $id, input: { stateId: $state }) { success }',
  '}',
].join('\n');

export interface LinearTicket {
  transport: LinearTransport;
  key: string;
  team: string;
  reference: string;
  timeoutMs?: number;
}

interface Request {
  query: string;
  variables: Json;
  timeoutMs: number;
  write: boolean;
}

function errorsOf(body: unknown): Json[] {
  return isJson(body) ? list(body['errors']) : [];
}

function failureOf(
  ticket: LinearTicket,
  answer: LinearAnswer | undefined,
  write: boolean,
): string | undefined {
  if (answer === undefined) return LINEAR_UNREACHABLE;
  const refusal = refusalOf(answer);
  if (refusal?.error === 'BAD_TOKEN') return LINEAR_KEY_REFUSED;
  if (refusal?.error === 'RATE_LIMITED') return LINEAR_RATE_LIMITED;
  const errors = errorsOf(answer.body);
  const codes = errors.map((error) => field(error['extensions'], 'code'));
  if (write && codes.includes('FORBIDDEN')) {
    return linearCannotWrite(ticket.team);
  }
  const [first] = errors;
  if (first !== undefined) {
    const message = text(first['message']).trim();
    if (/^entity not found/i.test(message)) {
      return linearNoTicket(ticket.reference);
    }
    return message === '' ? LINEAR_UNREACHABLE : message;
  }
  return undefined;
}

async function ask(ticket: LinearTicket, request: Request): Promise<Json> {
  const answer = await askLinear(
    ticket.transport,
    { key: ticket.key, query: request.query, variables: request.variables },
    request.timeoutMs,
  );
  const failure = failureOf(ticket, answer, request.write);
  if (failure !== undefined) throw new LinearFailure(failure);
  const data = isJson(answer?.body) ? answer.body['data'] : undefined;
  if (answer?.status !== 200 || !isJson(data)) {
    throw new LinearFailure(LINEAR_UNREACHABLE);
  }
  return data;
}

async function outcome<T>(run: () => Promise<T>): Promise<HostOutcome<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (error) {
    if (error instanceof LinearFailure) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

function commentOf(node: Json): IssueComment[] {
  const createdAt = time(node['createdAt']);
  if (createdAt === null) return [];
  const author = text(field(node['user'], 'displayName'));
  return [
    {
      url: text(node['url']),
      author: author === '' ? null : author,
      createdAt,
      body: text(node['body']).slice(0, MAX_COMMENT_BODY),
    },
  ];
}

function timeoutOf(ticket: LinearTicket): number {
  return ticket.timeoutMs ?? LINEAR_TICKET_TIMEOUT_MS;
}

async function comments(ticket: LinearTicket): Promise<IssueComment[]> {
  const deadline = Date.now() + timeoutOf(ticket);
  const found: IssueComment[] = [];
  let after: string | null = null;
  do {
    const left = deadline - Date.now();
    if (left <= 0) throw new LinearFailure(LINEAR_UNREACHABLE);
    const data = await ask(ticket, {
      query: ISSUE_COMMENTS_QUERY,
      variables: { id: ticket.reference, first: LINEAR_PAGE_SIZE, after },
      timeoutMs: left,
      write: false,
    });
    if (!isJson(data['issue'])) {
      throw new LinearFailure(linearNoTicket(ticket.reference));
    }
    const page = pageOf(data['issue']['comments']);
    found.push(...page.nodes.flatMap(commentOf));
    after = page.next;
  } while (after !== null);
  return found.sort((a, b) =>
    a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0,
  );
}

async function post(ticket: LinearTicket, body: string): Promise<string> {
  const data = await ask(ticket, {
    query: COMMENT_CREATE_MUTATION,
    variables: { issue: ticket.reference, body },
    timeoutMs: timeoutOf(ticket),
    write: true,
  });
  const url = text(field(field(data['commentCreate'], 'comment'), 'url'));
  if (url === '') throw new LinearFailure(LINEAR_UNREACHABLE);
  return url;
}

async function statusId(ticket: LinearTicket, name: string): Promise<string> {
  const data = await ask(ticket, {
    query: TEAM_STATUSES_QUERY,
    variables: { team: ticket.team },
    timeoutMs: timeoutOf(ticket),
    write: true,
  });
  const [team] = list(field(data['teams'], 'nodes'));
  if (team === undefined) throw new LinearFailure(linearTeamGone(ticket.team));
  const state = list(field(team['states'], 'nodes')).find(
    (node) => text(node['name']) === name,
  );
  const id = text(state?.['id']);
  if (id === '') throw new LinearFailure(linearNoStatus(ticket.team, name));
  return id;
}

async function move(ticket: LinearTicket, to: string): Promise<null> {
  const state = await statusId(ticket, to);
  const data = await ask(ticket, {
    query: ISSUE_STATE_MUTATION,
    variables: { id: ticket.reference, state },
    timeoutMs: timeoutOf(ticket),
    write: true,
  });
  if (field(data['issueUpdate'], 'success') !== true) {
    throw new LinearFailure(LINEAR_UNREACHABLE);
  }
  return null;
}

export function linearIssueHost(ticket: LinearTicket): IssueHost {
  return {
    comments: () => outcome(() => comments(ticket)),
    post: (body) => outcome(() => post(ticket, body)),
    moveLabels: (_from, to) => outcome(() => move(ticket, to)),
  };
}
