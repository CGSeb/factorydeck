import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { project, trackerConnection } from '../db/schema.ts';
import { encryptConnectionToken } from '../team/token-cipher.ts';
import type { FakeGitHostData } from './fake-git-host.ts';
import { FAKE_SECRET_KEY } from './fake-git-host-token.ts';
import {
  DEMO_JIRA,
  DEMO_JIRA_EMAIL,
  DEMO_JIRA_SITE,
  DEMO_JIRA_TOKEN,
  type FakeJira,
  type FakeJiraData,
} from './fake-jira.ts';
import type { FakeJiraVersion } from './fake-jira-links.ts';
import type { FakeJiraTicketData } from './fake-jira-tickets.ts';
import { everyWay, jiraQuestionsOf } from './jira-demo-questions.ts';

export const EXAMPLE_JIRA = 'example-jira';
export const EXAMPLE_JIRA_NAME = 'Example Jira';
export const DEMO_JIRA_CONNECTION = 'Example Jira';
export const DEMO_JIRA_KEY = 'ABC';
export const DEMO_JIRA_DONE = 'Done';

const DAY = 24 * 3_600_000;

export const DEMO_JIRA_FLOW = {
  ready: 'Ready for agent',
  working: 'In Progress',
  needs_spec: 'Needs spec',
  review: 'In Review',
  blocked: 'Blocked',
};

export const DEMO_JIRA_FACTORY = [
  'issues:',
  '  labels:',
  ...Object.entries(DEMO_JIRA_FLOW).map(
    ([key, name]) => `    ${key}: "${name}"`,
  ),
  'tracker:',
  '  kind: jira',
  `  team: ${DEMO_JIRA_KEY}`,
  `  done: ${DEMO_JIRA_DONE}`,
  'bugs:',
  '  label: bug',
  '',
].join('\n');

const FLOW_STATUSES: FakeJira['projects'][number]['issueTypes'][number]['statuses'] =
  [
    { id: 'abc-spec', name: 'Needs spec', category: 'new' },
    { id: 'abc-ready', name: 'Ready for agent', category: 'new' },
    { id: 'abc-review', name: 'In Review', category: 'indeterminate' },
    { id: 'abc-blocked', name: 'Blocked', category: 'indeterminate' },
  ];

export const DEMO_JIRA_RELEASED = '1.0';
export const DEMO_JIRA_UNRELEASED = '1.1';
export const DEMO_JIRA_ARCHIVED = '0.9';

const ARCHIVED_ID = '10100';
const RELEASED_ID = '10101';
const UNRELEASED_ID = '10102';

interface DemoTicket {
  number: number;
  title: string;
  status: string;
  daysAgo: number;
  project?: string;
  labels?: string[];
  blockedBy?: string[];
  blocks?: string[];
  fixVersions?: string[];
  questions?: boolean;
}

const TICKETS: readonly DemoTicket[] = [
  {
    number: 1,
    title: 'Saved filters',
    status: 'Ready for agent',
    daysAgo: 1,
    fixVersions: [UNRELEASED_ID],
  },
  {
    number: 2,
    title: 'Filter chips',
    status: 'In Progress',
    daysAgo: 1,
    fixVersions: [UNRELEASED_ID],
    blocks: ['ABC-9'],
  },
  { number: 3, title: 'Share a filter', status: 'In Review', daysAgo: 2 },
  {
    number: 4,
    title: 'Filter presets',
    status: 'Needs spec',
    daysAgo: 3,
    questions: true,
  },
  { number: 5, title: 'Filter API limits', status: 'Blocked', daysAgo: 2 },
  { number: 6, title: 'Dark mode', status: 'To Do', daysAgo: 4 },
  {
    number: 7,
    title: 'Filters crash on an empty list',
    status: 'Ready for agent',
    daysAgo: 1,
    labels: ['bug'],
  },
  {
    number: 8,
    title: 'Filter storage',
    status: 'Done',
    daysAgo: 9,
    fixVersions: [RELEASED_ID],
    blocks: ['ABC-10'],
  },
  {
    number: 9,
    title: 'Filter sharing links',
    status: 'Ready for agent',
    daysAgo: 1,
    blockedBy: ['ABC-2'],
    fixVersions: [UNRELEASED_ID],
  },
  {
    number: 10,
    title: 'Filter export',
    status: 'Ready for agent',
    daysAgo: 1,
    blockedBy: ['ABC-8'],
  },
  {
    number: 11,
    title: 'Filter audit log',
    status: 'To Do',
    daysAgo: 2,
    blockedBy: ['OPS-3'],
  },
  {
    number: 12,
    title: 'Filter search',
    status: 'Ready for agent',
    daysAgo: 1,
    fixVersions: [RELEASED_ID, UNRELEASED_ID],
  },
  {
    number: 3,
    title: 'Search cluster upgrade',
    status: 'In Progress',
    daysAgo: 2,
    project: 'OPS',
    blocks: ['ABC-11'],
  },
];

function demoTicket(now: Date, ticket: DemoTicket): FakeJiraTicketData {
  const project = ticket.project ?? DEMO_JIRA_KEY;
  const at = (days: number) =>
    new Date(now.getTime() - days * DAY).toISOString();
  const updated = at(ticket.daysAgo);
  const id = String(
    (project === DEMO_JIRA_KEY ? 20_000 : 30_000) + ticket.number,
  );
  return {
    id,
    key: `${project}-${String(ticket.number)}`,
    project,
    summary: ticket.title,
    status: ticket.status,
    labels: ticket.labels ?? [],
    created: at(ticket.daysAgo + 6),
    updated,
    statusCategoryChanged: ticket.status === DEMO_JIRA_DONE ? updated : null,
    links: [
      ...(ticket.blockedBy ?? []).map((inward) => ({ type: 'Blocks', inward })),
      ...(ticket.blocks ?? []).map((outward) => ({ type: 'Blocks', outward })),
    ],
    fixVersions: ticket.fixVersions ?? [],
    ...(ticket.questions === true ? jiraQuestionsOf(id, updated) : {}),
  };
}

function day(now: Date, days: number): string {
  return new Date(now.getTime() + days * DAY).toISOString().slice(0, 10);
}

function versions(now: Date): FakeJiraVersion[] {
  return [
    {
      id: ARCHIVED_ID,
      name: DEMO_JIRA_ARCHIVED,
      released: false,
      archived: true,
      releaseDate: null,
    },
    {
      id: RELEASED_ID,
      name: DEMO_JIRA_RELEASED,
      released: true,
      archived: false,
      releaseDate: day(now, -8),
    },
    {
      id: UNRELEASED_ID,
      name: DEMO_JIRA_UNRELEASED,
      released: false,
      archived: false,
      releaseDate: day(now, 14),
    },
  ];
}

export function demoJira(now: Date): FakeJiraData {
  return {
    ...DEMO_JIRA,
    projects: DEMO_JIRA.projects.map((found) =>
      found.key === DEMO_JIRA_KEY
        ? {
            ...found,
            issueTypes: found.issueTypes.map((type) => ({
              ...type,
              statuses: [...type.statuses, ...FLOW_STATUSES],
            })),
            versions: versions(now),
            workflow: everyWay(
              [...(found.issueTypes[0]?.statuses ?? []), ...FLOW_STATUSES].map(
                ({ name }) => name,
              ),
            ),
          }
        : found,
    ),
    tickets: TICKETS.map((ticket) => demoTicket(now, ticket)),
  };
}

export const DEMO_JIRA_REQUEST_BRANCH = 'feat/abc-12-export';

export function demoJiraGitHub(now: Date): FakeGitHostData {
  const at = (hours: number) =>
    new Date(now.getTime() - hours * 3_600_000).toISOString();
  return {
    host: 'github',
    repository: `example-org/${EXAMPLE_JIRA}`,
    issues: [],
    requests: [
      {
        number: 1,
        title: 'Search filters',
        state: 'OPEN',
        isDraft: false,
        headRefName: DEMO_JIRA_REQUEST_BRANCH,
        url: `https://github.com/example-org/${EXAMPLE_JIRA}/pull/1`,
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
    factory: DEMO_JIRA_FACTORY,
  };
}

export async function linkDemoJira(
  db: Database,
  now: Date,
  slug: string,
): Promise<void> {
  const [connection] = await db
    .insert(trackerConnection)
    .values({
      kind: 'jira',
      name: DEMO_JIRA_CONNECTION,
      site: DEMO_JIRA_SITE,
      email: DEMO_JIRA_EMAIL,
      defaultScope: DEMO_JIRA_KEY,
      tokenCiphertext: 'pending',
      tokenSetAt: now,
      createdAt: now,
    })
    .returning({ id: trackerConnection.id });
  if (connection === undefined) throw new Error('No demo Jira connection');
  await db
    .update(trackerConnection)
    .set({
      tokenCiphertext: encryptConnectionToken(
        Buffer.from(FAKE_SECRET_KEY, 'base64'),
        connection.id,
        DEMO_JIRA_TOKEN,
      ),
    })
    .where(eq(trackerConnection.id, connection.id));
  await db
    .update(project)
    .set({ trackerConnectionId: connection.id })
    .where(eq(project.slug, slug));
}
