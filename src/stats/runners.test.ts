import { describe, expect, it } from 'vitest';
import { type RunRow, runFacts } from './jobs.ts';
import { runnerRows } from './runners.ts';

const START = Date.parse('2026-03-18T10:00:00Z');
const MINUTE = 60_000;

function run(
  runnerName: string,
  from: number,
  to: number,
  extra: { outcome?: string; cancelRequested?: boolean } = {},
) {
  const { outcome = 'succeeded', cancelRequested = false } = extra;
  const row: RunRow = {
    id: 1,
    kind: 'build',
    runnerName,
    outcome,
    failure: null,
    queuedAt: null,
    startedAt: new Date(START + from * MINUTE),
    endedAt: new Date(START + to * MINUTE),
    cancelRequested,
    sessionId: null,
    sessionTokens: null,
  };
  return runFacts(row);
}

describe('runnerRows', () => {
  it('groups the names without letter case and shows the spelling of the most recent run', () => {
    const rows = runnerRows([
      run('Box', 0, 10),
      run('box', 20, 30),
      run('BOX', 40, 41),
    ]);
    expect(rows).toEqual([
      { name: 'BOX', runs: 3, busyMs: 21 * MINUTE, failed: 0, peak: 1 },
    ]);
  });

  it('sorts the most runs first, then by name without letter case', () => {
    const rows = runnerRows([
      run('b', 0, 1),
      run('A', 0, 1),
      run('c', 0, 1),
      run('c', 5, 6),
    ]);
    expect(rows.map((row) => row.name)).toEqual(['c', 'A', 'b']);
  });

  it('counts the failed, idle and lost runs as failed, and a cancelled lost run as not', () => {
    const [row] = runnerRows([
      run('a', 0, 1, { outcome: 'failed' }),
      run('a', 2, 3, { outcome: 'idle' }),
      run('a', 4, 5, { outcome: 'lost' }),
      run('a', 6, 7, { outcome: 'lost', cancelRequested: true }),
      run('a', 8, 9, { outcome: 'cancelled' }),
    ]);
    expect(row).toMatchObject({ runs: 5, failed: 3 });
  });

  it('leaves the lost runs out of the busy time', () => {
    const [row] = runnerRows([
      run('a', 0, 10),
      run('a', 20, 50, { outcome: 'lost' }),
    ]);
    expect(row?.busyMs).toBe(10 * MINUTE);
  });

  it('gives the most runs under way at once, a run ending when another starts not overlapping it', () => {
    const [row] = runnerRows([
      run('a', 0, 10),
      run('a', 10, 20),
      run('a', 5, 12),
      run('a', 30, 40),
    ]);
    expect(row?.peak).toBe(2);
    const [back] = runnerRows([run('a', 0, 10), run('a', 10, 20)]);
    expect(back?.peak).toBe(1);
  });

  it('counts a run with no duration as one at once', () => {
    const [row] = runnerRows([run('a', 5, 5), run('a', 9, 3)]);
    expect(row).toMatchObject({ peak: 1, busyMs: 0 });
  });

  it('is empty with no run', () => {
    expect(runnerRows([])).toEqual([]);
  });
});
