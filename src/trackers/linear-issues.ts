import {
  type IssueReader,
  type Json,
  field,
  list,
  text,
} from '../git-host/parse.ts';
import type { TicketRecord } from '../git-host/types.ts';
import { LINEAR_PAGE_SIZE, type LinearClient } from './linear-client.ts';
import { linearBlockers } from './linear-blockers.ts';
import { teamCycles } from './linear-cycles.ts';
import {
  type LinearFilters,
  PAGE_INFO,
  allPages,
  chunks,
  filterOf,
  keyNumbers,
  pageOf,
} from './linear-pages.ts';
import { historyEntryOf, linearTicket } from './linear-ticket.ts';

export type { LinearFilters } from './linear-pages.ts';

export const INLINE_HISTORY_SIZE = 20;
const LABELS_SIZE = 50;
const HISTORY_FIELDS = `nodes { createdAt fromState { name type color } toState { name type color } } ${PAGE_INFO}`;

export const ISSUES_QUERY = [
  'query FactoryDeckIssues($filter: IssueFilter!, $first: Int!, $after: String, $history: Int!) {',
  '  issues(filter: $filter, first: $first, after: $after, orderBy: updatedAt) {',
  '    nodes {',
  '      id identifier title url createdAt updatedAt completedAt canceledAt',
  '      state { name type color }',
  '      cycle { number }',
  `      labels(first: ${LABELS_SIZE}) { nodes { name color } }`,
  '      assignee { name displayName }',
  `      history(first: $history) { ${HISTORY_FIELDS} }`,
  '    }',
  `    ${PAGE_INFO}`,
  '  }',
  '}',
].join('\n');

export const ISSUE_HISTORY_QUERY = [
  'query FactoryDeckIssueHistory($id: String!, $first: Int!, $after: String) {',
  `  issue(id: $id) { history(first: $first, after: $after) { ${HISTORY_FIELDS} } }`,
  '}',
].join('\n');

export const ISSUES_AGAIN_QUERY = [
  'query FactoryDeckIssuesAgain($filter: IssueFilter!, $first: Int!, $after: String) {',
  '  issues(filter: $filter, first: $first, after: $after, includeArchived: true) {',
  '    nodes { identifier archivedAt team { key } project { id } labels(first: 100) { nodes { name } } }',
  `    ${PAGE_INFO}`,
  '  }',
  '}',
].join('\n');

export interface LinearIssueReaderOptions {
  client: LinearClient;
  filters: LinearFilters;
  mapped: ReadonlySet<string>;
  now?: () => string;
}

async function historyOf(client: LinearClient, node: Json): Promise<Json[]> {
  let page = pageOf(node['history']);
  const entries = [...page.nodes];
  const id = text(node['id']);
  while (page.next !== null && id !== '') {
    const data = await client.ask(ISSUE_HISTORY_QUERY, {
      id,
      first: LINEAR_PAGE_SIZE,
      after: page.next,
    });
    page = pageOf(field(data['issue'], 'history'));
    entries.push(...page.nodes);
  }
  return entries;
}

function stillMatches(node: Json, filters: LinearFilters): boolean {
  if (node['archivedAt'] !== null && node['archivedAt'] !== undefined) {
    return false;
  }
  if (text(field(node['team'], 'key')) !== filters.team) return false;
  if (
    filters.project !== null &&
    text(field(node['project'], 'id')) !== filters.project
  ) {
    return false;
  }
  return (
    filters.label === null ||
    list(field(node['labels'], 'nodes')).some(
      (label) => label['name'] === filters.label,
    )
  );
}

async function removedTickets(
  client: LinearClient,
  filters: LinearFilters,
  refs: readonly string[],
): Promise<string[]> {
  const kept = new Set<string>();
  for (const chunk of chunks(keyNumbers(refs, filters.team))) {
    const nodes = await allPages(client, ISSUES_AGAIN_QUERY, {
      filter: { team: { key: { eq: filters.team } }, number: { in: chunk } },
    });
    for (const node of nodes) {
      if (stillMatches(node, filters)) kept.add(text(node['identifier']));
    }
  }
  return refs.filter((ref) => !kept.has(ref));
}

export function linearIssueReader({
  client,
  filters,
  mapped,
  now = () => new Date().toISOString(),
}: LinearIssueReaderOptions): IssueReader {
  let returnedClosed: string[] = [];
  return {
    issues: async (since) => {
      const at = now();
      const nodes = await allPages(client, ISSUES_QUERY, {
        history: INLINE_HISTORY_SIZE,
        filter: filterOf(
          filters,
          since === null ? {} : { updatedAt: { gte: since.toISOString() } },
        ),
      });
      const tickets = new Map<string, TicketRecord>();
      for (const node of nodes) {
        const history = (await historyOf(client, node)).flatMap(
          (entry) => historyEntryOf(entry) ?? [],
        );
        const ticket = linearTicket(node, history, mapped, at);
        if (ticket !== undefined) tickets.set(ticket.ref, ticket);
      }
      returnedClosed = [...tickets.values()]
        .filter((ticket) => ticket.state === 'closed')
        .map((ticket) => ticket.ref);
      return [...tickets.values()];
    },
    removedIssues: (refs) => removedTickets(client, filters, refs),
    milestones: () => teamCycles(client, filters.team),
    blockers: ({ since }) =>
      linearBlockers(client, filters, { since, returnedClosed }),
  };
}
