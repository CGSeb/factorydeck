import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { prefersReducedMotion } from './design/motion.ts';
import type {
  LoadRunners,
  RemoveOutcome,
  RemoveRunner,
  RunnerItem,
  RunnersView,
} from './runners-api.ts';
import { useRefreshing } from './skills-api.ts';

export interface Confirming<T> {
  item: T;
  busy: boolean;
  error?: string | undefined;
}

export const LEAVE_MS = 320;

export function useRunners(load: LoadRunners): {
  view: RunnersView | undefined;
  leaving: ReadonlySet<number>;
  removed: (id: number, after?: () => void) => void;
  reload: () => void;
} {
  const [version, setVersion] = useState(0);
  const [gone, setGone] = useState<ReadonlySet<number>>(new Set());
  const [leaving, setLeaving] = useState<ReadonlySet<number>>(new Set());
  const timers = useRef(new Set<number>());
  const loaded = useRefreshing(`runners:${String(version)}`, load, 'runners');
  const view =
    loaded?.status === 'ok'
      ? {
          ...loaded,
          runners: loaded.runners.filter(({ id }) => !gone.has(id)),
        }
      : loaded;
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending) window.clearTimeout(timer);
      pending.clear();
    };
  }, []);
  const removed = useCallback((id: number, after?: () => void) => {
    const finish = (): void => {
      setGone((previous) => new Set([...previous, id]));
      setLeaving((previous) => {
        const next = new Set(previous);
        next.delete(id);
        return next;
      });
      setVersion((previous) => previous + 1);
      after?.();
    };
    if (prefersReducedMotion()) {
      finish();
      return;
    }
    setLeaving((previous) => new Set([...previous, id]));
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      finish();
    }, LEAVE_MS);
    timers.current.add(timer);
  }, []);
  const reload = useCallback(() => {
    setVersion((previous) => previous + 1);
  }, []);
  return { view, leaving, removed, reload };
}

export function useRemove<T extends { id: number }>(
  remove: (id: number) => Promise<RemoveOutcome>,
  onRemoved: (item: T) => void,
): {
  confirming: Confirming<T> | undefined;
  ask: (item: T) => void;
  cancel: () => void;
  confirm: () => void;
} {
  const [confirming, setConfirming] = useState<Confirming<T>>();
  async function run(item: T): Promise<void> {
    setConfirming({ item, busy: true });
    const outcome = await remove(item.id);
    if (outcome.status === 'removed') {
      onRemoved(item);
      setConfirming(undefined);
      return;
    }
    setConfirming({ item, busy: false, error: outcome.message });
  }
  return {
    confirming,
    ask: (item) => {
      setConfirming({ item, busy: false });
    },
    cancel: () => {
      setConfirming(undefined);
    },
    confirm: () => {
      if (confirming !== undefined && !confirming.busy) {
        void run(confirming.item);
      }
    },
  };
}

const ROW_SELECTOR = 'tbody tr, [data-row]';

export function useRowButtonFocus(
  page: RefObject<HTMLElement | null>,
  rows: RefObject<HTMLElement | null> = page,
): (index: number) => void {
  const [target, setTarget] = useState<number>();
  useEffect(() => {
    const root = page.current;
    if (target === undefined || root === null) return;
    const table = [
      ...(rows.current ?? root).querySelectorAll<HTMLElement>(ROW_SELECTOR),
    ];
    const row = table[Math.min(target, table.length - 1)];
    (row?.querySelector<HTMLElement>('button[data-removal]') ?? root).focus();
    setTarget(undefined);
  }, [target, page, rows]);
  return setTarget;
}

export interface Editing<T> {
  item: T;
  index: number;
  opener: HTMLElement;
}

export function useEditing<T>(focusRow: (index: number) => void): {
  editing: Editing<T> | undefined;
  edit: (item: T, index: number, opener: HTMLElement) => void;
  close: () => void;
} {
  const [editing, setEditing] = useState<Editing<T>>();
  return {
    editing,
    edit: (item, index, opener) => {
      setEditing({ item, index, opener });
    },
    close: () => {
      if (editing !== undefined && !editing.opener.isConnected) {
        focusRow(editing.index);
      }
      setEditing(undefined);
    },
  };
}

export function useRunnerRemoval(
  removeRunner: RemoveRunner,
  view: RunnersView | undefined,
  removed: (id: number, after?: () => void) => void,
  rows: {
    page: RefObject<HTMLElement | null>;
    table: RefObject<HTMLElement | null>;
  },
): ReturnType<typeof useRemove<RunnerItem>> {
  const focusRow = useRowButtonFocus(rows.page, rows.table);
  return useRemove<RunnerItem>(removeRunner, (runner) => {
    const rows = view?.status === 'ok' ? view.runners : [];
    const index = Math.max(
      0,
      rows.findIndex(({ id }) => id === runner.id),
    );
    removed(runner.id, () => {
      focusRow(index);
    });
  });
}
