import { describe, expect, it } from 'vitest';
import type { FeatureRow } from '../features/types.ts';
import { APP, featureList, found, outcome } from './feature-fixtures.ts';
import { boardColumns } from './overview-board.ts';
import { splitTokens } from './token-fixtures.ts';

const ALL = { period: '7d' as const, project: undefined };
const NOW = new Date('2026-01-10T12:00:00.000Z');

function row(number: number, assignees: FeatureRow['assignees']): FeatureRow {
  const lastAt = '2026-01-09T12:00:00.000Z';
  return {
    ...found(APP, number, `Issue ${String(number)}`),
    assignees,
    outcome: outcome('working', null),
    lastAt,
    allTime: { sessions: 1, lastAt },
    sessions: 1,
    apiCalls: 10,
    tokens: 1_000,
    tokenCounts: splitTokens(1_000),
    costUsd: 0.01,
    orchestrationCostUsd: null,
    roles: [],
  };
}

describe('boardColumns with assignees', () => {
  it('gives each card the assignees of its issue, in their order', () => {
    const people = [
      { login: 'ada', name: 'Ada Example' },
      { login: 'bob', name: '' },
      { login: 'cyd', name: '' },
    ];
    const [, , working] = boardColumns(
      featureList([row(1, people), row(2, [])]),
      ALL,
      NOW,
    );
    expect(
      working?.cards.map((card) => [
        Number(card.issue.reference),
        card.assignees,
      ]),
    ).toEqual([
      [2, []],
      [1, people],
    ]);
  });
});
