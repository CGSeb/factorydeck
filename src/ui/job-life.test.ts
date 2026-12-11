import { describe, expect, it } from 'vitest';
import {
  JOB_NOW,
  cancelledJob,
  failedJob,
  failedRun,
  pausedJobView,
  queuedJobView,
  run,
  runningJob,
} from './job-fixtures.ts';
import { currentStep, lifeSteps } from './job-life.ts';

describe('lifeSteps', () => {
  const TIME = /^12 Mar, \d\d:\d\d$/;

  it('reads every step of an ended run, the wait after Queued', () => {
    const steps = lifeSteps(
      failedJob,
      [{ ...failedRun, waitedMs: 30_000 }],
      { ...failedRun, waitedMs: 30_000 },
      JOB_NOW,
    );
    expect(steps.map(({ label }) => label)).toEqual([
      'Queued',
      'Running',
      'Ended',
    ]);
    expect(steps[0]?.text).toMatch(/^12 Mar, \d\d:\d\d · waited 30 s$/);
    expect(steps[1]?.text).toMatch(
      /^run 1 · since 12 Mar, \d\d:\d\d · \d+ (s|min)$/,
    );
    expect(steps[2]?.text).toMatch(TIME);
    expect(steps.map(({ tone }) => tone)).toEqual([
      'queued',
      'running',
      'failed',
    ]);
    expect(steps[1]?.title).toBe('Running');
    expect(currentStep(steps)).toBe(2);
  });

  it('marks a run that ended with code 0 as succeeded', () => {
    const done = run(5, { endedAt: '2026-03-12T09:50:00Z', exitCode: 0 });
    const steps = lifeSteps(
      { ...runningJob, state: 'succeeded' },
      [done],
      done,
      JOB_NOW,
    );
    expect(steps[2]?.tone).toBe('succeeded');
  });

  it('reads the steps a running job has not reached, and where it is', () => {
    const latest = run(3, { attempt: 1, waitedMs: 60_000 });
    const steps = lifeSteps(runningJob, [latest], latest, JOB_NOW);
    expect(steps[0]?.at).toBe(runningJob.queuedAt);
    expect(steps[0]?.text).toMatch(/ · waited 1 min$/);
    expect(steps[1]?.title).toBe('Running · here');
    expect(steps[1]?.text).toMatch(
      /^run 1 · since 12 Mar, \d\d:\d\d · 29 min$/,
    );
    expect(steps[2]?.text).toBe('not yet');
    expect(steps[2]?.tone).toBe('idle');
    expect(currentStep(steps)).toBe(1);
  });

  it('names the run that failed before in the Ended step', () => {
    const earlier = run(21, {
      attempt: 1,
      endedAt: '2026-03-12T08:54:00Z',
      exitCode: 1,
    });
    const latest = run(22, { attempt: 2 });
    const steps = lifeSteps(runningJob, [earlier, latest], latest, JOB_NOW);
    expect(steps[2]?.text).toMatch(
      /^not yet · run 1 failed at 12 Mar, \d\d:\d\d$/,
    );
    const done = run(23, {
      attempt: 1,
      endedAt: '2026-03-12T08:54:00Z',
      exitCode: 0,
    });
    expect(
      lifeSteps(
        runningJob,
        [done, run(24, { attempt: 2 })],
        run(24, { attempt: 2 }),
        JOB_NOW,
      )[2]?.text,
    ).toMatch(/^not yet · run 1 ended at /);
  });

  it('turns Running red while a cancel waits for the runner', () => {
    const latest = run(3, { attempt: 1 });
    const steps = lifeSteps(
      { ...runningJob, cancelRequested: true },
      [latest],
      latest,
      JOB_NOW,
    );
    expect(steps[1]?.title).toBe('Cancelling… · here');
    expect(steps[1]?.text).toBe('waiting for build-box to stop the agent');
    expect(steps[1]?.tone).toBe('cancelling');
    expect(steps[2]?.text).toBe('once the runner stops');
  });

  it('keeps Running and reads Ended as not yet during a pause', () => {
    const latest = run(3, { attempt: 1 });
    const steps = lifeSteps(pausedJobView, [latest], latest, JOB_NOW);
    expect(steps[1]?.at).toBe(latest.startedAt);
    expect(steps[1]?.tone).toBe('running');
    expect(steps[2]?.text).toBe('not yet');
  });

  it('reads only Queued for a queued job with no run', () => {
    const steps = lifeSteps(queuedJobView, [], undefined, JOB_NOW);
    expect(steps.map(({ text }) => text.match(TIME) !== null)).toEqual([
      true,
      false,
      false,
    ]);
    expect(steps[1]?.text).toBe('not yet');
    expect(steps[1]?.tone).toBe('idle');
    expect(currentStep(steps)).toBe(0);
  });

  it('reads an earlier run from its own queue time', () => {
    const earlier = run(21, {
      attempt: 1,
      queuedAt: '2026-03-12T07:55:00Z',
      endedAt: '2026-03-12T08:04:00Z',
    });
    const latest = run(22, { attempt: 2 });
    expect(
      lifeSteps(runningJob, [earlier, latest], earlier, JOB_NOW)[0]?.at,
    ).toBe('2026-03-12T07:55:00Z');
    expect(
      lifeSteps(runningJob, [earlier, latest], latest, JOB_NOW)[0]?.at,
    ).toBe(runningJob.queuedAt);
    expect(
      lifeSteps(
        runningJob,
        [{ ...earlier, queuedAt: null }, latest],
        { ...earlier, queuedAt: null },
        JOB_NOW,
      )[0]?.text,
    ).toBe('—');
  });

  it('ends a job cancelled before any run at its end time', () => {
    const steps = lifeSteps(cancelledJob, [], undefined, JOB_NOW);
    expect(steps[2]?.at).toBe(cancelledJob.finishedAt);
    expect(steps[2]?.tone).toBe('failed');
  });
});
