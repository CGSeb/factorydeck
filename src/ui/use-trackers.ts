import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRefreshing } from './skills-api.ts';
import type {
  LoadTrackers,
  TrackerConnection,
  TrackersView,
} from './trackers-api.ts';
import { notListedYet, withAddedConnections } from './trackers-view.ts';

export function useTrackers(loadTrackers: LoadTrackers): {
  view: TrackersView | undefined;
  added: (connection: TrackerConnection) => void;
} {
  const [version, setVersion] = useState(0);
  const [local, setLocal] = useState<readonly TrackerConnection[]>([]);
  const loaded = useRefreshing(
    `trackers:${String(version)}`,
    loadTrackers,
    'trackers',
  );
  useEffect(() => {
    if (loaded?.status !== 'ok') return;
    setLocal((previous) => notListedYet(previous, loaded.connections));
  }, [loaded]);
  const view = useMemo((): TrackersView | undefined => {
    if (loaded?.status !== 'ok') return loaded;
    return {
      ...loaded,
      connections: withAddedConnections(loaded.connections, local),
    };
  }, [loaded, local]);
  const added = useCallback((connection: TrackerConnection) => {
    setLocal((previous) => [...previous, connection]);
    setVersion((previous) => previous + 1);
  }, []);
  return { view, added };
}
