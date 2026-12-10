import { z } from 'zod';
import { isJson } from '../git-host/parse.ts';
import type { FakeJira } from './fake-jira.ts';
import {
  FakeJiraLinkSchema,
  fixVersionsJson,
  linksJson,
} from './fake-jira-links.ts';

const ChangeItemSchema = z.object({
  fieldId: z.string().default('status'),
  from: z.string().nullable().default(null),
  fromString: z.string().nullable().default(null),
  to: z.string().nullable().default(null),
  toString: z.string().nullable().default(null),
});

const ChangeSchema = z.object({
  id: z.string(),
  created: z.string(),
  items: z.array(ChangeItemSchema),
});

const CommentSchema = z.object({
  id: z.string(),
  author: z.string().nullable(),
  accountType: z.enum(['atlassian', 'app', 'customer']).default('atlassian'),
  created: z.string(),
  body: z.unknown(),
});

export const FakeJiraTicketSchema = z.object({
  id: z.string(),
  key: z.string(),
  formerKeys: z.array(z.string()).default([]),
  project: z.string(),
  issueType: z.string().nullable().default(null),
  summary: z.string().default(''),
  status: z.string(),
  labels: z.array(z.string()).default([]),
  assignee: z.string().nullable().default(null),
  created: z.string(),
  updated: z.string(),
  statusCategoryChanged: z.string().nullable().default(null),
  changelog: z.array(ChangeSchema).default([]),
  comments: z.array(CommentSchema).default([]),
  links: z.array(FakeJiraLinkSchema).default([]),
  fixVersions: z.array(z.string()).default([]),
});

export type FakeJiraTicket = z.output<typeof FakeJiraTicketSchema>;
export type FakeJiraTicketData = z.input<typeof FakeJiraTicketSchema>;

export interface FakeAnswer {
  status: number;
  body: unknown;
}

export const SEARCH_PAGE_MAX = 100;
export const CHANGELOG_KEYS_MAX = 1000;
export const BULK_KEYS_MAX = 100;

export const COLOR_NAMES: Record<string, string> = {
  new: 'blue-gray',
  indeterminate: 'yellow',
  done: 'green',
};

export function failure(status: number, message: string): FakeAnswer {
  return { status, body: { errorMessages: [message], errors: {} } };
}

export function record(value: unknown): Record<string, unknown> {
  return isJson(value) ? value : {};
}

function strings(value: unknown): string[] | undefined {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
    ? value
    : undefined;
}

export function projectOf(
  data: FakeJira,
  key: string,
): FakeJira['projects'][number] | undefined {
  return data.projects.find(
    (project) => project.key === key || project.formerKeys.includes(key),
  );
}

export interface FakeStatusJson {
  id: string;
  name: string;
  statusCategory: { key: string; colorName: string | undefined };
}

export function statusOf(
  data: FakeJira,
  ticket: FakeJiraTicket,
): FakeStatusJson {
  const statuses = projectOf(data, ticket.project)?.issueTypes.flatMap(
    (type) => type.statuses,
  );
  const found = statuses?.find(({ name }) => name === ticket.status);
  const category = found?.category ?? 'new';
  return {
    id: found?.id ?? `unknown-${ticket.status}`,
    name: ticket.status,
    statusCategory: { key: category, colorName: COLOR_NAMES[category] },
  };
}

export function issueJson(
  data: FakeJira,
  ticket: FakeJiraTicket,
  fields: readonly string[] | undefined,
): unknown {
  const all: Record<string, unknown> = {
    summary: ticket.summary,
    status: statusOf(data, ticket),
    labels: ticket.labels,
    assignee:
      ticket.assignee === null ? null : { displayName: ticket.assignee },
    created: ticket.created,
    updated: ticket.updated,
    statuscategorychangedate: ticket.statusCategoryChanged,
    project: { key: ticket.project },
    issuelinks: linksJson(ticket.id, ticket.links),
    fixVersions: fixVersionsJson(
      ticket.fixVersions,
      projectOf(data, ticket.project),
    ),
  };
  const picked = Object.entries(all).filter(
    ([name]) => fields === undefined || fields.includes(name),
  );
  return { id: ticket.id, key: ticket.key, fields: Object.fromEntries(picked) };
}

const QUOTED = String.raw`"((?:[^"\\]|\\.)*)"`;
const JQL = new RegExp(
  `^project = ${QUOTED}(?: AND labels = ${QUOTED})?(?: AND updated >= "-(\\d+)m")? ORDER BY updated ASC, key ASC$`,
);

function unescaped(value: string): string {
  return value.replaceAll(/\\(.)/g, '$1');
}

function keyOrder(left: string, right: string): number {
  const [leftProject = '', leftNumber = '0'] = left.split('-');
  const [rightProject = '', rightNumber = '0'] = right.split('-');
  return (
    leftProject.localeCompare(rightProject, 'en') ||
    Number(leftNumber) - Number(rightNumber)
  );
}

function offsetOf(token: unknown): number {
  const offset = /^page-(\d+)$/.exec(typeof token === 'string' ? token : '');
  return offset?.[1] === undefined ? 0 : Number(offset[1]);
}

function paged<T>(
  items: readonly T[],
  body: Record<string, unknown>,
  max: number,
) {
  const offset = offsetOf(body['nextPageToken']);
  const asked = body['maxResults'];
  const size =
    typeof asked === 'number' && asked > 0 ? Math.min(asked, max) : max;
  const slice = items.slice(offset, offset + size);
  const more = offset + size < items.length;
  return {
    slice,
    next: more ? { nextPageToken: `page-${String(offset + size)}` } : {},
    isLast: !more,
  };
}

function searchAnswer(
  data: FakeJira,
  body: Record<string, unknown>,
  now: Date,
) {
  const jql = JQL.exec(typeof body['jql'] === 'string' ? body['jql'] : '');
  if (jql?.[1] === undefined) return failure(400, 'Unsupported JQL');
  const project = projectOf(data, unescaped(jql[1]));
  if (project === undefined) {
    return failure(
      400,
      `The value '${unescaped(jql[1])}' does not exist for the field 'project'.`,
    );
  }
  const label = jql[2] === undefined ? null : unescaped(jql[2]);
  const after =
    jql[3] === undefined ? null : now.getTime() - Number(jql[3]) * 60_000;
  const tickets = data.tickets
    .filter((ticket) => ticket.project === project.key)
    .filter((ticket) => label === null || ticket.labels.includes(label))
    .filter((ticket) => after === null || Date.parse(ticket.updated) >= after)
    .sort(
      (a, b) =>
        Date.parse(a.updated) - Date.parse(b.updated) || keyOrder(a.key, b.key),
    );
  const { slice, next, isLast } = paged(tickets, body, SEARCH_PAGE_MAX);
  const fields = strings(body['fields']);
  return {
    status: 200,
    body: {
      issues: slice.map((ticket) => issueJson(data, ticket, fields)),
      ...next,
      isLast,
    },
  };
}

export function findTicket(
  data: FakeJira,
  idOrKey: string,
): FakeJiraTicket | undefined {
  return data.tickets.find(
    (ticket) =>
      ticket.id === idOrKey ||
      ticket.key === idOrKey ||
      ticket.formerKeys.includes(idOrKey),
  );
}

function changelogAnswer(data: FakeJira, body: Record<string, unknown>) {
  const asked = strings(body['issueIdsOrKeys']);
  if (asked === undefined || asked.length > CHANGELOG_KEYS_MAX) {
    return failure(400, 'issueIdsOrKeys must hold 1 to 1000 issues');
  }
  const fieldIds = strings(body['fieldIds']);
  const entries = asked.flatMap((idOrKey) => {
    const ticket = findTicket(data, idOrKey);
    if (ticket === undefined) return [];
    return ticket.changelog.flatMap((change) => {
      const items = change.items.filter(
        (item) => fieldIds === undefined || fieldIds.includes(item.fieldId),
      );
      return items.length === 0
        ? []
        : [
            {
              issueId: ticket.id,
              history: {
                ...change,
                created: Date.parse(change.created),
                items,
              },
            },
          ];
    });
  });
  const { slice, next } = paged(entries, body, CHANGELOG_KEYS_MAX);
  const logs: { issueId: string; changeHistories: unknown[] }[] = [];
  for (const { issueId, history } of slice) {
    const last = logs.at(-1);
    if (last?.issueId === issueId) last.changeHistories.push(history);
    else logs.push({ issueId, changeHistories: [history] });
  }
  return { status: 200, body: { issueChangeLogs: logs, ...next } };
}

function bulkAnswer(data: FakeJira, body: Record<string, unknown>) {
  const asked = strings(body['issueIdsOrKeys']);
  if (asked === undefined || asked.length > BULK_KEYS_MAX) {
    return failure(400, 'issueIdsOrKeys must hold 1 to 100 issues');
  }
  const fields = strings(body['fields']);
  const found = new Map<string, FakeJiraTicket>();
  const errors: string[] = [];
  for (const idOrKey of asked) {
    const ticket = findTicket(data, idOrKey);
    if (ticket === undefined) errors.push(idOrKey);
    else found.set(ticket.id, ticket);
  }
  return {
    status: 200,
    body: {
      issues: [...found.values()].map((ticket) =>
        issueJson(data, ticket, fields),
      ),
      issueErrors: errors.map((idOrKey) => ({
        issueIdsOrKeys: [idOrKey],
        status: 404,
        elementErrors: { errorMessages: ['Issue does not exist'] },
      })),
    },
  };
}

export function ticketsAnswer(
  data: FakeJira,
  { path, body }: { path: string; body: unknown },
  now: Date,
): FakeAnswer | undefined {
  if (path === '/rest/api/3/search/jql') {
    return searchAnswer(data, record(body), now);
  }
  if (path === '/rest/api/3/changelog/bulkfetch') {
    return changelogAnswer(data, record(body));
  }
  if (path === '/rest/api/3/issue/bulkfetch') {
    return bulkAnswer(data, record(body));
  }
  return undefined;
}
