import { describe, expect, it } from 'vitest';
import {
  gitHostTracker,
  linearFactory,
  linearTracker,
  noCompleted,
  teamStates,
} from './project-tracker-fixtures.ts';
import {
  changesTracker,
  factoryRefusals,
  formStateLines,
  trackerBody,
  trackerFormChecks,
} from './tracker-form-checks.ts';
import type { TrackerFormValues } from './tracker-form-view.ts';

const values: TrackerFormValues = {
  connection: 2,
  team: '',
  project: '',
  label: '',
  token: '',
  removeKey: false,
};

describe('formStateLines', () => {
  it('marks each flow state in or missing in the team, compared exactly', () => {
    const lines = formStateLines(
      {
        ...linearFactory,
        states: { ...linearFactory.states, review: 'in review' },
      },
      'ENG',
      teamStates,
    );
    expect(lines.map(({ text, mark }) => [text, mark?.text])).toEqual([
      ['Ready → Todo', 'In ENG'],
      ['Working → In Progress', 'In ENG'],
      ['Needs spec → Needs spec', 'In ENG'],
      ['Review → in review', 'Missing in ENG'],
      ['Blocked → Blocked', 'In ENG'],
    ]);
  });

  it('adds Done only when factory.done is set', () => {
    const lines = formStateLines(
      { ...linearFactory, done: 'Done' },
      'ENG',
      noCompleted,
    );
    expect(lines.at(-1)).toEqual({
      key: 'done',
      text: 'Done → Done',
      mark: { text: 'Missing in ENG', missing: true },
    });
  });

  it('shows no mark before the statuses are read, except those the save refused', () => {
    const lines = formStateLines(linearFactory, 'ENG', undefined, ['blocked']);
    expect(lines.map(({ mark }) => mark?.text)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      'Missing in ENG',
    ]);
  });
});

describe('factoryRefusals', () => {
  const chosen = { team: 'ENG', project: null, label: null };

  it('refuses a factory.yml that is not set to Linear', () => {
    expect(factoryRefusals({ ...linearFactory, kind: null }, chosen)).toEqual([
      'docs/agents/factory.yml does not set tracker.kind to linear.',
    ]);
  });

  it('gives the project check message for each value that differs', () => {
    expect(
      factoryRefusals(
        { ...linearFactory, team: 'OPS', project: 'Web app', label: 'agent' },
        chosen,
      ),
    ).toEqual([
      'docs/agents/factory.yml sets tracker.team to OPS, not ENG.',
      'docs/agents/factory.yml sets tracker.project to Web app, not no project.',
      'docs/agents/factory.yml sets tracker.label to agent, not no label.',
    ]);
  });

  it('compares the team without letter case, the project and label exactly', () => {
    expect(factoryRefusals({ ...linearFactory, team: 'eng' }, chosen)).toEqual(
      [],
    );
    expect(
      factoryRefusals(
        { ...linearFactory, label: 'Agent' },
        { ...chosen, label: 'agent' },
      ),
    ).toEqual([
      'docs/agents/factory.yml sets tracker.label to Agent, not agent.',
    ]);
  });
});

describe('trackerBody', () => {
  it('sends null for the defaults and no token when none is typed', () => {
    expect(trackerBody(values)).toEqual({
      connection: 2,
      team: null,
      project: null,
      label: null,
    });
    expect(trackerBody({ ...values, token: '   ' })).not.toHaveProperty(
      'token',
    );
  });

  it('sends the chosen values and the trimmed key', () => {
    expect(
      trackerBody({
        ...values,
        team: 'OPS',
        project: 'project-web',
        label: 'agent',
        token: '  lin_api_key  ',
      }),
    ).toEqual({
      connection: 2,
      team: 'OPS',
      project: 'project-web',
      label: 'agent',
      token: 'lin_api_key',
    });
  });

  it('sends a null token to remove the project key', () => {
    expect(trackerBody({ ...values, removeKey: true, token: 'x' }).token).toBe(
      null,
    );
  });
});

describe('changesTracker', () => {
  const stored = linearTracker({
    project: { id: 'project-web', name: 'Web app' },
    label: 'agent',
  });
  const same = { ...values, project: 'project-web', label: 'agent' };

  it('is a change from the git host or of any filter', () => {
    expect(changesTracker(gitHostTracker(linearFactory), values, 'ENG')).toBe(
      true,
    );
    expect(changesTracker(stored, { ...same, connection: 1 }, 'OPS')).toBe(
      true,
    );
    expect(changesTracker(stored, same, 'OPS')).toBe(true);
    expect(changesTracker(stored, { ...same, project: '' }, 'ENG')).toBe(true);
    expect(changesTracker(stored, { ...same, label: '' }, 'ENG')).toBe(true);
  });

  it('is no change for the key alone or naming the default team', () => {
    expect(changesTracker(stored, { ...same, token: 'k' }, 'ENG')).toBe(false);
    expect(changesTracker(stored, { ...same, team: 'ENG' }, 'ENG')).toBe(false);
  });
});

describe('trackerFormChecks', () => {
  it('blocks the save on a missing status with the issues.labels hint', () => {
    const checks = trackerFormChecks(linearTracker(), {
      values,
      team: 'ENG',
      states: teamStates.filter(({ name }) => name !== 'Blocked'),
      project: null,
      refused: [],
    });
    expect(checks.blocked).toBe(true);
    expect(checks.refusals).toEqual([
      'Add these statuses to the Linear team ENG, or change issues.labels in docs/agents/factory.yml.',
    ]);
  });

  it('lets a form that agrees with factory.yml save', () => {
    const checks = trackerFormChecks(linearTracker(), {
      values,
      team: 'ENG',
      states: teamStates,
      project: null,
      refused: [],
    });
    expect(checks).toMatchObject({
      blocked: false,
      refusals: [],
      changesTracker: false,
    });
  });
});
