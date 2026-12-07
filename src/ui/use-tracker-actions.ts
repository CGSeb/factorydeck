import { useCallback, useRef, useState } from 'react';
import type {
  RemoveTracker,
  TrackerConnection,
  TrackersView,
} from './trackers-api.ts';

export type OpenDialog =
  { kind: 'add' } | { kind: 'edit'; connection: TrackerConnection };

export interface Removal {
  connection: TrackerConnection;
  removing: boolean;
  message: string | undefined;
}

export type During = <T>(run: () => Promise<T>) => Promise<T>;

export function useFrozenView(view: TrackersView | undefined): {
  shown: TrackersView | undefined;
  during: During;
} {
  const [frozen, setFrozen] = useState<TrackersView>();
  async function during<T>(run: () => Promise<T>): Promise<T> {
    setFrozen(view);
    try {
      return await run();
    } finally {
      setFrozen(undefined);
    }
  }
  return { shown: frozen ?? view, during };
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
  const busy = useRef(false);
  const ask = useCallback((connection: TrackerConnection) => {
    setRemoval({ connection, removing: false, message: undefined });
  }, []);
  const cancel = useCallback(() => {
    setRemoval(undefined);
  }, []);
  async function confirm(connection: TrackerConnection): Promise<void> {
    if (removeTracker === undefined || busy.current) return;
    busy.current = true;
    const { id } = connection;
    setRemoval({ connection, removing: true, message: undefined });
    const outcome = await during(() => removeTracker(id));
    busy.current = false;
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
