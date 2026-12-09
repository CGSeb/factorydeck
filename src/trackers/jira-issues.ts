import {
  type IssueReader,
  type Json,
  type MovedMilestone,
  field,
  isJson,
  list,
  text,
} from '../git-host/parse.ts';
import type { TicketRecord } from '../git-host/types.ts';
import { JIRA_UNREACHABLE } from './jira.ts';
import {
  type JiraClient,
  JiraReadFailure,
  jiraRenamed,
} from './jira-client.ts';
import { isJiraKey, jiraBlockedBy } from './jira-links.ts';
import { fixVersionMilestone, projectVersions } from './jira-versions.ts';
import {
  type JiraTicketContext,
  type JiraTicketNode,
  type StatusChange,
  jiraTicket,
  jiraTicketNode,
  statusChangesOf,
} from './jira-ticket.ts';

export const JIRA_PAGE_SIZE = 100;
export const JIRA_BATCH_SIZE = 100;
export const JIRA_CHANGELOG_PAGE_SIZE = 1000;
export const JIRA_SEARCH_MARGIN_MINUTES = 5;

export const JIRA_TICKET_FIELDS = [
  'summary',
  'status',
  'labels',
  'assignee',
  'created',
  'updated',
  'statuscategorychangedate',
  'project',
  'issuelinks',
  'fixVersions',
];

export const JIRA_REREAD_FIELDS = [
  'project',
  'labels',
  'issuelinks',
  'fixVersions',
];

export const SEARCH_PATH = '/rest/api/3/search/jql';
export const CHANGELOG_PATH = '/rest/api/3/changelog/bulkfetch';
export const BULK_ISSUES_PATH = '/rest/api/3/issue/bulkfetch';

export interface JiraFilters {
  key: string;
  label: string | null;
}

export interface JiraIssueReaderOptions extends JiraTicketContext {
  client: JiraClient;
  filters: JiraFilters;
  startedAt: Date;
}

export interface JiraIssueReader extends IssueReader {
  issues: (since: Date | null) => Promise<TicketRecord[]>;
  skipped: () => string[];
  movedMilestones: () => MovedMilestone[];
}

function quoted(value: string): string {
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

export function searchMinutes(since: Date, startedAt: Date): number {
  const minutes = Math.ceil((startedAt.getTime() - since.getTime()) / 60_000);
  return Math.max(minutes, 0) + JIRA_SEARCH_MARGIN_MINUTES;
}

export function jiraJql(
  { key, label }: JiraFilters,
  since: Date | null,
  startedAt: Date,
): string {
  return [
    `project = ${quoted(key)}`,
    ...(label === null ? [] : [` AND labels = ${quoted(label)}`]),
    ...(since === null
      ? []
      : [` AND updated >= "-${String(searchMinutes(since, startedAt))}m"`]),
    ' ORDER BY updated ASC, key ASC',
  ].join('');
}

function batches<T>(items: readonly T[]): T[][] {
  const found: T[][] = [];
  for (let index = 0; index < items.length; index += JIRA_BATCH_SIZE) {
    found.push(items.slice(index, index + JIRA_BATCH_SIZE));
  }
  return found;
}

function nextTokenOf(page: Json): string | null {
  const token = page['nextPageToken'];
  if (page['isLast'] === true) return null;
  return typeof token === 'string' && token !== '' ? token : null;
}

interface Page {
  page: Json;
  items: unknown[];
}

function pageOf(value: unknown, name: string): Page {
  const items = field(value, name);
  if (!isJson(value) || !Array.isArray(items)) {
    throw new JiraReadFailure(JIRA_UNREACHABLE);
  }
  return { page: value, items };
}

function nodesOf(items: readonly unknown[]): JiraTicketNode[] {
  return items.map((value) => {
    const node = jiraTicketNode(value);
    if (node === undefined) throw new JiraReadFailure(JIRA_UNREACHABLE);
    return node;
  });
}

async function search(
  client: JiraClient,
  jql: string,
): Promise<JiraTicketNode[]> {
  const nodes: JiraTicketNode[] = [];
  let next: string | null = null;
  do {
    const page = pageOf(
      await client.read({
        method: 'POST',
        path: SEARCH_PATH,
        body: {
          jql,
          fields: JIRA_TICKET_FIELDS,
          maxResults: JIRA_PAGE_SIZE,
          ...(next === null ? {} : { nextPageToken: next }),
        },
      }),
      'issues',
    );
    nodes.push(...nodesOf(page.items));
    next = nextTokenOf(page.page);
  } while (next !== null);
  return nodes;
}

async function changelogBatch(
  client: JiraClient,
  ids: readonly string[],
  found: Map<string, Json[]>,
): Promise<void> {
  let next: string | null = null;
  do {
    const page = pageOf(
      await client.read({
        method: 'POST',
        path: CHANGELOG_PATH,
        body: {
          issueIdsOrKeys: ids,
          fieldIds: ['status'],
          maxResults: JIRA_CHANGELOG_PAGE_SIZE,
          ...(next === null ? {} : { nextPageToken: next }),
        },
      }),
      'issueChangeLogs',
    );
    for (const log of list(page.items)) {
      const id = text(log['issueId']);
      const histories = list(log['changeHistories']);
      found.set(id, [...(found.get(id) ?? []), ...histories]);
    }
    next = nextTokenOf(page.page);
  } while (next !== null);
}

async function changelogs(
  client: JiraClient,
  nodes: readonly JiraTicketNode[],
): Promise<Map<string, StatusChange[]>> {
  const found = new Map<string, Json[]>();
  for (const batch of batches(nodes.map(({ id }) => id))) {
    await changelogBatch(client, batch, found);
  }
  return new Map(
    [...found].map(([id, histories]) => [id, statusChangesOf(histories)]),
  );
}

function renamedIn(
  nodes: readonly JiraTicketNode[],
  key: string,
): string | undefined {
  return (
    nodes.find(({ projectKey }) => projectKey !== null && projectKey !== key)
      ?.projectKey ?? undefined
  );
}

function stillMatches(value: unknown, filters: JiraFilters): string | null {
  const key = text(field(value, 'key'));
  const fields = field(value, 'fields');
  if (text(field(field(fields, 'project'), 'key')) !== filters.key) return null;
  if (filters.label === null) return key;
  const labels = field(fields, 'labels');
  return Array.isArray(labels) && labels.includes(filters.label) ? key : null;
}

interface Reread {
  blockedBy: string[];
  milestone: number | null;
}

async function rereadTickets(
  client: JiraClient,
  filters: JiraFilters,
  refs: readonly string[],
): Promise<Map<string, Reread>> {
  const kept = new Map<string, Reread>();
  for (const batch of batches(refs)) {
    const page = pageOf(
      await client.read({
        method: 'POST',
        path: BULK_ISSUES_PATH,
        body: { issueIdsOrKeys: batch, fields: JIRA_REREAD_FIELDS },
      }),
      'issues',
    );
    for (const issue of page.items) {
      const key = stillMatches(issue, filters);
      if (key === null) continue;
      const fields = field(issue, 'fields');
      kept.set(key, {
        blockedBy: jiraBlockedBy(field(fields, 'issuelinks'), key),
        milestone: fixVersionMilestone(field(fields, 'fixVersions')),
      });
    }
  }
  return kept;
}

export function jiraIssueReader({
  client,
  filters,
  startedAt,
  ...context
}: JiraIssueReaderOptions): JiraIssueReader {
  let skipped: string[] = [];
  const blockedBy = new Map<string, string[]>();
  let moved: MovedMilestone[] = [];
  return {
    issues: async (since) => {
      const nodes = await search(client, jiraJql(filters, since, startedAt));
      const renamed = renamedIn(nodes, filters.key);
      if (renamed !== undefined) {
        throw new JiraReadFailure(jiraRenamed(filters.key, renamed));
      }
      if (nodes.some(({ projectKey }) => projectKey === null)) {
        throw new JiraReadFailure(JIRA_UNREACHABLE);
      }
      const read = new Map<string, JiraTicketNode>();
      for (const node of nodes) {
        if (isJiraKey(node.key)) read.set(node.key, node);
      }
      skipped = [
        ...new Set(
          nodes.filter(({ key }) => !isJiraKey(key)).map(({ key }) => key),
        ),
      ];
      blockedBy.clear();
      for (const node of read.values()) {
        blockedBy.set(
          node.key,
          jiraBlockedBy(node.fields['issuelinks'], node.key),
        );
      }
      const changes = await changelogs(client, [...read.values()]);
      return [...read.values()].map((node): TicketRecord =>
        jiraTicket(node, changes.get(node.id) ?? [], context),
      );
    },
    removedIssues: async (refs) => {
      const kept = await rereadTickets(client, filters, refs);
      moved = [];
      for (const [ref, ticket] of kept) {
        blockedBy.set(ref, ticket.blockedBy);
        moved.push({ ref, milestone: ticket.milestone });
      }
      return refs.filter((ref) => !kept.has(ref));
    },
    movedMilestones: () => moved,
    milestones: () => projectVersions(client, filters.key),
    blockers: () =>
      Promise.resolve({ blockedBy: new Map(blockedBy), storedOnly: true }),
    skipped: () => skipped,
  };
}
