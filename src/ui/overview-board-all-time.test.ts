import { describe, expect, it } from 'vitest';
import type { FeatureRow } from '../features/types.ts';
import type { IssueOutcome } from '../git-host/types.ts';
import {
  APP,
  LIB,
  featureList,
  found,
  withoutCall,
} from './feature-fixtures.ts';
import { boardColumns, isBoardEmpty } from './overview-board.ts';

const ALL = { period: 'today' as const, project: undefined };
const NOW = new Date('2026-01-10T12:00:00.000Z');

function issue(
  number: number,
  stage: IssueOutcome['stage'],
  allTime: FeatureRow['allTime'] = { sessions: 0, lastAt: null },
  project: string = APP,
): FeatureRow {
  return withoutCall(
    found(project, number, `Issue ${String(number)}`),
    stage,
    allTime,
  );
}

function worked(sessions: number, lastAt: string): FeatureRow['allTime'] {
  return { sessions, lastAt };
}

function numbersOf(rows: FeatureRow[], column: number): string[] {
  return (
    boardColumns(featureList(rows), ALL, NOW)[column]?.cards.map(
      (card) =>
        `${card.issue.project === APP ? 'app' : 'lib'}#${card.issue.reference}`,
    ) ?? []
  );
}

describe('boardColumns with every issue', () => {
  it('puts the open issues with no call in the period in their column', () => {
    const rows = [
      issue(1, 'open'),
      issue(2, 'working', worked(2, '2026-01-02T10:00:00.000Z')),
      issue(3, 'in-review', worked(4, '2026-01-03T10:00:00.000Z')),
    ];
    const columns = boardColumns(featureList(rows), ALL, NOW);
    expect(columns.map((column) => column.count)).toEqual([1, 0, 1, 1, 0]);
    expect(isBoardEmpty(columns)).toBe(false);
  });

  it('marks a card whose issue never had a session, with no time', () => {
    const [, ready] = boardColumns(featureList([issue(1, 'ready')]), ALL, NOW);
    expect(ready?.cards[0]?.sessions).toBe(0);
    expect(ready?.cards[0]?.activity).toBeUndefined();
  });

  it('gives a worked card its all-time sessions and latest call, whatever the period', () => {
    const rows = [issue(1, 'working', worked(3, '2026-01-08T12:33:00.000Z'))];
    const card = boardColumns(featureList(rows), ALL, NOW)[2]?.cards[0];
    expect(card?.sessions).toBe(3);
    expect(card?.activity?.at).toBe('2026-01-08T12:33:00.000Z');
    expect(card?.activity?.text).toMatch(/^8 Jan, \d\d:33$/);
  });

  it('sorts by latest session first, then issues with no session by highest number', () => {
    const rows = [
      issue(1, 'working'),
      issue(2, 'working', worked(1, '2026-01-02T10:00:00.000Z')),
      issue(3, 'working'),
      issue(4, 'working', worked(5, '2026-01-09T10:00:00.000Z')),
      issue(5, 'working', worked(1, '2026-01-02T10:00:00.000Z')),
    ];
    expect(numbersOf(rows, 2)).toEqual([
      'app#4',
      'app#5',
      'app#2',
      'app#3',
      'app#1',
    ]);
  });

  it('breaks a tie of number by the project', () => {
    const rows = [
      issue(7, 'working', undefined, LIB),
      issue(7, 'working', undefined, APP),
    ];
    expect(numbersOf(rows, 2)).toEqual(['app#7', 'lib#7']);
  });

  it('sorts Backlog by stage, then each stage by latest session, and keeps only stage Ready in Ready', () => {
    const rows = [
      issue(1, 'open', worked(1, '2026-01-09T10:00:00.000Z')),
      issue(2, 'blocked', worked(1, '2026-01-09T10:00:00.000Z')),
      issue(3, 'needs-spec'),
      issue(4, 'ready'),
      issue(5, 'needs-spec', worked(2, '2026-01-01T10:00:00.000Z')),
      issue(6, 'ready', worked(1, '2026-01-01T10:00:00.000Z')),
      issue(7, 'open'),
    ];
    const [backlog, ready] = boardColumns(featureList(rows), ALL, NOW);
    expect(ready?.count).toBe(2);
    expect(ready?.cards.map((card) => Number(card.issue.reference))).toEqual([
      6, 4,
    ]);
    expect(backlog?.count).toBe(5);
    expect(backlog?.cards.map((card) => Number(card.issue.reference))).toEqual([
      5, 3, 2, 1, 7,
    ]);
    expect(backlog?.more.count).toBe(0);
  });

  it('is empty when the list holds only closed issues', () => {
    const columns = boardColumns(
      featureList([issue(1, 'closed', worked(1, '2026-01-09T10:00:00.000Z'))]),
      ALL,
      NOW,
    );
    expect(isBoardEmpty(columns)).toBe(true);
  });
});
