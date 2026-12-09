import { describe, expect, it } from 'vitest';
import { hasKindFields, isWaitingFor, waitingSubject } from './job-shape.ts';
import { job } from './jobs-fixtures.ts';

describe('hasKindFields', () => {
  it('reads the kind, the labels, the automatic flag, the comment and the pull request', () => {
    expect(hasKindFields({ ...job(1) })).toBe(true);
    expect(
      hasKindFields({
        ...job(1),
        kind: 'changes',
        runsOn: ['gpu'],
        auto: true,
        commentUrl: 'https://example.test/c/1',
        pullRequest: 12,
      }),
    ).toBe(true);
    for (const wrong of [
      { kind: 'review' },
      { kind: undefined },
      { runsOn: [1] },
      { runsOn: null },
      { auto: 'no' },
      { commentUrl: 3 },
      { pullRequest: 1.5 },
      { pullRequest: '12' },
    ]) {
      expect(hasKindFields({ ...job(1), ...wrong })).toBe(false);
    }
  });
});

describe('isWaitingFor', () => {
  it('reads an agent or a list of labels, or nothing', () => {
    expect(isWaitingFor(null)).toBe(true);
    expect(
      isWaitingFor({
        agent: 'codex',
        labels: [],
        project: false,
        tracker: null,
      }),
    ).toBe(true);
    expect(
      isWaitingFor({ agent: null, labels: [], project: true, tracker: null }),
    ).toBe(true);
    expect(
      isWaitingFor({
        agent: null,
        labels: [],
        project: false,
        tracker: 'linear',
      }),
    ).toBe(true);
    expect(
      isWaitingFor({ agent: null, labels: [], project: false, tracker: 'x' }),
    ).toBe(false);
    expect(isWaitingFor({ agent: null, labels: ['gpu'], project: false })).toBe(
      false,
    );
    expect(isWaitingFor({ agent: null, labels: ['gpu'] })).toBe(false);
    expect(isWaitingFor({ agent: 'codex' })).toBe(false);
    expect(isWaitingFor({ agent: 1, labels: [] })).toBe(false);
    expect(isWaitingFor([])).toBe(false);
  });
});

describe('waitingSubject', () => {
  it('names the agent, or the labels joined by a comma', () => {
    expect(
      waitingSubject(
        { agent: 'codex', labels: [], project: false, tracker: null },
        'Atlas',
      ),
    ).toBe('Waiting for a runner with codex');
    expect(
      waitingSubject(
        {
          agent: null,
          labels: ['gpu', 'linux'],
          project: false,
          tracker: null,
        },
        'Atlas',
      ),
    ).toBe('Waiting for a runner with the labels gpu, linux');
  });

  it('names the project when no runner that reports the agent is allowed it', () => {
    expect(
      waitingSubject(
        { agent: null, labels: [], project: true, tracker: null },
        'Atlas',
      ),
    ).toBe('Waiting for a runner that takes Atlas');
  });

  it('names the tracker whose API key no runner holds', () => {
    expect(
      waitingSubject(
        { agent: null, labels: [], project: false, tracker: 'linear' },
        'Atlas',
      ),
    ).toBe('Waiting for a runner with a Linear API key');
  });

  it('names the Jira API token no runner holds', () => {
    expect(
      waitingSubject(
        { agent: null, labels: [], project: false, tracker: 'jira' },
        'Atlas',
      ),
    ).toBe('Waiting for a runner with a Jira API token');
  });
});
