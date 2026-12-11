import { describe, expect, it } from 'vitest';
import { mergeSegments, mergesLabel, mergesTitle } from './stats-merges.ts';

const counts = {
  merged: 14,
  mergedWithoutPerson: 10,
  mergedAfterPerson: 3,
  mergedByPerson: 1,
};

describe('merges bar', () => {
  it('titles the bar with the number of merges', () => {
    expect(mergesTitle(14)).toBe('How the 14 merges happened');
    expect(mergesTitle(1)).toBe('How the 1 merge happened');
  });

  it('names every way with the stage names, zeros included', () => {
    expect(mergesLabel({ ...counts, mergedByPerson: 0 })).toBe(
      '10 merged without a person, 3 merged after a person, 0 merged by a person',
    );
  });

  it('draws the three ways in order, in the stage colours', () => {
    expect(
      mergeSegments(counts).map(({ count, label, fill, ink }) => [
        count,
        label,
        fill,
        ink,
      ]),
    ).toEqual([
      [
        10,
        'Without a person',
        'var(--fd-pill-merged-bg)',
        'var(--fd-pill-merged)',
      ],
      [
        3,
        'After a person',
        'var(--fd-pill-review-bg)',
        'var(--fd-pill-review)',
      ],
      [1, 'By a person', 'var(--fd-pill-ready-bg)', 'var(--fd-pill-ready)'],
    ]);
  });

  it('leaves out a way with no merge', () => {
    expect(
      mergeSegments({ ...counts, mergedAfterPerson: 0 }).map(({ way }) => way),
    ).toEqual(['without', 'by']);
  });
});
