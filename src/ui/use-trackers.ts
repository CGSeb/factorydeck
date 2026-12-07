import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRefreshing } from './skills-api.ts';
import { type During, useFrozen } from './use-tracker-actions.ts';
import type {
  LoadTrackers,
  TrackerConnection,
  TrackersView,
} from './trackers-api.ts';
import {
  notListedYet,
  withAddedConnections,
  withChangedConnections,
} from './trackers-view.ts';

interface Override<T> {
  version: number;
  value: T;
}

type Loaded = TrackersView & { version: number };

function newerThan<T>(
  overrides: readonly Override<T>[],
  version: number,
): readonly Override<T>[] {
  const kept = overrides.filter((override) => override.version > version);
  return kept.length === overrides.length ? overrides : kept;
}

function values<T>(overrides: readonly Override<T>[]): T[] {
  return overrides.map(({ value }) => value);
}

function useOverrides<T>(): {
  overrides: readonly Override<T>[];
  push: (version: number, value: T) => void;
  listed: (version: number) => void;
} {
  const [overrides, setOverrides] = useState<readonly Override<T>[]>([]);
  const push = useCallback((version: number, value: T) => {
    setOverrides((previous) => [...previous, { version, value }]);
  }, []);
  const listed = useCallback((version: number) => {
    setOverrides((previous) => newerThan(previous, version));
  }, []);
  return { overrides, push, listed };
}

function useVersion(loadTrackers: LoadTrackers): {
  loaded: Loaded | undefined;
  bump: () => number;
} {
  const [version, setVersion] = useState(0);
  const latest = useRef(0);
  const load = useCallback(async (): Promise<Loaded | undefined> => {
    const view = await loadTrackers();
    return view === undefined ? undefined : { ...view, version };
  }, [loadTrackers, version]);
  const loaded = useRefreshing(`trackers:${String(version)}`, load, 'trackers');
  const bump = useCallback((): number => {
    latest.current += 1;
    setVersion(latest.current);
    return latest.current;
  }, []);
  return { loaded, bump };
}

export function useTrackers(loadTrackers: LoadTrackers): {
  view: TrackersView | undefined;
  added: (connection: TrackerConnection) => void;
  edited: (connection: TrackerConnection) => void;
  removed: (id: number) => void;
  during: During;
} {
  const { loaded: latest, bump } = useVersion(loadTrackers);
  const { shown: loaded, during } = useFrozen(latest);
  const [local, setLocal] = useState<readonly TrackerConnection[]>([]);
  const edits = useOverrides<TrackerConnection>();
  const removals = useOverrides<number>();
  const { listed: editsListed } = edits;
  const { listed: removalsListed } = removals;
  useEffect(() => {
    if (loaded?.status !== 'ok') return;
    setLocal((previous) => notListedYet(previous, loaded.connections));
    editsListed(loaded.version);
    removalsListed(loaded.version);
  }, [loaded, editsListed, removalsListed]);
  const view = useMemo((): TrackersView | undefined => {
    if (loaded === undefined) return undefined;
    const { version: _version, ...shown } = loaded;
    if (shown.status !== 'ok') return shown;
    const connections = withAddedConnections(shown.connections, local);
    return {
      ...shown,
      connections: withChangedConnections(
        connections,
        values(edits.overrides),
        values(removals.overrides),
      ),
    };
  }, [loaded, local, edits.overrides, removals.overrides]);
  return {
    view,
    during,
    added: useCallback(
      (connection: TrackerConnection) => {
        setLocal((previous) => [...previous, connection]);
        bump();
      },
      [bump],
    ),
    edited: useCallback(
      (connection: TrackerConnection) => {
        edits.push(bump(), connection);
      },
      [bump, edits.push],
    ),
    removed: useCallback(
      (id: number) => {
        removals.push(bump(), id);
        setLocal((previous) => previous.filter((item) => item.id !== id));
      },
      [bump, removals.push],
    ),
  };
}
