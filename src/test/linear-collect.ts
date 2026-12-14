import { asc, eq } from 'drizzle-orm';
import { expect } from 'vitest';
import {
  gitHostIssue,
  gitHostProject,
  project,
  rootRemote,
  trackerConnection,
} from '../db/schema.ts';
import {
  FAKE_SECRET_KEY,
  fakeCollectionInProcess,
} from '../demo/fake-git-host-token.ts';
import type { FakeLinearIssue } from '../demo/fake-linear-issues.ts';
import {
  DEMO_LINEAR_KEY,
  type FakeLinearData,
  fakeLinear,
} from '../demo/fake-linear.ts';
import { type CollectResult, collect } from '../git-host/collect.ts';
import { encryptSecret } from '../team/token-cipher.ts';
import type { LinearRequest, LinearTransport } from '../trackers/linear.ts';
import { T0, T2, addProject } from './git-host.ts';
import type { OutcomeContext } from './outcome.ts';
import { githubData } from './outcome.ts';

export const STATUSES = {
  ready: 'Ready for agent',
  working: 'In Progress',
  needs_spec: 'Needs spec',
  review: 'In Review',
  blocked: 'Blocked',
};

const KEY = Buffer.from(FAKE_SECRET_KEY, 'base64');

const teamStates = (team: string) => [
  { id: `${team}-backlog`, name: 'Backlog', type: 'backlog' },
  { id: `${team}-spec`, name: 'Needs spec', type: 'backlog', color: '#f2c94c' },
  { id: `${team}-todo`, name: 'Todo', type: 'unstarted' },
  {
    id: `${team}-ready`,
    name: 'Ready for agent',
    type: 'unstarted',
    color: '#4ea7fc',
  },
  { id: `${team}-progress`, name: 'In Progress', type: 'started' },
  { id: `${team}-review`, name: 'In Review', type: 'started' },
  { id: `${team}-blocked`, name: 'Blocked', type: 'started' },
  { id: `${team}-done`, name: 'Done', type: 'completed' },
  { id: `${team}-canceled`, name: 'Canceled', type: 'canceled' },
  { id: `${team}-duplicate`, name: 'Duplicate', type: 'duplicate' },
];

export function workspace(
  issues: FakeLinearData['issues'] = [],
): FakeLinearData {
  return {
    key: DEMO_LINEAR_KEY,
    viewer: { id: 'user-test', name: 'Test Manager' },
    organization: { urlKey: 'example', name: 'Example' },
    teams: [
      {
        id: 'team-eng',
        key: 'ENG',
        name: 'Engineering',
        states: teamStates('eng'),
        projects: [{ id: 'project-web', name: 'Web app' }],
      },
      {
        id: 'team-ops',
        key: 'OPS',
        name: 'Operations',
        states: teamStates('ops'),
      },
    ],
    labels: [
      { name: 'factory', team: null, color: '#5e6ad2' },
      { name: 'spec', team: null, color: '#26b5ce' },
    ],
    issues,
  };
}

export function ticket(
  number: number,
  extra: Partial<FakeLinearIssue> = {},
): FakeLinearIssue {
  return {
    id: `issue-${String(number)}`,
    identifier: `ENG-${String(number)}`,
    team: 'ENG',
    title: `Ticket ${String(number)}`,
    state: 'Todo',
    createdAt: T0,
    updatedAt: T0,
    completedAt: null,
    canceledAt: null,
    archivedAt: null,
    labels: [],
    project: null,
    assignee: null,
    cycle: null,
    relations: [],
    history: [],
    comments: [],
    ...extra,
  };
}

export interface FactoryTracker {
  kind?: string;
  team?: string;
  project?: string;
  label?: string;
  states?: Record<keyof typeof STATUSES, string>;
  bug?: string;
  done?: string;
}

export function linearFactory({
  kind = 'linear',
  team,
  project: linearProject,
  label,
  states = STATUSES,
  bug,
  done,
}: FactoryTracker = {}): string {
  return [
    'version: 2',
    'repository:',
    '  git_host: github',
    'issues:',
    '  labels:',
    '    spec: spec',
    ...Object.entries(states).map(([key, name]) => `    ${key}: "${name}"`),
    ...(bug === undefined ? [] : ['bugs:', `  label: "${bug}"`]),
    'tracker:',
    `  kind: ${kind}`,
    ...(team === undefined ? [] : [`  team: ${team}`]),
    ...(linearProject === undefined ? [] : [`  project: ${linearProject}`]),
    ...(label === undefined ? [] : [`  label: ${label}`]),
    ...(done === undefined ? [] : [`  done: "${done}"`]),
    '',
  ].join('\n');
}

export interface LinearChoice {
  team?: string | null;
  project?: { id: string; name: string } | null;
  label?: string | null;
  ownKey?: string;
  connectionCiphertext?: string;
}

export async function onLinear(
  ctx: Pick<OutcomeContext, 'db' | 'work'>,
  root: string,
  choice: LinearChoice = {},
): Promise<void> {
  const db = ctx.db();
  const [connection] = await db
    .insert(trackerConnection)
    .values({
      kind: 'linear',
      name: 'Acme Linear',
      site: 'example',
      defaultScope: 'ENG',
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
          DEMO_LINEAR_KEY,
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
      trackerTeam: choice.team ?? null,
      trackerProjectId: choice.project?.id ?? null,
      trackerProjectName: choice.project?.name ?? null,
      trackerLabel: choice.label ?? null,
      ...(choice.ownKey === undefined
        ? {}
        : {
            trackerTokenCiphertext: encryptSecret(
              KEY,
              { kind: 'project-tracker', projectId: linked.id },
              choice.ownKey,
            ),
            trackerTokenSetAt: new Date(T0),
          }),
    })
    .where(eq(project.id, linked.id));
}

export async function linearProject(
  ctx: Pick<OutcomeContext, 'db' | 'work'>,
  factory: FactoryTracker = {},
  choice: LinearChoice = {},
): Promise<string> {
  const root = await addProject(ctx.db(), ctx.work(), 'app', {
    ...githubData([], []),
    remoteFactory: linearFactory(factory),
  });
  await onLinear(ctx, root, choice);
  return root;
}

export interface LinearRun {
  result: CollectResult;
  calls: LinearRequest[];
}

export async function collectWith(
  ctx: Pick<OutcomeContext, 'db' | 'work'>,
  transport: LinearTransport,
  at = T2,
): Promise<LinearRun> {
  const calls: LinearRequest[] = [];
  const result = await collect(ctx.db(), {
    ...fakeCollectionInProcess(),
    linear: (request) => {
      calls.push(request);
      return transport(request);
    },
    now: () => new Date(at),
  });
  return { result, calls };
}

export async function collectLinear(
  ctx: Pick<OutcomeContext, 'db' | 'work'>,
  data: FakeLinearData,
  at = T2,
): Promise<LinearRun> {
  const run = await collectWith(ctx, fakeLinear(data), at);
  expect(run.result.failures).toEqual([]);
  return run;
}

export function operations(calls: readonly LinearRequest[]): string[] {
  return calls.map(
    ({ query }) => /(?:query|mutation)\s+(\w+)/.exec(query)?.[1] ?? '',
  );
}

export async function storedTickets(
  ctx: Pick<OutcomeContext, 'db' | 'work'>,
): Promise<(typeof gitHostIssue.$inferSelect)[]> {
  return ctx.db().select().from(gitHostIssue).orderBy(asc(gitHostIssue.ref));
}

export async function storedProject(
  ctx: Pick<OutcomeContext, 'db' | 'work'>,
): Promise<typeof gitHostProject.$inferSelect | undefined> {
  const [row] = await ctx.db().select().from(gitHostProject);
  return row;
}
