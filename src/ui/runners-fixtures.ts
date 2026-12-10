import type {
  LoadRunners,
  RemoveOutcome,
  RemoveRunner,
  RunnerItem,
  RunnersView,
} from './runners-api.ts';

export const RUNNERS_NOW = new Date('2026-03-12T10:00:00Z');
export const RUNNERS_ORIGIN = 'https://deck.example.test';

function runner(
  id: number,
  name: string,
  extra: Partial<RunnerItem> = {},
): RunnerItem {
  return {
    id,
    name,
    account: { id: 1, name: 'Ada' },
    runnerToken: null,
    online: true,
    lastSeenAt: '2026-03-12T09:59:40Z',
    agents: ['claude-code'],
    labels: [],
    trackers: [],
    slots: 2,
    busy: 0,
    runningJobs: [],
    version: '2.2.0',
    ownProjects: null,
    allowedProjects: 'all',
    ...extra,
  };
}

export const onlineRunner = runner(4, 'build-box', {
  agents: ['claude-code', 'codex'],
  labels: ['gpu', 'linux'],
  slots: 4,
  busy: 2,
});

export const restartedRunner = runner(6, 'ci-vm', {
  account: { id: 2, name: 'Grace' },
  slots: 1,
  busy: 2,
  version: '2.3.0',
});

export const quietRunner = runner(2, 'old-box', {
  online: false,
  lastSeenAt: '2026-03-12T07:00:00Z',
});

export const busyQuietRunner = runner(3, 'stuck-vm', {
  online: false,
  lastSeenAt: '2026-03-12T09:55:00Z',
  busy: 1,
});

export const agentlessRunner = runner(5, 'spare-vm', {
  account: { id: 2, name: 'Grace' },
  online: false,
  lastSeenAt: '2026-03-10T10:00:00Z',
  agents: [],
});

export const tokenRunner = runner(7, 'fleet-1', {
  runnerToken: { id: 3, name: 'build-fleet' },
});

export const someRunners: RunnerItem[] = [
  onlineRunner,
  restartedRunner,
  quietRunner,
  agentlessRunner,
  busyQuietRunner,
];

export const removableRunners: RunnerItem[] = [
  onlineRunner,
  quietRunner,
  agentlessRunner,
];

export function runnersResponse(runners: RunnerItem[]): RunnersView {
  return { status: 'ok', refreshSeconds: 3600, runners };
}

export function runnersLoaderOf(view: RunnersView | undefined): LoadRunners {
  return () => Promise.resolve(view);
}

export function pendingRunners(): LoadRunners {
  return () => new Promise<undefined>(() => undefined);
}

export function removeAnswer(outcome: RemoveOutcome): RemoveRunner {
  return () => Promise.resolve(outcome);
}

export function pendingRemove(): RemoveRunner {
  return () => new Promise<RemoveOutcome>(() => undefined);
}

export const limitedRunner = runner(8, 'fleet-2', {
  runnerToken: { id: 3, name: 'build-fleet' },
  ownProjects: [
    { id: 1, name: 'alpha' },
    { id: 3, name: 'gamma' },
  ],
  allowedProjects: [
    { id: 1, name: 'alpha' },
    { id: 3, name: 'gamma' },
  ],
});

export const inheritingRunner = runner(9, 'fleet-3', {
  runnerToken: { id: 3, name: 'build-fleet' },
  allowedProjects: [{ id: 2, name: 'Beta' }],
});

export const closedRunner = runner(10, 'closed-vm', {
  online: false,
  ownProjects: [],
  allowedProjects: [],
});
