import type {
  Job,
  JobAction,
  JobRunItem,
  JobView,
  LoadJob,
  LoadRunEvents,
  RunEventItem,
  RunStep,
} from './job-api.ts';
import { PAUSED_UNTIL, job } from './jobs-fixtures.ts';

export const JOB_NOW = new Date('2026-03-12T10:00:00Z');

export function run(id: number, extra: Partial<JobRunItem> = {}): JobRunItem {
  return {
    id,
    attempt: id,
    runner: 'build-box',
    startedAt: '2026-03-12T09:31:00Z',
    endedAt: null,
    outcome: null,
    exitCode: null,
    recordingStopped: false,
    queuedAt: null,
    sessionId: null,
    failure: null,
    waitedMs: null,
    tokens: null,
    ...extra,
  };
}

export function event(
  sequence: number,
  kind: string,
  message: string,
  step: RunStep | null = null,
): RunEventItem {
  const time = new Date(Date.parse('2026-03-12T09:31:05Z') + sequence * 1000);
  return { sequence, time: time.toISOString(), kind, message, step };
}

export const someEvents: RunEventItem[] = [
  event(1, 'notice', 'Claimed by build-box'),
  event(2, 'text', 'I will read the issue and the spec first.'),
  event(3, 'action', 'Read docs/agents/factory.yml'),
  event(4, 'action', 'pnpm vitest run src/ui/sessions-api.test.ts'),
  event(
    5,
    'text',
    'The tests pass.\nNext, the day grouping of the sessions list.',
  ),
  event(
    6,
    'action',
    'Edit src/ui/sessions-list/group-by-day-with-a-very-long-unbroken-path/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.ts',
  ),
];

export const endingEvents: RunEventItem[] = [
  ...someEvents,
  event(7, 'failure', 'pnpm check failed: 2 lint errors'),
  event(8, 'summary', 'Opened the pull request #52.'),
];

export const queuedJobView = job(1, {
  issue: { number: 41, reference: '41', title: 'Export the board as CSV' },
});

export const waitingJobView = job(2, {
  issue: { number: 42, reference: '42', title: 'Show the cost per stage' },
  agent: 'codex',
  waitingFor: { agent: 'codex', labels: [], project: false, tracker: null },
});

export const waitingForLabelsJobView = job(7, {
  issue: {
    number: 47,
    reference: '47',
    title: 'Render the charts on a GPU box',
  },
  runsOn: ['gpu', 'linux'],
  waitingFor: {
    agent: null,
    labels: ['gpu', 'linux'],
    project: false,
    tracker: null,
  },
});

export const waitingForProjectJobView = job(8, {
  issue: { number: 48, reference: '48', title: 'Publish the weekly digest' },
  waitingFor: { agent: null, labels: [], project: true, tracker: null },
});

export const waitingForTrackerJobView = job(18, {
  issue: { number: null, reference: 'ENG-12', title: 'Sync the ticket states' },
  waitingFor: { agent: null, labels: [], project: false, tracker: 'linear' },
});

export const waitingForJiraJobView = job(19, {
  issue: { number: null, reference: 'ABC-45', title: 'Export the tickets' },
  waitingFor: { agent: null, labels: [], project: false, tracker: 'jira' },
});

export const heldJobView = job(16, {
  issue: { number: 49, reference: '49', title: 'Chart the time per stage' },
  waitingFor: { agent: 'codex', labels: [], project: false, tracker: null },
  waitingOn: [12, 14],
  waitingOnReferences: ['12', '14'],
});

export const runningJob: Job = job(3, {
  issue: { number: 43, reference: '43', title: 'Group sessions by day' },
  state: 'running',
  createdAt: '2026-03-12T09:30:00Z',
  queuedAt: '2026-03-12T09:30:00Z',
  startedAt: '2026-03-12T09:31:00Z',
  runner: 'build-box',
});

export const pausedJobView: Job = {
  ...runningJob,
  id: 21,
  pausedUntil: PAUSED_UNTIL,
};

export const finishedJob: Job = job(6, {
  issue: { number: 46, reference: '46', title: 'Show the runner version' },
  state: 'succeeded',
  createdAt: '2026-03-11T07:00:00Z',
  queuedAt: '2026-03-11T07:00:00Z',
  startedAt: '2026-03-11T07:01:00Z',
  finishedAt: '2026-03-11T08:21:00Z',
  runner: 'build-box',
  result: 'Opened the pull request #52.\nThe checks pass.',
});

export const finishedRun = run(11, {
  attempt: 1,
  startedAt: '2026-03-11T07:01:00Z',
  endedAt: '2026-03-11T08:21:00Z',
  outcome: 'succeeded',
  exitCode: 0,
});

export const failedJob: Job = job(7, {
  issue: { number: 47, reference: '47', title: null },
  state: 'failed',
  queuedAt: '2026-03-12T08:00:00Z',
  startedAt: '2026-03-12T08:00:30Z',
  finishedAt: '2026-03-12T08:04:00Z',
  runner: 'ci-vm',
  failure: 'The agent exited with code 1',
});

export const failedRun = run(12, {
  attempt: 1,
  runner: 'ci-vm',
  startedAt: '2026-03-12T08:00:30Z',
  endedAt: '2026-03-12T08:04:00Z',
  outcome: 'failed',
  exitCode: 1,
});

export const cancelledJob: Job = job(8, {
  issue: { number: 48, reference: '48', title: 'Sort the team by name' },
  state: 'cancelled',
  queuedAt: '2026-03-12T06:00:00Z',
  finishedAt: '2026-03-12T06:10:00Z',
  createdBy: null,
  failure: 'Cancelled by Grace',
});

export function okView(item: Job, runs: JobRunItem[] = []): JobView {
  return { status: 'ok', refreshSeconds: 3600, job: item, runs };
}

export function jobLoaderOf(view: JobView | undefined): LoadJob {
  return () => Promise.resolve(view);
}

export function pendingJob(): LoadJob {
  return () => new Promise<undefined>(() => undefined);
}

export function eventsOf(
  events: readonly RunEventItem[],
  ended = true,
): LoadRunEvents {
  return (_job, _run, after) =>
    Promise.resolve({
      cursor: events.at(-1)?.sequence ?? after,
      events: events.filter(({ sequence }) => sequence > after),
      ended,
    });
}

export function arrivingEvents(
  events: readonly RunEventItem[],
  first: number,
): LoadRunEvents {
  let shown = first;
  return (_job, _run, after) => {
    const page = events
      .slice(0, shown)
      .filter(({ sequence }) => sequence > after);
    shown = Math.min(events.length, shown + 1);
    return Promise.resolve({
      cursor: page.at(-1)?.sequence ?? after,
      events: page,
      ended: false,
    });
  };
}

export function eventsByRun(
  byRun: Record<number, readonly RunEventItem[]>,
): LoadRunEvents {
  return (_job, runId, after) => {
    const events = byRun[runId] ?? [];
    return Promise.resolve({
      cursor: events.at(-1)?.sequence ?? after,
      events: events.filter(({ sequence }) => sequence > after),
      ended: true,
    });
  };
}

export function answering(item: Job): JobAction {
  return () => Promise.resolve({ status: 'done', job: item });
}

export function refusing(message: string, jobId?: number): JobAction {
  return () =>
    Promise.resolve({
      status: 'refused',
      message,
      ...(jobId === undefined ? {} : { jobId }),
    });
}
