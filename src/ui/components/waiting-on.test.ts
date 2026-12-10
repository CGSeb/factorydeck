import { describe, expect, it } from 'vitest';
import type { IssueBlocker, IssueStage } from '../../git-host/types.ts';
import {
  startsOnceText,
  waitingOfReferences,
  waitingOn,
  waitingShortText,
  waitingHeading,
  waitingSpokenText,
} from './waiting-on.ts';

function blocker(
  number: number,
  state: IssueBlocker['state'],
  stage: IssueStage = 'ready',
): IssueBlocker {
  return state === 'unknown'
    ? { number, reference: String(number), title: null, state, stage: null }
    : {
        number,
        reference: String(number),
        title: `Issue ${String(number)}`,
        state,
        stage,
      };
}

describe('waitingOn', () => {
  it('waits on the lowest open or unknown blocker, counting the others', () => {
    expect(
      waitingOn('ready', [
        blocker(4, 'merged', 'merged'),
        blocker(12, 'open'),
        blocker(30, 'unknown'),
        blocker(7, 'closed', 'closed'),
        blocker(15, 'open'),
      ]),
    ).toEqual({ reference: '12', more: 2 });
  });

  it('takes the lowest number whatever the order', () => {
    expect(
      waitingOn('working', [blocker(20, 'open'), blocker(3, 'unknown')]),
    ).toEqual({ reference: '3', more: 1 });
  });

  it('waits on an unknown blocker alone', () => {
    expect(waitingOn('open', [blocker(9, 'unknown')])).toEqual({
      reference: '9',
      more: 0,
    });
  });

  it('does not wait when every blocker is merged or closed', () => {
    expect(
      waitingOn('ready', [
        blocker(4, 'merged', 'merged-by-person'),
        blocker(5, 'closed', 'closed'),
      ]),
    ).toBeNull();
  });

  it('does not wait without blocker', () => {
    expect(waitingOn('ready', [])).toBeNull();
  });

  it.each<IssueStage>([
    'merged',
    'merged-by-person',
    'merged-after-person',
    'closed',
  ])('does not wait at stage %s', (stage) => {
    expect(waitingOn(stage, [blocker(12, 'open')])).toBeNull();
  });

  it.each<IssueStage>([
    'open',
    'ready',
    'needs-spec',
    'blocked',
    'working',
    'in-review',
  ])('waits at the open stage %s', (stage) => {
    expect(waitingOn(stage, [blocker(12, 'open')])).toEqual({
      reference: '12',
      more: 0,
    });
  });

  it('does not wait for an issue without stage', () => {
    expect(waitingOn(null, [blocker(12, 'open')])).toBeNull();
    expect(waitingOn(undefined, [blocker(12, 'open')])).toBeNull();
  });
});

describe('waiting texts', () => {
  it('shows the lowest blocker, then +k for the others', () => {
    expect(waitingShortText({ reference: '12', more: 0 })).toBe(
      'Waiting on #12',
    );
    expect(waitingShortText({ reference: '12', more: 2 })).toBe(
      'Waiting on #12 +2',
    );
  });

  it('reads the issue number and how many more', () => {
    expect(waitingSpokenText({ reference: '12', more: 0 })).toBe(
      'Waiting on issue 12',
    );
    expect(waitingSpokenText({ reference: '12', more: 2 })).toBe(
      'Waiting on issue 12 and 2 more',
    );
  });

  it('tells when a queued job starts', () => {
    expect(startsOnceText({ reference: '12', more: 0 })).toBe(
      'Starts once #12 is merged or closed',
    );
    expect(startsOnceText({ reference: '12', more: 2 })).toBe(
      'Starts once #12 +2 is merged or closed',
    );
  });

  it('reads job numbers like the badge', () => {
    expect(waitingOfReferences([])).toBeNull();
    expect(waitingOfReferences(['12', '14', '99'])).toEqual({
      reference: '12',
      more: 2,
    });
  });
});

describe('waitingHeading', () => {
  it('counts the issues waited on', () => {
    expect(waitingHeading(1)).toBe('Waiting on 1 issue');
    expect(waitingHeading(3)).toBe('Waiting on 3 issues');
  });
});
