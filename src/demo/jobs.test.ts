import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { asc, eq } from 'drizzle-orm';
import { gitHostProject, job, jobEvent, jobRun } from '../db/schema.ts';
import { jobStats } from '../stats/jobs.ts';
import { createTestDatabase, testRemote } from '../test/postgres.ts';
import { issueJobLines } from '../runners/issue-jobs.ts';
import { runEvents } from '../runners/run-events-read.ts';
import {
  FAILING_BUG,
  MISSING_ISSUE,
  QUEUED_ISSUE,
  VERSIONED_BUG,
  addDemoJobs,
} from './jobs.ts';
import { PAUSED_ISSUE } from './paused-job.ts';
import { EXAMPLE_APP } from './sessions.ts';

const NOW = new Date('2026-03-12T15:30:00Z');

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await db.insert(gitHostProject).values({
    remote: testRemote(EXAMPLE_APP),
    gitHost: 'github',
    syncedFrom: NOW,
    stageLabels: {
      ready: 'agent:ready',
      working: 'agent:working',
      needs_spec: 'agent:needs-spec',
      review: 'agent:review',
      blocked: 'agent:blocked',
    },
    autoMerge: true,
  });
  await addDemoJobs(db, NOW);
});

afterAll(async () => {
  await close();
});

describe('addDemoJobs', () => {
  it('gives the last 30 days runs of every outcome, kind and many causes', async () => {
    const stats = await jobStats(db, {
      period: '30d',
      timeZone: 'UTC',
      now: NOW,
    });
    expect(stats.current.succeeded).toBeGreaterThan(5);
    expect(stats.current.failed).toBeGreaterThan(4);
    expect(stats.current.cancelled).toBeGreaterThan(0);
    expect(stats.kinds.map((item) => item.kind)).toEqual([
      'build',
      'fix',
      'answer',
      'changes',
    ]);
    expect(stats.previous).toBeDefined();
    expect(stats.causes.length).toBeGreaterThanOrEqual(4);
    expect(stats.runners.map((runner) => runner.name)).toEqual([
      expect.stringMatching(/^demo-runner$/i),
      'Demo-Box',
    ]);
    expect(stats.oneRun.current.single).toBeLessThan(stats.oneRun.current.jobs);
  });

  it('gives most runs a queue time, some of 0, and every kind enough of them', async () => {
    const stats = await jobStats(db, {
      period: '30d',
      timeZone: 'UTC',
      now: NOW,
    });
    expect(stats.queueTime.n).toBeGreaterThan(10);
    expect(stats.queueTime.value).toBeGreaterThan(0);
    expect(stats.kinds.every((item) => item.waitRuns >= 5)).toBe(true);
  });
});

describe('jobs of the demo issue pages', () => {
  it('gives a bug a running fix and ended ones, and an issue not found a job', async () => {
    const bug = await issueJobLines(db, {
      project: EXAMPLE_APP,
      reference: String(VERSIONED_BUG),
    });
    expect(bug.map((line) => line.state)).toEqual([
      'running',
      'failed',
      'cancelled',
      'failed',
    ]);
    expect(bug.every((line) => line.kind === 'fix')).toBe(true);
    const missing = await issueJobLines(db, {
      project: EXAMPLE_APP,
      reference: String(MISSING_ISSUE),
    });
    expect(missing.map((line) => [line.kind, line.state])).toEqual([
      ['build', 'cancelled'],
    ]);
  });
});

describe('failed jobs of the demo', () => {
  it('gives an open bug two failed fixes and no open job', async () => {
    const bug = await issueJobLines(db, {
      project: EXAMPLE_APP,
      reference: String(FAILING_BUG),
    });
    expect(bug.map((line) => [line.kind, line.state])).toEqual([
      ['fix', 'failed'],
      ['fix', 'failed'],
    ]);
  });
});

describe('the paused job of the demo', () => {
  it('pauses a running job on another issue than the running fix', async () => {
    const paused = await issueJobLines(db, {
      project: EXAMPLE_APP,
      reference: String(PAUSED_ISSUE),
    });
    expect(paused.map((line) => [line.state, line.pausedUntil])).toEqual([
      ['running', '2026-03-12T16:40:00.000Z'],
    ]);
    const running = await issueJobLines(db, {
      project: EXAMPLE_APP,
      reference: String(VERSIONED_BUG),
    });
    expect(running[0]).toMatchObject({ state: 'running', pausedUntil: null });
  });

  it('ends its output with the rate limit and pause notices', async () => {
    const events = await db
      .select({ kind: jobEvent.kind, message: jobEvent.message })
      .from(jobEvent)
      .innerJoin(jobRun, eq(jobRun.id, jobEvent.runId))
      .innerJoin(job, eq(job.id, jobRun.jobId))
      .where(eq(job.issueRef, String(PAUSED_ISSUE)))
      .orderBy(asc(jobEvent.sequence));
    expect(events.slice(-2)).toEqual([
      {
        kind: 'notice',
        message: 'Hit the 5-hour rate limit, resets at 2026-03-12 16:40 UTC',
      },
      { kind: 'notice', message: 'Paused until 2026-03-12 16:40 UTC' },
    ]);
  });
});

describe('the demo Jobs page', () => {
  it('has a queued job beside the running and ended ones', async () => {
    const queued = await issueJobLines(db, {
      project: EXAMPLE_APP,
      reference: String(QUEUED_ISSUE),
    });
    expect(queued.map((line) => [line.kind, line.state])).toEqual([
      ['build', 'queued'],
    ]);
  });

  it('has a finished build whose log marks each step, with several review rounds', async () => {
    const [found] = await db
      .select({ job: job.id, run: jobRun.id })
      .from(jobEvent)
      .innerJoin(jobRun, eq(jobRun.id, jobEvent.runId))
      .innerJoin(job, eq(job.id, jobRun.jobId))
      .where(eq(jobEvent.message, 'Start the test stack (compose.test.yaml)'));
    if (found === undefined) throw new Error('No build with steps');
    const answer = await runEvents(db, found.job, found.run, 0);
    if (answer.status !== 'ok') throw new Error(answer.status);
    expect(
      answer.events.flatMap(({ step }) => (step === null ? [] : [step.label])),
    ).toEqual([
      'Agent started',
      'Test stack',
      'builder',
      'reviewer',
      'builder',
      'reviewer',
      'reviewer',
      'subagent',
      'shipper',
      'Ended',
    ]);
  });
});
