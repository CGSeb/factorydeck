import { describe, expect, it } from 'vitest';
import type { FeatureDetail } from '../features/types.ts';
import { summaryBlockers } from './issue-blockers.ts';

function feature(
  blockedBy: FeatureDetail['blockedBy'] = [],
): Pick<FeatureDetail, 'issue' | 'project' | 'blockedBy'> {
  return {
    project: '/home/dev/example-app',
    issue: { status: 'found', title: 'Example', url: 'https://example.test/7' },
    blockedBy,
  };
}

describe('summaryBlockers', () => {
  it('links each blocker to its issue page with the period, merged and closed ones done', () => {
    expect(
      summaryBlockers(
        {
          ...feature([
            {
              number: 3,
              reference: '3',
              title: 'Open one',
              state: 'open',
              stage: 'working',
              kind: 'feature',
              job: null,
              waitingOn: [],
            },
            {
              number: 4,
              reference: '4',
              title: 'Merged one',
              state: 'merged',
              stage: 'merged',
              kind: 'feature',
              job: null,
              waitingOn: [],
            },
            {
              number: 5,
              reference: '5',
              title: 'Closed one',
              state: 'closed',
              stage: 'closed',
              kind: 'feature',
              job: null,
              waitingOn: [],
            },
            {
              number: 9,
              reference: '9',
              title: null,
              state: 'unknown',
              stage: null,
              kind: null,
              job: null,
              waitingOn: [],
            },
          ]),
        },
        '30d',
      ),
    ).toEqual([
      {
        reference: '3',
        title: 'Open one',
        stage: 'working',
        href: '/features/3?project=%2Fhome%2Fdev%2Fexample-app&period=30d',
        done: false,
      },
      {
        reference: '4',
        title: 'Merged one',
        stage: 'merged',
        href: '/features/4?project=%2Fhome%2Fdev%2Fexample-app&period=30d',
        done: true,
      },
      {
        reference: '5',
        title: 'Closed one',
        stage: 'closed',
        href: '/features/5?project=%2Fhome%2Fdev%2Fexample-app&period=30d',
        done: true,
      },
      { reference: '9', title: null },
    ]);
  });

  it('gives no blocker for a collected issue without any', () => {
    expect(summaryBlockers(feature(), '7d')).toEqual([]);
  });

  it('leaves the row out for an issue not found or not collected', () => {
    for (const status of ['not-found', 'not-collected'] as const) {
      expect(
        summaryBlockers({ ...feature(), issue: { status } }, '7d'),
      ).toBeNull();
    }
  });
});
