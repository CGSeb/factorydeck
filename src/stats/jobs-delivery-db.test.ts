import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import {
  gitHostIssue,
  gitHostProject,
  gitHostRequest,
  job,
  jobRun,
  project,
} from '../db/schema.ts';
import { createTestDatabase, testRemote } from '../test/postgres.ts';
import { jobStats } from './jobs.ts';

const NOW = new Date('2026-03-18T12:00:00Z');
const FACTORY = '/work/factory';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let db: Database;
let close: () => Promise<void>;

const ago = (days: number): Date => new Date(NOW.getTime() - days * DAY);

interface Attempt {
  runner: string;
  outcome: string;
  startedDaysAgo: number;
  hours: number;
}

async function addJob(
  issueNumber: number,
  kind: string,
  finishedDaysAgo: number | null,
  attempts: Attempt[],
): Promise<void> {
  const [found] = await db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.slug, FACTORY));
  const [created] = await db
    .insert(job)
    .values({
      projectId: found?.id ?? 0,
      issueRef: String(issueNumber),
      agent: 'claude-code',
      state: 'succeeded',
      kind,
      createdAt: ago(30),
      queuedAt: ago(30),
      finishedAt: finishedDaysAgo === null ? null : ago(finishedDaysAgo),
      ...(kind === 'answer' ? { commentUrl: 'https://git.example/c/1' } : {}),
    })
    .returning({ id: job.id });
  let attempt = 1;
  for (const item of attempts) {
    const started = ago(item.startedDaysAgo);
    const ended = new Date(started.getTime() + item.hours * HOUR);
    await db.insert(jobRun).values({
      jobId: created?.id ?? 0,
      attempt: attempt++,
      runnerName: item.runner,
      startedAt: started,
      leaseExpiresAt: ended,
      endedAt: ended,
      outcome: item.outcome,
    });
  }
}

async function addMerged(number: number, mergedDaysAgo: number): Promise<void> {
  const remote = testRemote(FACTORY);
  await db.insert(gitHostIssue).values({
    remote,
    ref: String(number),
    number,
    title: `Issue ${String(number)}`,
    state: 'closed',
    labels: [],
    url: `https://git.example/issues/${String(number)}`,
    createdAt: ago(40),
    closedAt: ago(mergedDaysAgo),
    updatedAt: ago(mergedDaysAgo),
  });
  await db.insert(gitHostRequest).values({
    remote,
    number: number + 1000,
    title: `Request ${String(number)}`,
    state: 'merged',
    draft: false,
    headBranch: `feat/${String(number)}`,
    url: `https://git.example/pull/${String(number)}`,
    createdAt: ago(40),
    mergedAt: ago(mergedDaysAgo),
    closedAt: ago(mergedDaysAgo),
    updatedAt: ago(mergedDaysAgo),
    closes: [String(number)],
    checks: 'passing',
  });
}

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await db.insert(gitHostProject).values({
    remote: testRemote(FACTORY),
    gitHost: 'github',
    syncedFrom: new Date(),
    stageLabels: {
      ready: 'agent:ready',
      working: 'agent:working',
      needs_spec: 'agent:needs-spec',
      review: 'agent:review',
      blocked: 'agent:blocked',
    },
    autoMerge: true,
  });
  await addMerged(1, 2);
  await addMerged(2, 5);
  await addMerged(5, 9);
  await addJob(1, 'build', 2, [
    { runner: 'Box', outcome: 'failed', startedDaysAgo: 3, hours: 1 },
    { runner: 'box', outcome: 'succeeded', startedDaysAgo: 2.5, hours: 1 },
  ]);
  await addJob(2, 'fix', 1, [
    { runner: 'box', outcome: 'succeeded', startedDaysAgo: 1.1, hours: 2 },
  ]);
  await addJob(3, 'build', 1, [
    { runner: 'other', outcome: 'failed', startedDaysAgo: 1.1, hours: 1 },
  ]);
  await addJob(4, 'answer', 1, [
    { runner: 'other', outcome: 'succeeded', startedDaysAgo: 1.1, hours: 1 },
  ]);
  await addJob(5, 'build', 9, [
    { runner: 'old', outcome: 'succeeded', startedDaysAgo: 9.5, hours: 1 },
  ]);
  await addJob(6, 'build', 1, []);
  await addJob(7, 'build', null, [
    { runner: 'box', outcome: 'succeeded', startedDaysAgo: 1.1, hours: 1 },
  ]);
});

afterAll(async () => {
  await close();
});

describe('jobStats delivery and runners', () => {
  it('counts the build and fix jobs whose issue merged after their first run started', async () => {
    const stats = await jobStats(db, {
      period: '7d',
      timeZone: 'UTC',
      now: NOW,
    });
    expect(stats.delivered.current).toEqual({ jobs: 3, merged: 1 });
    expect(stats.delivered.previous).toEqual({ jobs: 1, merged: 1 });
  });

  it('counts the finished jobs that needed one run, leaving out a job whose latest run failed', async () => {
    const stats = await jobStats(db, {
      period: '7d',
      timeZone: 'UTC',
      now: NOW,
    });
    expect(stats.oneRun.current).toEqual({ jobs: 3, single: 2 });
    expect(stats.oneRun.previous).toEqual({ jobs: 1, single: 1 });
  });

  it('lists the runners of the runs ended in the period, same names together', async () => {
    const stats = await jobStats(db, {
      period: '7d',
      timeZone: 'UTC',
      now: NOW,
    });
    expect(stats.runners).toEqual([
      { name: 'box', runs: 4, busyMs: 5 * HOUR, failed: 1, peak: 2 },
      { name: 'other', runs: 2, busyMs: 2 * HOUR, failed: 1, peak: 2 },
    ]);
  });

  it('has no previous period for all time', async () => {
    const stats = await jobStats(db, {
      period: 'all',
      timeZone: 'UTC',
      now: NOW,
    });
    expect(stats.delivered).toEqual({ current: { jobs: 4, merged: 2 } });
    expect(stats.oneRun).toEqual({ current: { jobs: 4, single: 3 } });
  });
});
