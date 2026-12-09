import { describe, expect, it } from 'vitest';
import {
  gitHostTracker,
  jiraFactory,
  jiraOptions,
  jiraStates,
  jiraTracker,
  linearFactory,
} from './project-tracker-fixtures.ts';
import {
  factoryRefusals,
  formStateLines,
  trackerBody,
  trackerFormChecks,
} from './tracker-form-checks.ts';
import {
  checkingLabel,
  confirmText,
  connectionOptions,
  formKind,
  fromFactory,
  startValues,
  teamOptions,
} from './tracker-form-view.ts';
import { jiraConnection, someConnections } from './trackers-fixtures.ts';

const connections = [...someConnections, jiraConnection];

const jiraValues = {
  connection: 4,
  team: '',
  project: '',
  label: '',
  token: '',
  removeKey: false,
};

describe('the connection select', () => {
  it('names each connection with its kind, in the list order', () => {
    expect(connectionOptions(connections, gitHostTracker())).toEqual([
      { value: '2', label: 'acme · Linear' },
      { value: '1', label: 'Support desk · Linear' },
      { value: '4', label: 'Jira desk · Jira' },
    ]);
  });

  it('keeps a stored connection the list lacks, with its kind', () => {
    expect(connectionOptions(someConnections, jiraTracker())[0]).toEqual({
      value: '4',
      label: 'Jira desk · Jira',
    });
  });

  it('reads the kind of the chosen connection', () => {
    expect(formKind({ connection: 4 }, connections, gitHostTracker())).toBe(
      'jira',
    );
    expect(formKind({ connection: 2 }, connections, gitHostTracker())).toBe(
      'linear',
    );
    expect(formKind({ connection: 4 }, someConnections, jiraTracker())).toBe(
      'jira',
    );
  });
});

describe('starting values from the git host', () => {
  it('starts on the first connection of the factory.yml kind', () => {
    expect(
      startValues(gitHostTracker({ ...jiraFactory, team: 'ops' }), connections),
    ).toEqual({ ...jiraValues, team: 'OPS' });
    expect(
      startValues(gitHostTracker(linearFactory), [
        jiraConnection,
        ...someConnections,
      ]).connection,
    ).toBe(2);
  });

  it('falls back to the first connection for another kind', () => {
    expect(
      startValues(gitHostTracker({ ...jiraFactory, kind: null }), connections)
        .connection,
    ).toBe(2);
    expect(
      startValues(gitHostTracker(jiraFactory), someConnections).connection,
    ).toBe(2);
  });

  it('takes the factory.yml label when Jira has it, never a project', () => {
    expect(
      fromFactory(
        { ...jiraFactory, label: 'agent', project: 'Web app' },
        jiraOptions,
      ),
    ).toEqual({ project: '', label: 'agent' });
  });
});

describe('the Jira project select', () => {
  it('starts with the connection default, then the projects as key · name', () => {
    expect(
      teamOptions(jiraValues, connections, jiraOptions, jiraTracker()),
    ).toEqual([
      { value: '', label: 'Connection default (ABC)' },
      { value: 'ABC', label: 'ABC · Alpha' },
      { value: 'OPS', label: 'OPS · Operations' },
    ]);
  });

  it('shows a stored or factory.yml key Jira lacks right after the default', () => {
    const tracker = jiraTracker({
      team: 'OLD',
      effectiveTeam: 'OLD',
      factory: { ...jiraFactory, team: 'new' },
    });
    expect(
      teamOptions(
        { ...jiraValues, team: 'OLD' },
        connections,
        jiraOptions,
        tracker,
      ),
    ).toEqual([
      { value: '', label: 'Connection default (ABC)' },
      { value: 'OLD', label: 'OLD (not found)' },
      { value: 'NEW', label: 'NEW (not found)' },
      { value: 'ABC', label: 'ABC · Alpha' },
      { value: 'OPS', label: 'OPS · Operations' },
    ]);
  });

  it('shows the chosen key without a mark before the first options', () => {
    expect(
      teamOptions(
        { ...jiraValues, team: 'OPS' },
        connections,
        undefined,
        jiraTracker(),
      ),
    ).toEqual([
      { value: '', label: 'Connection default (ABC)' },
      { value: 'OPS', label: 'OPS' },
    ]);
  });
});

describe('the Jira checks before Save', () => {
  const chosen = { team: 'ABC', project: null, label: null };

  it('marks each status In or Missing in the Jira project', () => {
    const lines = formStateLines(
      { ...jiraFactory, states: { ...jiraFactory.states, blocked: 'On hold' } },
      'ABC',
      jiraStates,
    );
    expect(lines.map(({ mark }) => mark?.text)).toEqual([
      'In ABC',
      'In ABC',
      'In ABC',
      'In ABC',
      'Missing in ABC',
    ]);
  });

  it('refuses a factory.yml not set to Jira', () => {
    expect(factoryRefusals(linearFactory, chosen, 'jira')).toEqual([
      'docs/agents/factory.yml does not set tracker.kind to jira.',
    ]);
    expect(factoryRefusals(jiraFactory, chosen, 'jira')).toEqual([]);
  });

  it('gives the TEAM_MISMATCH, LABEL_MISMATCH and project messages', () => {
    expect(
      factoryRefusals(
        { ...jiraFactory, team: 'OPS', label: 'agent', project: 'Web app' },
        chosen,
        'jira',
      ),
    ).toEqual([
      'docs/agents/factory.yml sets tracker.team to OPS, not ABC.',
      'docs/agents/factory.yml sets tracker.label to agent, not no label.',
      'docs/agents/factory.yml sets tracker.project, which Jira trackers do not use.',
    ]);
    expect(
      factoryRefusals(
        { ...jiraFactory, team: 'abc', label: 'agent' },
        { ...chosen, label: 'agent' },
        'jira',
      ),
    ).toEqual([]);
  });

  it('blocks Save on a missing status with the Jira hint', () => {
    const checks = trackerFormChecks(
      jiraTracker({ factory: { ...jiraFactory, done: 'Shipped' } }),
      {
        values: jiraValues,
        team: 'ABC',
        states: jiraStates,
        project: null,
        refused: [],
        kind: 'jira',
      },
    );
    expect(checks.refusals).toEqual([
      'Add these statuses to the Jira project ABC, or change issues.labels in docs/agents/factory.yml.',
    ]);
    expect(checks.blocked).toBe(true);
  });

  it('does not block Save without tracker.done when no status is done', () => {
    const checks = trackerFormChecks(jiraTracker(), {
      values: jiraValues,
      team: 'ABC',
      states: jiraStates.filter(({ type }) => type !== 'done'),
      project: null,
      refused: [],
      kind: 'jira',
    });
    expect(checks.lines).toHaveLength(5);
    expect(checks.blocked).toBe(false);
  });
});

describe('saving a Jira tracker', () => {
  it('sends no project and no token', () => {
    expect(
      trackerBody(
        {
          ...jiraValues,
          team: 'OPS',
          project: 'project-web',
          label: 'agent',
          token: 'lin_api_new',
          removeKey: true,
        },
        'jira',
      ),
    ).toEqual({ connection: 4, team: 'OPS', project: null, label: 'agent' });
    expect(trackerBody(jiraValues, 'jira')).toEqual({
      connection: 4,
      team: null,
      project: null,
      label: null,
    });
  });

  it('checks with Jira, and says the own Linear key goes', () => {
    expect(checkingLabel('jira')).toBe('Checking with Jira…');
    expect(checkingLabel('linear')).toBe('Checking with Linear…');
    expect(confirmText('jira', gitHostTracker())).toBe(
      "The project's collected tickets will be read again from Jira. Collected issues of the old tracker are removed from FactoryDeck.",
    );
    expect(
      confirmText(
        'jira',
        jiraTracker({
          ownToken: { setAt: '2026-03-12T10:00:00Z', setBy: null },
        }),
      ),
    ).toBe(
      "The project's collected tickets will be read again from Jira. Collected issues of the old tracker are removed from FactoryDeck. The project's own Linear key is removed.",
    );
  });
});
