import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import {
  apiCall,
  gitHostProject,
  job,
  jobRun,
  project,
  session,
  subAgent,
} from '../db/schema.ts';
import { createTestDatabase, testRemote } from '../test/postgres.ts';
import { jobStats } from './jobs.ts';
import { sessionTokens } from './run-tokens.ts';

const NOW = new Date('2026-03-18T12:00:00Z');
const FACTORY = '/work/factory';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let db: Database;
let close: () => Promise<void>;
let calls = 0;

function ago(ms: number): Date {
  return new Date(NOW.getTime() - ms);
}

async function call(
  sessionId: string,
  input: number,
  subAgentId: string | null = null,
): Promise<void> {
  calls += 1;
  await db.insert(apiCall).values({
    sourcePath: `/logs/${sessionId}.jsonl`,
    requestKey: `req_${String(calls)}`,
    sessionId,
    subAgentId,
    at: NOW,
    model: 'claude-sonnet-4-5',
    inputTokens: input,
    cacheWriteTokens: 1,
    cacheReadTokens: 10,
    outputTokens: 100,
  });
}

interface RunSpec {
  kind?: string;
  queuedAgo: number | null;
  startedAgo: number;
  endedAgo: number | null;
  sessionId: string | null;
}

async function jobWith(number: number, runs: RunSpec[]): Promise<void> {
  const [found] = await db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.slug, FACTORY));
  const [created] = await db
    .insert(job)
    .values({
      projectId: found?.id ?? 0,
      issueRef: String(number),
      agent: 'claude-code',
      state: 'failed',
      kind: runs[0]?.kind ?? 'build',
      createdAt: NOW,
      queuedAt: NOW,
    })
    .returning({ id: job.id });
  let attempt = 1;
  for (const item of runs) {
    await db.insert(jobRun).values({
      jobId: created?.id ?? 0,
      attempt: attempt++,
      runnerName: 'box',
      startedAt: ago(item.startedAgo),
      queuedAt: item.queuedAgo === null ? null : ago(item.queuedAgo),
      leaseExpiresAt: NOW,
      endedAt: item.endedAgo === null ? null : ago(item.endedAgo),
      outcome: item.endedAgo === null ? null : 'succeeded',
      sessionId: item.sessionId,
    });
  }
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
  await db
    .insert(session)
    .values(['solo', 'shared', 'empty', 'old'].map((id) => ({ id })));
  await db
    .insert(subAgent)
    .values({ sessionId: 'solo', id: 'helper', agentType: 'builder' });
  await call('solo', 1000);
  await call('solo', 500, 'helper');
  await call('shared', 200);
  await call('old', 40);
  await jobWith(1, [
    {
      queuedAgo: DAY + 60_000,
      startedAgo: DAY,
      endedAgo: DAY - 600_000,
      sessionId: 'solo',
    },
  ]);
  await jobWith(2, [
    {
      kind: 'fix',
      queuedAgo: 2 * DAY + 30_000,
      startedAgo: 2 * DAY,
      endedAgo: 2 * DAY - 600_000,
      sessionId: 'shared',
    },
    {
      kind: 'fix',
      queuedAgo: DAY + 90_000,
      startedAgo: DAY + 60_000,
      endedAgo: 3 * HOUR,
      sessionId: 'shared',
    },
  ]);
  await jobWith(3, [
    {
      queuedAgo: 3 * DAY + 10_000,
      startedAgo: 3 * DAY,
      endedAgo: 3 * DAY - 600_000,
      sessionId: 'missing',
    },
  ]);
  await jobWith(4, [
    {
      queuedAgo: null,
      startedAgo: 4 * DAY,
      endedAgo: 4 * DAY - 600_000,
      sessionId: 'empty',
    },
  ]);
  await jobWith(5, [
    {
      queuedAgo: HOUR + 120_000,
      startedAgo: HOUR,
      endedAgo: null,
      sessionId: null,
    },
  ]);
  await jobWith(6, [
    {
      queuedAgo: 10 * DAY + 5_000,
      startedAgo: 10 * DAY,
      endedAgo: 10 * DAY - 600_000,
      sessionId: 'old',
    },
  ]);
});

afterAll(async () => {
  await close();
});

describe('jobStats waits and tokens', () => {
  it('measures the queue time of the runs started in the period, a running run included', async () => {
    const stats = await jobStats(db, {
      period: '7d',
      timeZone: 'UTC',
      now: NOW,
    });
    expect(stats.queueTime).toEqual({
      value: 30_000,
      p90: 120_000,
      n: 5,
      previous: { value: 5000, p90: 5000, n: 1 },
    });
  });

  it('counts the tokens of the sessions of the runs ended in the period, a shared one once', async () => {
    const stats = await jobStats(db, {
      period: '7d',
      timeZone: 'UTC',
      now: NOW,
    });
    expect(stats.tokensPerRun).toEqual({
      value: 311,
      total: 2_033,
      n: 3,
      previous: { value: 151, total: 151, n: 1 },
    });
  });

  it('gives each kind its median wait and median tokens over the runs that have them', async () => {
    const stats = await jobStats(db, {
      period: '7d',
      timeZone: 'UTC',
      now: NOW,
    });
    expect(stats.kinds).toMatchObject([
      {
        kind: 'build',
        medianWaitMs: 35_000,
        waitRuns: 2,
        medianTokens: 861,
        tokenRuns: 2,
      },
      {
        kind: 'fix',
        medianWaitMs: 30_000,
        waitRuns: 2,
        medianTokens: 311,
        tokenRuns: 1,
      },
    ]);
  });

  it('has no previous period for all time and counts every run', async () => {
    const stats = await jobStats(db, {
      period: 'all',
      timeZone: 'UTC',
      now: NOW,
    });
    expect(stats.queueTime).toMatchObject({ n: 6 });
    expect(stats.queueTime).not.toHaveProperty('previous');
    expect(stats.tokensPerRun).toMatchObject({ n: 4 });
  });
});

describe('sessionTokens', () => {
  it('sums every call of a stored session, sub-agents included, and skips the others', async () => {
    const found = await sessionTokens(db, ['solo', 'empty', 'missing']);
    expect(found).toEqual(
      new Map([
        ['solo', 1_722],
        ['empty', 0],
      ]),
    );
  });

  it('gives the same totals in chunks and with repeated ids', async () => {
    const ids = ['solo', 'empty', 'missing', 'solo', 'empty'];
    expect(await sessionTokens(db, ids, 1)).toEqual(
      await sessionTokens(db, ids),
    );
    expect(await sessionTokens(db, ids, 2)).toEqual(
      new Map([
        ['solo', 1_722],
        ['empty', 0],
      ]),
    );
  });

  it('asks nothing of the database without an id', async () => {
    expect(await sessionTokens(db, [])).toEqual(new Map());
  });
});
