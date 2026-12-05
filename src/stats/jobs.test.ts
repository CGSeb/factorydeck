import { describe, expect, it } from 'vitest';
import {
  type RunRow,
  causeCounts,
  runCounts,
  runFacts,
  summarizeJobs,
} from './jobs.ts';
import type { StatsBounds } from './bounds.ts';
import { ownSessions } from './job-runs.ts';

const START = Date.parse('2026-03-18T10:00:00Z');

function row(overrides: Partial<RunRow> = {}, minutes = 10): RunRow {
  return {
    id: 1,
    kind: 'build',
    runnerName: 'box',
    outcome: 'succeeded',
    failure: null,
    queuedAt: null,
    sessionId: null,
    sessionTokens: null,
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

describe('waiting time and tokens of a run', () => {
  it('waits from the queue to the start, counts a negative wait as 0 and has none without a queue time', () => {
    const at = (offset: number) => new Date(START + offset);
    expect(runFacts(row({ queuedAt: at(-90_000) })).waitMs).toBe(90_000);
    expect(runFacts(row({ queuedAt: at(5_000) })).waitMs).toBe(0);
    expect(runFacts(row()).waitMs).toBeNull();
  });

  it('keeps the tokens of a stored session, 0 included, and none without one', () => {
    expect(runFacts(row({ sessionId: 's', sessionTokens: 0 })).tokens).toBe(0);
    expect(runFacts(row({ sessionId: 's', sessionTokens: 12 })).tokens).toBe(
      12,
    );
    expect(runFacts(row()).tokens).toBeNull();
  });
});

describe('ownSessions', () => {
  const shared = (id: number, endedOffset: number) =>
    row(
      {
        id,
        sessionId: 'shared',
        sessionTokens: 100,
        endedAt: new Date(START + endedOffset),
      },
      0,
    );

  it('gives a shared session to the run that ended last, the highest id on a tie', () => {
    const tokens = (rows: RunRow[]) =>
      ownSessions(rows).map((item) => item.sessionTokens);
    expect(tokens([shared(1, 5), shared(2, 9), shared(3, 7)])).toEqual([
      null,
      100,
      null,
    ]);
    expect(tokens([shared(4, 9), shared(2, 9)])).toEqual([100, null]);
  });

  it('leaves runs without a session as they are', () => {
    const plain = row({ id: 7 });
    expect(ownSessions([plain])).toEqual([plain]);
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

  it('measures the queue time of the runs started in each period, running ones included', () => {
    const queued = (start: number, wait: number, outcome = 'succeeded') =>
      ended(start + 60_000, {
        outcome,
        startedAt: new Date(start),
        queuedAt: new Date(start - wait),
      });
    const stats = summarizeJobs(
      [
        queued(day(16) + 1000, 4000),
        queued(day(17) + 1000, 10_000),
        queued(day(18) + 1000, 30_000, 'failed'),
        ended(day(18) + 2000),
      ],
      bounds,
      [],
      [{ startedAt: day(18) + 5000, waitMs: 20_000 }],
    );
    expect(stats.queueTime).toEqual({
      value: 20_000,
      p90: 30_000,
      n: 3,
      previous: { value: 4000, p90: 4000, n: 1 },
    });
  });

  it('sums the tokens of the runs ended in each period and keeps the kinds apart', () => {
    const withTokens = (at: number, tokens: number | null, kind = 'build') =>
      ended(at, {
        kind,
        sessionId: tokens === null ? null : `s${String(at)}`,
        sessionTokens: tokens,
        queuedAt: new Date(at - 120_000),
      });
    const stats = summarizeJobs(
      [
        withTokens(day(16) + 1000, 50),
        withTokens(day(17) + 1000, 0),
        withTokens(day(17) + 2000, 300),
        withTokens(day(18) + 1000, 100),
        withTokens(day(18) + 2000, null, 'fix'),
      ],
      bounds,
    );
    expect(stats.tokensPerRun).toEqual({
      value: 100,
      total: 400,
      n: 3,
      previous: { value: 50, total: 50, n: 1 },
    });
    expect(stats.kinds).toMatchObject([
      { kind: 'build', medianTokens: 100, tokenRuns: 3, waitRuns: 3 },
      { kind: 'fix', medianTokens: null, tokenRuns: 0, waitRuns: 1 },
    ]);
  });

  it('has no previous period for all time and answers an empty selection', () => {
    const stats = summarizeJobs([], {
      ...bounds,
      start: null,
      previousStart: null,
    });
    expect(stats).not.toHaveProperty('previous');
    expect(stats.queueTime).toEqual({ value: null, p90: null, n: 0 });
    expect(stats.tokensPerRun).toEqual({ value: null, total: 0, n: 0 });
    expect(stats.causes).toEqual([]);
    expect(stats.kinds).toEqual([]);
  });
});
