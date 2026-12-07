import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostProject } from '../db/schema.ts';
import { jobStats } from '../stats/jobs.ts';
import { createTestDatabase, testRemote } from '../test/postgres.ts';
import { issueJobLines } from '../runners/issue-jobs.ts';
import {
  FAILING_BUG,
  MISSING_ISSUE,
  QUEUED_ISSUE,
  VERSIONED_BUG,
  addDemoJobs,
} from './jobs.ts';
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
});
