import { describe, expect, it } from 'vitest';
import type { FeatureRow } from '../features/types.ts';
import {
  APP,
  asBug,
  featureList,
  found,
  withoutCall,
} from './feature-fixtures.ts';
import {
  groupRows,
  hasNoActivity,
  neverWorkedOn,
  sortRows,
  stageItems,
} from './features-list.ts';
import { boardFeatures } from './feature-board-fixtures.ts';

function labels(rows: readonly FeatureRow[]): string[] {
  return rows.map((row) => `#${String(row.number)}`);
}

const worked = boardFeatures.filter((row) => row.outcome?.stage === 'working');

const idleWorking = [
  withoutCall(found(APP, 3, 'Old idle'), 'working', {
    sessions: 2,
    lastAt: '2025-12-01T09:00:00.000Z',
  }),
  withoutCall(found(APP, 90, 'New idle'), 'working'),
];

describe('neverWorkedOn', () => {
  it('marks only an issue with no session of all time', () => {
    expect(neverWorkedOn({ allTime: { sessions: 0, lastAt: null } })).toBe(
      true,
    );
    expect(
      neverWorkedOn({
        allTime: { sessions: 2, lastAt: '2025-12-01T09:00:00.000Z' },
      }),
    ).toBe(false);
  });
});

describe('sortRows by last activity', () => {
  it('puts rows without a call after the others, highest number first', () => {
    expect(labels(sortRows([...idleWorking, ...worked], 'last'))).toEqual([
      ...labels(sortRows(worked, 'last')),
      '#90',
      '#3',
    ]);
  });

  it('keeps the rule of the other sorts', () => {
    expect(labels(sortRows([...idleWorking, ...worked], 'number'))).toEqual([
      '#90',
      '#58',
      '#57',
      '#3',
    ]);
  });

  it('keeps rows without a call in their group', () => {
    const groups = groupRows(
      [
        withoutCall(found(APP, 91, 'Closed idle'), 'closed'),
        withoutCall(found(APP, 92, 'Merged idle'), 'merged'),
      ],
      'last',
      null,
    );
    expect(groups.map(({ group }) => group)).toEqual(['merged', 'closed']);
  });
});

describe('stageItems', () => {
  it('counts rows without a call and adds no tokens', () => {
    const working = stageItems([...idleWorking, ...worked]).find(
      (item) => item.group === 'working',
    );
    const before = stageItems(worked).find((item) => item.group === 'working');
    expect(working?.count).toBe(4);
    expect(working?.tokens?.counts).toEqual(before?.tokens?.counts);
    expect(working?.tokens?.costUsd).toBe(before?.tokens?.costUsd);
  });
});

describe('hasNoActivity', () => {
  it('holds only with no row and no call', () => {
    expect(hasNoActivity(featureList([], null))).toBe(true);
    expect(hasNoActivity(featureList(idleWorking, null))).toBe(false);
    expect(hasNoActivity(featureList([]))).toBe(false);
  });

  it('counts only the listed issues, and the calls of the period', () => {
    const options = { bugTickets: true, kind: 'not-bug' } as const;
    expect(
      hasNoActivity(featureList(idleWorking.map(asBug), null, options)),
    ).toBe(true);
    expect(hasNoActivity(featureList(worked.map(asBug), null, options))).toBe(
      false,
    );
    expect(hasNoActivity(featureList(idleWorking, null, options))).toBe(false);
  });
});
