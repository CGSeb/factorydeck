import type {
  AddTracker,
  AddTrackerOutcome,
  LoadTrackers,
  RemoveTracker,
  RemoveTrackerOutcome,
  SaveTracker,
  SaveTrackerOutcome,
  TrackerConnection,
  TrackerInput,
  TrackersView,
} from './trackers-api.ts';

export const someConnections: TrackerConnection[] = [
  {
    id: 2,
    kind: 'linear',
    name: 'acme',
    site: 'acme',
    defaultScope: 'ENG',
    email: null,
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
    email: null,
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
  email: null,
  tokenSetAt: '2026-03-12T10:00:00Z',
  tokenSetBy: { id: 1, name: 'Ada' },
  createdAt: '2026-03-12T10:00:00Z',
};

export const jiraConnection: TrackerConnection = {
  id: 4,
  kind: 'jira',
  name: 'Jira desk',
  site: 'https://acme.atlassian.net',
  defaultScope: 'ABC',
  email: 'ada@example.com',
  tokenSetAt: '2026-03-20T08:30:00Z',
  tokenSetBy: null,
  createdAt: '2026-03-20T08:30:00Z',
};

export const addedJiraConnection: TrackerConnection = {
  ...jiraConnection,
  id: 5,
  name: 'Helpdesk',
  tokenSetBy: { id: 1, name: 'Ada' },
};

export const JIRA_INPUT = {
  kind: 'jira',
  name: 'Helpdesk',
  site: 'acme.atlassian.net',
  email: 'ada@example.com',
  team: 'ABC',
  token: 'jira_api_example',
} as const satisfies TrackerInput;

export const LINEAR_INPUT = {
  kind: 'linear',
  name: 'Mobile',
  site: '',
  email: '',
  team: 'ENG',
  token: 'lin_api_example',
} as const satisfies TrackerInput;

export const JIRA_DEFAULT_PROJECT_IN_USE_MESSAGE =
  "Projects use the connection's default Jira project: Web app.";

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

export function savingTracker(outcome: SaveTrackerOutcome): SaveTracker {
  return () => Promise.resolve(outcome);
}

export function pendingSave(): SaveTracker {
  return () => new Promise<SaveTrackerOutcome>(() => undefined);
}

export function removingTracker(outcome: RemoveTrackerOutcome): RemoveTracker {
  return () => Promise.resolve(outcome);
}

export function pendingRemove(): RemoveTracker {
  return () => new Promise<RemoveTrackerOutcome>(() => undefined);
}

export const renamedConnection: TrackerConnection = {
  id: 2,
  kind: 'linear',
  name: 'Zeta',
  site: 'acme',
  defaultScope: 'ENG',
  email: null,
  tokenSetAt: '2026-02-03T09:00:00Z',
  tokenSetBy: { id: 1, name: 'Ada' },
  createdAt: '2026-02-03T09:00:00Z',
};

export const DEFAULT_TEAM_IN_USE_MESSAGE =
  "Projects use the connection's default team: Web app.";
export const OTHER_WORKSPACE_MESSAGE =
  'This key belongs to Linear workspace other, not example.';
export const CONNECTION_IN_USE_MESSAGE =
  'Projects use this connection: Web app.';
export const NO_SECRET_KEY_ERROR = 'No secret key: set FACTORYDECK_SECRET_KEY';

export function deferredSave(): {
  save: SaveTracker;
  answer: (outcome: SaveTrackerOutcome) => void;
} {
  let answer: (outcome: SaveTrackerOutcome) => void = () => undefined;
  return {
    save: () =>
      new Promise<SaveTrackerOutcome>((resolve) => {
        answer = resolve;
      }),
    answer: (outcome) => {
      answer(outcome);
    },
  };
}

export function deferredRemove(): {
  remove: RemoveTracker;
  answer: (id: number, outcome: RemoveTrackerOutcome) => void;
} {
  const answers = new Map<number, (outcome: RemoveTrackerOutcome) => void>();
  return {
    remove: (id) =>
      new Promise<RemoveTrackerOutcome>((resolve) => {
        answers.set(id, resolve);
      }),
    answer: (id, outcome) => {
      answers.get(id)?.(outcome);
    },
  };
}
