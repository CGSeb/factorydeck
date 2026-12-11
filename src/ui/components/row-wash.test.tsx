// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WASH_MS,
  type WashRow,
  groupsOf,
  useRowWash,
  washedRows,
} from './row-wash.ts';

interface Props {
  shown: readonly WashRow[];
  previous: ReadonlyMap<string, string> | undefined;
  data: unknown;
}

function rows(...entries: [string, string][]): WashRow[] {
  return entries.map(([key, group]) => ({ key, group }));
}

function setUp(first: Props) {
  return renderHook(
    (props: Props) => useRowWash(props.shown, props.previous, props.data),
    {
      initialProps: first,
    },
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('washedRows', () => {
  it('washes a new row and a row that moved to another group', () => {
    const previous = new Map([
      ['a', 'working'],
      ['b', 'ready'],
    ]);
    expect(
      washedRows(
        rows(['a', 'working'], ['b', 'working'], ['c', 'ready']),
        previous,
      ),
    ).toEqual(rows(['b', 'working'], ['c', 'ready']));
  });

  it('washes nothing without data loaded before for the same key', () => {
    expect(washedRows(rows(['a', 'working']), undefined)).toEqual([]);
  });

  it('compares with the data loaded, not with the rows shown', () => {
    const previous = groupsOf(
      [
        { group: 'working', rows: ['a', 'b'] },
        { group: 'merged', rows: ['c'] },
      ],
      (row) => row,
    );
    expect(
      washedRows(rows(['c', 'merged'], ['b', 'working']), previous),
    ).toEqual([]);
  });
});

describe('useRowWash', () => {
  it('washes nothing on the first data', () => {
    const { result } = setUp({
      shown: rows(['a', 'working']),
      previous: undefined,
      data: 1,
    });
    expect(result.current('a', 'working')).toBe(false);
  });

  it('washes a new row for 1.6 s', () => {
    const before = new Map([['a', 'working']]);
    const hook = setUp({
      shown: rows(['a', 'working']),
      previous: undefined,
      data: 1,
    });
    hook.rerender({
      shown: rows(['a', 'working'], ['b', 'working']),
      previous: before,
      data: 2,
    });
    expect(hook.result.current('b', 'working')).toBe(true);
    expect(hook.result.current('a', 'working')).toBe(false);
    act(() => {
      vi.advanceTimersByTime(WASH_MS - 1);
    });
    expect(hook.result.current('b', 'working')).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(hook.result.current('b', 'working')).toBe(false);
  });

  it('keeps a wash through a refresh that changes nothing', () => {
    const hook = setUp({
      shown: rows(['a', 'working']),
      previous: undefined,
      data: 1,
    });
    hook.rerender({
      shown: rows(['a', 'merged']),
      previous: new Map([['a', 'working']]),
      data: 2,
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    hook.rerender({
      shown: rows(['a', 'merged']),
      previous: new Map([['a', 'merged']]),
      data: 3,
    });
    expect(hook.result.current('a', 'merged')).toBe(true);
    act(() => {
      vi.advanceTimersByTime(WASH_MS - 1000);
    });
    expect(hook.result.current('a', 'merged')).toBe(false);
  });

  it('restarts the wash of a row that moves again', () => {
    const hook = setUp({
      shown: rows(['a', 'ready']),
      previous: undefined,
      data: 1,
    });
    hook.rerender({
      shown: rows(['a', 'working']),
      previous: new Map([['a', 'ready']]),
      data: 2,
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    hook.rerender({
      shown: rows(['a', 'review']),
      previous: new Map([['a', 'working']]),
      data: 3,
    });
    expect(hook.result.current('a', 'review')).toBe(true);
    act(() => {
      vi.advanceTimersByTime(WASH_MS - 1000);
    });
    expect(hook.result.current('a', 'review')).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(hook.result.current('a', 'review')).toBe(false);
  });

  it('does not wash a row that landed out of sight, even once shown', () => {
    const hook = setUp({
      shown: rows(['a', 'working']),
      previous: undefined,
      data: 1,
    });
    hook.rerender({
      shown: rows(['a', 'working']),
      previous: new Map([['a', 'working']]),
      data: 2,
    });
    hook.rerender({
      shown: rows(['a', 'working'], ['b', 'merged']),
      previous: new Map([['a', 'working']]),
      data: 2,
    });
    expect(hook.result.current('b', 'merged')).toBe(false);
  });

  it('does not wash a row that moved out of sight during its wash once its group opens', () => {
    const hook = setUp({
      shown: rows(['a', 'ready']),
      previous: undefined,
      data: 1,
    });
    hook.rerender({
      shown: rows(['a', 'working']),
      previous: new Map([['a', 'ready']]),
      data: 2,
    });
    hook.rerender({
      shown: [],
      previous: new Map([['a', 'working']]),
      data: 3,
    });
    expect(hook.result.current('a', 'merged')).toBe(false);
  });

  it('washes nothing for data loaded under another key', () => {
    const hook = setUp({
      shown: rows(['a', 'working']),
      previous: undefined,
      data: 1,
    });
    hook.rerender({
      shown: rows(['b', 'working']),
      previous: undefined,
      data: 2,
    });
    expect(hook.result.current('b', 'working')).toBe(false);
  });
});
