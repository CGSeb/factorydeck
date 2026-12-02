import { describe, expect, it } from 'vitest';
import { openBlocker, mergedBlocker } from './blocker-fixtures.ts';
import {
  type BuildableIssue,
  actionLabel,
  actionText,
  issueAction,
  jobBadge,
} from './issue-build.ts';

const READY: BuildableIssue = {
  issue: { status: 'found', title: 'Export', url: 'https://example.test/1' },
  kind: 'feature',
  blockedBy: [mergedBlocker(3)],
  job: null,
};

const JOB = {
  id: 1,
  state: 'queued',
  cancelRequested: false,
  kind: 'build',
} as const;

describe('issueAction', () => {
  it('builds an open collected Ready feature with no open blocker and no job', () => {
    expect(issueAction(READY, 'ready')).toBe('build');
  });

  it('fixes a bug that would be buildable but for its kind', () => {
    expect(issueAction({ ...READY, kind: 'bug' }, 'ready')).toBe('fix');
  });

  it('builds an issue of no known kind', () => {
    expect(issueAction({ ...READY, kind: null }, 'ready')).toBe('build');
  });

  it.each([
    ['another stage', READY, 'needs-spec'],
    ['the Open stage', READY, 'open'],
    ['a merged issue', READY, 'merged'],
    ['no stage', READY, undefined],
    ['a bug at another stage', { ...READY, kind: 'bug' }, 'needs-spec'],
    ['a bug with a job', { ...READY, kind: 'bug', job: JOB }, 'ready'],
    [
      'a bug waiting on a blocker',
      { ...READY, kind: 'bug', blockedBy: [openBlocker(4)] },
      'ready',
    ],
    [
      'an issue waiting on a blocker',
      { ...READY, blockedBy: [openBlocker(4)] },
      'ready',
    ],
    ['an issue with a job', { ...READY, job: JOB }, 'ready'],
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
    expect(issueAction(issue as BuildableIssue, stage)).toBeNull();
  });
});

describe('actionText and actionLabel', () => {
  it('reads Build or Fix, and names the issue on a card', () => {
    expect(actionText('build')).toBe('Build');
    expect(actionText('fix')).toBe('Fix');
    expect(actionLabel('build', 7)).toBe('Build issue #7');
    expect(actionLabel('fix', 7)).toBe('Fix bug #7');
  });
});

describe('jobBadge', () => {
  it('reads a queued, running or cancelling job', () => {
    expect(jobBadge(JOB)).toEqual({ label: 'Queued', tone: 'neutral' });
    expect(jobBadge({ ...JOB, state: 'running' })).toEqual({
      label: 'Building',
      tone: 'info',
    });
    expect(
      jobBadge({ ...JOB, state: 'running', cancelRequested: true }),
    ).toEqual({ label: 'Cancelling…', tone: 'warning' });
  });

  it.each([
    ['build', 'Building'],
    ['fix', 'Fixing'],
    ['answer', 'Answering'],
    ['changes', 'Revising'],
  ] as const)('reads a running %s job as %s', (kind, label) => {
    expect(jobBadge({ ...JOB, state: 'running', kind })).toEqual({
      label,
      tone: 'info',
    });
  });

  it('reads Queued and Cancelling… whatever the kind', () => {
    expect(jobBadge({ ...JOB, kind: 'fix' }).label).toBe('Queued');
    expect(
      jobBadge({
        ...JOB,
        state: 'running',
        kind: 'answer',
        cancelRequested: true,
      }).label,
    ).toBe('Cancelling…');
  });
});
