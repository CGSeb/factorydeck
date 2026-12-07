import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostProject, job, jobRun, project } from '../db/schema.ts';
import { createTestDatabase, testRemote } from '../test/postgres.ts';
import { jobStats } from './jobs.ts';

const NOW = new Date('2026-03-18T12:00:00Z');
const FACTORY = '/work/factory';
const PLAIN = '/work/plain';
const DAY = 24 * 3_600_000;

let db: Database;
let close: () => Promise<void>;

async function run(
  slug: string,
  number: number,
  kind: string,
  runs: {
    outcome: string;
    endedDaysAgo: number;
    failure?: string;
    cancelRequested?: boolean;
  }[],
): Promise<void> {
  const [found] = await db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.slug, slug));
  const [created] = await db
    .insert(job)
    .values({
      projectId: found?.id ?? 0,
      issueRef: String(number),
      agent: 'claude-code',
      state: 'failed',
      kind,
      createdAt: NOW,
      queuedAt: NOW,
      cancelRequestedAt: runs.some((item) => item.cancelRequested) ? NOW : null,
      ...(kind === 'answer' || kind === 'changes'
        ? { commentUrl: 'https://git.example/c/1' }
        : {}),
      ...(kind === 'changes' ? { pullRequest: 1 } : {}),
    })
    .returning({ id: job.id });
  let attempt = 1;
  for (const item of runs) {
    const ended = new Date(NOW.getTime() - item.endedDaysAgo * DAY);
    await db.insert(jobRun).values({
      jobId: created?.id ?? 0,
      attempt: attempt++,
      runnerName: 'box',
      startedAt: new Date(ended.getTime() - 120_000),
      leaseExpiresAt: ended,
      endedAt: ended,
      outcome: item.outcome,
      failure: item.failure ?? null,
    });
  }
}

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  for (const [root, synced] of [
    [FACTORY, new Date()],
    [PLAIN, null],
  ] as const) {
    await db.insert(gitHostProject).values({
      remote: testRemote(root),
      gitHost: 'github',
      syncedFrom: synced,
      stageLabels: {
        ready: 'agent:ready',
        working: 'agent:working',
        needs_spec: 'agent:needs-spec',
        review: 'agent:review',
        blocked: 'agent:blocked',
      },
      autoMerge: true,
    });
  }
  await run(FACTORY, 1, 'build', [
    { outcome: 'succeeded', endedDaysAgo: 1 },
    { outcome: 'failed', endedDaysAgo: 3, failure: 'Could not update x' },
  ]);
  await run(FACTORY, 2, 'fix', [
    { outcome: 'lost', endedDaysAgo: 2 },
    { outcome: 'idle', endedDaysAgo: 10 },
  ]);
  await run(FACTORY, 5, 'fix', [
    { outcome: 'lost', endedDaysAgo: 2, cancelRequested: true },
  ]);
  await run(FACTORY, 3, 'answer', [{ outcome: 'cancelled', endedDaysAgo: 40 }]);
  await run(PLAIN, 4, 'build', [{ outcome: 'succeeded', endedDaysAgo: 1 }]);
});

afterAll(async () => {
  await close();
});

describe('jobStats', () => {
  it('counts the runs ended in the period and in the previous one, in factory projects only', async () => {
    const stats = await jobStats(db, {
      period: '7d',
      timeZone: 'UTC',
      now: NOW,
    });
    expect(stats.current).toEqual({
      succeeded: 1,
      failed: 2,
      cancelled: 1,
      durationsMs: [120_000, 120_000, 120_000],
    });
    expect(stats.previous).toMatchObject({ succeeded: 0, failed: 1 });
    expect(stats.causes).toEqual([
      { cause: 'Repository', count: 1 },
      { cause: 'Runner lost', count: 1 },
    ]);
    expect(stats.kinds.map((item) => item.kind)).toEqual(['build', 'fix']);
    expect(stats.buckets).toHaveLength(7);
    expect(
      stats.buckets.reduce((sum, bucket) => sum + bucket.cancelled, 0),
    ).toBe(1);
  });

  it('starts all time at the week of the earliest run and has no previous period', async () => {
    const stats = await jobStats(db, {
      period: 'all',
      timeZone: 'UTC',
      now: NOW,
    });
    expect(stats).not.toHaveProperty('previous');
    expect(stats.unit).toBe('week');
    expect(stats.buckets[0]?.start).toBe('2026-02-02');
    expect(stats.kinds.map((item) => item.kind)).toEqual([
      'build',
      'fix',
      'answer',
    ]);
  });

  it('answers the runs of one project, and an empty answer for a project that is no factory', async () => {
    const plain = await jobStats(db, {
      period: 'all',
      timeZone: 'UTC',
      project: PLAIN,
      now: NOW,
    });
    expect(plain.current).toEqual({
      succeeded: 0,
      failed: 0,
      cancelled: 0,
      durationsMs: [],
    });
    expect(plain.kinds).toEqual([]);
  });
});
