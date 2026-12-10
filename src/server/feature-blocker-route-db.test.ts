import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostIssue, job, project } from '../db/schema.ts';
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
let jobId: number;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await seedMilestoneIssues(db);
  await update(APP, 3, { state: 'closed', closedAt: new Date() });
  await update(APP, 2, { blockedBy: ['77', '4', '3', '1'] });
  await update(APP, 6, { blockedBy: ['2'] });
  await update(LIB, 1, { blockedBy: ['2'] });
  jobId = await addJob(APP, '4');
});

async function addJob(slug: string, reference: string): Promise<number> {
  const [owner] = await db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.slug, slug));
  if (owner === undefined) throw new Error(`No project ${slug}`);
  const now = new Date();
  const [row] = await db
    .insert(job)
    .values({
      projectId: owner.id,
      issueRef: reference,
      agent: 'claude-code',
      state: 'queued',
      createdAt: now,
      queuedAt: now,
    })
    .returning({ id: job.id });
  return row?.id ?? 0;
}

async function update(
  root: string,
  number: number,
  values: Partial<typeof gitHostIssue.$inferInsert>,
): Promise<void> {
  await db
    .update(gitHostIssue)
    .set(values)
    .where(
      and(
        eq(gitHostIssue.remote, testRemote(root)),
        eq(gitHostIssue.number, number),
      ),
    );
}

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
      bugs: () => Promise.reject(new Error('Not used')),
    },
    projects: unusedProjects,
    gitHost: unusedGitHost,
    auth: signedInAuth,
    stats: unusedStats,
  });
}

async function features(query: string) {
  const response = await server().request(
    `/api/features?tz=UTC&period=all&${query}`,
  );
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

function appBlockers() {
  return [
    {
      number: 1,
      reference: '1',
      title: 'Issue 1',
      state: 'merged',
      stage: 'merged',
      kind: 'feature',
      job: null,
      waitingOn: [],
    },
    {
      number: 3,
      reference: '3',
      title: 'Issue 3',
      state: 'closed',
      stage: 'closed',
      kind: 'feature',
      job: null,
      waitingOn: [],
    },
    {
      number: 4,
      reference: '4',
      title: 'Issue 4',
      state: 'open',
      stage: 'open',
      kind: 'feature',
      job: {
        id: jobId,
        state: 'queued',
        cancelRequested: false,
        kind: 'build',
        pausedUntil: null,
      },
      waitingOn: [],
    },
    {
      number: 77,
      reference: '77',
      title: null,
      state: 'unknown',
      stage: null,
      kind: null,
      job: null,
      waitingOn: [],
    },
  ];
}

describe('/api/features with git host blockers', () => {
  it('gives each issue row its blockers sorted by number, or an empty list', async () => {
    const { rows } = await features('');
    expect(rowOf(rows, APP, 2)).toMatchObject({ number: 2, reference: '2' });
    expect(rowOf(rows, APP, 2).blockedBy).toEqual(appBlockers());
    expect(rowOf(rows, APP, 6).blockedBy).toEqual([
      {
        number: 2,
        reference: '2',
        title: 'Issue 2',
        state: 'open',
        stage: 'open',
        kind: 'bug',
        job: null,
        waitingOn: ['4', '77'],
      },
    ]);
    expect(rowOf(rows, LIB, 1).blockedBy).toEqual([
      {
        number: 2,
        reference: '2',
        title: 'Issue 2',
        state: 'open',
        stage: 'open',
        kind: 'bug',
        job: null,
        waitingOn: [],
      },
    ]);
    expect(rowOf(rows, APP, 4).blockedBy).toEqual([]);
    expect(rowOf(rows, APP, 77)).toMatchObject({
      issue: { status: 'not-found' },
      blockedBy: [],
    });
  });
});

describe('/api/features/<n> with git host blockers', () => {
  async function detail(number: number, query = '') {
    const response = await server().request(
      `/api/features/${String(number)}?tz=UTC&period=all&project=${encodeURIComponent(APP)}${query}`,
    );
    const body = (await response.json()) as FeatureResponse;
    if (body.status !== 'ok') throw new Error(body.status);
    return body.feature;
  }

  it('gives the blockers of the issue with each state, or an empty list', async () => {
    expect(await detail(2)).toMatchObject({ number: 2, reference: '2' });
    expect((await detail(2)).blockedBy).toEqual(appBlockers());
    expect((await detail(6)).blockedBy).toMatchObject([
      { reference: '2', kind: 'bug', job: null, waitingOn: ['4', '77'] },
    ]);
    expect((await detail(4)).blockedBy).toEqual([]);
    expect(await detail(77)).toMatchObject({
      issue: { status: 'not-found' },
      blockedBy: [],
    });
  });
});
