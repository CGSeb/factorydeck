import { describe, expect, it } from 'vitest';
import {
  type RunRow,
  causeCounts,
  runCounts,
  runFacts,
  summarizeJobs,
} from './jobs.ts';
import type { StatsBounds } from './bounds.ts';

const START = Date.parse('2026-03-18T10:00:00Z');

function row(overrides: Partial<RunRow> = {}, minutes = 10): RunRow {
  return {
    kind: 'build',
    runnerName: 'box',
    outcome: 'succeeded',
    failure: null,
    startedAt: new Date(START),
    endedAt: new Date(START + minutes * 60_000),
    cancelRequested: false,
    ...overrides,
  };
}

describe('runFacts', () => {
  it('groups the outcomes and keeps the duration of every run but a lost one', () => {
    expect(runFacts(row()).group).toBe('finished');
    expect(runFacts(row({ outcome: 'cancelled' })).group).toBe('cancelled');
    for (const outcome of ['failed', 'idle', 'lost']) {
      expect(runFacts(row({ outcome })).group).toBe('failed');
    }
    expect(runFacts(row({ outcome: 'idle' })).durationMs).toBe(600_000);
    expect(runFacts(row({ outcome: 'lost' })).durationMs).toBeNull();
  });

  it('counts a lost run of a job with a cancel request as cancelled everywhere', () => {
    const lost = runFacts(row({ outcome: 'lost', cancelRequested: true }));
    expect(lost).toMatchObject({
      group: 'cancelled',
      cause: null,
      durationMs: 600_000,
    });
  });

  it('counts a negative duration as 0', () => {
    expect(runFacts(row({}, -5)).durationMs).toBe(0);
  });

  it('gives only the failed runs a cause', () => {
    expect(runFacts(row()).cause).toBeNull();
    expect(runFacts(row({ outcome: 'failed' })).cause).toBe('Not recorded');
  });
});

describe('causeCounts', () => {
  it('lists the causes largest first, equal counts in the fixed order, and skips empty ones', () => {
    const failed = (failure: string | null, outcome = 'failed') =>
      runFacts(row({ outcome, failure }));
    const runs = [
      failed('Tests failed'),
      failed(null),
      failed('Could not update x'),
      failed('Could not update y'),
      failed(null, 'idle'),
      failed(null, 'lost'),
      runFacts(row()),
    ];
    expect(causeCounts(runs)).toEqual([
      { cause: 'Repository', count: 2 },
      { cause: 'No output', count: 1 },
      { cause: 'Runner lost', count: 1 },
      { cause: 'Not recorded', count: 1 },
      { cause: 'Other', count: 1 },
    ]);
  });
});

describe('runCounts', () => {
  it('sorts the durations and counts each group', () => {
    const counts = runCounts([
      runFacts(row({}, 30)),
      runFacts(row({ outcome: 'failed' }, 5)),
      runFacts(row({ outcome: 'lost' }, 99)),
      runFacts(row({ outcome: 'cancelled' }, 1)),
    ]);
    expect(counts).toEqual({
      succeeded: 1,
      failed: 2,
      cancelled: 1,
      durationsMs: [60_000, 300_000, 1_800_000],
    });
  });
});

describe('summarizeJobs', () => {
  const day = (n: number) => Date.parse(`2026-03-${String(n)}T00:00:00Z`);
  const bounds: StatsBounds = {
    start: day(17),
    previousStart: day(16),
    unit: 'day',
    buckets: [
      { start: day(17), key: '2026-03-17' },
      { start: day(18), key: '2026-03-18' },
    ],
  };
  const ended = (at: number, overrides: Partial<RunRow> = {}) =>
    runFacts(
      row({
        startedAt: new Date(at - 60_000),
        endedAt: new Date(at),
        ...overrides,
      }),
    );

  it('splits the period, the previous one, the kinds and the buckets', () => {
    const stats = summarizeJobs(
      [
        ended(day(16) + 1000),
        ended(day(17) + 1000, { kind: 'fix', outcome: 'failed' }),
        ended(day(18) + 1000),
        ended(day(18) + 2000, { kind: 'changes', outcome: 'cancelled' }),
      ],
      bounds,
    );
    expect(stats.current).toMatchObject({
      succeeded: 1,
      failed: 1,
      cancelled: 1,
    });
    expect(stats.previous).toMatchObject({ succeeded: 1, failed: 0 });
    expect(stats.kinds.map((item) => item.kind)).toEqual([
      'build',
      'fix',
      'changes',
    ]);
    expect(stats.buckets).toEqual([
      { start: '2026-03-17', finished: 0, failed: 1, cancelled: 0 },
      { start: '2026-03-18', finished: 1, failed: 0, cancelled: 1 },
    ]);
  });

  it('counts a run of an unknown kind everywhere but in the kinds', () => {
    const stats = summarizeJobs(
      [
        ended(day(18) + 1000),
        ended(day(18) + 2000, { kind: 'review', outcome: 'failed' }),
      ],
      bounds,
    );
    expect(stats.current).toMatchObject({ succeeded: 1, failed: 1 });
    expect(stats.causes).toHaveLength(1);
    expect(stats.buckets[1]).toMatchObject({ finished: 1, failed: 1 });
    expect(stats.kinds.map((item) => item.kind)).toEqual(['build']);
  });

  it('has no previous period for all time and answers an empty selection', () => {
    const stats = summarizeJobs([], {
      ...bounds,
      start: null,
      previousStart: null,
    });
    expect(stats).not.toHaveProperty('previous');
    expect(stats.causes).toEqual([]);
    expect(stats.kinds).toEqual([]);
  });
});
