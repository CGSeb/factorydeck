import { describe, expect, it } from 'vitest';
import { priorityLabels, priorityOf } from './priority-labels.ts';

describe('priorityLabels', () => {
  it('splits on commas only, so a label may hold spaces', () => {
    expect(priorityLabels(['P0, needs fix ,P1'])).toEqual([
      'P0',
      'needs fix',
      'P1',
    ]);
  });

  it('trims each piece and drops the empty ones', () => {
    expect(priorityLabels([' P0 ,, ,P1,'])).toEqual(['P0', 'P1']);
    expect(priorityLabels(['', '  ', ','])).toEqual([]);
    expect(priorityLabels([])).toEqual([]);
  });

  it('drops a label equal to an earlier one without letter case, keeping the first', () => {
    expect(priorityLabels(['p0, P1, P0, p1, P2'])).toEqual(['p0', 'P1', 'P2']);
  });

  it('splits every entry of a list and keeps their order', () => {
    expect(priorityLabels(['P2', 'P0, P1', 'p2'])).toEqual(['P2', 'P0', 'P1']);
  });
});

describe('priorityOf', () => {
  const order = ['P0', 'P1', 'P2'];

  it('is the position of the first priority label the issue holds', () => {
    expect(priorityOf(['bug', 'P1'], order)).toBe(1);
    expect(priorityOf(['P2', 'P0'], order)).toBe(0);
  });

  it('matches without letter case', () => {
    expect(priorityOf(['p0'], ['P0'])).toBe(0);
    expect(priorityOf(['P0'], ['p0'])).toBe(0);
  });

  it('comes after every priority label for an issue with none', () => {
    expect(priorityOf(['bug'], order)).toBe(3);
    expect(priorityOf([], order)).toBe(3);
  });

  it('is the same for every issue when the list is empty', () => {
    expect(priorityOf(['P0'], [])).toBe(0);
    expect(priorityOf([], [])).toBe(0);
  });
});
