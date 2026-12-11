import { describe, expect, it } from 'vitest';
import { bugList, bugRow, fixRequest } from './bug-fixtures.ts';
import { bugsLoader } from './bugs-api.ts';
import {
  ageShares,
  ageText,
  bugStageItems,
  bugStageOf,
  bugSummary,
  groupNote,
  reproducedOf,
  withBugStage,
} from './bugs-view.ts';

const NOW = new Date('2026-03-12T15:30:00Z');

describe('ageText', () => {
  const created = { createdAt: '2026-03-12T12:25:00Z' };

  it('counts an open or fixing bug from its creation to now', () => {
    expect(ageText(bugRow(1, 'A', created), 'open', NOW)).toBe(
      'Open for 3 h 05 min',
    );
    expect(ageText(bugRow(1, 'A', created), 'fixing', NOW)).toBe(
      'Open for 3 h 05 min',
    );
  });

  it('counts a fixed bug to its merge, and a closed one to its close', () => {
    const start = { createdAt: '2026-03-10T10:00:00Z' };
    expect(
      ageText(
        bugRow(1, 'A', { ...start, mergedAt: '2026-03-11T14:00:00Z' }),
        'fixed',
        NOW,
      ),
    ).toBe('Fixed in 1 d 4 h');
    expect(
      ageText(
        bugRow(1, 'A', { ...start, closedAt: '2026-03-10T13:05:00Z' }),
        'fixed',
        NOW,
      ),
    ).toBe('Closed after 3 h 05 min');
  });
});

describe('ageText of a reopened bug', () => {
  const reopened = {
    createdAt: '2026-03-01T10:00:00Z',
    version: { number: 2, count: 2, startedAt: '2026-03-12T12:25:00Z' },
  };

  it('counts from the start of the current version, not the creation', () => {
    expect(ageText(bugRow(1, 'A', reopened), 'open', NOW)).toBe(
      'Open for 3 h 05 min',
    );
    expect(
      ageText(
        bugRow(1, 'A', { ...reopened, mergedAt: '2026-03-12T14:25:00Z' }),
        'fixed',
        NOW,
      ),
    ).toBe('Fixed in 2 h 00 min');
    expect(
      ageText(
        bugRow(1, 'A', { ...reopened, closedAt: '2026-03-12T13:25:00Z' }),
        'fixed',
        NOW,
      ),
    ).toBe('Closed after 1 h 00 min');
  });
});

describe('bugSummary', () => {
  it('adds the closed bugs only when there are some', () => {
    expect(bugSummary({ open: 3, fixed: 2, closed: 0 })).toBe(
      '3 open · 2 fixed',
    );
    expect(bugSummary({ open: 3, fixed: 2, closed: 1 })).toBe(
      '3 open · 2 fixed · 1 closed without a fix',
    );
  });
});

describe('reproducedOf', () => {
  it('gives a dash with no fix or no value', () => {
    expect(reproducedOf(null)).toEqual({ text: '—', tone: null });
    expect(
      reproducedOf({
        rootCause: 'x',
        reproduced: null,
        request: fixRequest(1),
      }),
    ).toEqual({
      text: '—',
      tone: null,
    });
    expect(
      reproducedOf({
        rootCause: null,
        reproduced: 'failed-on-main',
        request: fixRequest(1),
      }),
    ).toEqual({ text: 'Failed on main', tone: 'success' });
  });
});

describe('bugsLoader', () => {
  it('asks for the bugs of the period, project and time zone', async () => {
    const urls: string[] = [];
    const body = { status: 'unreachable', refreshSeconds: 10 };
    const response = await bugsLoader(
      (input) => {
        urls.push(typeof input === 'string' ? input : '');
        return Promise.resolve(Response.json(body));
      },
      () => 'Europe/Paris',
    )({ period: '30d', project: '/work/app' });
    expect(response).toEqual(body);
    expect(urls).toEqual([
      '/api/bugs?period=30d&tz=Europe%2FParis&project=%2Fwork%2Fapp',
    ]);
  });
});

describe('bugStageOf', () => {
  it('reads open, fixing and fixed', () => {
    for (const stage of ['open', 'fixing', 'fixed'] as const) {
      expect(bugStageOf(new URLSearchParams({ stage }))).toBe(stage);
    }
  });

  it('ignores a missing, empty, unknown or differently spelled value', () => {
    for (const search of [
      '',
      'stage=',
      'stage=closed',
      'stage=Fixed',
      'stage= open',
    ]) {
      expect(bugStageOf(new URLSearchParams(search))).toBeNull();
    }
  });

  it('takes the first of repeated values', () => {
    expect(bugStageOf(new URLSearchParams('stage=fixing&stage=open'))).toBe(
      'fixing',
    );
    expect(
      bugStageOf(new URLSearchParams('stage=other&stage=open')),
    ).toBeNull();
  });
});

describe('withBugStage', () => {
  it('sets the stage once and keeps the other parameters', () => {
    const current = new URLSearchParams('period=7d&stage=open&stage=fixed');
    expect(withBugStage(current, 'fixing').toString()).toBe(
      'period=7d&stage=fixing',
    );
    expect(current.toString()).toBe('period=7d&stage=open&stage=fixed');
  });

  it('removes the stage when none is selected', () => {
    expect(
      withBugStage(
        new URLSearchParams('stage=open&period=30d'),
        null,
      ).toString(),
    ).toBe('period=30d');
  });
});

describe('bugStageItems', () => {
  const priced = (number: number, tokens: number, costUsd: number | null) => ({
    ...bugRow(number, 'A', { tokens }),
    costUsd,
  });

  it('counts each group with its marker and sums its tokens and cost', () => {
    const items = bugStageItems(
      bugList({
        open: [priced(1, 1_000, 0.5), priced(2, 3_000, null)],
        fixed: [priced(3, 2_000, null), priced(4, 4_000, null)],
      }).groups,
    );
    expect(
      items.map(({ group, label, marker, count, tone }) => ({
        group,
        label,
        marker,
        count,
        tone,
      })),
    ).toEqual([
      {
        group: 'open',
        label: 'Open',
        marker: { stage: 'ready' },
        count: 2,
        tone: undefined,
      },
      {
        group: 'fixing',
        label: 'Fixing',
        marker: { stage: 'working' },
        count: 0,
        tone: undefined,
      },
      {
        group: 'fixed',
        label: 'Fixed',
        marker: { stage: 'merged' },
        count: 2,
        tone: 'success',
      },
    ]);
    const [open, fixing, fixed] = items.map((item) => item.tokens);
    const total = (
      counts:
        | {
            input: number;
            output: number;
            cacheRead: number;
            cacheWrite: number;
          }
        | undefined,
    ) =>
      counts === undefined
        ? 0
        : counts.input + counts.output + counts.cacheRead + counts.cacheWrite;
    expect(total(open?.counts)).toBe(4_000);
    expect(open?.costUsd).toBe(0.5);
    expect(total(fixing?.counts)).toBe(0);
    expect(fixing?.costUsd).toBe(0);
    expect(total(fixed?.counts)).toBe(6_000);
    expect(fixed?.costUsd).toBeNull();
    expect(
      items.every((item) => item.tokens?.unknownPriceCalls === undefined),
    ).toBe(true);
  });
});

describe('ageShares', () => {
  const at = (hours: number): string =>
    new Date(NOW.getTime() - hours * 3_600_000).toISOString();

  it('scales each open age to the longest of its group', () => {
    const rows = [
      bugRow(1, 'A', { createdAt: at(40) }),
      bugRow(2, 'B', { createdAt: at(10) }),
    ];
    const share = ageShares(rows, 'open', NOW);
    expect(rows.map(share)).toEqual([1, 0.25]);
  });

  it('gives a lone row the full width, whatever its age', () => {
    const rows = [bugRow(1, 'A', { createdAt: at(2) })];
    expect(rows.map(ageShares(rows, 'fixing', NOW))).toEqual([1]);
  });

  it('measures a fixed bug to its merge or close, and skips one with neither', () => {
    const rows = [
      bugRow(1, 'A', { createdAt: at(30), mergedAt: at(10) }),
      bugRow(2, 'B', { createdAt: at(30), closedAt: at(20) }),
      bugRow(3, 'C', { createdAt: at(30) }),
    ];
    expect(rows.map(ageShares(rows, 'fixed', NOW))).toEqual([1, 0.5, null]);
  });

  it('gives every row the full width when the longest age is zero', () => {
    const rows = [
      bugRow(1, 'A', { createdAt: NOW.toISOString() }),
      bugRow(2, 'B', { createdAt: at(-1) }),
    ];
    expect(rows.map(ageShares(rows, 'open', NOW))).toEqual([1, 1]);
  });

  it('skips a row whose start cannot be read', () => {
    const rows = [
      bugRow(1, 'A', { createdAt: at(4) }),
      bugRow(2, 'B', { createdAt: 'not a date' }),
    ];
    expect(rows.map(ageShares(rows, 'open', NOW))).toEqual([1, null]);
  });
});

describe('groupNote', () => {
  it('names the order of the open groups', () => {
    expect(groupNote('open', '7d')).toBe('longest open first');
    expect(groupNote('fixing', 'all')).toBe('latest activity first');
  });

  it('names the period on Fixed', () => {
    expect(groupNote('fixed', 'today')).toBe('today');
    expect(groupNote('fixed', '7d')).toBe('in the last 7 days');
    expect(groupNote('fixed', '30d')).toBe('in the last 30 days');
    expect(groupNote('fixed', 'all')).toBe('all time');
  });
});
