import { isJson } from '../git-host/parse.ts';
import {
  LINEAR_TIMEOUT_MS,
  type LinearCheck,
  type LinearTransport,
  UNREACHABLE,
  askLinear,
  noLinearTeam,
  refusalOf,
} from './linear.ts';

export const OPTIONS_PAGE_SIZE = 250;
export const OPTIONS_LIMIT = 1_000;

const PAGE_INFO = 'pageInfo { hasNextPage endCursor }';

export const TEAMS_QUERY = [
  'query FactoryDeckTeams($first: Int!, $after: String) {',
  '  viewer { id }',
  `  teams(first: $first, after: $after) { nodes { key name } ${PAGE_INFO} }`,
  '}',
].join('\n');

export const TEAM_PROJECTS_QUERY = [
  'query FactoryDeckTeamProjects($team: String!, $first: Int!, $after: String) {',
  '  viewer { id }',
  '  teams(filter: { key: { eq: $team } }, first: 1) {',
  `    nodes { key projects(first: $first, after: $after) { nodes { id name } ${PAGE_INFO} } }`,
  '  }',
  '}',
].join('\n');

export const TEAM_STATES_QUERY = [
  'query FactoryDeckTeamStates($team: String!, $first: Int!, $after: String) {',
  '  viewer { id }',
  '  teams(filter: { key: { eq: $team } }, first: 1) {',
  `    nodes { key states(first: $first, after: $after) { nodes { name type } ${PAGE_INFO} } }`,
  '  }',
  '}',
].join('\n');

export const TEAM_LABELS_QUERY = [
  'query FactoryDeckTeamLabels($team: String!, $first: Int!, $after: String) {',
  '  viewer { id }',
  '  issueLabels(',
  '    filter: { or: [{ team: { key: { eq: $team } } }, { team: { null: true } }] }',
  '    first: $first',
  '    after: $after',
  `  ) { nodes { name } ${PAGE_INFO} }`,
  '}',
].join('\n');

export interface LinearOptions {
  teams: { key: string; name: string }[];
  projects: { id: string; name: string }[];
  labels: { name: string }[];
  states: { name: string; type: string }[];
}

type Failure = Exclude<LinearCheck, { status: 'ok' }>;

export type LinearOptionsRead =
  { status: 'ok'; options: LinearOptions } | Failure;

interface Page {
  nodes: Record<string, unknown>[];
  next: string | null;
}

type PageOf = (data: Record<string, unknown>) => Page | null | undefined;

type Read<T> = { status: 'ok'; items: T[] } | { status: 'no-team' } | Failure;

interface Reader {
  transport: LinearTransport;
  key: string;
  timeoutMs: number;
}

type ItemOf<T> = (node: Record<string, unknown>) => T | undefined;

function pageOf(connection: unknown): Page | undefined {
  if (!isJson(connection) || !Array.isArray(connection['nodes'])) {
    return undefined;
  }
  const info = connection['pageInfo'];
  const cursor = isJson(info) ? info['endCursor'] : undefined;
  const more = isJson(info) && info['hasNextPage'] === true;
  return {
    nodes: connection['nodes'].filter(isJson),
    next: more && typeof cursor === 'string' ? cursor : null,
  };
}

function teamPage(list: string): PageOf {
  return (data) => {
    const teams = data['teams'];
    if (!isJson(teams) || !Array.isArray(teams['nodes'])) return undefined;
    const team: unknown = teams['nodes'][0];
    if (team === undefined) return null;
    return isJson(team) ? pageOf(team[list]) : undefined;
  };
}

function text(node: Record<string, unknown>, key: string): string | undefined {
  const value = node[key];
  return typeof value === 'string' ? value : undefined;
}

const teamOf: ItemOf<LinearOptions['teams'][number]> = (node) => {
  const key = text(node, 'key');
  const name = text(node, 'name');
  return key === undefined || name === undefined ? undefined : { key, name };
};

const projectOf: ItemOf<LinearOptions['projects'][number]> = (node) => {
  const id = text(node, 'id');
  const name = text(node, 'name');
  return id === undefined || name === undefined ? undefined : { id, name };
};

const stateOf: ItemOf<LinearOptions['states'][number]> = (node) => {
  const name = text(node, 'name');
  const type = text(node, 'type');
  return name === undefined || type === undefined ? undefined : { name, type };
};

const labelOf: ItemOf<LinearOptions['labels'][number]> = (node) => {
  const name = text(node, 'name');
  return name === undefined ? undefined : { name };
};

interface List<T> {
  query: string;
  variables: Record<string, unknown>;
  page: PageOf;
  itemOf: ItemOf<T>;
}

async function readList<T>(
  reader: Reader,
  { query, variables, page, itemOf }: List<T>,
): Promise<Read<T>> {
  const items: T[] = [];
  let after: string | null = null;
  do {
    const answer = await askLinear(
      reader.transport,
      {
        key: reader.key,
        query,
        variables: { ...variables, first: OPTIONS_PAGE_SIZE, after },
      },
      reader.timeoutMs,
    );
    if (answer === undefined) return UNREACHABLE;
    const refusal = refusalOf(answer);
    if (refusal !== undefined) return refusal;
    const data = isJson(answer.body) ? answer.body['data'] : undefined;
    if (answer.status !== 200 || !isJson(data) || !isJson(data['viewer'])) {
      return UNREACHABLE;
    }
    const found = page(data);
    if (found === undefined) return UNREACHABLE;
    if (found === null) return { status: 'no-team' };
    items.push(...found.nodes.flatMap((node) => itemOf(node) ?? []));
    after = found.next;
  } while (after !== null && items.length < OPTIONS_LIMIT);
  return { status: 'ok', items: items.slice(0, OPTIONS_LIMIT) };
}

function byName<T extends { name: string }>(items: T[]): T[] {
  return items.sort((left, right) =>
    left.name.localeCompare(right.name, 'en', { sensitivity: 'base' }),
  );
}

function failed(
  read: Exclude<Read<unknown>, { status: 'ok' }>,
  team: string,
): Failure {
  if (read.status !== 'no-team') return read;
  return { status: 'refused', error: 'NO_TEAM', message: noLinearTeam(team) };
}

export async function readLinearOptions(
  transport: LinearTransport,
  key: string,
  team: string,
  timeoutMs: number = LINEAR_TIMEOUT_MS,
): Promise<LinearOptionsRead> {
  const reader: Reader = { transport, key, timeoutMs };
  const teams = await readList(reader, {
    query: TEAMS_QUERY,
    variables: {},
    page: (data) => pageOf(data['teams']),
    itemOf: teamOf,
  });
  if (teams.status !== 'ok') return failed(teams, team);
  const projects = await readList(reader, {
    query: TEAM_PROJECTS_QUERY,
    variables: { team },
    page: teamPage('projects'),
    itemOf: projectOf,
  });
  if (projects.status !== 'ok') return failed(projects, team);
  const states = await readList(reader, {
    query: TEAM_STATES_QUERY,
    variables: { team },
    page: teamPage('states'),
    itemOf: stateOf,
  });
  if (states.status !== 'ok') return failed(states, team);
  const labels = await readList(reader, {
    query: TEAM_LABELS_QUERY,
    variables: { team },
    page: (data) => pageOf(data['issueLabels']),
    itemOf: labelOf,
  });
  if (labels.status !== 'ok') return failed(labels, team);
  return {
    status: 'ok',
    options: {
      teams: byName(teams.items),
      projects: byName(projects.items),
      labels: byName(labels.items),
      states: byName(states.items),
    },
  };
}
