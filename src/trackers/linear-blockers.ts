import { MAX_BLOCKERS, type ReadBlockers } from '../git-host/blockers.ts';
import { type Json, field, list, text } from '../git-host/parse.ts';
import type { LinearClient } from './linear-client.ts';
import {
  type LinearFilters,
  PAGE_INFO,
  allPages,
  chunks,
  filterOf,
  keyNumbers,
} from './linear-pages.ts';
import { CLOSED_STATE_TYPES } from './linear-ticket.ts';

const BLOCKS = 'blocks';

function relationsQuery(name: string, connection: string, side: string) {
  return [
    `query ${name}($filter: IssueFilter!, $first: Int!, $after: String) {`,
    '  issues(filter: $filter, first: $first, after: $after) {',
    `    nodes { identifier ${connection}(first: ${String(MAX_BLOCKERS)}) { nodes { type ${side} { identifier } } } }`,
    `    ${PAGE_INFO}`,
    '  }',
    '}',
  ].join('\n');
}

export const BLOCKED_BY_QUERY = relationsQuery(
  'FactoryDeckIssueBlockedBy',
  'inverseRelations',
  'issue',
);

export const BLOCKS_QUERY = relationsQuery(
  'FactoryDeckIssueBlocks',
  'relations',
  'relatedIssue',
);

export interface BlockerTickets {
  since: Date | null;
  returnedClosed: readonly string[];
}

function blockRefs(node: Json, connection: string, side: string): string[] {
  return list(field(node[connection], 'nodes'))
    .filter((relation) => relation['type'] === BLOCKS)
    .map((relation) => text(field(relation[side], 'identifier')))
    .filter((ref) => ref !== '');
}

async function readTickets(
  client: LinearClient,
  query: string,
  filters: LinearFilters,
  { since, returnedClosed }: BlockerTickets,
): Promise<Json[]> {
  if (since === null) {
    return allPages(client, query, { filter: filterOf(filters, {}) });
  }
  const open = await allPages(client, query, {
    filter: filterOf(filters, {
      state: { type: { nin: [...CLOSED_STATE_TYPES] } },
    }),
  });
  const closed: Json[] = [];
  for (const chunk of chunks(keyNumbers(returnedClosed, filters.team))) {
    closed.push(
      ...(await allPages(client, query, {
        filter: filterOf(filters, { number: { in: chunk } }),
      })),
    );
  }
  return [...open, ...closed];
}

export async function linearBlockers(
  client: LinearClient,
  filters: LinearFilters,
  tickets: BlockerTickets,
): Promise<ReadBlockers> {
  const blockedBy = new Map<string, string[]>();
  const add = (ref: string, blockers: readonly string[]) => {
    blockedBy.set(ref, [...(blockedBy.get(ref) ?? []), ...blockers]);
  };
  const inverse = await readTickets(client, BLOCKED_BY_QUERY, filters, tickets);
  for (const node of inverse) {
    add(text(node['identifier']), blockRefs(node, 'inverseRelations', 'issue'));
  }
  const direct = await readTickets(client, BLOCKS_QUERY, filters, tickets);
  for (const node of direct) add(text(node['identifier']), []);
  for (const node of direct) {
    const blocker = text(node['identifier']);
    for (const blocked of blockRefs(node, 'relations', 'relatedIssue')) {
      if (blockedBy.has(blocked)) add(blocked, [blocker]);
    }
  }
  blockedBy.delete('');
  return {
    blockedBy: new Map(
      [...blockedBy].map(([ref, refs]) => [
        ref,
        [...new Set(refs)].filter((blocker) => blocker !== ref),
      ]),
    ),
    storedOnly: true,
  };
}
