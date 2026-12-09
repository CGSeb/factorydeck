import { eq } from 'drizzle-orm';
import {
  account,
  gitHostIssue,
  gitHostMilestone,
  gitHostProject,
  job,
  project,
} from '../db/schema.ts';
import { START } from './auth-app.ts';
import { seedGitHostRows } from './project-rows.ts';
import { h } from './team-status.ts';
import type { LinearRequest } from '../trackers/linear.ts';
import {
  type Answer,
  asManager,
  call,
  created,
  useFakeLinear,
} from './trackers.ts';

export const SHOP = 'github.com/example-org/shop';

export const LINEAR_STATES = {
  ready: 'Todo',
  working: 'In Progress',
  needs_spec: 'Backlog',
  review: 'In Review',
  blocked: 'Canceled',
};

export interface FactoryValues {
  kind?: string | null;
  team?: string | null;
  project?: string | null;
  label?: string | null;
  done?: string | null;
  states?: Record<keyof typeof LINEAR_STATES, string>;
}

export async function addProject(
  name = 'Shop',
  remote = SHOP,
): Promise<number> {
  const [row] = await h.db
    .insert(project)
    .values({
      name,
      slug: name.toLowerCase().replaceAll(' ', '-'),
      remote,
      createdAt: START,
    })
    .returning({ id: project.id });
  if (row === undefined) throw new Error('Project not added');
  return row.id;
}

export async function collected(
  remote = SHOP,
  {
    kind = 'linear',
    team = null,
    project: linearProject = null,
    label = null,
    done = 'Done',
    states = LINEAR_STATES,
  }: FactoryValues = {},
): Promise<void> {
  await h.db.insert(gitHostProject).values({
    remote,
    gitHost: 'github',
    syncedFrom: START,
    stageLabels: states,
    trackerKind: kind,
    trackerTeam: team,
    trackerProject: linearProject,
    trackerLabel: label,
    trackerDone: done,
  });
}

export async function collectedProject(
  values: FactoryValues = {},
  name = 'Shop',
  remote = SHOP,
): Promise<number> {
  const id = await addProject(name, remote);
  await collected(remote, values);
  return id;
}

export async function withIssues(remote = SHOP): Promise<void> {
  await seedGitHostRows(h.db, remote);
}

export function trackerPath(id: number | string): string {
  return `/api/admin/projects/${String(id)}/tracker`;
}

export function getTracker(
  cookie: string,
  id: number | string,
): Promise<Answer> {
  return call('GET', trackerPath(id), cookie);
}

export function putTracker(
  cookie: string,
  id: number | string,
  body: unknown,
): Promise<Answer> {
  return call('PUT', trackerPath(id), cookie, body);
}

export async function storedProject(
  id: number,
): Promise<typeof project.$inferSelect | undefined> {
  const [row] = await h.db.select().from(project).where(eq(project.id, id));
  return row;
}

export async function collectedRows(
  remote = SHOP,
): Promise<{ issues: number; milestones: number; syncedFrom: Date | null }> {
  const issues = await h.db
    .select({ ref: gitHostIssue.ref })
    .from(gitHostIssue)
    .where(eq(gitHostIssue.remote, remote));
  const milestones = await h.db
    .select({ id: gitHostMilestone.id })
    .from(gitHostMilestone)
    .where(eq(gitHostMilestone.remote, remote));
  const [state] = await h.db
    .select({ syncedFrom: gitHostProject.syncedFrom })
    .from(gitHostProject)
    .where(eq(gitHostProject.remote, remote));
  return {
    issues: issues.length,
    milestones: milestones.length,
    syncedFrom: state?.syncedFrom ?? null,
  };
}

export async function addJob(
  projectId: number,
  state: 'queued' | 'running' | 'succeeded',
  issueRef = '1',
): Promise<void> {
  await h.db.insert(job).values({
    projectId,
    issueRef,
    agent: 'claude-code',
    state,
    createdAt: START,
    queuedAt: START,
    ...(state === 'succeeded' ? { finishedAt: START, result: 'Done' } : {}),
  });
}

export const FACTORY = {
  kind: 'linear',
  team: null,
  project: null,
  label: null,
  done: 'Done',
  states: LINEAR_STATES,
};

export function gitHostAnswer(factory: unknown): Record<string, unknown> {
  return {
    status: 'ok',
    refreshSeconds: 10,
    connection: null,
    team: null,
    effectiveTeam: null,
    project: null,
    label: null,
    ownToken: null,
    factory,
    unclosed: [],
  };
}

export async function managerId(): Promise<number> {
  const [row] = await h.db
    .select({ id: account.id })
    .from(account)
    .where(eq(account.email, 'ada@example.test'));
  return row?.id ?? 0;
}

export function invalid(field: string, message: string): Answer {
  return { status: 400, body: { error: 'INVALID_FIELD', message, field } };
}

export function refused(error: string, message: string, status = 422): Answer {
  return { status, body: { error, message } };
}

export interface TrackerSetUp {
  calls: LinearRequest[];
  cookie: string;
  connection: number;
  id: number;
}

export async function setUp(values: FactoryValues = {}): Promise<TrackerSetUp> {
  const calls = useFakeLinear();
  const cookie = await asManager();
  const connection = await created(cookie);
  const id = await collectedProject(values);
  return { calls, cookie, connection, id };
}
