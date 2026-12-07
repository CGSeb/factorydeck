import type {
  AddTracker,
  AddTrackerOutcome,
  LoadTrackers,
  TrackerConnection,
  TrackersView,
} from './trackers-api.ts';

export const someConnections: TrackerConnection[] = [
  {
    id: 2,
    kind: 'linear',
    name: 'acme',
    site: 'acme',
    defaultScope: 'ENG',
    tokenSetAt: '2026-02-03T09:00:00Z',
    tokenSetBy: { id: 1, name: 'Ada' },
    createdAt: '2026-02-03T09:00:00Z',
  },
  {
    id: 1,
    kind: 'linear',
    name: 'Support desk',
    site: 'example',
    defaultScope: 'OPS',
    tokenSetAt: '2026-01-15T14:20:00Z',
    tokenSetBy: null,
    createdAt: '2026-01-15T14:20:00Z',
  },
];

export const addedConnection: TrackerConnection = {
  id: 3,
  kind: 'linear',
  name: 'Mobile',
  site: 'example',
  defaultScope: 'ENG',
  tokenSetAt: '2026-03-12T10:00:00Z',
  tokenSetBy: { id: 1, name: 'Ada' },
  createdAt: '2026-03-12T10:00:00Z',
};

export function trackersResponse(
  connections: TrackerConnection[],
  secretKey = true,
): TrackersView {
  return { status: 'ok', refreshSeconds: 3600, secretKey, connections };
}

export function trackersLoaderOf(view: TrackersView | undefined): LoadTrackers {
  return () => Promise.resolve(view);
}

export function pendingTrackers(): LoadTrackers {
  return () => new Promise<undefined>(() => undefined);
}

export function addingTracker(outcome: AddTrackerOutcome): AddTracker {
  return () => Promise.resolve(outcome);
}

export function pendingAdd(): AddTracker {
  return () => new Promise<AddTrackerOutcome>(() => undefined);
}
