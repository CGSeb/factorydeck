import { describe, expect, it } from 'vitest';
import {
  causeRows,
  deliveryFigures,
  jobFigures,
  jobsSummary,
  kindCell,
  runBuckets,
  runsEnded,
} from './stats-jobs-view.ts';

const MINUTE = 60_000;

describe('jobsSummary', () => {
  it('reads the runs ended and the failed ones', () => {
    const counts = { succeeded: 0, failed: 0, cancelled: 0, durationsMs: [] };
    expect(jobsSummary(counts)).toBe('No run ended');
    expect(jobsSummary({ ...counts, cancelled: 1 })).toBe(
      '1 run ended · 0 failed',
    );
    expect(jobsSummary({ ...counts, succeeded: 3, failed: 2 })).toBe(
      '5 runs ended · 2 failed',
    );
  });
});

describe('kindCell', () => {
  it('reads a dash without a run, not enough data below 5 runs and the value from 5', () => {
    const format = (value: number) => `${String(value)} units`;
    expect(kindCell(null, 0, format)).toBe('—');
    expect(kindCell(12, 0, format)).toBe('—');
    expect(kindCell(12, 4, format)).toBe('Not enough data');
    expect(kindCell(12, 5, format)).toBe('12 units');
    expect(kindCell(null, 7, format)).toBe('—');
  });
});

describe('jobFigures', () => {
  it('shares the finished runs among those not cancelled, and gives the median and p90', () => {
    const counts = {
      succeeded: 3,
      failed: 1,
      cancelled: 6,
      durationsMs: [1, 2, 3, 4, 10].map((minutes) => minutes * MINUTE),
    };
    expect(runsEnded(counts)).toBe(10);
    expect(jobFigures(counts)).toEqual({
      finished: 0.75,
      settled: 4,
      median: 3 * MINUTE,
      p90: 10 * MINUTE,
      timed: 5,
    });
  });

  it('has no share without a run that was not cancelled', () => {
    expect(
      jobFigures({ succeeded: 0, failed: 0, cancelled: 2, durationsMs: [] }),
    ).toMatchObject({ finished: null, median: null, p90: null });
  });
});

describe('causeRows and runBuckets', () => {
  it('keeps the order of the causes', () => {
    expect(
      causeRows([
        { cause: 'Agent', count: 2 },
        { cause: 'Other', count: 1 },
      ]),
    ).toEqual([
      { label: 'Agent', count: 2 },
      { label: 'Other', count: 1 },
    ]);
  });

  it('labels the buckets and words their tooltip', () => {
    const buckets = runBuckets(
      {
        unit: 'day',
        buckets: [
          { start: '2026-03-17', finished: 3, failed: 1, cancelled: 0 },
          { start: '2026-03-18', finished: 0, failed: 0, cancelled: 0 },
        ],
      },
      new Date(2026, 2, 18, 12),
    );
    expect(buckets).toEqual([
      {
        label: 'Mar 17',
        values: [3, 1, 0],
        text: '3 finished · 1 failed · 0 cancelled',
      },
      {
        label: 'today',
        values: [0, 0, 0],
        text: '0 finished · 0 failed · 0 cancelled',
      },
    ]);
  });
});

describe('deliveryFigures', () => {
  it('gives the shares of the delivered jobs and of the jobs done in one run', () => {
    expect(
      deliveryFigures({ jobs: 4, merged: 3 }, { jobs: 5, single: 2 }),
    ).toEqual({
      delivered: 0.75,
      deliveredJobs: 4,
      oneRun: 0.4,
      oneRunJobs: 5,
    });
  });

  it('has no share without a job', () => {
    expect(
      deliveryFigures({ jobs: 0, merged: 0 }, { jobs: 0, single: 0 }),
    ).toMatchObject({ delivered: null, oneRun: null });
  });
});
