import { describe, expect, it } from 'vitest';
import type { StagePeriod } from '../git-host/stage-periods.ts';
import { stayDates, stripGroups } from './stage-strip.ts';

const NOW = new Date(2026, 11, 10, 15);

function at(month: number, day: number, hour = 10, year = 2026): string {
  return new Date(year, month - 1, day, hour).toISOString();
}

function stay(
  group: StagePeriod['group'],
  from: string | null,
  until: string | null,
): StagePeriod {
  return { group, from, until };
}

describe('stayDates', () => {
  it('shows a single day for a stay that started and ended the same day', () => {
    expect(stayDates(stay('ready', at(12, 3, 9), at(12, 3, 17)), NOW)).toBe(
      '3 Dec',
    );
  });

  it('shows a range within a month', () => {
    expect(stayDates(stay('working', at(12, 4), at(12, 5)), NOW)).toBe(
      '4 – 5 Dec',
    );
  });

  it('shows a range across months', () => {
    expect(stayDates(stay('working', at(11, 30), at(12, 2)), NOW)).toBe(
      '30 Nov – 2 Dec',
    );
  });

  it('adds a year that is not the current one on each side that needs it', () => {
    expect(stayDates(stay('ready', at(12, 28, 10, 2025), at(1, 2)), NOW)).toBe(
      '28 Dec 2025 – 2 Jan',
    );
    expect(
      stayDates(stay('ready', at(12, 4, 10, 2025), at(12, 5, 10, 2025)), NOW),
    ).toBe('4 – 5 Dec 2025');
    expect(
      stayDates(stay('ready', at(12, 4, 10, 2025), at(12, 4, 12, 2025)), NOW),
    ).toBe('4 Dec 2025');
  });

  it('shows since for the stay still running, even one that started today', () => {
    expect(stayDates(stay('in-review', at(12, 5), null), NOW)).toBe(
      'since 5 Dec',
    );
    expect(stayDates(stay('in-review', at(12, 10, 9), null), NOW)).toBe(
      'since 10 Dec',
    );
    expect(stayDates(stay('ready', at(11, 2, 9, 2025), null), NOW)).toBe(
      'since 2 Nov 2025',
    );
  });

  it('shows the start only for merged, with no since', () => {
    expect(stayDates(stay('merged', at(12, 3), null), NOW)).toBe('3 Dec');
  });

  it('shows no date for a stay whose start is unknown', () => {
    expect(stayDates(stay('working', null, null), NOW)).toBeNull();
    expect(stayDates(stay('working', null, at(12, 5)), NOW)).toBeNull();
  });
});

describe('stripGroups', () => {
  it('lists the five board groups in board order, the current one marked', () => {
    const groups = stripGroups('in-review', [], NOW);
    expect(groups?.map((group) => group.label)).toEqual([
      'Backlog',
      'Ready',
      'Working',
      'In review',
      'Merged',
    ]);
    expect(groups?.map((group) => group.current)).toEqual([
      false,
      false,
      false,
      true,
      false,
    ]);
    expect(groups?.map((group) => group.tone)).toEqual([
      'stage',
      'stage',
      'stage',
      'stage',
      'neutral',
    ]);
    expect(groups?.every((group) => group.dates === null)).toBe(true);
  });

  it.each([
    ['needs-spec', 0],
    ['blocked', 0],
    ['open', 0],
    ['ready', 1],
    ['working', 2],
    ['merged', 4],
    ['merged-by-person', 4],
    ['merged-after-person', 4],
  ] as const)('puts %s in group %i', (stage, index) => {
    const groups = stripGroups(stage, [], NOW);
    expect(groups?.findIndex((group) => group.current)).toBe(index);
    expect(groups?.filter((group) => group.tone === 'neutral').length).toBe(
      4 - index,
    );
  });

  it('shows no strip for a closed issue or one without a stage', () => {
    expect(stripGroups('closed', [], NOW)).toBeNull();
    expect(stripGroups(undefined, [], NOW)).toBeNull();
  });

  it('dates each group from its latest stay, a later group in the neutral tone', () => {
    const groups = stripGroups(
      'working',
      [
        stay('backlog', at(11, 28), at(11, 30)),
        stay('ready', at(11, 30), at(12, 1)),
        stay('working', at(12, 1), at(12, 2)),
        stay('in-review', at(12, 2), at(12, 4)),
        stay('working', at(12, 4), null),
      ],
      NOW,
    );
    expect(groups?.map((group) => group.dates)).toEqual([
      '28 – 30 Nov',
      '30 Nov – 1 Dec',
      'since 4 Dec',
      '2 – 4 Dec',
      null,
    ]);
    expect(groups?.[3]?.tone).toBe('neutral');
  });
});
