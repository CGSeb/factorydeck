import { describe, expect, it } from 'vitest';
import type { FeatureBlocker, FeatureRow } from '../features/types.ts';
import type { IssueStage } from '../git-host/types.ts';
import { APP, featureList, found, outcome } from './feature-fixtures.ts';
import { boardColumns } from './overview-board.ts';
import { splitTokens } from './token-fixtures.ts';

const ALL = { period: '7d' as const, project: undefined };
const NOW = new Date('2026-01-10T12:00:00.000Z');

const OPEN_BLOCKER: FeatureBlocker = {
  number: 3,
  reference: '3',
  title: 'Issue 3',
  state: 'open',
  stage: 'working',
  kind: 'feature',
  job: null,
  waitingOn: [],
};

const MERGED_BLOCKER: FeatureBlocker = {
  number: 4,
  reference: '4',
  title: 'Issue 4',
  state: 'merged',
  stage: 'merged',
  kind: 'feature',
  job: null,
  waitingOn: [],
};

function row(
  number: number,
  stage: IssueStage,
  day: number,
  extra: Partial<FeatureRow> = {},
): FeatureRow {
  const lastAt = `2026-01-0${String(day)}T12:00:00.000Z`;
  return {
    ...found(APP, number, `Issue ${String(number)}`),
    outcome: outcome(stage, null),
    lastAt,
    allTime: { sessions: 1, lastAt },
    sessions: 1,
    apiCalls: 10,
    tokens: 1_000,
    tokenCounts: splitTokens(1_000),
    costUsd: 0.01,
    orchestrationCostUsd: null,
    roles: [],
    ...extra,
  };
}

function columnsOf(rows: FeatureRow[]) {
  const [backlog, ready, working, inReview, merged] = boardColumns(
    featureList(rows),
    ALL,
    NOW,
  );
  return { backlog, ready, working, inReview, merged };
}

describe('boardColumns with blockers', () => {
  it('adds the waiting badge last, after Bug and the stage', () => {
    const { backlog } = columnsOf([
      row(10, 'blocked', 9, {
        blockedBy: [
          OPEN_BLOCKER,
          { ...OPEN_BLOCKER, number: 8, reference: '8' },
        ],
        kind: 'bug',
      }),
    ]);
    expect(backlog?.cards[0]?.badge).toEqual([
      { kind: 'bug' },
      { kind: 'stage', stage: 'blocked' },
      { kind: 'waiting', waiting: { reference: '3', more: 1 } },
    ]);
  });

  it('adds the waiting badge alone on a card with no other badge', () => {
    const { ready, working } = columnsOf([
      row(10, 'ready', 9, { blockedBy: [OPEN_BLOCKER] }),
      row(11, 'working', 9, { blockedBy: [OPEN_BLOCKER] }),
    ]);
    expect(ready?.cards[0]?.badge).toEqual([
      { kind: 'waiting', waiting: { reference: '3', more: 0 } },
    ]);
    expect(working?.cards[0]?.badge).toEqual([
      { kind: 'waiting', waiting: { reference: '3', more: 0 } },
    ]);
  });

  it('adds the waiting badge after the badges of In review', () => {
    const { inReview } = columnsOf([
      row(10, 'in-review', 9, {
        blockedBy: [OPEN_BLOCKER],
        outcome: outcome('in-review', 85, 2),
      }),
    ]);
    expect(inReview?.cards[0]?.badge).toEqual([
      { kind: 'serenity', report: { score: 85, threshold: 80 } },
      { kind: 'rounds', rounds: 2, inReview: true },
      { kind: 'waiting', waiting: { reference: '3', more: 0 } },
    ]);
  });

  it('shows no waiting badge when every blocker is merged or closed', () => {
    const { ready } = columnsOf([
      row(10, 'ready', 9, { blockedBy: [MERGED_BLOCKER] }),
    ]);
    expect(ready?.cards[0]?.badge).toBeUndefined();
  });

  it('shows no waiting badge on a merged issue with an open blocker', () => {
    const { merged } = columnsOf([
      row(10, 'merged', 9, { blockedBy: [OPEN_BLOCKER] }),
    ]);
    expect(merged?.cards[0]?.badge).toBeUndefined();
  });

  it('sorts waiting issues after the others of their stage in Ready and Backlog', () => {
    const { ready, backlog } = columnsOf([
      row(1, 'ready', 9, { blockedBy: [OPEN_BLOCKER] }),
      row(2, 'ready', 5),
      row(3, 'ready', 8, { blockedBy: [OPEN_BLOCKER] }),
      row(4, 'needs-spec', 9),
      row(5, 'blocked', 9, { blockedBy: [OPEN_BLOCKER] }),
      row(6, 'blocked', 1),
      row(7, 'ready', 4, { blockedBy: [MERGED_BLOCKER] }),
    ]);
    expect(ready?.count).toBe(4);
    expect(ready?.cards.map((card) => Number(card.issue.reference))).toEqual([
      2, 7, 1, 3,
    ]);
    expect(backlog?.count).toBe(3);
    expect(backlog?.cards.map((card) => Number(card.issue.reference))).toEqual([
      4, 6, 5,
    ]);
    const all = boardColumns(
      featureList([
        row(5, 'blocked', 9, { blockedBy: [OPEN_BLOCKER] }),
        row(6, 'blocked', 1),
      ]),
      ALL,
      NOW,
    )[0];
    expect(all?.cards.map((card) => Number(card.issue.reference))).toEqual([
      6, 5,
    ]);
  });

  it('keeps the order of the other columns', () => {
    const { working } = columnsOf([
      row(1, 'working', 9, { blockedBy: [OPEN_BLOCKER] }),
      row(2, 'working', 5),
    ]);
    expect(working?.cards.map((card) => Number(card.issue.reference))).toEqual([
      1, 2,
    ]);
  });
});
