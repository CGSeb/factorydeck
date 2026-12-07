import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listBugs } from '../bugs/query.ts';
import type { BugListResponse } from '../bugs/types.ts';
import type { Database } from '../db/client.ts';
import { job, jobRun, project } from '../db/schema.ts';
import { listFeatures, versionDetailOf } from '../features/query.ts';
import type { FeatureListResponse, FeatureRow } from '../features/types.ts';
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

const LONG_AGO = new Date('2020-01-01T00:00:00Z');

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
  const now = new Date();
  const [row] = await db
    .insert(job)
    .values({
      projectId: await projectId(slug),
      issueRef: String(issueNumber),
      agent: 'claude-code',
      state: 'queued',
      createdAt: now,
      queuedAt: now,
      ...values,
    })
    .returning({ id: job.id });
  return row?.id ?? 0;
}

const failed = {
  state: 'failed',
  finishedAt: new Date(),
} satisfies Partial<typeof job.$inferInsert>;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await seedMilestoneIssues(db);
  await addJob(APP, 3, failed);
  await addJob(APP, 3, {
    ...failed,
    kind: 'fix',
    createdAt: LONG_AGO,
    queuedAt: LONG_AGO,
    finishedAt: LONG_AGO,
  });
  await addJob(APP, 3, { state: 'cancelled', finishedAt: new Date() });
  await addJob(APP, 3, {
    state: 'cancelled',
    cancelRequestedAt: new Date(),
    finishedAt: new Date(),
  });
  await addJob(APP, 3, { state: 'succeeded', finishedAt: new Date() });
  await addJob(APP, 3);
  const rerun = await addJob(APP, 4, { state: 'running' });
  await db.insert(jobRun).values({
    jobId: rerun,
    attempt: 1,
    runnerName: 'demo-runner',
    startedAt: LONG_AGO,
    leaseExpiresAt: LONG_AGO,
    endedAt: LONG_AGO,
    outcome: 'failed',
  });
  await addJob(APP, 4, { state: 'succeeded', finishedAt: new Date() });
  await addJob(APP, 77, failed);
  await addJob(APP, 77);
  await addJob(LIB, 2, {
    ...failed,
    kind: 'answer',
    commentUrl: 'https://git.example/issues/2#c1',
  });
  await addJob(LIB, 2, {
    ...failed,
    kind: 'changes',
    commentUrl: 'https://git.example/pull/4#c1',
    pullRequest: 4,
  });
  await addJob(LIB, 2, { ...failed, kind: 'fix' });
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

async function features(query: string) {
  const response = await server().request(`/api/features?tz=UTC&${query}`);
  expect(response.status).toBe(200);
  const body = (await response.json()) as FeatureListResponse;
  if (body.status !== 'ok') throw new Error(body.status);
  return body.list;
}

function rowOf(rows: readonly FeatureRow[], root: string, number: number) {
  const found = rows.find(
    (item) => item.project === root && item.number === number,
  );
  if (found === undefined) throw new Error(`No row ${root}#${String(number)}`);
  return found;
}

async function bugRows(query = 'period=all') {
  const response = await server().request(`/api/bugs?tz=UTC&${query}`);
  expect(response.status).toBe(200);
  const body = (await response.json()) as BugListResponse;
  if (body.status !== 'ok') throw new Error(body.status);
  return Object.values(body.list.groups).flat();
}

describe('failed jobs of an issue in /api/features', () => {
  it('counts only the jobs whose stored state is failed, whatever their kind and age', async () => {
    const { rows } = await features('period=all');
    expect(rowOf(rows, APP, 3)).toMatchObject({
      failedJobs: 2,
      job: { state: 'queued' },
    });
    expect(rowOf(rows, LIB, 2).failedJobs).toBe(3);
  });

  it('counts a job run again by its current state, never by its runs', async () => {
    const { rows } = await features('period=all');
    expect(rowOf(rows, APP, 4)).toMatchObject({
      failedJobs: 0,
      job: { state: 'running' },
    });
  });

  it('gives 0 to an issue with no job and to the same number in another project', async () => {
    const { rows } = await features('period=all');
    expect(rowOf(rows, APP, 1).failedJobs).toBe(0);
    expect(rowOf(rows, LIB, 1).failedJobs).toBe(0);
    expect(rowOf(rows, APP, 2).failedJobs).toBe(0);
    expect(rows.every((row) => typeof row.failedJobs === 'number')).toBe(true);
  });

  it('counts the failed jobs of an issue not found, whose job stays null', async () => {
    const { rows } = await features('period=all');
    expect(rowOf(rows, APP, 77)).toMatchObject({
      issue: { status: 'not-found' },
      job: null,
      failedJobs: 1,
    });
  });

  it('counts every failed job whatever the period, and follows the project', async () => {
    const today = await features('period=today');
    expect(rowOf(today.rows, APP, 3).failedJobs).toBe(2);
    const lib = await features(`period=all&project=${encodeURIComponent(LIB)}`);
    expect(lib.rows.map((row) => [row.number, row.failedJobs])).toEqual(
      expect.arrayContaining([
        [1, 0],
        [2, 3],
      ]),
    );
    expect(lib.rows.every((row) => row.project === LIB)).toBe(true);
  });
});

describe('failed jobs of a bug in /api/bugs', () => {
  it('gives each bug its count of failed jobs', async () => {
    const rows = await bugRows();
    const of = (root: string, number: number) =>
      rows.find((row) => row.project === root && row.number === number);
    expect(of(LIB, 2)?.failedJobs).toBe(3);
    expect(of(APP, 2)?.failedJobs).toBe(0);
    expect(rows.every((row) => typeof row.failedJobs === 'number')).toBe(true);
  });
});
