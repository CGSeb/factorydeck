import { z } from 'zod';
import type { FakeJira, FakeJiraData } from './fake-jira.ts';
import {
  type FakeAnswer,
  type FakeJiraTicket,
  type FakeJiraTicketData,
  failure,
  findTicket,
  issueJson,
  projectOf,
  record,
  statusOf,
} from './fake-jira-tickets.ts';

export const FakeJiraTransitionSchema = z.object({
  id: z.string(),
  name: z.string(),
  to: z.string(),
});

export const FakeJiraWorkflowSchema = z
  .record(z.string(), z.array(FakeJiraTransitionSchema))
  .default({});

export type FakeJiraWorkflow = z.input<typeof FakeJiraWorkflowSchema>;

const ISSUE_PATH = /^\/rest\/api\/3\/issue\/([^/]+)$/;
const TICKET_PATH = /^\/rest\/api\/3\/issue\/([^/]+)\/(comment|transitions)$/;
const COMMENT_PAGE = 100;
const FIRST_ID = 10_000;

export const FAKE_JIRA_AUTHOR = 'FactoryDeck';

export function jiraTime(at: Date): string {
  return at.toISOString().replace('Z', '+0000');
}

function count(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return value !== undefined && Number.isSafeInteger(parsed) && parsed >= 0
    ? parsed
    : fallback;
}

function commentJson(comment: FakeJiraTicket['comments'][number]): unknown {
  return {
    id: comment.id,
    author:
      comment.author === null
        ? undefined
        : {
            accountId: `account-${comment.author}`,
            displayName: comment.author,
            accountType: comment.accountType,
          },
    body: comment.body,
    created: comment.created,
    updated: comment.created,
  };
}

function commentsAnswer(
  ticket: FakeJiraTicket,
  query: Record<string, string>,
): FakeAnswer {
  const startAt = count(query['startAt'], 0);
  const maxResults = Math.min(
    count(query['maxResults'], COMMENT_PAGE),
    COMMENT_PAGE,
  );
  return {
    status: 200,
    body: {
      startAt,
      maxResults,
      total: ticket.comments.length,
      comments: ticket.comments
        .slice(startAt, startAt + maxResults)
        .map(commentJson),
    },
  };
}

function nextId(values: readonly string[]): string {
  const numbers = values.filter((id) => /^[0-9]+$/.test(id)).map(Number);
  return String(Math.max(FIRST_ID, ...numbers) + 1);
}

function rawTicket(
  input: FakeJiraData,
  ticket: FakeJiraTicket,
): FakeJiraTicketData {
  const raw = input.tickets?.find(({ id }) => id === ticket.id);
  if (raw === undefined) throw new Error(`No fake Jira ticket ${ticket.id}`);
  return raw;
}

function postComment(
  data: FakeJira,
  input: FakeJiraData,
  ticket: FakeJiraTicket,
  { body, now }: { body: unknown; now: Date },
): FakeAnswer {
  const adf = record(body)['body'];
  if (record(adf)['type'] !== 'doc') {
    return failure(400, 'Comment body is not valid.');
  }
  const id = nextId(
    data.tickets.flatMap(({ comments }) => comments.map((each) => each.id)),
  );
  const created = jiraTime(now);
  const raw = rawTicket(input, ticket);
  raw.comments = [
    ...(raw.comments ?? []),
    {
      id,
      author: data.myself.displayName,
      accountType: 'atlassian',
      created,
      body: adf,
    },
  ];
  raw.updated = now.toISOString();
  return { status: 201, body: { id, created, body: adf } };
}

function workflowOf(data: FakeJira, ticket: FakeJiraTicket) {
  const project = projectOf(data, ticket.project);
  const type = project?.issueTypes.find(
    ({ name }) => name === ticket.issueType,
  );
  return type?.workflow ?? project?.workflow ?? {};
}

function transitionsFrom(data: FakeJira, ticket: FakeJiraTicket) {
  const project = projectOf(data, ticket.project);
  const statuses = project?.issueTypes.flatMap((type) => type.statuses) ?? [];
  return (workflowOf(data, ticket)[ticket.status] ?? []).flatMap(
    (transition) => {
      const to = statuses.find(({ name }) => name === transition.to);
      return to === undefined ? [] : [{ ...transition, status: to }];
    },
  );
}

function transitionsJson(data: FakeJira, ticket: FakeJiraTicket): unknown[] {
  return transitionsFrom(data, ticket).map(({ id, name, status }) => ({
    id,
    name,
    to: {
      id: status.id,
      name: status.name,
      statusCategory: { key: status.category },
    },
  }));
}

function transitionsAnswer(data: FakeJira, ticket: FakeJiraTicket) {
  return { status: 200, body: { transitions: transitionsJson(data, ticket) } };
}

function postTransition(
  data: FakeJira,
  input: FakeJiraData,
  ticket: FakeJiraTicket,
  { body, now }: { body: unknown; now: Date },
): FakeAnswer {
  const asked = record(record(body)['transition'])['id'];
  const transition = transitionsFrom(data, ticket).find(
    ({ id }) => id === asked,
  );
  if (transition === undefined) {
    return failure(
      400,
      `Transition id '${String(asked)}' is not valid for this issue.`,
    );
  }
  const from = statusOf(data, ticket);
  const raw = rawTicket(input, ticket);
  const at = now.toISOString();
  raw.status = transition.status.name;
  raw.updated = at;
  if (from.statusCategory.key !== transition.status.category) {
    raw.statusCategoryChanged = at;
  }
  raw.changelog = [
    ...(raw.changelog ?? []),
    {
      id: nextId(
        data.tickets.flatMap(({ changelog }) => changelog.map(({ id }) => id)),
      ),
      created: at,
      items: [
        {
          fieldId: 'status',
          from: from.id,
          fromString: from.name,
          to: transition.status.id,
          toString: transition.status.name,
        },
      ],
    },
  ];
  return { status: 204, body: undefined };
}

export interface FakeWrite {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
  now: Date;
}

export function ticketWriteAnswer(
  data: FakeJira,
  input: FakeJiraData,
  request: FakeWrite,
): FakeAnswer | undefined {
  const matched = TICKET_PATH.exec(request.path);
  if (matched?.[1] === undefined) return undefined;
  const key = decodeURIComponent(matched[1]);
  const ticket = findTicket(data, key);
  if (ticket === undefined) {
    return failure(
      404,
      'Issue does not exist or you do not have permission to see it.',
    );
  }
  const comment = matched[2] === 'comment';
  if (request.method === 'GET') {
    return comment
      ? commentsAnswer(ticket, request.query)
      : transitionsAnswer(data, ticket);
  }
  if (request.method !== 'POST') return failure(405, 'Method not allowed');
  return comment
    ? postComment(data, input, ticket, request)
    : postTransition(data, input, ticket, request);
}

export function ticketReadAnswer(
  data: FakeJira,
  request: Pick<FakeWrite, 'method' | 'path' | 'query'>,
): FakeAnswer | undefined {
  const matched = ISSUE_PATH.exec(request.path);
  if (request.method !== 'GET' || matched?.[1] === undefined) {
    return undefined;
  }
  const ticket = findTicket(data, decodeURIComponent(matched[1]));
  if (ticket === undefined) {
    return failure(
      404,
      'Issue does not exist or you do not have permission to see it.',
    );
  }
  const fields = request.query['fields']?.split(',');
  const expand = request.query['expand']?.split(',') ?? [];
  const issue = record(issueJson(data, ticket, fields));
  return {
    status: 200,
    body: expand.includes('transitions')
      ? { ...issue, transitions: transitionsJson(data, ticket) }
      : issue,
  };
}
