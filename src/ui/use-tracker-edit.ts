import { type RefObject, useEffect, useRef, useState } from 'react';
import type { ProjectTracker } from './project-tracker-api.ts';
import { useRefreshing } from './skills-api.ts';
import type {
  LoadTrackers,
  TrackerConnection,
  TrackersView,
} from './trackers-api.ts';

export interface Editing {
  tracker: ProjectTracker;
  connections: readonly TrackerConnection[];
}

export interface TrackerEdit {
  trackers: TrackersView | undefined;
  editing: Editing | undefined;
  opener: RefObject<HTMLButtonElement | null>;
  open: (tracker: ProjectTracker) => void;
  close: () => void;
}

const NOTHING = (): Promise<undefined> => Promise.resolve(undefined);

export function useTrackerEdit(
  id: number,
  loadTrackers: LoadTrackers | undefined,
): TrackerEdit {
  const trackers = useRefreshing<TrackersView>(
    `project-trackers-${String(id)}-${String(loadTrackers !== undefined)}`,
    loadTrackers ?? NOTHING,
    'project-trackers',
  );
  const [editing, setEditing] = useState<Editing>();
  const opener = useRef<HTMLButtonElement | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  useEffect(() => {
    if (focusRequest > 0) opener.current?.focus();
  }, [focusRequest]);
  return {
    trackers,
    editing,
    opener,
    open: (tracker) => {
      if (trackers?.status !== 'ok') return;
      setEditing({ tracker, connections: trackers.connections });
    },
    close: () => {
      setEditing(undefined);
      setFocusRequest((previous) => previous + 1);
    },
  };
}
