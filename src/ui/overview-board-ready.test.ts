import { describe, expect, it } from 'vitest';
import type { FeatureRow } from '../features/types.ts';
import type { IssueOutcome } from '../git-host/types.ts';
import { APP, featureList, found, outcome } from './feature-fixtures.ts';
import { groupRows } from './features-list.ts';
import { boardColumns } from './overview-board.ts';
import { splitTokens } from './token-fixtures.ts';

function row(number: number, stage: IssueOutcome['stage']): FeatureRow {
  return {
    ...found(APP, number, `Issue ${String(number)}`),
    outcome: outcome(stage, null),
    lastAt: null,
    allTime: { sessions: 0, lastAt: null },
    sessions: 0,
    apiCalls: 0,
    tokens: 0,
    tokenCounts: splitTokens(0),
    costUsd: null,
    orchestrationCostUsd: null,
    roles: [],
  };
}

const PROJECT = { period: '7d' as const, project: APP };
const NOW = new Date('2026-01-10T12:00:00.000Z');
const ISSUES = [row(1, 'ready'), row(2, 'blocked'), row(3, 'open')];

describe('Ready means stage Ready only', () => {
  it('counts in the Ready column only the issues the ready badge counts', () => {
    const ready = boardColumns(featureList(ISSUES), PROJECT, NOW).find(
      (column) => column.group === 'ready',
    );
    expect(ready?.count).toBe(1);
  });

  it('puts only the issues at stage Ready in the Ready group of the features list', () => {
    const groups = groupRows(ISSUES, 'last', 'ready');
    expect(
      groups.flatMap(({ rows }) => rows.map((issue) => issue.number)),
    ).toEqual([1]);
  });
});
