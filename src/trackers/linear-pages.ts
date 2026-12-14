import { type Json, field, list } from '../git-host/parse.ts';
import {
  LINEAR_PAGE_SIZE,
  type LinearClient,
  LinearFailure,
} from './linear-client.ts';
import { LINEAR_UNREACHABLE } from './linear.ts';

export const PAGE_INFO = 'pageInfo { hasNextPage endCursor }';

export interface LinearFilters {
  team: string;
  project: string | null;
  label: string | null;
}

export interface Page {
  nodes: Json[];
  next: string | null;
}

export function pageOf(connection: unknown): Page {
  if (!Array.isArray(field(connection, 'nodes'))) {
    throw new LinearFailure(LINEAR_UNREACHABLE);
  }
  const info = field(connection, 'pageInfo');
  const cursor = field(info, 'endCursor');
  return {
    nodes: list(field(connection, 'nodes')),
    next:
      field(info, 'hasNextPage') === true && typeof cursor === 'string'
        ? cursor
        : null,
  };
}

export function filterOf(
  { team, project, label }: LinearFilters,
  extra: Json,
): Json {
  return {
    team: { key: { eq: team } },
    ...(project === null ? {} : { project: { id: { eq: project } } }),
    ...(label === null ? {} : { labels: { some: { name: { eq: label } } } }),
    ...extra,
  };
}

export async function allPages(
  client: LinearClient,
  query: string,
  variables: Json,
  connection = 'issues',
): Promise<Json[]> {
  const nodes: Json[] = [];
  let after: string | null = null;
  do {
    const data = await client.ask(query, {
      ...variables,
      first: LINEAR_PAGE_SIZE,
      after,
    });
    const page = pageOf(data[connection]);
    nodes.push(...page.nodes);
    after = page.next;
  } while (after !== null);
  return nodes;
}

export function numberOfKey(ref: string, team: string): number | undefined {
  const prefix = `${team}-`;
  if (!ref.startsWith(prefix)) return undefined;
  const number = Number(ref.slice(prefix.length));
  return Number.isSafeInteger(number) && number > 0 ? number : undefined;
}

export function keyNumbers(refs: readonly string[], team: string): number[] {
  return refs.flatMap((ref) => numberOfKey(ref, team) ?? []);
}

export function chunks<T>(items: readonly T[]): T[][] {
  const found: T[][] = [];
  for (let index = 0; index < items.length; index += LINEAR_PAGE_SIZE) {
    found.push(items.slice(index, index + LINEAR_PAGE_SIZE));
  }
  return found;
}
