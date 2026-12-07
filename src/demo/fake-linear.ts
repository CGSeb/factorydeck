import { appendFileSync } from 'node:fs';
import { z } from 'zod';
import type { LinearAnswer, LinearTransport } from '../trackers/linear.ts';
import {
  LINEAR_MAX_COMPLEXITY,
  linearComplexity,
} from './fake-linear-complexity.ts';
import {
  type FakeWorkspace,
  FakeLinearIssueSchema,
  UnknownFilter,
  issueCommentsData,
  issueHistoryData,
  issuesAgainData,
  issuesData,
  paged,
} from './fake-linear-issues.ts';

const StateSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  color: z.string().default('#95a2b3'),
});

const TeamSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  states: z.array(StateSchema),
  projects: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
});

const LabelSchema = z.object({
  name: z.string(),
  team: z.string().nullable(),
  color: z.string().default('#bec2c8'),
});

export const FakeLinearSchema = z.object({
  key: z.string(),
  viewer: z.object({ id: z.string(), name: z.string() }),
  organization: z.object({ urlKey: z.string(), name: z.string() }),
  teams: z.array(TeamSchema),
  labels: z.array(LabelSchema).default([]),
  issues: z.array(FakeLinearIssueSchema).default([]),
  fail: z.string().optional(),
  log: z.string().optional(),
});

type FakeLinear = z.output<typeof FakeLinearSchema>;

export type FakeLinearData = z.input<typeof FakeLinearSchema>;

export const DEMO_LINEAR_KEY = 'lin_api_demo_factorydeck';

const states = (team: string) => [
  { id: `${team}-backlog`, name: 'Backlog', type: 'backlog' },
  { id: `${team}-todo`, name: 'Todo', type: 'unstarted' },
  { id: `${team}-progress`, name: 'In Progress', type: 'started' },
  { id: `${team}-review`, name: 'In Review', type: 'started' },
  { id: `${team}-done`, name: 'Done', type: 'completed' },
  { id: `${team}-canceled`, name: 'Canceled', type: 'canceled' },
];

export const DEMO_LINEAR: FakeLinear = FakeLinearSchema.parse({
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
  data: FakeLinear,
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
  data: FakeLinear,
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

function teamsData(
  data: FakeLinear,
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
  list: (team: FakeLinear['teams'][number]) => readonly unknown[],
  field: string,
) {
  return (
    data: FakeLinear,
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
  data: FakeLinear,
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

function onIssues(
  read: (
    workspace: FakeWorkspace,
    variables: Record<string, unknown>,
  ) => Record<string, unknown>,
) {
  return (data: FakeLinear, variables: Record<string, unknown>) =>
    read(
      {
        urlKey: data.organization.urlKey,
        teams: data.teams,
        labels: data.labels,
        issues: data.issues,
      },
      variables,
    );
}

const OPERATIONS = new Map<
  string,
  (data: FakeLinear, variables: Record<string, unknown>) => unknown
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
  ['FactoryDeckIssues', onIssues(issuesData)],
  ['FactoryDeckIssuesAgain', onIssues(issuesAgainData)],
  ['FactoryDeckIssueHistory', onIssues(issueHistoryData)],
  ['FactoryDeckIssueComments', onIssues(issueCommentsData)],
]);

export const FAKE_RATE_LIMITED = 'rate-limited';
export const FAKE_UNREACHABLE = 'unreachable';

function failed(fail: string): Promise<LinearAnswer> {
  if (fail === FAKE_UNREACHABLE) {
    return Promise.reject(new Error('fetch failed'));
  }
  return Promise.resolve(
    fail === FAKE_RATE_LIMITED
      ? graphqlError(400, 'RATELIMITED', 'Rate limit exceeded')
      : graphqlError(200, 'INTERNAL_ERROR', fail),
  );
}

function answerOf(
  data: FakeLinear,
  operation: string,
  variables: Record<string, unknown>,
): LinearAnswer {
  const answer = OPERATIONS.get(operation);
  if (answer === undefined) {
    return graphqlError(400, 'GRAPHQL_VALIDATION_FAILED', 'Unknown query');
  }
  try {
    return {
      status: 200,
      headers: JSON_HEADERS,
      body: { data: answer(data, variables) },
    };
  } catch (error) {
    if (!(error instanceof UnknownFilter)) throw error;
    return graphqlError(
      400,
      'GRAPHQL_VALIDATION_FAILED',
      `Unknown filter ${error.message}`,
    );
  }
}

export function fakeLinear(input: FakeLinearData): LinearTransport {
  return ({ key, query, variables }) => {
    const data = FakeLinearSchema.parse(input);
    const operation = operationOf(query) ?? '';
    if (data.log !== undefined) {
      appendFileSync(data.log, `${JSON.stringify({ operation, variables })}\n`);
    }
    if (key !== data.key) {
      return Promise.resolve(
        graphqlError(
          401,
          'AUTHENTICATION_ERROR',
          'Authentication required, not authenticated',
        ),
      );
    }
    if (data.fail !== undefined) return failed(data.fail);
    const complexity = linearComplexity(query, variables);
    if (complexity > LINEAR_MAX_COMPLEXITY) {
      return Promise.resolve(
        graphqlError(
          400,
          'GRAPHQL_VALIDATION_FAILED',
          `Query too complex: ${complexity} points, at most ${LINEAR_MAX_COMPLEXITY}`,
        ),
      );
    }
    return Promise.resolve(answerOf(data, operation, variables));
  };
}
