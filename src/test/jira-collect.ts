import { eq } from 'drizzle-orm';
import { expect } from 'vitest';
import { project, rootRemote, trackerConnection } from '../db/schema.ts';
import {
  FAKE_SECRET_KEY,
  fakeCollectionInProcess,
} from '../demo/fake-git-host-token.ts';
import {
  DEMO_JIRA_EMAIL,
  DEMO_JIRA_SITE,
  DEMO_JIRA_TOKEN,
  type FakeJiraData,
  fakeJira,
} from '../demo/fake-jira.ts';
import type { FakeJiraTicketData } from '../demo/fake-jira-tickets.ts';
import { type CollectResult, collect } from '../git-host/collect.ts';
import { isJson } from '../git-host/parse.ts';
import { encryptSecret } from '../team/token-cipher.ts';
import type { JiraRequest, JiraTransport } from '../trackers/jira.ts';
import { T0, T2, addProject } from './git-host.ts';
import { type FactoryTracker, linearFactory } from './linear-collect.ts';
import { type OutcomeContext, githubData } from './outcome.ts';

export const FLOW = {
  ready: 'Ready for agent',
  working: 'In Progress',
  needs_spec: 'Needs spec',
  review: 'In Review',
  blocked: 'Blocked',
};

const KEY = Buffer.from(FAKE_SECRET_KEY, 'base64');

type Category = 'new' | 'indeterminate' | 'done';

const STATUSES: [string, string, Category][] = [
  ['1', 'To Do', 'new'],
  ['2', 'Needs spec', 'new'],
  ['3', 'Ready for agent', 'new'],
  ['4', 'In Progress', 'indeterminate'],
  ['5', 'In Review', 'indeterminate'],
  ['6', 'Blocked', 'indeterminate'],
  ['7', 'Done', 'done'],
  ['8', 'Closed', 'done'],
];

export const STATUS_NAMES = new Map(STATUSES.map(([id, name]) => [id, name]));

export function statusId(name: string): string {
  return STATUSES.find(([, known]) => known === name)?.[0] ?? `unknown-${name}`;
}

function projectOf(
  id: string,
  key: string,
  name: string,
): NonNullable<FakeJiraData['projects']>[number] {
  return {
    id,
    key,
    name,
    issueTypes: [
      {
        id: `${id}-task`,
        name: 'Task',
        statuses: STATUSES.filter(([, status]) => status !== 'Blocked').map(
          ([statusId, status, category]) => ({
            id: statusId,
            name: status,
            category,
          }),
        ),
      },
      {
        id: `${id}-bug`,
        name: 'Bug',
        statuses: [{ id: '6', name: 'Blocked', category: 'indeterminate' }],
      },
    ],
  };
}

export function jiraSite(
  tickets: FakeJiraTicketData[] = [],
  extra: Partial<FakeJiraData> = {},
): FakeJiraData {
  return {
    site: DEMO_JIRA_SITE,
    email: DEMO_JIRA_EMAIL,
    token: DEMO_JIRA_TOKEN,
    myself: { accountId: 'account-test' },
    projects: [
      projectOf('10000', 'ABC', 'Alpha'),
      projectOf('10010', 'OPS', 'Operations'),
    ],
    labels: ['factory', 'spec'],
    tickets,
    ...extra,
  };
}

export function jiraTicket(
  number: number,
  extra: Partial<FakeJiraTicketData> = {},
): FakeJiraTicketData {
  return {
    id: String(20_000 + number),
    key: `ABC-${String(number)}`,
    project: 'ABC',
    summary: `Ticket ${String(number)}`,
    status: 'To Do',
    created: T0,
    updated: T0,
    ...extra,
  };
}

export function change(
  id: string,
  created: string,
  from: string,
  to: string,
): NonNullable<FakeJiraTicketData['changelog']>[number] {
  return {
    id,
    created,
    items: [
      {
        fieldId: 'status',
        from: statusId(from),
        fromString: from,
        to: statusId(to),
        toString: to,
      },
    ],
  };
}

export function jiraFactory(factory: FactoryTracker = {}): string {
  return linearFactory({ kind: 'jira', states: FLOW, ...factory });
}

export interface JiraChoice {
  key?: string | null;
  label?: string | null;
  connectionCiphertext?: string;
}

export async function onJira(
  ctx: Pick<OutcomeContext, 'db' | 'work'>,
  root: string,
  choice: JiraChoice = {},
): Promise<void> {
  const db = ctx.db();
  const [connection] = await db
    .insert(trackerConnection)
    .values({
      kind: 'jira',
      name: 'Acme Jira',
      site: DEMO_JIRA_SITE,
      email: DEMO_JIRA_EMAIL,
      defaultScope: 'ABC',
      tokenCiphertext: 'pending',
      tokenSetAt: new Date(T0),
      createdAt: new Date(T0),
    })
    .returning({ id: trackerConnection.id });
  if (connection === undefined) throw new Error('No connection');
  await db
    .update(trackerConnection)
    .set({
      tokenCiphertext:
        choice.connectionCiphertext ??
        encryptSecret(
          KEY,
          { kind: 'connection', connectionId: connection.id },
          DEMO_JIRA_TOKEN,
        ),
    })
    .where(eq(trackerConnection.id, connection.id));
  const [linked] = await db
    .select({ id: project.id })
    .from(rootRemote)
    .innerJoin(project, eq(project.remote, rootRemote.remote))
    .where(eq(rootRemote.root, root));
  if (linked === undefined) throw new Error(`No project for ${root}`);
  await db
    .update(project)
    .set({
      trackerConnectionId: connection.id,
      trackerTeam: choice.key ?? null,
      trackerLabel: choice.label ?? null,
    })
    .where(eq(project.id, linked.id));
}

export async function jiraProject(
  ctx: Pick<OutcomeContext, 'db' | 'work'>,
  factory: FactoryTracker = {},
  choice: JiraChoice = {},
): Promise<string> {
  const root = await addProject(ctx.db(), ctx.work(), 'app', {
    ...githubData([], []),
    remoteFactory: jiraFactory(factory),
  });
  await onJira(ctx, root, choice);
  return root;
}

export interface JiraRun {
  result: CollectResult;
  calls: JiraRequest[];
}

export async function collectJiraWith(
  ctx: Pick<OutcomeContext, 'db' | 'work'>,
  transport: JiraTransport,
  at = T2,
): Promise<JiraRun> {
  const calls: JiraRequest[] = [];
  const result = await collect(ctx.db(), {
    ...fakeCollectionInProcess(),
    jira: (request) => {
      calls.push(request);
      return transport(request);
    },
    now: () => new Date(at),
  });
  return { result, calls };
}

export async function collectJira(
  ctx: Pick<OutcomeContext, 'db' | 'work'>,
  data: FakeJiraData,
  at = T2,
): Promise<JiraRun> {
  const run = await collectJiraWith(
    ctx,
    fakeJira(data, () => new Date(at)),
    at,
  );
  expect(run.result.failures).toEqual([]);
  return run;
}

export function requestsOf(calls: readonly JiraRequest[]): string[] {
  return calls.map(({ method, path }) => `${method} ${path}`);
}

export function bodiesOf(
  calls: readonly JiraRequest[],
  path: string,
): Record<string, unknown>[] {
  return calls
    .filter((call) => call.path === path)
    .map(({ body }) => (isJson(body) ? body : {}));
}
