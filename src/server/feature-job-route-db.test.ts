import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listBugs } from '../bugs/query.ts';
import type { BugListResponse } from '../bugs/types.ts';
import type { Database } from '../db/client.ts';
import { gitHostIssue, job, jobRun, project } from '../db/schema.ts';
import { listFeatures, versionDetailOf } from '../features/query.ts';
import type {
  FeatureListResponse,
  FeatureResponse,
  FeatureRow,
} from '../features/types.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { APP, LIB, seedMilestoneIssues } from '../test/milestone-issues.ts';
import { createTestDatabase, testRemote } from '../test/postgres.ts';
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

const PAUSED_UNTIL = new Date('2026-12-10T15:30:00.000Z');

async function addRun(
  name: string,
  attempt: number,
  values: Partial<typeof jobRun.$inferInsert> = {},
): Promise<void> {
  const now = new Date();
  await db.insert(jobRun).values({
    jobId: ids[name] ?? 0,
    attempt,
    runnerName: 'box',
    startedAt: now,
    leaseExpiresAt: now,
    ...values,
  });
}

function closedBug(number: number) {
  const at = (days: number) => new Date(Date.now() - days * 86_400_000);
  return {
    remote: testRemote(LIB),
    ref: String(number),
    number,
    title: `Issue ${String(number)}`,
    state: 'closed',
    labels: [{ name: 'bug', color: null }],
    url: `https://git.example/issues/${String(number)}`,
    createdAt: at(30),
    updatedAt: at(2),
    closedAt: at(2),
    milestone: null,
    reopened: false,
    stateEvents: [],
  };
}

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await seedMilestoneIssues(db);
  ids['queued'] = await addJob(APP, 1);
  ids['cancelling'] = await addJob(APP, 2, {
    state: 'running',
    cancelRequestedAt: new Date(),
  });
  await addJob(APP, 4, { state: 'succeeded', finishedAt: new Date() });
  ids['running'] = await addJob(LIB, 1, {
    state: 'running',
    kind: 'changes',
    commentUrl: 'https://git.example/pull/9#c1',
    pullRequest: 9,
  });
  ids['fixing'] = await addJob(LIB, 2, { state: 'running', kind: 'fix' });
  await addRun('fixing', 1, { endedAt: new Date(), outcome: 'lost' });
  await addRun('fixing', 2, { pausedUntil: PAUSED_UNTIL });
  await addRun('cancelling', 1);
  await addRun('queued', 1, { pausedUntil: PAUSED_UNTIL });
  await addJob(APP, 77);
  await db.insert(gitHostIssue).values([closedBug(3), closedBug(4)]);
  ids['closed'] = await addJob(LIB, 3, { kind: 'fix' });
  await addJob(LIB, 4, {
    kind: 'fix',
    state: 'failed',
    finishedAt: new Date(),
  });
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

async function detail(root: string, number: number, period = 'all') {
  const response = await server().request(
    `/api/features/${String(number)}?tz=UTC&period=${period}&project=${encodeURIComponent(root)}`,
  );
  const body = (await response.json()) as FeatureResponse;
  if (body.status !== 'ok') throw new Error(body.status);
  return body.feature;
}

describe('job of an issue in /api/features', () => {
  it('gives each row its queued or running job, whatever its kind, else null', async () => {
    const { rows } = await features('period=all');
    expect(rowOf(rows, APP, 1).job).toEqual({
      id: ids['queued'],
      state: 'queued',
      cancelRequested: false,
      kind: 'build',
      pausedUntil: null,
    });
    expect(rowOf(rows, APP, 2)).toMatchObject({
      kind: 'bug',
      job: {
        id: ids['cancelling'],
        state: 'running',
        cancelRequested: true,
        kind: 'build',
        pausedUntil: null,
      },
    });
    expect(rowOf(rows, LIB, 1).job).toEqual({
      id: ids['running'],
      state: 'running',
      cancelRequested: false,
      kind: 'changes',
      pausedUntil: null,
    });
    expect(rowOf(rows, LIB, 2).job).toEqual({
      id: ids['fixing'],
      state: 'running',
      cancelRequested: false,
      kind: 'fix',
      pausedUntil: PAUSED_UNTIL.toISOString(),
    });
    expect(rowOf(rows, APP, 4).job).toBeNull();
    expect(rowOf(rows, APP, 3).job).toBeNull();
    expect(rows.every((row) => 'job' in row)).toBe(true);
  });

  it('gives null for an issue not found, even with an open job', async () => {
    const { rows } = await features('period=all');
    expect(rowOf(rows, APP, 77)).toMatchObject({
      issue: { status: 'not-found' },
      job: null,
    });
  });

  it('takes the job at the time of the request, whatever the period', async () => {
    const { rows } = await features('period=today');
    expect(rows.map((row) => [row.project, row.number, row.job?.id])).toEqual(
      expect.arrayContaining([[APP, 2, ids['cancelling']]]),
    );
    expect((await detail(APP, 1, 'today')).job?.id).toBe(ids['queued']);
  });
});

describe('job of an issue in /api/features/<n>', () => {
  it('gives the queued or running job of the issue, else null', async () => {
    expect((await detail(APP, 1)).job).toEqual({
      id: ids['queued'],
      state: 'queued',
      cancelRequested: false,
      kind: 'build',
      pausedUntil: null,
    });
    expect((await detail(APP, 2)).job).toEqual({
      id: ids['cancelling'],
      state: 'running',
      cancelRequested: true,
      kind: 'build',
      pausedUntil: null,
    });
    expect((await detail(LIB, 2)).job).toEqual({
      id: ids['fixing'],
      state: 'running',
      cancelRequested: false,
      kind: 'fix',
      pausedUntil: PAUSED_UNTIL.toISOString(),
    });
    expect((await detail(APP, 4)).job).toBeNull();
    expect(await detail(APP, 77)).toMatchObject({
      issue: { status: 'not-found' },
      job: null,
    });
  });
});

async function bugGroups(query = 'period=all') {
  const response = await server().request(`/api/bugs?tz=UTC&${query}`);
  expect(response.status).toBe(200);
  const body = (await response.json()) as BugListResponse;
  if (body.status !== 'ok') throw new Error(body.status);
  return body.list.groups;
}

describe('job of a bug in /api/bugs', () => {
  it('gives each bug of every group its queued or running job, else null', async () => {
    const groups = await bugGroups();
    const rows = Object.values(groups).flat();
    expect(rows.every((row) => 'job' in row)).toBe(true);
    const of = (root: string, number: number) =>
      rows.find((row) => row.project === root && row.number === number)?.job;
    expect(of(APP, 2)).toEqual({
      id: ids['cancelling'],
      state: 'running',
      cancelRequested: true,
      kind: 'build',
      pausedUntil: null,
    });
    expect(of(LIB, 2)).toEqual({
      id: ids['fixing'],
      state: 'running',
      cancelRequested: false,
      kind: 'fix',
      pausedUntil: PAUSED_UNTIL.toISOString(),
    });
    expect(groups.fixed.find((row) => row.number === 3)?.job).toEqual({
      id: ids['closed'],
      state: 'queued',
      cancelRequested: false,
      kind: 'fix',
      pausedUntil: null,
    });
  });

  it('gives null to a bug whose job ended', async () => {
    const groups = await bugGroups();
    expect(groups.fixed.find((row) => row.number === 4)).toMatchObject({
      job: null,
    });
  });
});
