import { describe, expect, it } from 'vitest';
import type { FeatureResponse, IssueJobLine } from '../features/types.ts';
import type { WorkItemIssue } from '../git-host/types.ts';
import { exportFeature } from './feature-detail-fixtures.ts';
import { formatDateTime } from './format.ts';
import { issueJobAction, issueRefresh, summaryJobs } from './issue-jobs.ts';

const NOW = new Date('2026-11-20T15:00:00.000Z');
const FOUND: WorkItemIssue = {
  status: 'found',
  title: 'Example',
  url: 'https://x.test/7',
};

function line(values: Partial<IssueJobLine> = {}): IssueJobLine {
  return {
    id: 1,
    kind: 'build',
    state: 'succeeded',
    cancelRequested: false,
    pullRequest: null,
    queuedAt: '2026-11-20T14:00:00.000Z',
    endedAt: '2026-11-20T14:48:00.000Z',
    pausedUntil: null,
    ...values,
  };
}

describe('issueJobAction', () => {
  it('names each kind as the issue page lists it', () => {
    expect(issueJobAction({ kind: 'build', pullRequest: null })).toBe('Build');
    expect(issueJobAction({ kind: 'fix', pullRequest: null })).toBe('Fix');
    expect(issueJobAction({ kind: 'answer', pullRequest: null })).toBe(
      'Answer',
    );
    expect(issueJobAction({ kind: 'changes', pullRequest: 41 })).toBe(
      'Changes on #41',
    );
    expect(issueJobAction({ kind: 'changes', pullRequest: null })).toBe(
      'Changes',
    );
  });
});

describe('summaryJobs', () => {
  it('links each job to its page with its state badge and when it ended', () => {
    expect(summaryJobs({ issue: FOUND, jobs: [line({ id: 7 })] }, NOW)).toEqual(
      [
        {
          id: 7,
          href: '/jobs/7',
          action: 'Build',
          badge: { label: 'Finished', tone: 'success' },
          time: {
            at: '2026-11-20T14:48:00.000Z',
            text: '12 min ago',
            title: formatDateTime('2026-11-20T14:48:00.000Z'),
          },
        },
      ],
    );
  });

  it('dates a queued or running job by when it was queued', () => {
    const [running] =
      summaryJobs(
        {
          issue: FOUND,
          jobs: [
            line({
              state: 'running',
              cancelRequested: true,
              queuedAt: '2026-11-20T14:59:30.000Z',
              endedAt: null,
            }),
          ],
        },
        NOW,
      ) ?? [];
    expect(running?.badge).toEqual({ label: 'Cancelling…', tone: 'danger' });
    expect(running?.time).toMatchObject({
      at: '2026-11-20T14:59:30.000Z',
      text: 'just now',
    });
  });

  it('reads a paused running job as Paused, and Cancelling… once cancelled', () => {
    const pausedUntil = '2026-11-20T16:10:00.000Z';
    const jobs = [
      line({ id: 4, state: 'running', endedAt: null, pausedUntil }),
      line({
        id: 3,
        state: 'running',
        endedAt: null,
        pausedUntil,
        cancelRequested: true,
      }),
    ];
    expect(
      summaryJobs({ issue: FOUND, jobs }, NOW)?.map((job) => job.badge),
    ).toEqual([
      { label: 'Paused', tone: 'warning' },
      { label: 'Cancelling…', tone: 'danger' },
    ]);
  });

  it('keeps the order the server gives and every state label', () => {
    const states = ['queued', 'running', 'succeeded', 'failed', 'cancelled'];
    const jobs = states.map((state, index) =>
      line({ id: 10 - index, state: state as IssueJobLine['state'] }),
    );
    expect(
      summaryJobs({ issue: FOUND, jobs }, NOW)?.map((job) => [
        job.id,
        job.badge.label,
      ]),
    ).toEqual([
      [10, 'Queued'],
      [9, 'Running'],
      [8, 'Finished'],
      [7, 'Failed'],
      [6, 'Cancelled'],
    ]);
  });

  it('gives an empty list to a collected issue with no job', () => {
    expect(summaryJobs({ issue: FOUND, jobs: [] }, NOW)).toEqual([]);
  });

  it('leaves the line out for an issue not found or not collected with no job', () => {
    expect(
      summaryJobs({ issue: { status: 'not-found' }, jobs: [] }, NOW),
    ).toBeNull();
    expect(
      summaryJobs({ issue: { status: 'not-collected' }, jobs: [] }, NOW),
    ).toBeNull();
  });

  it('lists the jobs of an issue not found that has some', () => {
    expect(
      summaryJobs({ issue: { status: 'not-found' }, jobs: [line()] }, NOW),
    ).toHaveLength(1);
  });
});

describe('issueRefresh', () => {
  const ok = (values: Partial<typeof exportFeature> = {}): FeatureResponse => ({
    status: 'ok',
    refreshSeconds: 60,
    feature: { ...exportFeature, ...values },
  });

  it('reloads every 5 s while the issue has a queued or running job', () => {
    const job = {
      id: 3,
      state: 'running',
      cancelRequested: false,
      kind: 'build',
      pausedUntil: null,
    } as const;
    expect(issueRefresh(ok({ job }))?.refreshSeconds).toBe(5);
    expect(
      issueRefresh(ok({ jobs: [line({ state: 'queued', endedAt: null })] }))
        ?.refreshSeconds,
    ).toBe(5);
  });

  it('keeps refreshSeconds when every job ended, and for other answers', () => {
    expect(issueRefresh(ok({ jobs: [line()] }))?.refreshSeconds).toBe(60);
    expect(issueRefresh(ok())?.refreshSeconds).toBe(60);
    const missing: FeatureResponse = {
      status: 'not-found',
      refreshSeconds: 30,
    };
    expect(issueRefresh(missing)).toBe(missing);
    expect(issueRefresh(undefined)).toBeUndefined();
  });
});
