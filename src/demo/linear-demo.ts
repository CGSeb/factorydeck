import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { project, trackerConnection } from '../db/schema.ts';
import { encryptConnectionToken } from '../team/token-cipher.ts';
import type { FakeGitHostData } from './fake-git-host.ts';
import type { LinearTransport } from '../trackers/linear.ts';
import {
  FAKE_SECRET_KEY,
  fakeCollectionInProcess,
} from './fake-git-host-token.ts';
import type { FakeLinearIssue } from './fake-linear-issues.ts';
import {
  DEMO_LINEAR,
  DEMO_LINEAR_KEY,
  type FakeLinearData,
  fakeLinear,
} from './fake-linear.ts';

export const EXAMPLE_TICKETS = 'example-tickets';
export const EXAMPLE_TICKETS_NAME = 'Example Tickets';
export const DEMO_LINEAR_TEAM = 'ENG';
export const DEMO_LINEAR_LABEL = 'factory';
export const DEMO_LINEAR_CONNECTION = 'Example Linear';

const DAY = 24 * 3_600_000;

export const DEMO_LINEAR_FLOW = {
  ready: 'Ready for agent',
  working: 'In Progress',
  needs_spec: 'Needs spec',
  review: 'In Review',
  blocked: 'Blocked',
};

export const DEMO_LINEAR_FACTORY = [
  'issues:',
  '  labels:',
  ...Object.entries(DEMO_LINEAR_FLOW).map(
    ([key, name]) => `    ${key}: "${name}"`,
  ),
  'tracker:',
  '  kind: linear',
  `  team: ${DEMO_LINEAR_TEAM}`,
  `  label: ${DEMO_LINEAR_LABEL}`,
  'bugs:',
  '  label: bug',
  '',
].join('\n');

export const DEMO_LINEAR_REQUEST_BRANCH = 'feat/eng-103-export';

export function demoLinearGitHub(now: Date): FakeGitHostData {
  const at = (hours: number) =>
    new Date(now.getTime() - hours * 3_600_000).toISOString();
  return {
    host: 'github',
    repository: `example-org/${EXAMPLE_TICKETS}`,
    issues: [],
    requests: [
      {
        number: 1,
        title: 'Export results to CSV',
        state: 'OPEN',
        isDraft: false,
        headRefName: DEMO_LINEAR_REQUEST_BRANCH,
        url: `https://github.com/example-org/${EXAMPLE_TICKETS}/pull/1`,
        createdAt: at(20),
        mergedAt: null,
        closedAt: null,
        updatedAt: at(2),
        body: '',
        closingIssuesReferences: [],
        statusCheckRollup: [
          {
            __typename: 'CheckRun',
            status: 'COMPLETED',
            conclusion: 'SUCCESS',
          },
        ],
        comments: [],
      },
    ],
    factory: DEMO_LINEAR_FACTORY,
  };
}

interface DemoTicket {
  number: number;
  title: string;
  state: string;
  daysAgo: number;
  cycle?: number;
  labels?: string[];
  outside?: boolean;
  team?: string;
  blocks?: string[];
}

const FLOW_STATES = [
  { id: 'eng-spec', name: 'Needs spec', type: 'backlog', color: '#f2c94c' },
  {
    id: 'eng-ready',
    name: 'Ready for agent',
    type: 'unstarted',
    color: '#4ea7fc',
  },
  { id: 'eng-blocked', name: 'Blocked', type: 'started', color: '#eb5757' },
];

const PAST_CYCLE = 1;
export const CURRENT_CYCLE = 2;
const FUTURE_CYCLE = 3;
export const CURRENT_CYCLE_NAME = 'Search sprint';

const TICKETS: readonly DemoTicket[] = [
  {
    number: 101,
    title: 'Saved searches',
    state: 'Ready for agent',
    daysAgo: 1,
    cycle: CURRENT_CYCLE,
  },
  {
    number: 102,
    title: 'Search filters panel',
    state: 'In Progress',
    daysAgo: 1,
    cycle: CURRENT_CYCLE,
    blocks: ['ENG-110'],
  },
  {
    number: 103,
    title: 'Export results to CSV',
    state: 'In Review',
    daysAgo: 2,
    cycle: CURRENT_CYCLE,
  },
  {
    number: 104,
    title: 'Bulk edit',
    state: 'Needs spec',
    daysAgo: 3,
    cycle: FUTURE_CYCLE,
  },
  {
    number: 105,
    title: 'Rate limit page',
    state: 'Blocked',
    daysAgo: 2,
    cycle: CURRENT_CYCLE,
  },
  { number: 106, title: 'Keyboard shortcuts', state: 'Todo', daysAgo: 4 },
  {
    number: 107,
    title: 'Theme settings',
    state: 'Backlog',
    daysAgo: 5,
    labels: [DEMO_LINEAR_FLOW.ready],
  },
  {
    number: 108,
    title: 'Search crashes on an empty query',
    state: 'Ready for agent',
    daysAgo: 1,
    cycle: CURRENT_CYCLE,
    labels: ['bug'],
  },
  {
    number: 109,
    title: 'Search index',
    state: 'Done',
    daysAgo: 8,
    cycle: PAST_CYCLE,
    blocks: ['ENG-111'],
  },
  {
    number: 110,
    title: 'Search history',
    state: 'Ready for agent',
    daysAgo: 1,
    cycle: CURRENT_CYCLE,
  },
  {
    number: 111,
    title: 'Search suggestions',
    state: 'Ready for agent',
    daysAgo: 1,
    cycle: CURRENT_CYCLE,
  },
  {
    number: 112,
    title: 'Search webhooks',
    state: 'Todo',
    daysAgo: 2,
    cycle: FUTURE_CYCLE,
  },
  {
    number: 120,
    title: 'Billing migration',
    state: 'In Progress',
    daysAgo: 2,
    outside: true,
    blocks: ['ENG-112'],
  },
  {
    number: 7,
    title: 'Search cluster upgrade',
    state: 'In Progress',
    daysAgo: 2,
    team: 'OPS',
    blocks: ['ENG-112'],
  },
];

function demoTicket(now: Date, ticket: DemoTicket): FakeLinearIssue {
  const team = ticket.team ?? DEMO_LINEAR_TEAM;
  const identifier = `${team}-${String(ticket.number)}`;
  const at = (days: number) =>
    new Date(now.getTime() - days * DAY).toISOString();
  const updatedAt = at(ticket.daysAgo);
  return {
    id: `demo-${identifier.toLowerCase()}`,
    identifier,
    team,
    title: ticket.title,
    state: ticket.state,
    createdAt: at(ticket.daysAgo + 6),
    updatedAt,
    completedAt: ticket.state === 'Done' ? updatedAt : null,
    canceledAt: null,
    archivedAt: null,
    labels: [
      ...(ticket.outside === true ? [] : [DEMO_LINEAR_LABEL]),
      ...(ticket.labels ?? []),
    ],
    project: null,
    assignee: null,
    cycle: ticket.cycle ?? null,
    relations: (ticket.blocks ?? []).map((to) => ({ type: 'blocks', to })),
    history: [],
    comments: [],
  };
}

export function demoLinear(now: Date): FakeLinearData {
  const at = (days: number) =>
    new Date(now.getTime() + days * DAY).toISOString();
  const cycles = [
    {
      number: PAST_CYCLE,
      name: 'Kickoff',
      endsAt: at(-7),
      completedAt: at(-7),
    },
    { number: CURRENT_CYCLE, name: CURRENT_CYCLE_NAME, endsAt: at(7) },
    { number: FUTURE_CYCLE, name: null, endsAt: at(21) },
  ];
  return {
    ...DEMO_LINEAR,
    teams: DEMO_LINEAR.teams.map((team) =>
      team.key === DEMO_LINEAR_TEAM
        ? { ...team, states: [...team.states, ...FLOW_STATES], cycles }
        : team,
    ),
    issues: TICKETS.map((ticket) => demoTicket(now, ticket)),
  };
}

export async function linkDemoLinear(
  db: Database,
  now: Date,
  slug: string,
): Promise<void> {
  const [connection] = await db
    .insert(trackerConnection)
    .values({
      kind: 'linear',
      name: DEMO_LINEAR_CONNECTION,
      site: DEMO_LINEAR.organization.urlKey,
      defaultScope: DEMO_LINEAR_TEAM,
      tokenCiphertext: 'pending',
      tokenSetAt: now,
      createdAt: now,
    })
    .returning({ id: trackerConnection.id });
  if (connection === undefined) throw new Error('No demo Linear connection');
  await db
    .update(trackerConnection)
    .set({
      tokenCiphertext: encryptConnectionToken(
        Buffer.from(FAKE_SECRET_KEY, 'base64'),
        connection.id,
        DEMO_LINEAR_KEY,
      ),
    })
    .where(eq(trackerConnection.id, connection.id));
  await db
    .update(project)
    .set({
      trackerConnectionId: connection.id,
      trackerLabel: DEMO_LINEAR_LABEL,
    })
    .where(eq(project.slug, slug));
}

export function demoCollection(
  now: Date,
): ReturnType<typeof fakeCollectionInProcess> & { linear: LinearTransport } {
  return {
    ...fakeCollectionInProcess(),
    linear: fakeLinear(demoLinear(now)),
  };
}
