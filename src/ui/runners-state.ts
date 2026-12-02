import { type RefObject, useCallback, useEffect, useState } from 'react';
import type {
  LoadRunners,
  RemoveRunner,
  RunnerItem,
  RunnersView,
} from './runners-api.ts';
import { useRefreshing } from './skills-api.ts';

export interface Confirming {
  runner: RunnerItem;
  busy: boolean;
  error?: string | undefined;
}

export function useRunners(load: LoadRunners): {
  view: RunnersView | undefined;
  removed: (id: number) => void;
} {
  const [version, setVersion] = useState(0);
  const [gone, setGone] = useState<ReadonlySet<number>>(new Set());
  const loaded = useRefreshing(`runners:${String(version)}`, load, 'runners');
  const view =
    loaded?.status === 'ok'
      ? {
          ...loaded,
          runners: loaded.runners.filter(({ id }) => !gone.has(id)),
        }
      : loaded;
  const removed = useCallback((id: number) => {
    setGone((previous) => new Set([...previous, id]));
    setVersion((previous) => previous + 1);
  }, []);
  return { view, removed };
}

export function useRemove(
  remove: RemoveRunner,
  onRemoved: (runner: RunnerItem) => void,
): {
  confirming: Confirming | undefined;
  ask: (runner: RunnerItem) => void;
  cancel: () => void;
  confirm: () => void;
} {
  const [confirming, setConfirming] = useState<Confirming>();
  async function run(runner: RunnerItem): Promise<void> {
    setConfirming({ runner, busy: true });
    const outcome = await remove(runner.id);
    if (outcome.status === 'removed') {
      onRemoved(runner);
      setConfirming(undefined);
      return;
    }
    setConfirming({ runner, busy: false, error: outcome.message });
  }
  return {
    confirming,
    ask: (runner) => {
      setConfirming({ runner, busy: false });
    },
    cancel: () => {
      setConfirming(undefined);
    },
    confirm: () => {
      if (confirming !== undefined && !confirming.busy) {
        void run(confirming.runner);
      }
    },
  };
}

export function useRowButtonFocus(
  page: RefObject<HTMLElement | null>,
): (index: number) => void {
  const [target, setTarget] = useState<number>();
  useEffect(() => {
    const root = page.current;
    if (target === undefined || root === null) return;
    const rows = [...root.querySelectorAll<HTMLElement>('tbody tr')];
    const row = rows[Math.min(target, rows.length - 1)];
    (row?.querySelector<HTMLElement>('button') ?? root).focus();
    setTarget(undefined);
  }, [target, page]);
  return setTarget;
}
