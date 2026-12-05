import type {
  JobStats,
  JobStatsResponse,
  RunBucket,
  RunCounts,
} from '../stats/types.ts';
import type { LoadJobStats } from './stats-api.ts';
import { risingWeeks } from './stats-fixtures.ts';

const MINUTE = 60_000;

function minutes(values: readonly number[]): number[] {
  return values.map((value) => value * MINUTE);
}

export const monthRuns: RunCounts = {
  succeeded: 18,
  failed: 8,
  cancelled: 3,
  durationsMs: minutes([
    4, 6, 8, 9, 11, 12, 14, 15, 17, 18, 20, 22, 25, 27, 30, 34, 41, 48, 55, 62,
    75, 90,
  ]),
};

export const previousMonthRuns: RunCounts = {
  succeeded: 12,
  failed: 12,
  cancelled: 1,
  durationsMs: minutes([
    5, 8, 10, 12, 15, 18, 22, 25, 30, 36, 44, 52, 66, 80, 95, 120,
  ]),
};

const FINISHED_PER_WEEK = [3, 4, 2, 5, 3, 1, 4, 2, 3, 5, 4, 3];
const FAILED_PER_WEEK = [1, 0, 2, 1, 0, 1, 1, 0, 2, 0, 1, 1];
const CANCELLED_PER_WEEK = [0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

export const runWeeks: RunBucket[] = risingWeeks.map(({ start }, index) => ({
  start,
  finished: FINISHED_PER_WEEK[index] ?? 0,
  failed: FAILED_PER_WEEK[index] ?? 0,
  cancelled: CANCELLED_PER_WEEK[index] ?? 0,
}));

export function jobStatsOf(overrides: Partial<JobStats> = {}): JobStats {
  return {
    current: monthRuns,
    previous: previousMonthRuns,
    delivered: {
      current: { jobs: 20, merged: 15 },
      previous: { jobs: 16, merged: 8 },
    },
    oneRun: {
      current: { jobs: 22, single: 15 },
      previous: { jobs: 14, single: 7 },
    },
    runners: [
      { name: 'Box-1', runs: 17, busyMs: 310 * MINUTE, failed: 4, peak: 2 },
      { name: 'laptop', runs: 9, busyMs: 142 * MINUTE, failed: 4, peak: 1 },
      { name: 'spare', runs: 3, busyMs: 20 * MINUTE, failed: 0, peak: 1 },
    ],
    causes: [
      { cause: 'Agent', count: 3 },
      { cause: 'Repository', count: 2 },
      { cause: 'Runner lost', count: 2 },
      { cause: 'No output', count: 1 },
    ],
    kinds: [
      {
        kind: 'build',
        counts: {
          succeeded: 12,
          failed: 5,
          cancelled: 2,
          durationsMs: minutes([10, 15, 20, 30, 45, 60, 90]),
        },
      },
      {
        kind: 'fix',
        counts: {
          succeeded: 5,
          failed: 3,
          cancelled: 0,
          durationsMs: minutes([6, 9, 12, 18, 25, 40]),
        },
      },
      {
        kind: 'changes',
        counts: {
          succeeded: 1,
          failed: 0,
          cancelled: 1,
          durationsMs: minutes([4, 7]),
        },
      },
    ],
    unit: 'week',
    buckets: runWeeks,
    ...overrides,
  };
}

export const smallSampleJobStats: JobStats = jobStatsOf({
  current: {
    succeeded: 2,
    failed: 2,
    cancelled: 0,
    durationsMs: minutes([5, 9, 12]),
  },
  previous: {
    succeeded: 1,
    failed: 0,
    cancelled: 0,
    durationsMs: minutes([7]),
  },
  delivered: {
    current: { jobs: 3, merged: 2 },
    previous: { jobs: 1, merged: 1 },
  },
  oneRun: {
    current: { jobs: 2, single: 1 },
    previous: { jobs: 1, single: 1 },
  },
  runners: [{ name: 'box', runs: 4, busyMs: 26 * MINUTE, failed: 2, peak: 1 }],
  causes: [
    { cause: 'Agent', count: 1 },
    { cause: 'Not recorded', count: 1 },
  ],
  kinds: [
    {
      kind: 'build',
      counts: {
        succeeded: 2,
        failed: 2,
        cancelled: 0,
        durationsMs: minutes([5, 9, 12]),
      },
    },
  ],
});

export const quietJobStats: JobStats = jobStatsOf({
  current: { succeeded: 0, failed: 0, cancelled: 0, durationsMs: [] },
  previous: { succeeded: 0, failed: 0, cancelled: 0, durationsMs: [] },
  delivered: { current: { jobs: 0, merged: 0 } },
  oneRun: { current: { jobs: 0, single: 0 } },
  runners: [],
  causes: [],
  kinds: [],
  buckets: runWeeks.map((bucket) => ({
    ...bucket,
    finished: 0,
    failed: 0,
    cancelled: 0,
  })),
});

export function jobStatsResponse(jobs: JobStats): JobStatsResponse {
  return { status: 'ok', refreshSeconds: 3600, jobs };
}

export function jobStatsLoaderOf(jobs: JobStats = jobStatsOf()): LoadJobStats {
  return () => Promise.resolve(jobStatsResponse(jobs));
}
