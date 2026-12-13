import { describe, expect, it } from 'vitest';
import { UNASSIGNED_COLOR, categoryColor } from './design/palette.ts';
import { event } from './job-fixtures.ts';
import {
  buildStepEvents,
  runnerStep,
  subagentStep,
} from './job-step-fixtures.ts';
import {
  DANGER_STEP_COLOR,
  NEUTRAL_STEP_COLOR,
  SUCCESS_STEP_COLOR,
  bannerSpoken,
  emptySteps,
  stepEntries,
} from './job-steps.ts';

describe('stepEntries', () => {
  it('lists the steps in log order and numbers a repeated label from its second one', () => {
    expect(stepEntries(buildStepEvents).map(({ name }) => name)).toEqual([
      'Agent started',
      'Test stack',
      'builder · #12',
      'reviewer · #12',
      'reviewer · #12 (2)',
      'reviewer · #12 (3)',
      'shipper · #12',
      'Ended',
    ]);
  });

  it('numbers by label and work item together', () => {
    const lines = [
      event(1, 'action', 'a', subagentStep('reviewer', '12')),
      event(2, 'action', 'b', subagentStep('reviewer', 'ENG-4')),
      event(3, 'action', 'c', subagentStep('reviewer', '12')),
      event(4, 'notice', 'd', runnerStep('paused', 'Paused')),
      event(5, 'notice', 'e', runnerStep('paused', 'Paused')),
    ];
    expect(
      stepEntries(lines).map(({ name, workItem }) => [name, workItem]),
    ).toEqual([
      ['reviewer · #12', '#12'],
      ['reviewer · ENG-4', 'ENG-4'],
      ['reviewer · #12 (2)', '#12'],
      ['Paused', null],
      ['Paused (2)', null],
    ]);
  });

  it('colours roles in their first order, a subagent with no role as unassigned, and the runner steps by their meaning', () => {
    const lines = [
      event(1, 'text', 'Codex started', runnerStep('agent', 'Agent started')),
      event(2, 'action', 'x', subagentStep('reviewer')),
      event(3, 'action', 'y', subagentStep(null, null)),
      event(4, 'action', 'z', subagentStep('builder')),
      event(5, 'action', 'w', subagentStep('reviewer')),
      event(
        6,
        'summary',
        'Finished after 3 turns',
        runnerStep('ended', 'Ended'),
      ),
      event(
        7,
        'summary',
        'Stopped (error) after 3 turns',
        runnerStep('ended', 'Ended'),
      ),
      event(8, 'summary', 'Opened #3', runnerStep('ended', 'Ended')),
    ];
    expect(stepEntries(lines).map(({ color }) => color)).toEqual([
      NEUTRAL_STEP_COLOR,
      categoryColor(0),
      UNASSIGNED_COLOR,
      categoryColor(1),
      categoryColor(0),
      SUCCESS_STEP_COLOR,
      DANGER_STEP_COLOR,
      NEUTRAL_STEP_COLOR,
    ]);
  });
});

describe('bannerSpoken', () => {
  it('reads the label, the work item, the message and the time', () => {
    const [entry] = stepEntries([
      event(
        4,
        'action',
        'Start a subagent: Review #12',
        subagentStep('reviewer'),
      ),
    ]);
    if (entry === undefined) throw new Error('No step');
    expect(bannerSpoken(entry, 'Start a subagent: Review #12')).toMatch(
      /^Step: reviewer · #12, Start a subagent: Review #12, \d\d:\d\d:09$/,
    );
  });
});

describe('emptySteps', () => {
  it('waits for steps while the run goes on', () => {
    expect(emptySteps(false)).toBe('No steps yet.');
    expect(emptySteps(true)).toBe('No steps.');
  });
});
