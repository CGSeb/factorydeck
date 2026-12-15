import { describe, expect, it } from 'vitest';
import {
  gitHostTracker,
  linearFactory,
  linearTracker,
} from './project-tracker-fixtures.ts';
import {
  browseUrl,
  connectionLine,
  gitHostTickets,
  missingWarning,
  optionsKey,
  stateLines,
  switchQuestion,
  switchText,
  teamLine,
  trackerWarnings,
} from './project-tracker-view.ts';

const everyStatus = [
  { name: 'Todo', type: 'unstarted' },
  { name: 'In Progress', type: 'started' },
  { name: 'Needs spec', type: 'unstarted' },
  { name: 'In Review', type: 'started' },
  { name: 'Blocked', type: 'started' },
  { name: 'Done', type: 'completed' },
];

describe('the git host as tracker', () => {
  it('names the git host, or the project git host when unknown', () => {
    expect(gitHostTickets('github')).toBe('Tickets are the issues of GitHub.');
    expect(gitHostTickets('gitlab')).toBe('Tickets are the issues of GitLab.');
    expect(gitHostTickets(undefined)).toBe(
      "Tickets are the issues of the project's git host.",
    );
    expect(gitHostTickets(null)).toBe(
      "Tickets are the issues of the project's git host.",
    );
  });

  it('warns only when factory.yml sets the kind to linear', () => {
    expect(trackerWarnings(gitHostTracker())).toEqual([]);
    expect(
      trackerWarnings(gitHostTracker({ ...linearFactory, kind: 'linear' })),
    ).toEqual([
      "docs/agents/factory.yml sets tracker.kind to linear, but this project reads its git host's issues.",
    ]);
    expect(trackerWarnings({ ...gitHostTracker(), factory: null })).toEqual([]);
  });
});

describe('a Linear tracker', () => {
  it('shows the connection, with Jira for a jira kind', () => {
    const tracker = linearTracker();
    expect(connectionLine(tracker)).toBe('acme · Linear · acme');
    expect(
      connectionLine({
        ...tracker,
        connection: { id: 2, name: 'Desk', kind: 'jira', site: 'desk' },
      }),
    ).toBe('Desk · Jira · desk');
    expect(connectionLine(gitHostTracker())).toBeUndefined();
  });

  it("names the default team as the connection's default", () => {
    expect(teamLine(linearTracker())).toBe("ENG, the connection's default");
    expect(teamLine(linearTracker({ team: 'OPS', effectiveTeam: 'OPS' }))).toBe(
      'OPS',
    );
  });

  it('warns in order: kind, team, project, label', () => {
    const tracker = linearTracker({
      project: { id: 'p1', name: 'Web app' },
      label: 'web',
      factory: {
        ...linearFactory,
        kind: null,
        team: 'OPS',
        project: 'Mobile',
        label: 'factory',
      },
    });
    expect(trackerWarnings(tracker)).toEqual([
      'docs/agents/factory.yml does not set tracker.kind to linear.',
      'docs/agents/factory.yml sets tracker.team to OPS, not ENG.',
      'docs/agents/factory.yml sets tracker.project to Mobile, not Web app.',
      'docs/agents/factory.yml sets tracker.label to factory, not web.',
    ]);
  });

  it('says any project or any label when none is chosen', () => {
    const tracker = linearTracker({
      factory: { ...linearFactory, project: 'Mobile', label: 'factory' },
    });
    expect(trackerWarnings(tracker)).toEqual([
      'docs/agents/factory.yml sets tracker.project to Mobile, not any project.',
      'docs/agents/factory.yml sets tracker.label to factory, not any label.',
    ]);
  });

  it('accepts matching values, the team without letter case', () => {
    const tracker = linearTracker({
      project: { id: 'p1', name: 'Web app' },
      label: 'web',
      factory: {
        ...linearFactory,
        team: 'eng',
        project: 'Web app',
        label: 'web',
      },
    });
    expect(trackerWarnings(tracker)).toEqual([]);
  });

  it('compares project and label names exactly', () => {
    const tracker = linearTracker({
      project: { id: 'p1', name: 'Web app' },
      label: 'web',
      factory: { ...linearFactory, project: 'web app', label: 'Web' },
    });
    expect(trackerWarnings(tracker)).toHaveLength(2);
  });
});

describe('the flow state lines', () => {
  it('lists the states in order, Not set for a null one, without marks before the options', () => {
    const lines = stateLines(
      { ...linearFactory, states: { ...linearFactory.states, blocked: null } },
      undefined,
    );
    expect(lines.map(({ text }) => text)).toEqual([
      'Ready → Todo',
      'Working → In Progress',
      'Needs spec → Needs spec',
      'Review → In Review',
      'Blocked → Not set',
    ]);
    expect(lines.some(({ missing }) => missing)).toBe(false);
  });

  it('adds a Done line when tracker.done is set', () => {
    const lines = stateLines({ ...linearFactory, done: 'Shipped' }, undefined);
    expect(lines.at(-1)).toEqual({
      key: 'done',
      text: 'Done → Shipped',
      missing: false,
    });
  });

  it('marks each status the team lacks, compared exactly, and Not set', () => {
    const lines = stateLines(
      {
        ...linearFactory,
        done: 'Shipped',
        states: { ...linearFactory.states, review: 'in review', blocked: null },
      },
      everyStatus,
    );
    expect(
      lines.filter(({ missing }) => missing).map(({ key }) => key),
    ).toEqual(['review', 'blocked', 'done']);
  });

  it('adds a missing Done line when the team has no completed status', () => {
    const lines = stateLines(
      linearFactory,
      everyStatus.filter(({ type }) => type !== 'completed'),
    );
    expect(lines.at(-1)).toEqual({
      key: 'done',
      text: "Done → The team's first completed status",
      missing: true,
    });
    expect(stateLines(linearFactory, everyStatus)).toHaveLength(5);
  });

  it('keeps the missing statuses warning out of the warnings at the top', () => {
    const tracker = linearTracker({
      factory: { ...linearFactory, kind: null },
    });
    expect(trackerWarnings(tracker)).toEqual([
      'docs/agents/factory.yml does not set tracker.kind to linear.',
    ]);
    expect(missingWarning(stateLines(linearFactory, []), 'ENG')).toBe(
      'Add these statuses to the Linear team ENG, or change docs/agents/factory.yml.',
    );
    expect(
      missingWarning(stateLines(linearFactory, everyStatus), 'ENG'),
    ).toBeUndefined();
  });
});

describe('the options key', () => {
  it('changes with the connection, the team and the status names only', () => {
    const tracker = linearTracker();
    const key = optionsKey(1, tracker);
    expect(optionsKey(1, { ...tracker, label: 'web' })).toBe(key);
    expect(optionsKey(1, { ...tracker, effectiveTeam: 'OPS' })).not.toBe(key);
    expect(
      optionsKey(1, {
        ...tracker,
        factory: { ...linearFactory, done: 'Shipped' },
      }),
    ).not.toBe(key);
    expect(
      optionsKey(1, {
        ...tracker,
        factory: {
          ...linearFactory,
          states: { ...linearFactory.states, ready: 'Backlog' },
        },
      }),
    ).not.toBe(key);
    expect(optionsKey(1, gitHostTracker())).toBe('');
    expect(optionsKey(1, { ...tracker, factory: null })).toBe('');
  });
});

describe('the switch confirmation', () => {
  it('names the git host and the own key removal', () => {
    expect(switchQuestion('github')).toBe(
      'Collect tickets from GitHub issues again?',
    );
    expect(switchQuestion(undefined)).toBe(
      "Collect tickets from the git host's issues again?",
    );
    expect(switchText(linearTracker())).toBe(
      'Collected Linear tickets are removed from FactoryDeck.',
    );
    expect(
      switchText(
        linearTracker({
          ownToken: { setAt: '2026-03-12T10:00:00Z', setBy: null },
        }),
      ),
    ).toBe(
      "Collected Linear tickets are removed from FactoryDeck. The project's own Linear key is removed.",
    );
  });
});

describe('browseUrl', () => {
  it('drops the trailing / of the Jira site', () => {
    expect(browseUrl('https://team.example.test//', 'ENG-1')).toBe(
      'https://team.example.test/browse/ENG-1',
    );
  });

  it('keeps a long run of / that a name ends', () => {
    const site = `https://team.example.test${'/'.repeat(10_000)}jira`;
    expect(browseUrl(site, 'ENG-1')).toBe(`${site}/browse/ENG-1`);
  });
});
