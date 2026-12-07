import { z } from 'zod';
import type { LinearAnswer, LinearTransport } from '../trackers/linear.ts';

const StateSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
});

const TeamSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  states: z.array(StateSchema),
  projects: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
});

const LabelSchema = z.object({ name: z.string(), team: z.string().nullable() });

export const FakeLinearSchema = z.object({
  key: z.string(),
  viewer: z.object({ id: z.string(), name: z.string() }),
  organization: z.object({ urlKey: z.string(), name: z.string() }),
  teams: z.array(TeamSchema),
  labels: z.array(LabelSchema).default([]),
});

export type FakeLinearData = z.infer<typeof FakeLinearSchema>;

export const DEMO_LINEAR_KEY = 'lin_api_demo_factorydeck';

const states = (team: string) => [
  { id: `${team}-backlog`, name: 'Backlog', type: 'backlog' },
  { id: `${team}-todo`, name: 'Todo', type: 'unstarted' },
  { id: `${team}-progress`, name: 'In Progress', type: 'started' },
  { id: `${team}-review`, name: 'In Review', type: 'started' },
  { id: `${team}-done`, name: 'Done', type: 'completed' },
  { id: `${team}-canceled`, name: 'Canceled', type: 'canceled' },
];

export const DEMO_LINEAR: FakeLinearData = FakeLinearSchema.parse({
  key: DEMO_LINEAR_KEY,
  viewer: { id: 'user-demo', name: 'Demo Manager' },
  organization: { urlKey: 'example', name: 'Example' },
  teams: [
    {
      id: 'team-eng',
      key: 'ENG',
      name: 'Engineering',
      states: states('eng'),
      projects: [{ id: 'project-web', name: 'Web app' }],
    },
    { id: 'team-ops', key: 'OPS', name: 'Operations', states: states('ops') },
  ],
  labels: [
    { name: 'factory', team: null },
    { name: 'web', team: 'ENG' },
  ],
});

const JSON_HEADERS = { 'content-type': 'application/json' };

function graphqlError(status: number, code: string, message: string) {
  return {
    status,
    headers: JSON_HEADERS,
    body: { errors: [{ message, extensions: { code } }] },
  };
}

function operationOf(query: string): string | undefined {
  return /^\s*query\s+(\w+)/.exec(query)?.[1];
}

function stringsOf(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function projectCheckData(
  data: FakeLinearData,
  variables: Record<string, unknown>,
): Record<string, unknown> {
  const wanted = stringsOf(variables['states']);
  return {
    viewer: { id: data.viewer.id },
    teams: {
      nodes: data.teams
        .filter((team) => team.key === variables['team'])
        .map((team) => ({
          key: team.key,
          ...(variables['withProject'] === true
            ? {
                projects: {
                  nodes: team.projects.filter(
                    ({ id }) => id === variables['project'],
                  ),
                },
              }
            : {}),
          states: {
            nodes: team.states
              .filter(({ name }) => wanted.includes(name))
              .map(({ name }) => ({ name })),
          },
        })),
    },
    ...(variables['withLabel'] === true
      ? {
          issueLabels: {
            nodes: data.labels
              .filter(({ name }) => name === variables['label'])
              .map(({ name, team }) => ({
                name,
                team: team === null ? null : { key: team },
              })),
          },
        }
      : {}),
  };
}

function checkData(
  data: FakeLinearData,
  variables: Record<string, unknown>,
): Record<string, unknown> {
  return {
    viewer: { id: data.viewer.id },
    organization: { urlKey: data.organization.urlKey },
    teams: {
      nodes: data.teams
        .filter((candidate) => candidate.key === variables['team'])
        .map(({ key: teamKey }) => ({ key: teamKey })),
    },
  };
}

function paged<T>(
  items: readonly T[],
  variables: Record<string, unknown>,
): {
  nodes: T[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
} {
  const first = variables['first'];
  const size = typeof first === 'number' && first > 0 ? first : 50;
  const after = variables['after'];
  const start = typeof after === 'string' ? Number(after) : 0;
  const end = Math.min(start + size, items.length);
  return {
    nodes: items.slice(start, end),
    pageInfo: {
      hasNextPage: end < items.length,
      endCursor: end > start ? String(end) : null,
    },
  };
}

function teamsData(
  data: FakeLinearData,
  variables: Record<string, unknown>,
): Record<string, unknown> {
  return {
    viewer: { id: data.viewer.id },
    teams: paged(
      data.teams.map(({ key, name }) => ({ key, name })),
      variables,
    ),
  };
}

function teamListData(
  list: (team: FakeLinearData['teams'][number]) => readonly unknown[],
  field: string,
) {
  return (
    data: FakeLinearData,
    variables: Record<string, unknown>,
  ): Record<string, unknown> => ({
    viewer: { id: data.viewer.id },
    teams: {
      nodes: data.teams
        .filter((team) => team.key === variables['team'])
        .map((team) => ({
          key: team.key,
          [field]: paged(list(team), variables),
        })),
    },
  });
}

function teamLabelsData(
  data: FakeLinearData,
  variables: Record<string, unknown>,
): Record<string, unknown> {
  return {
    viewer: { id: data.viewer.id },
    issueLabels: paged(
      data.labels
        .filter(({ team }) => team === null || team === variables['team'])
        .map(({ name }) => ({ name })),
      variables,
    ),
  };
}

const OPERATIONS = new Map<
  string,
  (data: FakeLinearData, variables: Record<string, unknown>) => unknown
>([
  ['FactoryDeckCheck', checkData],
  ['FactoryDeckProjectCheck', projectCheckData],
  ['FactoryDeckTeams', teamsData],
  [
    'FactoryDeckTeamProjects',
    teamListData((team) => team.projects, 'projects'),
  ],
  [
    'FactoryDeckTeamStates',
    teamListData(
      (team) => team.states.map(({ name, type }) => ({ name, type })),
      'states',
    ),
  ],
  ['FactoryDeckTeamLabels', teamLabelsData],
]);

export function fakeLinear(data: FakeLinearData): LinearTransport {
  return ({ key, query, variables }) => {
    if (key !== data.key) {
      return Promise.resolve(
        graphqlError(
          401,
          'AUTHENTICATION_ERROR',
          'Authentication required, not authenticated',
        ),
      );
    }
    const operation = OPERATIONS.get(operationOf(query) ?? '');
    if (operation === undefined) {
      return Promise.resolve(
        graphqlError(400, 'GRAPHQL_VALIDATION_FAILED', 'Unknown query'),
      );
    }
    const answer: LinearAnswer = {
      status: 200,
      headers: JSON_HEADERS,
      body: { data: operation(data, variables) },
    };
    return Promise.resolve(answer);
  };
}
