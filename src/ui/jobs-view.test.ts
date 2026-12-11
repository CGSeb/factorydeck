import { describe, expect, it } from 'vitest';
import {
  JOBS_NOW,
  cancelledJob,
  cancellingJob,
  countsOf,
  failedJob,
  finishedJob,
  heldJob,
  heldWithoutRunnerJob,
  job,
  kindJobs,
  queuedJob,
  runningJob,
  waitingForLabelsJob,
  waitingForProjectJob,
  waitingJob,
} from './jobs-fixtures.ts';
import {
  jobAction,
  jobSubject,
  jobsRefreshSeconds,
  jobsSummary,
  noteOf,
  queueLine,
  heldText,
  stateBadge,
  jobGroups,
  stripItems,
  waitingText,
  whenText,
  whenTooltip,
} from './jobs-view.ts';

const COUNTS = {
  all: 9,
  queued: 3,
  running: 1,
  ended: 5,
  succeeded: 3,
  failed: 1,
  cancelled: 1,
};

describe('jobsSummary', () => {
  it('reads the queued and running counts', () => {
    expect(jobsSummary(COUNTS)).toBe('3 queued · 1 running');
  });
});

describe('stripItems', () => {
  it('gives Queued, Running and Ended their markers and counts', () => {
    expect(stripItems(COUNTS)).toEqual([
      {
        group: 'queued',
        label: 'Queued',
        marker: { stage: 'in-review' },
        count: 3,
      },
      {
        group: 'running',
        label: 'Running',
        marker: { stage: 'working' },
        count: 1,
      },
      {
        group: 'ended',
        label: 'Ended',
        marker: { color: 'var(--fd-muted)' },
        count: 5,
        note: '3 finished · 1 failed · 1 cancelled',
      },
    ]);
  });

  it('has no counts before the first answer', () => {
    expect(stripItems(undefined).map((item) => 'count' in item)).toEqual([
      false,
      false,
      false,
    ]);
  });
});

describe('jobGroups', () => {
  const jobs = [
    runningJob,
    cancellingJob,
    queuedJob,
    finishedJob,
    failedJob,
    cancelledJob,
  ];

  it('puts Running, then Queued, then Ended, keeping the order inside each', () => {
    expect(
      jobGroups(jobs, null).map(({ group, jobs: rows }) => [
        group,
        rows.map(({ id }) => id),
      ]),
    ).toEqual([
      ['running', [runningJob.id, cancellingJob.id]],
      ['queued', [queuedJob.id]],
      ['ended', [finishedJob.id, failedJob.id, cancelledJob.id]],
    ]);
  });

  it('leaves out an empty group', () => {
    expect(jobGroups([finishedJob], null).map(({ group }) => group)).toEqual([
      'ended',
    ]);
    expect(jobGroups([], null)).toEqual([]);
  });

  it('keeps only the selected group', () => {
    expect(jobGroups(jobs, 'queued')).toEqual([
      { group: 'queued', jobs: [queuedJob] },
    ]);
    expect(jobGroups([finishedJob], 'running')).toEqual([]);
  });
});

describe('queueLine', () => {
  it('reads the queue and how long the oldest job waits', () => {
    expect(
      queueLine(
        { queued: 3, oldestQueuedAt: '2026-03-12T09:48:00Z' },
        JOBS_NOW,
      ),
    ).toBe('3 queued · oldest waiting 12 min');
  });

  it('is empty when nothing is queued', () => {
    expect(queueLine({ queued: 0, oldestQueuedAt: null }, JOBS_NOW)).toBe(
      undefined,
    );
  });
});

describe('jobsRefreshSeconds', () => {
  it('is 5 seconds while a job is queued or running', () => {
    expect(jobsRefreshSeconds(countsOf([queuedJob]))).toBe(5);
    expect(jobsRefreshSeconds({ ...countsOf([runningJob]), jobs: [] })).toBe(5);
  });

  it('is refreshSeconds otherwise', () => {
    expect(jobsRefreshSeconds(countsOf([finishedJob]))).toBe(3600);
    expect(
      jobsRefreshSeconds({ status: 'unreachable', refreshSeconds: 7 }),
    ).toBe(7);
  });
});

describe('stateBadge', () => {
  it.each([
    [queuedJob, 'Queued', 'warning'],
    [runningJob, 'Running', 'info'],
    [cancellingJob, 'Cancelling…', 'danger'],
    [finishedJob, 'Finished', 'success'],
    [failedJob, 'Failed', 'danger'],
    [cancelledJob, 'Cancelled', 'danger'],
  ])('reads job %# as %s', (item, label, tone) => {
    expect(stateBadge(item)).toEqual({ label, tone });
  });
});

describe('waitingText', () => {
  it('names the agent a queued job waits for', () => {
    expect(waitingText(waitingJob)).toBe('Waiting for a runner with codex');
    expect(waitingText(queuedJob)).toBeUndefined();
  });

  it('names the labels a queued job waits for', () => {
    expect(waitingText(waitingForLabelsJob)).toBe(
      'Waiting for a runner with the labels gpu, linux',
    );
  });
});

describe('waitingText for a project', () => {
  it('names the project the job waits for a runner to take', () => {
    expect(waitingText(waitingForProjectJob)).toBe(
      'Waiting for a runner that takes Example App',
    );
  });
});

describe('noteOf', () => {
  it('is the last action of a running job', () => {
    expect(noteOf(runningJob)).toBe(runningJob.lastAction);
    expect(noteOf({ ...runningJob, lastAction: null })).toBeUndefined();
  });

  it('is the failure of a failed or cancelled job', () => {
    expect(noteOf(failedJob)).toBe(failedJob.failure);
    expect(noteOf(cancelledJob)).toBe('Cancelled by Grace');
  });

  it('is nothing for a finished or queued job', () => {
    expect(noteOf({ ...finishedJob, failure: 'x' })).toBeUndefined();
    expect(noteOf(queuedJob)).toBeUndefined();
  });
});

describe('whenText', () => {
  it('reads a queued job', () => {
    expect(whenText(queuedJob, JOBS_NOW)).toBe('queued 12 min ago');
  });

  it('reads a running job', () => {
    expect(whenText(runningJob, JOBS_NOW)).toBe('running for 29 min');
  });

  it('reads an ended job with how long its last run lasted', () => {
    expect(whenText(finishedJob, JOBS_NOW)).toBe('1 h ago · 1 h 20 min');
    expect(
      whenText(
        { ...finishedJob, finishedAt: '2026-03-12T08:06:00Z' },
        JOBS_NOW,
      ),
    ).toBe('1 h ago · 1 h 05 min');
    expect(
      whenText(
        { ...finishedJob, finishedAt: '2026-03-12T07:01:12Z' },
        JOBS_NOW,
      ),
    ).toBe('2 h ago · 12 s');
    expect(
      whenText(
        {
          ...finishedJob,
          queuedAt: '2026-03-10T05:00:00Z',
          startedAt: '2026-03-10T05:00:00Z',
          finishedAt: '2026-03-12T08:00:00Z',
        },
        JOBS_NOW,
      ),
    ).toBe('2 h ago · 2 d 3 h');
  });

  it('reads an ended job with no run as its time alone', () => {
    expect(whenText(cancelledJob, JOBS_NOW)).toBe('3 h ago');
  });

  it('reads a run again cancelled while queued as its time alone', () => {
    const again = job(20, {
      state: 'cancelled',
      startedAt: '2026-03-12T06:00:00Z',
      queuedAt: '2026-03-12T07:00:00Z',
      finishedAt: '2026-03-12T07:30:00Z',
      runner: 'build-box',
    });
    expect(whenText(again, JOBS_NOW)).toBe('2 h ago');
  });
});

describe('whenTooltip', () => {
  it('lists the times that exist, one per line', () => {
    expect(whenTooltip(queuedJob).split('\n')).toHaveLength(1);
    expect(whenTooltip(runningJob).split('\n')).toHaveLength(2);
    expect(whenTooltip(finishedJob)).toMatch(
      /^Queued 12 Mar, \d\d:\d\d\nStarted 12 Mar, \d\d:\d\d\nEnded 12 Mar, \d\d:\d\d$/,
    );
  });
});

describe('jobSubject', () => {
  it('reads each kind before the issue', () => {
    expect(kindJobs.map(jobSubject)).toEqual([
      'Build Lost filter (#50)',
      'Fix Lost filter (#50)',
      'Answer and fix Lost filter (#50)',
      'Answer and build Lost filter (#50)',
      'Changes on #7 for Lost filter (#50)',
    ]);
  });

  it('reads the number alone without a collected title', () => {
    expect(
      kindJobs.map((item) =>
        jobSubject({
          ...item,
          issue: { number: 50, reference: '50', title: null },
        }),
      ),
    ).toEqual([
      'Build #50',
      'Fix #50',
      'Answer and fix #50',
      'Answer and build #50',
      'Changes on #7 for #50',
    ]);
  });

  it('answers and builds an issue of no known kind', () => {
    expect(
      jobAction({ kind: 'answer', issueKind: null, pullRequest: null }),
    ).toBe('Answer and build');
  });
});

describe('heldText', () => {
  it('shows the issues a held job waits on, like the board badge', () => {
    expect(heldText(heldJob)).toEqual({
      shown: 'Waiting on #12 +1',
      spoken: 'Waiting on issue 12 and 1 more',
    });
    expect(heldText(heldWithoutRunnerJob)).toEqual({
      shown: 'Waiting on #12',
      spoken: 'Waiting on issue 12',
    });
    expect(heldText(queuedJob)).toBeUndefined();
    expect(
      heldText({ state: 'running', waitingOnReferences: ['12'] }),
    ).toBeUndefined();
  });

  it('takes the place of the runner line while the job is held', () => {
    expect(waitingText(heldWithoutRunnerJob)).toBeUndefined();
    expect(
      waitingText({
        ...heldWithoutRunnerJob,
        waitingOn: [],
        waitingOnReferences: [],
      }),
    ).toBe('Waiting for a runner with codex');
  });
});
