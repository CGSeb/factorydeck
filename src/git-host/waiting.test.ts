import { describe, expect, it } from 'vitest';
import type { IssueBlocker } from './types.ts';
import { waitingBlockers, waitingReferences } from './waiting.ts';

function blocker(
  reference: string,
  state: IssueBlocker['state'],
): IssueBlocker {
  return state === 'unknown'
    ? { number: null, reference, title: null, state, stage: null }
    : { number: null, reference, title: reference, state, stage: 'working' };
}

const BLOCKERS = [
  blocker('ENG-2', 'open'),
  blocker('14', 'unknown'),
  blocker('3', 'merged'),
  blocker('12', 'open'),
  blocker('4', 'closed'),
];

describe('waitingBlockers', () => {
  it('keeps the open and unknown blockers, number references first by number', () => {
    expect(
      waitingBlockers('ready', BLOCKERS).map(({ reference }) => reference),
    ).toEqual(['12', '14', 'ENG-2']);
    expect(waitingReferences('ready', BLOCKERS)).toEqual(['12', '14', 'ENG-2']);
  });

  it('is empty for a merged or closed issue, or one of no stage', () => {
    expect(waitingBlockers('merged', BLOCKERS)).toEqual([]);
    expect(waitingBlockers('closed', BLOCKERS)).toEqual([]);
    expect(waitingBlockers(null, BLOCKERS)).toEqual([]);
  });
});
