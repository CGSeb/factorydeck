import { describe, expect, it } from 'vitest';
import { endedBreakdown, runningForText } from './jobs-view.ts';

describe('endedBreakdown', () => {
  it('shows every part, zeros included', () => {
    expect(endedBreakdown({ succeeded: 3, failed: 0, cancelled: 1 })).toBe(
      '3 finished · 0 failed · 1 cancelled',
    );
  });

  it('groups thousands like the other counts', () => {
    expect(endedBreakdown({ succeeded: 1200, failed: 0, cancelled: 0 })).toBe(
      '1,200 finished · 0 failed · 0 cancelled',
    );
  });
});

describe('runningForText', () => {
  it('reads how long a job has run as the Jobs list writes it', () => {
    expect(
      runningForText('2026-03-12T09:18:00Z', new Date('2026-03-12T10:00:00Z')),
    ).toBe('running for 42 min');
  });
});
