import { describe, expect, it } from 'vitest';
import { boardFeatures } from './feature-board-fixtures.ts';
import { roleSegments } from './features-list.ts';

describe('roleSegments', () => {
  it('gives each role of a row its tokens and its colour, a line colour when it has none', () => {
    const [first] = boardFeatures;
    if (first === undefined) throw new Error('No row');
    const row = {
      ...first,
      roles: ['builder', 'reviewer'].map((role, index) => ({
        role,
        tokens: index + 1,
        tokenCounts: first.tokenCounts,
        costUsd: null,
      })),
    };
    expect(
      roleSegments(row, new Map([['builder', 'var(--fd-role-1)']])),
    ).toEqual([
      { label: 'builder', value: 1, color: 'var(--fd-role-1)' },
      { label: 'reviewer', value: 2, color: 'var(--fd-line)' },
    ]);
  });
});
