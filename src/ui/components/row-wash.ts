import { useEffect, useRef, useState } from 'react';
import { useMotionTimer } from './motion-timer.ts';

export const WASH_MS = 1600;

export interface WashRow {
  key: string;
  group: string;
}

interface Wash {
  group: string;
  batch: number;
}

interface WashState {
  data: unknown;
  batch: number;
  washes: ReadonlyMap<string, Wash>;
}

export type IsWashed = (key: string, group: string) => boolean;

export function washedRows(
  shown: readonly WashRow[],
  previous: ReadonlyMap<string, string> | undefined,
): WashRow[] {
  if (previous === undefined) return [];
  return shown.filter(({ key, group }) => previous.get(key) !== group);
}

export function groupsOf<T>(
  groups: Iterable<{ group: string; rows: readonly T[] }>,
  keyOf: (row: T) => string,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const { group, rows } of groups) {
    for (const row of rows) map.set(keyOf(row), group);
  }
  return map;
}

function withoutBatch(
  washes: ReadonlyMap<string, Wash>,
  batch: number,
): Map<string, Wash> {
  return new Map([...washes].filter(([, wash]) => wash.batch !== batch));
}

export function useRowWash(
  shown: readonly WashRow[],
  previous: ReadonlyMap<string, string> | undefined,
  data: unknown,
): IsWashed {
  const timer = useMotionTimer();
  const [state, setState] = useState<WashState>({
    data,
    batch: 0,
    washes: new Map(),
  });
  let current = state;
  if (state.data !== data) {
    const batch = state.batch + 1;
    const washes = new Map(state.washes);
    for (const { key, group } of washedRows(shown, previous)) {
      washes.set(key, { group, batch });
    }
    current = { data, batch, washes };
    setState(current);
  }
  const cancels = useRef(new Set<() => void>());
  const { batch, washes } = current;
  const pending = [...washes.values()].some((wash) => wash.batch === batch);
  useEffect(() => {
    if (!pending) return;
    const cancel = timer(WASH_MS, () => {
      cancels.current.delete(cancel);
      setState((last) => ({
        ...last,
        washes: withoutBatch(last.washes, batch),
      }));
    });
    cancels.current.add(cancel);
  }, [batch, pending, timer]);
  useEffect(() => {
    const all = cancels.current;
    return () => {
      for (const cancel of all) cancel();
      all.clear();
    };
  }, []);
  return (key, group) => washes.get(key)?.group === group;
}

export interface RowGroup<T> {
  group: string;
  rows: readonly T[];
}

export function useGroupedWash<T>(
  shown: readonly RowGroup<T>[],
  previous: readonly RowGroup<T>[] | undefined,
  keyOf: (row: T) => string,
  data: unknown,
): IsWashed {
  return useRowWash(
    shown.flatMap(({ group, rows }) =>
      rows.map((row) => ({ key: keyOf(row), group })),
    ),
    previous === undefined ? undefined : groupsOf(previous, keyOf),
    data,
  );
}
