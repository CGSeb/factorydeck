import { describe, expect, it } from 'vitest';
import { boardFeatures } from './feature-board-fixtures.ts';
import { groupOf, stageItems } from './features-list.ts';
import { groupTokens } from './features-table.ts';

describe('groupTokens', () => {
  it('gives each list group header the same tokens as its strip card', () => {
    for (const item of stageItems(boardFeatures)) {
      expect(
        groupTokens(boardFeatures.filter((row) => groupOf(row) === item.group)),
      ).toEqual(item.tokens);
    }
  });

  it('sums the groups the strip does not show, Closed included', () => {
    const closed = boardFeatures.filter((row) => groupOf(row) === 'closed');
    expect(closed.length).toBeGreaterThan(0);
    expect(groupTokens(closed).counts.input).toBe(
      closed.reduce((total, row) => total + row.tokenCounts.input, 0),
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
