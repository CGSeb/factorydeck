import { describe, expect, it } from 'vitest';
import { deliveredCounts, jobFacts, oneRunCounts } from './job-delivery.ts';
import type { JobRunRow } from './job-delivery.ts';

const AT = Date.parse('2026-03-18T10:00:00Z');
const everything = { from: null, to: null };

function row(overrides: Partial<JobRunRow> = {}): JobRunRow {
  return {
    id: 1,
    slug: 'shop',
    issue: '4',
    kind: 'build',
    finishedAt: new Date(AT + 3_600_000),
    attempt: 1,
    startedAt: new Date(AT),
    outcome: 'succeeded',
    ...overrides,
  };
}

describe('jobFacts', () => {
  it('reads the first start, the latest outcome and the run count of a job', () => {
    const [facts] = jobFacts(
      [
        row({ attempt: 2, startedAt: new Date(AT + 1000), outcome: 'failed' }),
        row({ attempt: 1, outcome: 'succeeded' }),
      ],
      new Map([['shop 4', AT]]),
    );
    expect(facts).toMatchObject({
      runs: 2,
      firstStartedAt: AT,
      latestSucceeded: false,
      mergedAt: AT,
    });
  });

  it('is empty with no run', () => {
    expect(jobFacts([], new Map())).toEqual([]);
  });

  it('leaves out a job with no finish and gives an uncollected issue no merge', () => {
    expect(jobFacts([row({ finishedAt: null })], new Map())).toEqual([]);
    expect(jobFacts([row()], new Map())[0]?.mergedAt).toBeNull();
  });
});

describe('deliveredCounts', () => {
  it('counts a merge at the very start of the first run, and not an earlier one', () => {
    const at = (mergedAt: number | null) =>
      jobFacts([row()], new Map([['shop 4', mergedAt]]));
    expect(deliveredCounts(at(AT), everything)).toEqual({ jobs: 1, merged: 1 });
    expect(deliveredCounts(at(AT - 1), everything)).toEqual({
      jobs: 1,
      merged: 0,
    });
    expect(deliveredCounts(at(null), everything)).toEqual({
      jobs: 1,
      merged: 0,
    });
  });

  it('counts only build and fix jobs', () => {
    const jobs = jobFacts([row({ kind: 'changes' })], new Map());
    expect(deliveredCounts(jobs, everything).jobs).toBe(0);
  });
});

describe('oneRunCounts', () => {
  it('counts only the jobs whose latest run succeeded, of every kind', () => {
    const jobs = jobFacts(
      [
        row({ id: 1, kind: 'answer' }),
        row({ id: 2, outcome: 'cancelled' }),
        row({ id: 3 }),
        row({ id: 3, attempt: 2 }),
      ],
      new Map(),
    );
    expect(oneRunCounts(jobs, everything)).toEqual({ jobs: 2, single: 1 });
  });
});
