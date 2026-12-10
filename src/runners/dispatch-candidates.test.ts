import { describe, expect, it } from 'vitest';
import {
  type DispatchIssue,
  dispatchCandidates,
  enteredReady,
  maxRunningOf,
} from './dispatch-candidates.ts';

const CREATED = new Date('2026-03-12T10:00:00.000Z');

describe('entering Ready', () => {
  it('is the latest addition of the ready label, ignoring removals', () => {
    expect(
      enteredReady(
        [
          { added: true, at: '2026-03-12T11:00:00Z' },
          { added: true, at: '2026-03-12T13:00:00Z' },
          { added: false, at: '2026-03-12T14:00:00Z' },
          { added: true, at: '2026-03-12T12:00:00Z' },
        ],
        CREATED,
      ),
    ).toEqual(new Date('2026-03-12T13:00:00Z'));
  });

  it('is the creation when no addition is stored', () => {
    expect(enteredReady([], CREATED)).toEqual(CREATED);
    expect(
      enteredReady([{ added: false, at: '2026-03-12T11:00:00Z' }], CREATED),
    ).toEqual(CREATED);
  });
});

describe('the limit', () => {
  it('is max_running, else parallel_workers, else 3', () => {
    expect(maxRunningOf(5, 2)).toBe(5);
    expect(maxRunningOf(null, 2)).toBe(2);
    expect(maxRunningOf(null, null)).toBe(3);
  });
});

function ready(
  reference: number | string,
  title: string,
  labels: string[],
  kind: DispatchIssue['kind'] = 'bug',
): DispatchIssue {
  return {
    reference: String(reference),
    title,
    labels,
    kind,
    ready: true,
    waiting: false,
    milestone: null,
    enteredReady: CREATED,
    hasOpenJob: false,
    lastEnded: null,
  };
}

function order(
  issues: DispatchIssue[],
  priorityLabels: readonly string[],
): string[] {
  return dispatchCandidates(issues, {
    autoBuild: true,
    autoFix: true,
    milestoneIds: null,
    priorityLabels,
  }).map((candidate) => candidate.reference);
}

describe('the order by priority', () => {
  const issues = [
    ready(1, 'Alpha', []),
    ready(2, 'Beta', ['P2']),
    ready(3, 'Gamma', ['p0']),
  ];

  it('takes the highest priority first, the issues without one last', () => {
    expect(order(issues, ['P0', 'P1', 'P2'])).toEqual(['3', '2', '1']);
  });

  it('gives an issue with two priority labels the highest', () => {
    expect(
      order(
        [ready(4, 'Able', ['P1']), ready(5, 'Zed', ['P2', 'P0'])],
        ['P0', 'P1', 'P2'],
      ),
    ).toEqual(['5', '4']);
  });

  it('matches labels without letter case', () => {
    expect(
      order(
        [ready(6, 'Able', []), ready(7, 'Zed', ['NEEDS Fix'])],
        ['needs fix'],
      ),
    ).toEqual(['7', '6']);
  });

  it('sorts features and bugs together, and by title then number within a priority', () => {
    expect(
      order(
        [
          ready(8, 'beta', []),
          ready(9, 'Beta', [], 'feature'),
          ready(10, 'Alpha', ['P1'], 'feature'),
          ready(11, 'Alpha', ['P1']),
          ready(12, 'Alpha', []),
        ],
        ['P1'],
      ),
    ).toEqual(['10', '11', '12', '9', '8']);
  });

  it('keeps the order by title and number with no priority labels', () => {
    expect(order(issues, [])).toEqual(['1', '2', '3']);
    expect(
      order(
        [ready(13, 'b', ['P0']), ready(14, 'B', []), ready(15, 'B', [])],
        [],
      ),
    ).toEqual(['14', '15', '13']);
  });

  it('dispatches tickets by key, ordered by key within a title', () => {
    expect(
      order(
        [
          ready('ENG-12', 'Alpha', [], 'feature'),
          ready('ENG-9', 'Alpha', [], 'feature'),
          ready(3, 'Able', [], 'feature'),
        ],
        [],
      ),
    ).toEqual(['3', 'ENG-9', 'ENG-12']);
  });
});
