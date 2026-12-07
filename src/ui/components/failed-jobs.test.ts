import { describe, expect, it } from 'vitest';
import {
  failedJobsPath,
  failedJobsSpokenText,
  failedJobsText,
  shownFailedJobs,
} from './failed-jobs.ts';

const QUEUED = { id: 1, state: 'queued', cancelRequested: false };

describe('shownFailedJobs', () => {
  it('shows the count of an issue with no queued or running job', () => {
    expect(shownFailedJobs({ job: null, failedJobs: 2 })).toBe(2);
  });

  it('shows nothing for an issue with a queued or running job', () => {
    expect(shownFailedJobs({ job: QUEUED, failedJobs: 2 })).toBe(0);
  });

  it('shows nothing with no failed job', () => {
    expect(shownFailedJobs({ job: null, failedJobs: 0 })).toBe(0);
  });
});

describe('failedJobsText', () => {
  it('keeps the count singular at 1', () => {
    expect(failedJobsText(1)).toBe('Failed job 1');
    expect(failedJobsText(2)).toBe('Failed jobs 2');
  });

  it('shows 99+ above 99', () => {
    expect(failedJobsText(99)).toBe('Failed jobs 99');
    expect(failedJobsText(100)).toBe('Failed jobs 99+');
  });
});

describe('failedJobsSpokenText', () => {
  it('names the count and the issue', () => {
    expect(failedJobsSpokenText(1, '12')).toBe(
      'Failed jobs, 1 failed job of issue #12',
    );
    expect(failedJobsSpokenText(140, '7')).toBe(
      'Failed jobs, 140 failed jobs of issue #7',
    );
  });
});

describe('failedJobsPath', () => {
  it('opens the Ended jobs of the project, the project first', () => {
    expect(failedJobsPath('example-app')).toBe(
      '/jobs?project=example-app&state=ended',
    );
    expect(failedJobsPath('/home/dev/app')).toBe(
      '/jobs?project=%2Fhome%2Fdev%2Fapp&state=ended',
    );
  });
});
