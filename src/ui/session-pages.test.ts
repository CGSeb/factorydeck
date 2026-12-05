import { describe, expect, it } from 'vitest';
import { byStart, hasSkill, kindSegments } from './session-detail.ts';
import {
  sessionCountText,
  sessionGroups,
  sessionStateOf,
  stateItems,
} from './session-list.ts';
import {
  inactiveSession,
  sessionWithSubAgents,
  waitingSession,
  workingSession,
} from './session-fixtures.ts';

describe('sessionCountText', () => {
  it('says session for one and sessions otherwise', () => {
    expect(sessionCountText(1)).toBe('1 session');
    expect(sessionCountText(0)).toBe('0 sessions');
    expect(sessionCountText(1234)).toBe('1,234 sessions');
  });
});

describe('stateItems', () => {
  it('gives each state with its label, dot and count', () => {
    const items = stateItems({ working: 2, waiting: 1, inactive: 4 });
    expect(
      items.map(({ group, label, count }) => [group, label, count]),
    ).toEqual([
      ['working', 'Working', 2],
      ['waiting', 'Waiting for you', 1],
      ['inactive', 'Inactive', 4],
    ]);
    expect(items.every(({ marker }) => 'color' in marker)).toBe(true);
  });

  it('gives no count before the counts arrive', () => {
    expect(stateItems(undefined).map((item) => 'count' in item)).toEqual([
      false,
      false,
      false,
    ]);
  });
});

describe('sessionGroups', () => {
  it('groups rows by state in order, keeping their order and leaving empty groups out', () => {
    const older = { ...workingSession, id: 'older' };
    const groups = sessionGroups([
      waitingSession,
      inactiveSession,
      workingSession,
      older,
    ]);
    expect(
      groups.map(({ state, rows }) => [state, rows.map(({ id }) => id)]),
    ).toEqual([
      ['working', [workingSession.id, 'older']],
      ['waiting', [waitingSession.id]],
      ['inactive', [inactiveSession.id]],
    ]);
    expect(sessionGroups([inactiveSession]).map(({ state }) => state)).toEqual([
      'inactive',
    ]);
    expect(sessionGroups([])).toEqual([]);
  });
});

describe('sessionStateOf', () => {
  it.each([
    ['state=waiting', 'waiting'],
    ['state=working&state=inactive', 'working'],
    ['state=', undefined],
    ['state=Waiting', undefined],
    ['state=all', undefined],
    ['state=unknown&state=waiting', undefined],
    ['period=7d', undefined],
  ])('reads %s as %s', (search, state) => {
    expect(sessionStateOf(new URLSearchParams(search))).toBe(state);
  });
});

describe('byStart', () => {
  const [first, second, third] = sessionWithSubAgents.subAgents;
  if (first === undefined || second === undefined || third === undefined) {
    throw new Error('fixture has three sub-agents');
  }

  it('sorts sub-agents by start, without a start last, ties kept in order', () => {
    const unstarted = { ...first, id: 'none', firstAt: null };
    const twin = { ...second, id: 'twin' };
    expect(
      byStart([unstarted, third, second, twin, first]).map(({ id }) => id),
    ).toEqual([first.id, second.id, 'twin', third.id, 'none']);
  });
});

describe('kindSegments', () => {
  it('gives the four kinds in order, with their colours', () => {
    expect(
      kindSegments(sessionWithSubAgents).map(({ label, value, color }) => [
        label,
        value,
        color,
      ]),
    ).toEqual([
      ['Cache read', 3_610_000, 'var(--fd-kind-cache-read)'],
      ['Cache write', 410_000, 'var(--fd-kind-cache-write)'],
      ['Input', 120_400, 'var(--fd-kind-input)'],
      ['Output', 69_600, 'var(--fd-kind-output)'],
    ]);
  });
});

describe('hasSkill', () => {
  it('is false when only the no-skill share is there', () => {
    expect(hasSkill(sessionWithSubAgents.skills)).toBe(true);
    expect(
      hasSkill(
        sessionWithSubAgents.skills.filter(({ skill }) => skill === null),
      ),
    ).toBe(false);
    expect(hasSkill([])).toBe(false);
  });
});
