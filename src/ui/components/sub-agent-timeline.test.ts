import { describe, expect, it } from 'vitest';
import { formatDateTime, formatTime } from '../format.ts';
import {
  type TimelineTimes,
  changedSince,
  markPosition,
  placement,
  spanWithDay,
  timeMarks,
} from './sub-agent-timeline.ts';

function at(day: number, hours: number, minutes = 0): string {
  return new Date(2026, 2, day, hours, minutes).toISOString();
}

function mark(value: string, withDay: boolean): string {
  return withDay ? formatDateTime(value) : formatTime(value);
}

const span = { firstAt: at(4, 14, 0), lastAt: at(4, 14, 45) };

function times(
  id: string,
  firstAt: string | null,
  lastAt: string | null,
  tokens = 100,
): TimelineTimes {
  return { id, firstAt, lastAt, tokens };
}

describe('timeMarks', () => {
  it('spreads four marks from the first to the last activity of one day', () => {
    expect(timeMarks(span, mark)).toEqual(['14:00', '14:15', '14:30', '14:45']);
  });

  it('adds the day when the span crosses midnight', () => {
    expect(
      timeMarks({ firstAt: at(4, 23, 0), lastAt: at(5, 1, 0) }, mark),
    ).toEqual(['4 Mar, 23:00', '4 Mar, 23:40', '5 Mar, 00:20', '5 Mar, 01:00']);
  });

  it('keeps two marks with the same text', () => {
    expect(
      timeMarks({ firstAt: at(4, 14, 0), lastAt: at(4, 14, 2) }, mark),
    ).toEqual(['14:00', '14:00', '14:01', '14:02']);
  });

  it('shows no mark for a span of zero length', () => {
    const instant = at(4, 9, 30);
    expect(timeMarks({ firstAt: instant, lastAt: instant }, mark)).toEqual([]);
  });

  it.each([
    { firstAt: null, lastAt: at(4, 14) },
    { firstAt: at(4, 14), lastAt: null },
    { firstAt: 'not a time', lastAt: at(4, 14) },
    { firstAt: at(4, 15), lastAt: at(4, 14) },
  ])('shows no mark when the span is unknown: %o', (unknown) => {
    expect(timeMarks(unknown, mark)).toEqual([]);
  });
});

describe('markPosition', () => {
  it('places each of four marks at its share of the span, whatever its text', () => {
    expect([0, 1, 2, 3].map((index) => markPosition(index, 4))).toEqual([
      { left: '0%', shift: '0%' },
      { left: `${String(100 / 3)}%`, shift: '-50%' },
      { left: `${String(200 / 3)}%`, shift: '-50%' },
      { left: '100%', shift: '-100%' },
    ]);
  });

  it('keeps a single mark at the start', () => {
    expect(markPosition(0, 1)).toEqual({ left: '0%', shift: '0%' });
  });
});

describe('placement', () => {
  it('draws a bar from the start to the end on the span', () => {
    expect(placement(times('a', at(4, 14, 9), at(4, 14, 18)), span)).toEqual({
      kind: 'bar',
      left: 20,
      width: 20,
    });
  });

  it('clamps a bar to the span', () => {
    expect(placement(times('a', at(4, 13), at(4, 16)), span)).toEqual({
      kind: 'bar',
      left: 0,
      width: 100,
    });
  });

  it('leaves the track empty with no start or no end', () => {
    expect(placement(times('a', null, at(4, 14, 5)), span)).toEqual({
      kind: 'empty',
    });
    expect(placement(times('a', at(4, 14, 27), null), span)).toEqual({
      kind: 'empty',
    });
  });

  it('puts every bar at the left edge when the span is unknown', () => {
    expect(
      placement(times('a', at(4, 14), at(4, 14, 5)), {
        firstAt: null,
        lastAt: null,
      }),
    ).toEqual({ kind: 'bar', left: 0, width: 0 });
  });

  it('puts every bar at the left edge on a span of zero length', () => {
    const instant = at(4, 9, 30);
    expect(
      placement(times('a', instant, instant), {
        firstAt: instant,
        lastAt: instant,
      }),
    ).toEqual({ kind: 'bar', left: 0, width: 0 });
  });
});

describe('changedSince', () => {
  const first = [
    times('a', at(4, 14), at(4, 14, 10)),
    times('b', at(4, 14, 5), null),
  ];

  it('eases nothing on the first paint', () => {
    expect([...changedSince(null, span, first).easing]).toEqual([]);
  });

  it('eases only the sub-agents whose own times or tokens changed', () => {
    const seen = changedSince(null, span, first);
    const next = changedSince(seen, span, [
      times('a', at(4, 14), at(4, 14, 10), 250),
      times('b', at(4, 14, 5), null),
      times('c', at(4, 14, 20), at(4, 14, 30)),
    ]);
    expect([...next.easing]).toEqual(['a']);
  });

  it('eases nothing when only the span moves', () => {
    const seen = changedSince(null, span, first);
    const moved = { ...span, lastAt: at(4, 15) };
    const ended = changedSince(seen, span, [
      times('a', at(4, 14), at(4, 14, 12)),
      times('b', at(4, 14, 5), null),
    ]);
    expect([...ended.easing]).toEqual(['a']);
    expect([
      ...changedSince(ended, moved, [
        times('a', at(4, 14), at(4, 14, 12)),
        times('b', at(4, 14, 5), null),
      ]).easing,
    ]).toEqual([]);
  });

  it('keeps what it eases while the same data renders again', () => {
    const seen = changedSince(null, span, first);
    const next = changedSince(seen, span, [
      times('a', at(4, 14), at(4, 14, 20)),
      times('b', at(4, 14, 5), null),
    ]);
    const again = changedSince(next, span, [
      times('a', at(4, 14), at(4, 14, 20)),
      times('b', at(4, 14, 5), null),
    ]);
    expect(again).toBe(next);
    expect([...again.easing]).toEqual(['a']);
  });
});

describe('spanWithDay', () => {
  it('tells whether the marks need the day', () => {
    expect(spanWithDay(span)).toBe(false);
    expect(spanWithDay({ firstAt: at(4, 23), lastAt: at(5, 1) })).toBe(true);
  });

  it('has no format for a zero or unknown span', () => {
    const instant = at(4, 9, 30);
    expect(spanWithDay({ firstAt: instant, lastAt: instant })).toBeNull();
    expect(spanWithDay({ firstAt: null, lastAt: instant })).toBeNull();
  });
});
