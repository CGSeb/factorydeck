import { describe, expect, it } from 'vitest';
import { RUNNING_JOB, boardRow } from './build-fixtures.ts';
import { APP } from './feature-fixtures.ts';
import { withFailedJobsBadge } from './overview-board-failed.ts';

describe('withFailedJobsBadge', () => {
  it('adds the badge last, after the other badges', () => {
    const row = boardRow(60, 'Export the board', 'ready', { failedJobs: 2 });
    expect(
      withFailedJobsBadge(row, { kind: 'stage', stage: 'blocked' }),
    ).toEqual([
      { kind: 'stage', stage: 'blocked' },
      { kind: 'failed', count: 2, project: APP, reference: '60' },
    ]);
  });

  it('adds nothing with no failed job or with a queued or running job', () => {
    const none = boardRow(60, 'Export the board', 'ready');
    const busy = boardRow(61, 'Sort', 'working', {
      job: RUNNING_JOB,
      failedJobs: 2,
    });
    expect(withFailedJobsBadge(none, undefined)).toBeUndefined();
    expect(withFailedJobsBadge(busy, [{ kind: 'bug' }])).toEqual([
      { kind: 'bug' },
    ]);
  });
});
