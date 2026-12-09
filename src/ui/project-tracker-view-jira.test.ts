import { describe, expect, it } from 'vitest';
import {
  gitHostTracker,
  jiraFactory,
  jiraStates,
  jiraTracker,
  linearFactory,
  noDoneCategory,
} from './project-tracker-fixtures.ts';
import {
  connectionLine,
  factoryValues,
  missingWarning,
  optionsFailed,
  optionsKey,
  stateLines,
  switchText,
  teamLine,
  trackerWarnings,
} from './project-tracker-view.ts';

describe('a Jira tracker in the section', () => {
  it('names the connection, its kind and site, and the effective key', () => {
    expect(connectionLine(jiraTracker())).toBe(
      'Jira desk · Jira · https://acme.atlassian.net',
    );
    expect(teamLine(jiraTracker())).toBe("ABC, the connection's default");
    expect(teamLine(jiraTracker({ team: 'OPS', effectiveTeam: 'OPS' }))).toBe(
      'OPS',
    );
  });

  it('lists the Jira values of factory.yml as stored, without Linear project', () => {
    expect(factoryValues(jiraFactory, 'jira')).toEqual([
      { term: 'Jira project', value: 'Not set' },
      { term: 'Label', value: 'Not set' },
      { term: 'Done status', value: 'A status of the Done category' },
    ]);
    expect(
      factoryValues(
        { ...jiraFactory, team: 'abc', label: 'agent', done: 'Shipped' },
        'jira',
      ),
    ).toEqual([
      { term: 'Jira project', value: 'abc' },
      { term: 'Label', value: 'agent' },
      { term: 'Done status', value: 'Shipped' },
    ]);
  });

  it('removes only the Jira tickets when going back to the git host', () => {
    expect(switchText(jiraTracker())).toBe(
      'Collected Jira tickets are removed from FactoryDeck.',
    );
    expect(
      switchText(
        jiraTracker({
          ownToken: { setAt: '2026-03-12T10:00:00Z', setBy: null },
        }),
      ),
    ).toBe('Collected Jira tickets are removed from FactoryDeck.');
  });

  it('reads the options again only when the key or a status name changes', () => {
    const tracker = jiraTracker();
    expect(optionsKey(1, tracker)).toBe(
      optionsKey(1, { ...tracker, label: 'agent' }),
    );
    expect(optionsKey(1, tracker)).not.toBe(
      optionsKey(1, { ...tracker, team: 'OPS', effectiveTeam: 'OPS' }),
    );
  });
});

describe('Jira warnings', () => {
  it('warns when factory.yml is not set to Jira on a Jira tracker', () => {
    expect(
      trackerWarnings(jiraTracker({ factory: { ...jiraFactory, kind: null } })),
    ).toEqual(['docs/agents/factory.yml does not set tracker.kind to jira.']);
    expect(trackerWarnings(jiraTracker({ factory: linearFactory }))).toEqual([
      'docs/agents/factory.yml does not set tracker.kind to jira.',
    ]);
    expect(trackerWarnings(jiraTracker())).toEqual([]);
  });

  it('warns when factory.yml is set to Jira on the git host', () => {
    expect(trackerWarnings(gitHostTracker(jiraFactory))).toEqual([
      "docs/agents/factory.yml sets tracker.kind to jira, but this project reads its git host's issues.",
    ]);
  });

  it('lists the team, project and label mismatches in order', () => {
    const tracker = jiraTracker({
      factory: {
        ...jiraFactory,
        team: 'OPS',
        project: 'Web app',
        label: 'agent',
      },
    });
    expect(trackerWarnings(tracker)).toEqual([
      'docs/agents/factory.yml sets tracker.team to OPS, not ABC.',
      'docs/agents/factory.yml sets tracker.project, which Jira trackers do not use.',
      'docs/agents/factory.yml sets tracker.label to agent, not any label.',
    ]);
  });

  it('compares the key upper-cased and the label exactly', () => {
    const tracker = jiraTracker({
      label: 'agent',
      factory: { ...jiraFactory, team: 'abc', label: 'agent' },
    });
    expect(trackerWarnings(tracker)).toEqual([]);
    expect(
      trackerWarnings({
        ...tracker,
        factory: { ...jiraFactory, label: 'Agent' },
      }),
    ).toEqual([
      'docs/agents/factory.yml sets tracker.label to Agent, not agent.',
    ]);
  });
});

describe('Jira statuses', () => {
  it('marks a status the Jira project lacks, Done included', () => {
    const lines = stateLines(
      {
        ...jiraFactory,
        done: 'Shipped',
        states: { ...jiraFactory.states, blocked: null },
      },
      jiraStates,
      'jira',
    );
    expect(lines.filter(({ missing }) => missing)).toEqual([
      { key: 'blocked', text: 'Blocked → Not set', missing: true },
      { key: 'done', text: 'Done → Shipped', missing: true },
    ]);
    expect(missingWarning(lines, 'ABC', 'jira')).toBe(
      'Add these statuses to the Jira project ABC, or change docs/agents/factory.yml.',
    );
  });

  it('adds a missing Done category line only without tracker.done and a done status', () => {
    expect(stateLines(jiraFactory, jiraStates, 'jira')).toHaveLength(5);
    expect(stateLines(jiraFactory, noDoneCategory, 'jira').at(-1)).toEqual({
      key: 'done',
      text: 'Done → A status of the Done category',
      missing: true,
    });
    expect(stateLines(jiraFactory, undefined, 'jira')).toHaveLength(5);
  });

  it('shows no mark while the options load', () => {
    expect(
      stateLines(jiraFactory, undefined, 'jira').some(({ missing }) => missing),
    ).toBe(false);
  });

  it('names Jira when the options cannot be read', () => {
    expect(
      optionsFailed('Jira refused this email and API token.', 'jira'),
    ).toBe(
      'Could not check the statuses with Jira: Jira refused this email and API token.',
    );
  });
});
