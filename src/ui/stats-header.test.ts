import { describe, expect, it } from 'vitest';
import { NO_STATS_HEADER, nextStatsHeader } from './stats-header.ts';

const shown = { summary: '3 skills launched 7 times', pending: false };

describe('nextStatsHeader', () => {
  it('keeps the summary on screen while the next view loads', () => {
    expect(nextStatsHeader(shown, NO_STATS_HEADER)).toEqual({
      summary: '3 skills launched 7 times',
      pending: true,
    });
  });

  it('shows the summary of the view once it has loaded', () => {
    const next = { summary: '37 issues merged', pending: false };
    expect(nextStatsHeader(shown, next)).toBe(next);
  });

  it('empties the summary when the view failed to load', () => {
    const next = { summary: undefined, pending: false };
    expect(nextStatsHeader(shown, next)).toBe(next);
  });

  it('stays pending on the first load', () => {
    expect(nextStatsHeader(NO_STATS_HEADER, NO_STATS_HEADER)).toEqual(
      NO_STATS_HEADER,
    );
  });

  it('passes on the reloading state of the shown view', () => {
    const next = {
      summary: '37 issues merged',
      pending: false,
      reloading: true,
    };
    expect(nextStatsHeader(shown, next).reloading).toBe(true);
    expect(
      nextStatsHeader(shown, { ...NO_STATS_HEADER, reloading: false })
        .reloading,
    ).toBe(false);
  });
});
