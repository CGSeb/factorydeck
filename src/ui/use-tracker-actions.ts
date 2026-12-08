import { useCallback, useRef, useState } from 'react';
import {
  type RemovalFocus,
  useFocusAfterRemoval,
  useRemovalFocus,
} from './removal-focus.ts';
import type {
  RemoveTracker,
  TrackerConnection,
  TrackersView,
} from './trackers-api.ts';

export type OpenDialog =
  | { kind: 'add' }
  | { kind: 'edit'; connection: TrackerConnection; secretKey: boolean };

export interface Removal {
  connection: TrackerConnection;
  removing: boolean;
  message: string | undefined;
}

export type During = <T>(run: () => Promise<T>) => Promise<T>;

export function useFrozen<T>(value: T | undefined): {
  shown: T | undefined;
  during: During;
} {
  const [frozen, setFrozen] = useState<{ value: T | undefined }>();
  const inFlight = useRef(0);
  async function during<R>(run: () => Promise<R>): Promise<R> {
    if (inFlight.current === 0) setFrozen({ value });
    inFlight.current += 1;
    try {
      return await run();
    } finally {
      inFlight.current -= 1;
      if (inFlight.current === 0) setFrozen(undefined);
    }
  }
  return { shown: frozen === undefined ? value : frozen.value, during };
}

function ofConnection(
  id: number,
  next: Removal | undefined,
): (current: Removal | undefined) => Removal | undefined {
  return (current) => (current?.connection.id === id ? next : current);
}

export function useRemoval(
  removeTracker: RemoveTracker | undefined,
  during: During,
  removed: (id: number) => void,
): {
  removal: Removal | undefined;
  ask: (connection: TrackerConnection) => void;
  cancel: () => void;
  confirm: (connection: TrackerConnection) => Promise<void>;
} {
  const [removal, setRemoval] = useState<Removal>();
  const inFlight = useRef(new Set<number>());
  const ask = useCallback((connection: TrackerConnection) => {
    const removing = inFlight.current.has(connection.id);
    setRemoval({ connection, removing, message: undefined });
  }, []);
  const cancel = useCallback(() => {
    setRemoval(undefined);
  }, []);
  async function confirm(connection: TrackerConnection): Promise<void> {
    const { id } = connection;
    if (removeTracker === undefined || inFlight.current.has(id)) return;
    inFlight.current.add(id);
    setRemoval({ connection, removing: true, message: undefined });
    const outcome = await during(() => removeTracker(id)).finally(() => {
      inFlight.current.delete(id);
    });
    if (outcome.status === 'failed') {
      const { message } = outcome;
      setRemoval(ofConnection(id, { connection, removing: false, message }));
      return;
    }
    setRemoval(ofConnection(id, undefined));
    removed(id);
  }
  return { removal, ask, cancel, confirm };
}

export function useFocusedRemoval(
  removeTracker: RemoveTracker | undefined,
  trackers: {
    view: TrackersView | undefined;
    during: During;
    removed: (id: number) => void;
  },
): { removal: ReturnType<typeof useRemoval>; focus: RemovalFocus } {
  const focus = useRemovalFocus();
  const { view, during, removed } = trackers;
  const removal = useRemoval(removeTracker, during, (id) => {
    removed(id);
    focus.answered(id);
  });
  useFocusAfterRemoval(
    focus,
    view?.status === 'ok' ? view.connections : [],
    removal.removal?.connection.id,
  );
  return { removal, focus };
}
