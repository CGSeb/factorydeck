import { describe, expect, it } from 'vitest';
import { spanLine } from './session-detail.ts';

function at(day: number, hours: number, minutes = 0): string {
  return new Date(2026, 2, day, hours, minutes).toISOString();
}

describe('spanLine', () => {
  it('writes the times of one day with formatTime', () => {
    expect(spanLine({ firstAt: at(4, 14, 2), lastAt: at(4, 14, 44) })).toBe(
      '14:02 → 14:44 · 42 min',
    );
  });

  it('adds the day when the span crosses midnight', () => {
    expect(spanLine({ firstAt: at(4, 23, 30), lastAt: at(5, 1, 0) })).toBe(
      '4 Mar, 23:30 → 5 Mar, 01:00 · 1 h 30 min',
    );
  });

  it('has no line for a zero or unknown span', () => {
    const instant = at(4, 9, 30);
    expect(spanLine({ firstAt: instant, lastAt: instant })).toBeNull();
    expect(spanLine({ firstAt: null, lastAt: instant })).toBeNull();
    expect(spanLine({ firstAt: instant, lastAt: null })).toBeNull();
  });
});
