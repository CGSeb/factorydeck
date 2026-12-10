import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listBugs } from '../bugs/query.ts';
import type { Database } from '../db/client.ts';
import { job, jobRun, project } from '../db/schema.ts';
import { listFeatures, versionDetailOf } from '../features/query.ts';
import type { FeatureResponse } from '../features/types.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { APP, LIB, seedMilestoneIssues } from '../test/milestone-issues.ts';
import { createTestDatabase } from '../test/postgres.ts';
import {
  signedInAuth,
  unusedGitHost,
  unusedProjects,
  unusedRoles,
  unusedSkills,
  unusedStats,
} from '../test/skill-source.ts';
import { createApp } from './app.ts';

let db: Database;
let close: () => Promise<void>;
const ids: Record<string, number> = {};
let changesAt = new Date();
const DAY = 86_400_000;
const ago = (days: number): Date => new Date(Date.now() - days * DAY);

async function projectId(slug: string): Promise<number> {
  const [row] = await db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.slug, slug));
  if (row === undefined) throw new Error(`No project ${slug}`);
  return row.id;
}

async function addJob(
  slug: string,
  issueNumber: number,
  values: Partial<typeof job.$inferInsert> = {},
): Promise<number> {
  const at = values.queuedAt ?? new Date();
  const [row] = await db
    .insert(job)
    .values({
      projectId: await projectId(slug),
      issueRef: String(issueNumber),
      agent: 'claude-code',
      state: 'queued',
      createdAt: at,
      queuedAt: at,
      ...values,
    })
    .returning({ id: job.id });
  return row?.id ?? 0;
}

const PAUSED_UNTIL = new Date('2026-12-10T15:30:00.000Z');

async function addRun(
  jobId: number | undefined,
  attempt: number,
  values: Partial<typeof jobRun.$inferInsert> = {},
): Promise<void> {
  const now = new Date();
  await db.insert(jobRun).values({
    jobId: jobId ?? 0,
    attempt,
    runnerName: 'box',
    startedAt: now,
    leaseExpiresAt: now,
    ...values,
  });
}

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await seedMilestoneIssues(db);
  ids['built'] = await addJob(APP, 1, {
    queuedAt: ago(5),
    state: 'succeeded',
    finishedAt: ago(4),
  });
  ids['failed'] = await addJob(APP, 1, {
    queuedAt: ago(3),
    state: 'failed',
    finishedAt: ago(3),
  });
  ids['tieLow'] = await addJob(APP, 1, {
    queuedAt: ago(2),
    state: 'cancelled',
    finishedAt: ago(2),
  });
  ids['tieHigh'] = await addJob(APP, 1, {
    queuedAt: ago(2),
    state: 'succeeded',
    kind: 'answer',
    commentUrl: 'https://git.example/issues/1#c1',
    finishedAt: ago(1),
  });
  changesAt = ago(1);
  ids['changes'] = await addJob(APP, 1, {
    queuedAt: changesAt,
    state: 'running',
    kind: 'changes',
    commentUrl: 'https://git.example/pull/101#c2',
    pullRequest: 101,
    cancelRequestedAt: new Date(),
    auto: true,
  });
  await addRun(ids['changes'], 1, { endedAt: ago(1), outcome: 'lost' });
  await addRun(ids['changes'], 2, { pausedUntil: PAUSED_UNTIL });
  await addRun(ids['tieHigh'], 1, { endedAt: ago(1), outcome: 'succeeded' });
  ids['oldFix'] = await addJob(APP, 2, {
    queuedAt: ago(30),
    kind: 'fix',
    state: 'failed',
    finishedAt: ago(30),
  });
  ids['newFix'] = await addJob(APP, 2, {
    queuedAt: ago(15),
    kind: 'fix',
    state: 'running',
  });
  ids['lost'] = await addJob(APP, 88, {
    queuedAt: ago(1),
    state: 'cancelled',
    finishedAt: ago(1),
  });
  await addJob(LIB, 3, { queuedAt: ago(1) });
});

afterAll(async () => {
  await close();
});

function server() {
  return createApp({
    checkDatabase: () => Promise.resolve(true),
    uiDir: '/nonexistent/factorydeck-ui',
    overview: {
      load: () => Promise.reject(new Error('Not used')),
      refreshSeconds: 10,
    },
    sessions: {
      list: () => Promise.reject(new Error('Not used')),
      detail: () => Promise.reject(new Error('Not used')),
    },
    skills: unusedSkills,
    roles: unusedRoles,
    features: {
      list: (query) => listFeatures(db, query, DEFAULT_CONFIG),
      detail: (key, query) =>
        versionDetailOf(db, key, query, {
          config: DEFAULT_CONFIG,
          state: { inactiveAfterMinutes: 30 },
        }),
      bugs: (query) => listBugs(db, query, DEFAULT_CONFIG),
    },
    projects: unusedProjects,
    gitHost: unusedGitHost,
    auth: signedInAuth,
    stats: unusedStats,
  });
}

async function answer(
  root: string,
  number: number,
  extra = '',
): Promise<{ status: number; body: FeatureResponse }> {
  const response = await server().request(
    `/api/features/${String(number)}?tz=UTC&period=today&project=${encodeURIComponent(root)}${extra}`,
  );
  return {
    status: response.status,
    body: (await response.json()) as FeatureResponse,
  };
}

async function detail(root: string, number: number, extra = '') {
  const { body } = await answer(root, number, extra);
  if (body.status !== 'ok') throw new Error(body.status);
  return body.feature;
}

describe('jobs of an issue in /api/features/<n>', () => {
  it('lists every job of the issue, latest queued first, ties by highest id', async () => {
    const { jobs } = await detail(APP, 1);
    expect(jobs.map((line) => line.id)).toEqual([
      ids['changes'],
      ids['tieHigh'],
      ids['tieLow'],
      ids['failed'],
      ids['built'],
    ]);
  });

  it('gives each job its kind, stored state, cancel, pull request and times', async () => {
    const { jobs, job: open } = await detail(APP, 1);
    expect(jobs[0]).toEqual({
      id: ids['changes'],
      kind: 'changes',
      state: 'running',
      cancelRequested: true,
      pullRequest: 101,
      queuedAt: changesAt.toISOString(),
      endedAt: null,
      pausedUntil: PAUSED_UNTIL.toISOString(),
    });
    expect(jobs[1]).toMatchObject({
      kind: 'answer',
      state: 'succeeded',
      cancelRequested: false,
      pullRequest: null,
    });
    expect(jobs[1]?.endedAt).not.toBeNull();
    expect(jobs.slice(1).map((line) => line.pausedUntil)).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(jobs.map((line) => line.state)).toEqual([
      'running',
      'succeeded',
      'cancelled',
      'failed',
      'succeeded',
    ]);
    expect(open).toEqual({
      id: ids['changes'],
      state: 'running',
      cancelRequested: true,
      kind: 'changes',
      pausedUntil: PAUSED_UNTIL.toISOString(),
    });
  });

  it('gives [] to an issue with no job', async () => {
    expect((await detail(APP, 4)).jobs).toEqual([]);
  });

  it('opens an issue not found that has a job but no session, with its jobs', async () => {
    const feature = await detail(APP, 88);
    expect(feature).toMatchObject({
      issue: { status: 'not-found' },
      kind: null,
      job: null,
      allTime: { sessions: 0, lastAt: null },
    });
    expect(feature.jobs.map((line) => line.id)).toEqual([ids['lost']]);
  });

  it('still answers 404 for an issue unknown with no job and no session', async () => {
    const { status, body } = await answer(APP, 99);
    expect(status).toBe(404);
    expect(body.status).toBe('not-found');
  });

  it('keeps the jobs of each project apart', async () => {
    expect((await detail(LIB, 1)).jobs).toEqual([]);
  });
});

describe('jobs of a bug in /api/features/<n>', () => {
  it('lists only the jobs queued in the latest version without a version parameter', async () => {
    const feature = await detail(APP, 2);
    expect(feature.version?.number).toBe(2);
    expect(feature.jobs.map((line) => line.id)).toEqual([ids['newFix']]);
  });

  it('lists the jobs queued in an older version, and the open job whatever the version', async () => {
    const feature = await detail(APP, 2, '&version=1');
    expect(feature.version?.number).toBe(1);
    expect(feature.jobs.map((line) => line.id)).toEqual([ids['oldFix']]);
    expect(feature.job?.id).toBe(ids['newFix']);
  });

  it('counts a job queued at the very start of a version in that version', async () => {
    const latest = await detail(APP, 2);
    const startedAt = latest.version?.startedAt;
    if (startedAt === undefined) throw new Error('No version');
    const atStart = await addJob(APP, 2, {
      queuedAt: new Date(startedAt),
      kind: 'fix',
      state: 'cancelled',
      finishedAt: new Date(startedAt),
    });
    expect((await detail(APP, 2)).jobs.map((line) => line.id)).toEqual([
      ids['newFix'],
      atStart,
    ]);
    expect(
      (await detail(APP, 2, '&version=1')).jobs.map((line) => line.id),
    ).toEqual([ids['oldFix']]);
  });
});
