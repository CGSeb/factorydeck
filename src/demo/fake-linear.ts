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
});

export const FakeLinearSchema = z.object({
  key: z.string(),
  viewer: z.object({ id: z.string(), name: z.string() }),
  organization: z.object({ urlKey: z.string(), name: z.string() }),
  teams: z.array(TeamSchema),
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
    { id: 'team-eng', key: 'ENG', name: 'Engineering', states: states('eng') },
    { id: 'team-ops', key: 'OPS', name: 'Operations', states: states('ops') },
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
    if (operationOf(query) !== 'FactoryDeckCheck') {
      return Promise.resolve(
        graphqlError(400, 'GRAPHQL_VALIDATION_FAILED', 'Unknown query'),
      );
    }
    const team = variables['team'];
    const answer: LinearAnswer = {
      status: 200,
      headers: JSON_HEADERS,
      body: {
        data: {
          viewer: { id: data.viewer.id },
          organization: { urlKey: data.organization.urlKey },
          teams: {
            nodes: data.teams
              .filter((candidate) => candidate.key === team)
              .map(({ key: teamKey }) => ({ key: teamKey })),
          },
        },
      },
    };
    return Promise.resolve(answer);
  };
}
