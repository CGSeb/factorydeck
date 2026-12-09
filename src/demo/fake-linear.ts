import { appendFileSync } from 'node:fs';
import { z } from 'zod';
import type { LinearAnswer, LinearTransport } from '../trackers/linear.ts';
import { closeStatesData, closeTicketsData } from './fake-linear-close.ts';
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
} from './fake-linear-issues.ts';
import {
  checkData,
  cyclesData,
  projectCheckData,
  teamLabelsData,
  teamListData,
  teamsData,
} from './fake-linear-teams.ts';
import {
  FakeEntityNotFound,
  commentCreateData,
  issueStateData,
  teamStatusesData,
} from './fake-linear-writes.ts';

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
  cycles: z
    .array(
      z.object({
        number: z.number(),
        name: z.string().nullable().default(null),
        endsAt: z.string(),
        completedAt: z.string().nullable().default(null),
      }),
    )
    .default([]),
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

export type FakeLinear = z.output<typeof FakeLinearSchema>;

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
  return /^\s*(?:query|mutation)\s+(\w+)/.exec(query)?.[1];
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
  ['FactoryDeckCloseStates', closeStatesData],
  ['FactoryDeckCloseTickets', closeTicketsData],
  ['FactoryDeckIssues', onIssues(issuesData)],
  ['FactoryDeckIssuesAgain', onIssues(issuesAgainData)],
  ['FactoryDeckIssueBlockedBy', onIssues(issuesData)],
  ['FactoryDeckIssueBlocks', onIssues(issuesData)],
  ['FactoryDeckCycles', cyclesData],
  ['FactoryDeckIssueHistory', onIssues(issueHistoryData)],
  ['FactoryDeckIssueComments', onIssues(issueCommentsData)],
  ['FactoryDeckTeamStatuses', teamStatusesData],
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

const WRITES = new Map<
  string,
  (
    data: FakeLinear,
    input: FakeLinearData,
    variables: Record<string, unknown>,
    now: string,
  ) => unknown
>([
  ['FactoryDeckCommentCreate', commentCreateData],
  ['FactoryDeckIssueState', issueStateData],
]);

interface Asked {
  data: FakeLinear;
  input: FakeLinearData;
  operation: string;
  variables: Record<string, unknown>;
  now: Date;
}

function operationAnswer({
  data,
  input,
  operation,
  variables,
  now,
}: Asked): (() => unknown) | undefined {
  const read = OPERATIONS.get(operation);
  if (read !== undefined) return () => read(data, variables);
  const write = WRITES.get(operation);
  if (write === undefined) return undefined;
  return () => write(data, input, variables, now.toISOString());
}

function answerOf(asked: Asked): LinearAnswer {
  const answer = operationAnswer(asked);
  if (answer === undefined) {
    return graphqlError(400, 'GRAPHQL_VALIDATION_FAILED', 'Unknown query');
  }
  try {
    return {
      status: 200,
      headers: JSON_HEADERS,
      body: { data: answer() },
    };
  } catch (error) {
    if (error instanceof FakeEntityNotFound) {
      return graphqlError(200, 'INVALID_INPUT', error.message);
    }
    if (!(error instanceof UnknownFilter)) throw error;
    return graphqlError(
      400,
      'GRAPHQL_VALIDATION_FAILED',
      `Unknown filter ${error.message}`,
    );
  }
}

export function fakeLinear(
  input: FakeLinearData,
  now: () => Date = () => new Date(),
): LinearTransport {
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
    return Promise.resolve(
      answerOf({ data, input, operation, variables, now: now() }),
    );
  };
}
