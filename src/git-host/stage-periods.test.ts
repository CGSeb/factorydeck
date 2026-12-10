import { describe, expect, it } from 'vitest';
import type { StageLabelKey } from './outcome.ts';
import { type StageReplay, stagePeriods } from './stage-periods.ts';
import type { LabelChange, StateEvent } from './types.ts';

function at(hour: number): string {
  return new Date(Date.UTC(2026, 11, 3, hour)).toISOString();
}

function ms(hour: number): number {
  return Date.parse(at(hour));
}

function on(hour: number): LabelChange {
  return { added: true, at: at(hour) };
}

function off(hour: number): LabelChange {
  return { added: false, at: at(hour) };
}

function closed(hour: number): StateEvent {
  return { state: 'closed', at: at(hour) };
}

function reopened(hour: number): StateEvent {
  return { state: 'reopened', at: at(hour) };
}

function replay(
  labels: Partial<Record<StageLabelKey, LabelChange[]>>,
  extra: Partial<StageReplay> = {},
): StageReplay {
  return {
    start: ms(0),
    end: null,
    labels: {
      blocked: [],
      needs_spec: [],
      review: [],
      working: [],
      ready: [],
      ...labels,
    },
    stateEvents: [],
    mergedAt: null,
    stage: 'open',
    closedAt: null,
    ...extra,
  };
}

describe('stage periods', () => {
  it('follows a feature from Open to Merged', () => {
    expect(
      stagePeriods(
        replay(
          {
            ready: [on(1), off(2)],
            working: [on(2), off(4)],
            review: [on(4)],
          },
          { mergedAt: ms(6), stateEvents: [closed(6)], stage: 'merged' },
        ),
      ),
    ).toEqual([
      { group: 'backlog', from: at(0), until: at(1) },
      { group: 'ready', from: at(1), until: at(2) },
      { group: 'working', from: at(2), until: at(4) },
      { group: 'in-review', from: at(4), until: at(6) },
      { group: 'merged', from: at(6), until: null },
    ]);
  });

  it('gives one period per stay when the issue goes back from In review to Working', () => {
    expect(
      stagePeriods(
        replay(
          {
            working: [on(0), off(1), on(2), off(3)],
            review: [on(1), off(2), on(3)],
          },
          { stage: 'in-review' },
        ),
      ),
    ).toEqual([
      { group: 'working', from: at(0), until: at(1) },
      { group: 'in-review', from: at(1), until: at(2) },
      { group: 'working', from: at(2), until: at(3) },
      { group: 'in-review', from: at(3), until: null },
    ]);
  });

  it('keeps needs-spec and blocked episodes inside one backlog period', () => {
    expect(
      stagePeriods(
        replay(
          {
            needs_spec: [on(1), off(2)],
            blocked: [on(2), off(3)],
            ready: [on(3)],
          },
          { stage: 'ready' },
        ),
      ),
    ).toEqual([
      { group: 'backlog', from: at(0), until: at(3) },
      { group: 'ready', from: at(3), until: null },
    ]);
  });

  it('gives three periods for Ready, then Blocked, then Ready', () => {
    expect(
      stagePeriods(
        replay(
          { ready: [on(0)], blocked: [on(1), off(2)] },
          { stage: 'ready' },
        ),
      ),
    ).toEqual([
      { group: 'ready', from: at(0), until: at(1) },
      { group: 'backlog', from: at(1), until: at(2) },
      { group: 'ready', from: at(2), until: null },
    ]);
  });

  it('applies the changes of one second together', () => {
    expect(
      stagePeriods(
        replay(
          {
            ready: [on(1), off(2)],
            working: [on(2), off(3), on(3)],
            review: [on(2), off(2)],
          },
          { stage: 'working' },
        ),
      ),
    ).toEqual([
      { group: 'backlog', from: at(0), until: at(1) },
      { group: 'ready', from: at(1), until: at(2) },
      { group: 'working', from: at(2), until: null },
    ]);
  });

  it('lets the merge win over a label change and a state event at the same time', () => {
    expect(
      stagePeriods(
        replay(
          { working: [on(1), off(3)], review: [on(3)] },
          { mergedAt: ms(3), stateEvents: [closed(3)], stage: 'merged' },
        ),
      ),
    ).toEqual([
      { group: 'backlog', from: at(0), until: at(1) },
      { group: 'working', from: at(1), until: at(3) },
      { group: 'merged', from: at(3), until: null },
    ]);
  });

  it('starts the merged period at the creation for a request merged before it', () => {
    expect(
      stagePeriods(
        replay(
          { ready: [on(1)] },
          {
            start: ms(2),
            mergedAt: ms(1),
            stateEvents: [closed(3)],
            stage: 'merged-after-person',
          },
        ),
      ),
    ).toEqual([{ group: 'merged', from: at(2), until: null }]);
  });

  it('ends the period at a close without merge, then opens one at the reopen', () => {
    expect(
      stagePeriods(
        replay(
          { ready: [on(1)] },
          { stateEvents: [closed(2), reopened(4)], stage: 'ready' },
        ),
      ),
    ).toEqual([
      { group: 'backlog', from: at(0), until: at(1) },
      { group: 'ready', from: at(1), until: at(2) },
      { group: 'ready', from: at(4), until: null },
    ]);
  });

  it('starts a ticket created in a mapped working status in Working', () => {
    expect(
      stagePeriods(replay({ working: [on(0)] }, { stage: 'working' })),
    ).toEqual([{ group: 'working', from: at(0), until: null }]);
  });

  it('applies the changes made before the start', () => {
    expect(
      stagePeriods(
        replay(
          { ready: [on(0), off(1)], working: [on(1)] },
          { start: ms(2), stage: 'working' },
        ),
      ),
    ).toEqual([{ group: 'working', from: at(2), until: null }]);
  });

  it('reads nothing after the merge of an issue whose flow labels were removed after its close', () => {
    expect(
      stagePeriods(
        replay(
          { review: [on(1), off(5)], ready: [on(6)] },
          { mergedAt: ms(3), stateEvents: [closed(3)], stage: 'merged' },
        ),
      ),
    ).toEqual([
      { group: 'backlog', from: at(0), until: at(1) },
      { group: 'in-review', from: at(1), until: at(3) },
      { group: 'merged', from: at(3), until: null },
    ]);
  });

  it('adds a last period from an unknown time when the history disagrees with the stage', () => {
    expect(
      stagePeriods(replay({ ready: [on(1)] }, { stage: 'in-review' })),
    ).toEqual([
      { group: 'backlog', from: at(0), until: at(1) },
      { group: 'ready', from: at(1), until: null },
      { group: 'in-review', from: null, until: null },
    ]);
  });

  it('reopens the last ended period when the history says closed but the stage does not', () => {
    expect(
      stagePeriods(replay({}, { stateEvents: [closed(1)], stage: 'working' })),
    ).toEqual([
      { group: 'backlog', from: at(0), until: null },
      { group: 'working', from: null, until: null },
    ]);
  });

  it('ends the open period of a Closed without merge issue at its close time', () => {
    expect(
      stagePeriods(
        replay({ ready: [on(1)] }, { stage: 'closed', closedAt: ms(5) }),
      ),
    ).toEqual([
      { group: 'backlog', from: at(0), until: at(1) },
      { group: 'ready', from: at(1), until: at(5) },
    ]);
    expect(
      stagePeriods(replay({}, { stage: 'closed', closedAt: null })),
    ).toEqual([{ group: 'backlog', from: at(0), until: null }]);
  });

  it('gives no period for an issue closed at its creation without merge', () => {
    expect(
      stagePeriods(replay({}, { stateEvents: [closed(0)], stage: 'closed' })),
    ).toEqual([]);
  });

  it('reads a bug version from its start up to the next start, excluded', () => {
    const version = {
      start: ms(4),
      end: ms(8),
      stateEvents: [closed(3), reopened(4), closed(6), reopened(8)],
      closedAt: ms(6),
    } as const;
    expect(
      stagePeriods(
        replay(
          { ready: [on(1), off(5)], working: [on(5), off(9)], review: [on(9)] },
          { ...version, stage: 'closed' },
        ),
      ),
    ).toEqual([
      { group: 'ready', from: at(4), until: at(5) },
      { group: 'working', from: at(5), until: at(6) },
    ]);
  });
});
