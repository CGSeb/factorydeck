import { describe, expect, it } from 'vitest';
import type { MilestoneCount } from '../git-host/issue-milestones.ts';
import {
  ALL_MILESTONES_VALUE,
  NO_MILESTONE_VALUE,
  milestoneOf,
  milestoneOfValue,
  milestoneOptions,
  milestoneValue,
  showsMilestones,
  withMilestone,
} from './milestone-filter.ts';

function milestone(
  title: string,
  issues: number,
  state: MilestoneCount['state'] = 'open',
): MilestoneCount {
  return { title, state, dueOn: '2026-02-01', issues };
}

describe('milestoneOf', () => {
  it('reads a title, trimmed', () => {
    expect(milestoneOf(new URLSearchParams('milestone=2.1'))).toBe('2.1');
    expect(milestoneOf(new URLSearchParams('milestone=%202.1%20'))).toBe('2.1');
    expect(milestoneOf(new URLSearchParams('milestone=none'))).toBe('none');
    expect(milestoneOf(new URLSearchParams('milestone=all'))).toBe('all');
  });

  it('means all milestones for an absent or empty value', () => {
    for (const search of ['', 'milestone=', 'milestone=%20%20']) {
      expect(milestoneOf(new URLSearchParams(search))).toBeNull();
    }
  });

  it('keeps the first of a repeated value', () => {
    expect(
      milestoneOf(new URLSearchParams('milestone=2.1&milestone=2.2')),
    ).toBe('2.1');
  });
});

describe('withMilestone', () => {
  it('sets the milestone and keeps the other parameters', () => {
    expect(
      withMilestone(
        new URLSearchParams('period=7d&kind=bug'),
        '2.1 beta',
      ).toString(),
    ).toBe('period=7d&kind=bug&milestone=2.1+beta');
  });

  it('removes it for all milestones', () => {
    expect(
      withMilestone(
        new URLSearchParams('period=7d&milestone=2.1'),
        null,
      ).toString(),
    ).toBe('period=7d');
  });
});

describe('milestone values', () => {
  it('keeps all milestones and no milestone apart from any title', () => {
    for (const title of ['all', 'none', '*all', '*none', 'title:x', '2.1']) {
      const value = milestoneValue(title === 'none' ? 'none' : title);
      expect(milestoneOfValue(value)).toBe(title);
    }
    expect(milestoneValue(null)).toBe(ALL_MILESTONES_VALUE);
    expect(milestoneValue('none')).toBe(NO_MILESTONE_VALUE);
    expect(milestoneValue('all')).not.toBe(ALL_MILESTONES_VALUE);
    expect(milestoneOfValue(ALL_MILESTONES_VALUE)).toBeNull();
    expect(milestoneOfValue(NO_MILESTONE_VALUE)).toBe('none');
  });
});

describe('milestoneOptions', () => {
  const milestones = [
    milestone('2.1', 4),
    milestone('all', 1),
    milestone('none', 2),
    milestone('2.0', 7, 'closed'),
  ];

  it('lists all, each milestone in its order, then no milestone', () => {
    expect(milestoneOptions(milestones, null)).toEqual([
      { value: ALL_MILESTONES_VALUE, label: 'All milestones' },
      { value: 'title:2.1', label: '2.1 (4)' },
      { value: 'title:all', label: 'all (1)' },
      { value: 'title:2.0', label: '2.0 (7) · closed' },
      { value: NO_MILESTONE_VALUE, label: 'No milestone' },
    ]);
  });

  it('puts a milestone only the URL names at the top', () => {
    expect(milestoneOptions(milestones, '3.0').slice(0, 2)).toEqual([
      { value: 'title:3.0', label: '3.0 (0)' },
      { value: ALL_MILESTONES_VALUE, label: 'All milestones' },
    ]);
    expect(milestoneOptions(milestones, '2.1')).toHaveLength(5);
    expect(milestoneOptions(milestones, 'none')).toHaveLength(5);
  });

  it('offers all and no milestone with none listed', () => {
    expect(milestoneOptions([], null).map(({ label }) => label)).toEqual([
      'All milestones',
      'No milestone',
    ]);
  });
});

describe('showsMilestones', () => {
  it('shows with a milestone or a milestone in the URL', () => {
    expect(showsMilestones({ milestones: [milestone('2.1', 0)] }, null)).toBe(
      true,
    );
    expect(showsMilestones({ milestones: [] }, null)).toBe(false);
    expect(showsMilestones({ milestones: [] }, 'none')).toBe(true);
    expect(showsMilestones({ milestones: [] }, '2.1')).toBe(true);
  });
});
