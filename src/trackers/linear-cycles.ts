import { type Json, positive, text, time } from '../git-host/parse.ts';
import type { MilestoneRecord } from '../git-host/types.ts';
import type { LinearClient } from './linear-client.ts';
import { PAGE_INFO, allPages } from './linear-pages.ts';

export const CYCLES_QUERY = [
  'query FactoryDeckCycles($filter: CycleFilter!, $first: Int!, $after: String) {',
  '  cycles(filter: $filter, first: $first, after: $after) {',
  '    nodes { number name endsAt completedAt }',
  `    ${PAGE_INFO}`,
  '  }',
  '}',
].join('\n');

export function cycleMilestone(node: Json): MilestoneRecord | undefined {
  const id = positive(node['number']);
  if (id === undefined) return undefined;
  const name = text(node['name']).trim();
  return {
    id,
    title: name === '' ? `Cycle ${String(id)}` : name,
    state: time(node['completedAt']) === null ? 'open' : 'closed',
    dueOn: time(node['endsAt'])?.slice(0, 10) ?? null,
  };
}

export async function teamCycles(
  client: LinearClient,
  team: string,
): Promise<MilestoneRecord[]> {
  const nodes = await allPages(
    client,
    CYCLES_QUERY,
    { filter: { team: { key: { eq: team } } } },
    'cycles',
  );
  const cycles = new Map<number, MilestoneRecord>();
  for (const node of nodes) {
    const cycle = cycleMilestone(node);
    if (cycle !== undefined && !cycles.has(cycle.id)) {
      cycles.set(cycle.id, cycle);
    }
  }
  return [...cycles.values()];
}
