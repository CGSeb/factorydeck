import { describe, expect, it } from 'vitest';
import { openBlocker, mergedBlocker } from './blocker-fixtures.ts';
import { type BuildableIssue, isBuildable, jobBadge } from './issue-build.ts';

const READY: BuildableIssue = {
  issue: { status: 'found', title: 'Export', url: 'https://example.test/1' },
  kind: 'feature',
  blockedBy: [mergedBlocker(3)],
  job: null,
};

describe('isBuildable', () => {
  it('takes an open collected Ready feature with no open blocker and no job', () => {
    expect(isBuildable(READY, 'ready')).toBe(true);
  });

  it.each([
    ['another stage', READY, 'needs-spec'],
    ['the Open stage', READY, 'open'],
    ['a merged issue', READY, 'merged'],
    ['no stage', READY, undefined],
    ['a bug', { ...READY, kind: 'bug' }, 'ready'],
    [
      'an issue waiting on a blocker',
      { ...READY, blockedBy: [openBlocker(4)] },
      'ready',
    ],
    [
      'an issue with a job',
      { ...READY, job: { id: 2, state: 'queued', cancelRequested: false } },
      'ready',
    ],
    [
      'an issue not collected',
      { ...READY, issue: { status: 'not-collected' } },
      'ready',
    ],
    [
      'an issue not found',
      { ...READY, issue: { status: 'not-found' } },
      'ready',
    ],
  ] as const)('leaves out %s', (_case, issue, stage) => {
    expect(isBuildable(issue as BuildableIssue, stage)).toBe(false);
  });
});

describe('jobBadge', () => {
  it('reads a queued, running or cancelling job', () => {
    expect(
      jobBadge({ id: 1, state: 'queued', cancelRequested: false }),
    ).toEqual({ label: 'Queued', tone: 'neutral' });
    expect(
      jobBadge({ id: 1, state: 'running', cancelRequested: false }),
    ).toEqual({ label: 'Building', tone: 'info' });
    expect(
      jobBadge({ id: 1, state: 'running', cancelRequested: true }),
    ).toEqual({ label: 'Cancelling…', tone: 'warning' });
  });
});
