import { describe, expect, it } from 'vitest';
import {
  JOB_NOW,
  cancelledJob,
  event,
  failedJob,
  failedRun,
  heldJobView,
  pausedJobView,
  queuedJobView,
  run,
  runningJob,
} from './job-fixtures.ts';
import {
  MAX_LINES,
  emptyOutput,
  heldLine,
  hiddenLine,
  currentStep,
  jobFacts,
  jobIdOf,
  lifeSteps,
  jobLead,
  keepLast,
  pausedLine,
  runFigures,
  runTabs,
  selectedTab,
  waitingLine,
} from './job-view.ts';

describe('jobIdOf', () => {
  it('reads a positive whole number only', () => {
    expect(jobIdOf('12')).toBe(12);
    for (const value of ['0', '-1', '1.5', 'abc', '012', '', undefined]) {
      expect(jobIdOf(value)).toBeUndefined();
    }
    expect(jobIdOf('99999999999999999999')).toBeUndefined();
  });
});

function factsOf(...args: Parameters<typeof jobFacts>): Record<string, string> {
  return Object.fromEntries(
    jobFacts(...args).map(({ label, value }) => [label, value]),
  );
}

describe('runFigures', () => {
  it('links the tokens to the session of the run', () => {
    expect(
      runFigures(run(1, { waitedMs: 0, tokens: 0, sessionId: 'a b' })),
    ).toEqual({ waited: '0 s', tokens: '0', href: '/sessions/a%20b' });
  });

  it('reads a dash, and links nothing, for a value the run does not have', () => {
    expect(runFigures(run(1))).toEqual({
      waited: '—',
      tokens: '—',
      href: undefined,
    });
    expect(runFigures(run(1, { sessionId: 'gone' })).href).toBeUndefined();
    expect(runFigures(undefined).tokens).toBe('—');
  });
});

describe('jobFacts', () => {
  it('reads the latest run, its duration growing while it runs', () => {
    const facts = factsOf(
      runningJob,
      [failedRun, run(3, { attempt: 2 })],
      JOB_NOW,
    );
    expect(facts['Runner']).toBe('build-box');
    expect(facts['Ended']).toBe('—');
    expect(facts['Duration']).toBe('29 min');
    expect(facts['Exit code']).toBeUndefined();
    expect(facts['Reason']).toBeUndefined();
  });

  it('shows the exit code and the reason of a failed job', () => {
    const facts = factsOf(failedJob, [failedRun], JOB_NOW);
    expect(facts['Exit code']).toBe('1');
    expect(facts['Reason']).toBe('The agent exited with code 1');
    expect(facts['Duration']).toBe('3 min');
  });

  it('shows nothing of an earlier run while queued again', () => {
    const facts = factsOf(queuedJobView, [failedRun], JOB_NOW);
    expect(facts).toEqual({
      Runner: '—',
      Started: '—',
      Ended: '—',
      Duration: '—',
      Waited: '—',
      Tokens: '—',
    });
  });

  it('shows what the latest run waited and its tokens', () => {
    const facts = factsOf(
      runningJob,
      [
        run(3, { attempt: 1, waitedMs: 5000, tokens: 10 }),
        run(4, { attempt: 2, waitedMs: 125_000, tokens: 1_450_000 }),
      ],
      JOB_NOW,
    );
    expect(facts['Waited']).toBe('2 min');
    expect(facts['Tokens']).toBe('1.5M');
  });

  it('reads a dash for a reason that is missing', () => {
    expect(
      factsOf({ ...cancelledJob, failure: null }, [], JOB_NOW)['Reason'],
    ).toBe('—');
  });
});

describe('runTabs and selectedTab', () => {
  const runs = [
    failedRun,
    run(22, { attempt: 2, endedAt: '2026-03-12T09:50:00Z' }),
  ];

  it('adds the next attempt of a queued job that already ran', () => {
    expect(runTabs(queuedJobView, runs).map(({ attempt }) => attempt)).toEqual([
      1, 2, 3,
    ]);
    expect(runTabs(queuedJobView, [])).toEqual([]);
    expect(runTabs(runningJob, runs)).toHaveLength(2);
  });

  it('selects the latest tab without a run, and the named run', () => {
    const tabs = runTabs(queuedJobView, runs);
    expect(selectedTab(tabs, null)).toEqual({ tab: tabs[2], invalid: false });
    expect(selectedTab(tabs, '1')).toEqual({ tab: tabs[0], invalid: false });
  });

  it('marks a value that names no run as invalid', () => {
    const tabs = runTabs(queuedJobView, runs);
    for (const value of ['3', '9', 'x', '1.5', '', '-1']) {
      expect(selectedTab(tabs, value)).toEqual({ tab: tabs[2], invalid: true });
    }
  });
});

describe('keepLast', () => {
  it(`keeps the last ${String(MAX_LINES)} events`, () => {
    const many = Array.from({ length: MAX_LINES + 3 }, (_, index) =>
      event(index + 1, 'text', 'x'),
    );
    const { lines, dropped } = keepLast(many.slice(0, 10), many.slice(10));
    expect(dropped).toBe(3);
    expect(lines).toHaveLength(MAX_LINES);
    expect(lines[0]?.sequence).toBe(4);
    expect(hiddenLine(1234)).toBe('1,234 earlier lines not shown.');
  });
});

describe('emptyOutput', () => {
  it('waits while the job is open, and says none once it ended', () => {
    expect(emptyOutput(queuedJobView, undefined)).toBe('No output yet.');
    expect(emptyOutput(runningJob, run(3))).toBe('No output yet.');
    expect(emptyOutput(cancelledJob, undefined)).toBe('No output.');
    expect(emptyOutput(runningJob, failedRun)).toBe('No output.');
  });
});

describe('heldLine and waitingLine', () => {
  it('ends the held line with a period and leaves out the runner line', () => {
    expect(heldLine(heldJobView)).toEqual({
      shown: 'Waiting on #12 +1.',
      spoken: 'Waiting on issue 12 and 1 more.',
    });
    expect(waitingLine(heldJobView)).toBeUndefined();
  });

  it('shows the runner line again once the job is no longer held', () => {
    const released = { ...heldJobView, waitingOn: [], waitingOnReferences: [] };
    expect(heldLine(released)).toBeUndefined();
    expect(waitingLine(released)).toBe('Waiting for a runner with codex.');
  });
});

describe('pausedLine', () => {
  it('says the job is paused and when it resumes', () => {
    expect(pausedLine(pausedJobView)).toMatch(
      /^Paused on a usage limit\. Resumes 12 Mar, \d\d:\d\d\.$/,
    );
  });

  it('says nothing once a cancel is requested or without a pause', () => {
    expect(
      pausedLine({ ...pausedJobView, cancelRequested: true }),
    ).toBeUndefined();
    expect(pausedLine(runningJob)).toBeUndefined();
  });
});

describe('jobLead', () => {
  it('names the model and the effort the job asked for, between the agent and the project', () => {
    expect(jobLead({ ...queuedJobView, model: 'opus', effort: 'medium' })).toBe(
      'Claude Code · opus · medium · Example App',
    );
  });

  it('leaves out an empty model or effort', () => {
    expect(jobLead({ ...queuedJobView, model: 'claude-opus-5-5' })).toBe(
      'Claude Code · claude-opus-5-5 · Example App',
    );
    expect(jobLead({ ...queuedJobView, model: '', effort: 'high' })).toBe(
      'Claude Code · high · Example App',
    );
    expect(jobLead({ ...queuedJobView, model: null, effort: null })).toBe(
      'Claude Code · Example App',
    );
  });
});

describe('lifeSteps', () => {
  const TIME = /^12 Mar, \d\d:\d\d$/;

  it('reads every step of an ended run, the wait after Running', () => {
    const steps = lifeSteps(failedJob, [{ ...failedRun, waitedMs: 30_000 }], {
      ...failedRun,
      waitedMs: 30_000,
    });
    expect(steps.map(({ label }) => label)).toEqual([
      'Queued',
      'Running',
      'Ended',
    ]);
    expect(steps[0]?.text).toMatch(TIME);
    expect(steps[1]?.text).toMatch(/^12 Mar, \d\d:\d\d · waited 30 s$/);
    expect(steps[2]?.text).toMatch(TIME);
    expect(currentStep(steps)).toBe(2);
  });

  it('reads a dash for the steps a running job has not reached', () => {
    const latest = run(3, { attempt: 1, waitedMs: 60_000 });
    const steps = lifeSteps(runningJob, [latest], latest);
    expect(steps[0]?.at).toBe(runningJob.queuedAt);
    expect(steps[1]?.text).toMatch(/ · waited 1 min$/);
    expect(steps[2]?.text).toBe('—');
    expect(currentStep(steps)).toBe(1);
  });

  it('keeps Running and reads Ended as a dash during a pause', () => {
    const latest = run(3, { attempt: 1 });
    const steps = lifeSteps(pausedJobView, [latest], latest);
    expect(steps[1]?.at).toBe(latest.startedAt);
    expect(steps[1]?.text).toMatch(/ · waited —$/);
    expect(steps[2]?.text).toBe('—');
  });

  it('reads only Queued for a queued job with no run', () => {
    const steps = lifeSteps(queuedJobView, [], undefined);
    expect(steps.map(({ text }) => text.match(TIME) !== null)).toEqual([
      true,
      false,
      false,
    ]);
    expect(steps[1]?.text).toBe('—');
    expect(currentStep(steps)).toBe(0);
  });

  it('reads an earlier run from its own queue time', () => {
    const earlier = run(21, {
      attempt: 1,
      queuedAt: '2026-03-12T07:55:00Z',
      endedAt: '2026-03-12T08:04:00Z',
    });
    const latest = run(22, { attempt: 2 });
    expect(lifeSteps(runningJob, [earlier, latest], earlier)[0]?.at).toBe(
      '2026-03-12T07:55:00Z',
    );
    expect(lifeSteps(runningJob, [earlier, latest], latest)[0]?.at).toBe(
      runningJob.queuedAt,
    );
    expect(
      lifeSteps(runningJob, [{ ...earlier, queuedAt: null }, latest], {
        ...earlier,
        queuedAt: null,
      })[0]?.text,
    ).toBe('—');
  });

  it('ends a job cancelled before any run at its end time', () => {
    const steps = lifeSteps(cancelledJob, [], undefined);
    expect(steps[2]?.at).toBe(cancelledJob.finishedAt);
  });
});
