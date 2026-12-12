import { describe, expect, it } from 'vitest';
import type { TrendBucket } from './components/stats-math.ts';
import { mergedCaption } from './merged-caption.ts';

function bars(entries: readonly (readonly [string, number])[]): TrendBucket[] {
  return entries.map(([label, value]) => ({ label, value, text: '' }));
}

describe('mergedCaption', () => {
  it('names the first and last bars and the busiest one', () => {
    expect(
      mergedCaption(
        'day',
        bars([
          ['Dec 5', 2],
          ['Dec 6', 1],
          ['Dec 9', 4],
          ['today', 3],
        ]),
      ),
    ).toBe('Merged per day, Dec 5 to today · busiest Dec 9');
  });

  it('names the latest bar on a tie', () => {
    expect(
      mergedCaption(
        'hour',
        bars([
          ['09:00', 3],
          ['10:00', 1],
          ['11:00', 3],
          ['this hour', 0],
        ]),
      ),
    ).toBe('Merged per hour, 09:00 to this hour · busiest 11:00');
  });

  it('leaves busiest out when every bar is 0', () => {
    expect(
      mergedCaption(
        'week',
        bars([
          ['Nov 3', 0],
          ['this week', 0],
        ]),
      ),
    ).toBe('Merged per week, Nov 3 to this week');
  });

  it('names the single bar alone', () => {
    expect(mergedCaption('year', bars([['this year', 5]]))).toBe(
      'Merged per year, this year',
    );
  });

  it('keeps the title alone without a bar', () => {
    expect(mergedCaption('month', [])).toBe('Merged per month');
  });

  it('counts a bar with no value as 0', () => {
    expect(
      mergedCaption('day', [
        { label: 'Dec 5', value: null, text: '' },
        { label: 'today', value: 1, text: '' },
      ]),
    ).toBe('Merged per day, Dec 5 to today · busiest today');
  });
});
