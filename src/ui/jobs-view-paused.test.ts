import { describe, expect, it } from 'vitest';
import { formatDateTime } from './format.ts';
import {
  countsOf,
  finishedJob,
  pausedCancellingJob,
  pausedJob,
  runningJob,
} from './jobs-fixtures.ts';
import { jobGroups, resumeText, stateBadge } from './jobs-view.ts';

describe('stateBadge of a paused job', () => {
  it('reads a paused running job as Paused', () => {
    expect(stateBadge(pausedJob)).toEqual({ label: 'Paused', tone: 'warning' });
  });

  it('reads a paused job with a cancel requested as Cancelling…', () => {
    expect(stateBadge(pausedCancellingJob)).toEqual({
      label: 'Cancelling…',
      tone: 'danger',
    });
  });

  it('reads a paused job whose time has passed as Paused', () => {
    expect(
      stateBadge({ ...pausedJob, pausedUntil: '2020-01-01T00:00:00Z' }),
    ).toEqual({ label: 'Paused', tone: 'warning' });
  });

  it('reads Running again once the pause is cleared', () => {
    expect(stateBadge({ ...pausedJob, pausedUntil: null })).toEqual({
      label: 'Running',
      tone: 'info',
    });
  });
});

describe('resumeText', () => {
  it('reads when a paused running job resumes', () => {
    expect(resumeText(pausedJob)).toMatch(/^Resumes 12 Mar, \d\d:\d\d$/);
    expect(resumeText(pausedJob)).toBe(
      `Resumes ${formatDateTime(pausedJob.pausedUntil)}`,
    );
  });

  it('reads nothing for a cancelling, unpaused or ended job', () => {
    expect(resumeText(pausedCancellingJob)).toBeUndefined();
    expect(resumeText(runningJob)).toBeUndefined();
    expect(
      resumeText({ ...finishedJob, pausedUntil: pausedJob.pausedUntil }),
    ).toBeUndefined();
  });

  it('keeps a paused job in the running group and count', () => {
    const jobs = [runningJob, pausedJob];
    expect(jobGroups(jobs, null)).toEqual([{ group: 'running', jobs }]);
    expect(countsOf(jobs).counts.running).toBe(2);
  });
});
