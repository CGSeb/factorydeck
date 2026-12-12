import { describe, expect, it } from 'vitest';
import type { FeatureRow } from '../features/types.ts';
import { boardFeatures } from './feature-board-fixtures.ts';
import { APP, found, outcome } from './feature-fixtures.ts';
import { groupOf, stageItems } from './features-list.ts';
import { groupTokens } from './features-table.ts';

function row(
  number: number,
  input: number,
  costUsd: number | null,
  apiCalls: number,
): FeatureRow {
  return {
    ...found(APP, number, `Feature ${String(number)}`),
    outcome: outcome('working', null),
    lastAt: '2026-01-05T09:00:00.000Z',
    roles: [],
    sessions: 1,
    tokens: input,
    orchestrationCostUsd: null,
    apiCalls,
    tokenCounts: {
      input,
      output: input * 2,
      cacheRead: input * 10,
      cacheWrite: input * 3,
    },
    costUsd,
  };
}

describe('groupTokens', () => {
  it('adds up every kind of token of the group', () => {
    expect(
      groupTokens([row(1, 100, 1.5, 10), row(2, 40, 0.25, 4)]).counts,
    ).toEqual({ input: 140, output: 280, cacheRead: 1_400, cacheWrite: 420 });
  });

  it('adds up the cost of the priced rows and counts the calls of the others', () => {
    expect(
      groupTokens([
        row(1, 100, 1.5, 10),
        row(2, 40, null, 7),
        row(3, 10, 0.25, 2),
        row(4, 5, null, 3),
      ]),
    ).toMatchObject({ costUsd: 1.75, unknownPriceCalls: 10 });
  });

  it('has no cost when no row of the group is priced', () => {
    expect(
      groupTokens([row(1, 100, null, 10), row(2, 40, null, 4)]),
    ).toMatchObject({ costUsd: null, unknownPriceCalls: 14 });
  });

  it('gives the strip card of the group the same figures', () => {
    const rows = [row(1, 100, 1.5, 10), row(2, 40, null, 4)];
    const group = groupOf(rows[0] as FeatureRow);
    expect(rows.every((item) => groupOf(item) === group)).toBe(true);
    expect(
      stageItems(rows).find((item) => item.group === group)?.tokens,
    ).toEqual({
      counts: { input: 140, output: 280, cacheRead: 1_400, cacheWrite: 420 },
      costUsd: 1.5,
      unknownPriceCalls: 4,
    });
  });

  it('sums the groups the strip does not show, Closed included', () => {
    const closed = boardFeatures.filter((item) => groupOf(item) === 'closed');
    expect(closed.length).toBeGreaterThan(0);
    expect(groupTokens(closed).counts.input).toBe(
      closed.reduce((total, item) => total + item.tokenCounts.input, 0),
    );
  });

  it('gives 0 tokens to an empty group', () => {
    expect(groupTokens([])).toEqual({
      counts: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      costUsd: 0,
      unknownPriceCalls: 0,
    });
  });
});
