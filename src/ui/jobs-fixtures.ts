import type { Job, JobsView, LoadJobs } from './jobs-api.ts';

export const JOBS_NOW = new Date('2026-03-12T10:00:00Z');

export function job(id: number, extra: Partial<Job> = {}): Job {
  return {
    id,
    project: 'example-app',
    projectName: 'Example App',
    issue: {
      number: 40 + id,
      reference: String(40 + id),
      title: `Add the export button ${String(id)}`,
    },
    issueKind: 'feature',
    agent: 'claude-code',
    kind: 'build',
    runsOn: [],
    auto: false,
    commentUrl: null,
    pullRequest: null,
    state: 'queued',
    createdBy: { id: 1, name: 'Ada' },
    createdAt: '2026-03-12T09:48:00Z',
    queuedAt: '2026-03-12T09:48:00Z',
    startedAt: null,
    finishedAt: null,
    runner: null,
    result: null,
    failure: null,
    cancelRequested: false,
    waitingFor: null,
    waitingOn: [],
    waitingOnReferences: [],
    lastAction: null,
    pausedUntil: null,
    model: null,
    effort: null,
    ...extra,
  };
}

export const queuedJob = job(1, {
  issue: { number: 41, reference: '41', title: 'Export the board as CSV' },
});

export const waitingJob = job(2, {
  issue: { number: 42, reference: '42', title: 'Show the cost per stage' },
  agent: 'codex',
  queuedAt: '2026-03-12T09:55:00Z',
  waitingFor: { agent: 'codex', labels: [], project: false, tracker: null },
});

export const waitingForLabelsJob = job(7, {
  issue: {
    number: 47,
    reference: '47',
    title: 'Render the charts on a GPU box',
  },
  runsOn: ['gpu', 'linux'],
  queuedAt: '2026-03-12T09:57:00Z',
  waitingFor: {
    agent: null,
    labels: ['gpu', 'linux'],
    project: false,
    tracker: null,
  },
});

export const waitingForProjectJob = job(8, {
  issue: { number: 48, reference: '48', title: 'Publish the weekly digest' },
  queuedAt: '2026-03-12T09:58:00Z',
  waitingFor: { agent: null, labels: [], project: true, tracker: null },
});

export const waitingForTrackerJob = job(18, {
  issue: { number: null, reference: 'ENG-12', title: 'Sync the ticket states' },
  queuedAt: '2026-03-12T09:58:30Z',
  waitingFor: { agent: null, labels: [], project: false, tracker: 'linear' },
});

export const waitingForJiraJob = job(19, {
  issue: { number: null, reference: 'ABC-45', title: 'Export the tickets' },
  queuedAt: '2026-03-12T09:58:40Z',
  waitingFor: { agent: null, labels: [], project: false, tracker: 'jira' },
});

export const heldJob = job(16, {
  issue: { number: 49, reference: '49', title: 'Chart the time per stage' },
  queuedAt: '2026-03-12T09:56:00Z',
  waitingOn: [12, 14],
  waitingOnReferences: ['12', '14'],
});

export const heldWithoutRunnerJob = job(17, {
  issue: { number: 50, reference: '50', title: 'Name the slowest stage' },
  queuedAt: '2026-03-12T09:56:30Z',
  waitingFor: { agent: 'codex', labels: [], project: false, tracker: null },
  waitingOn: [12],
  waitingOnReferences: ['12'],
});

export const runningJob = job(3, {
  issue: { number: 43, reference: '43', title: 'Group sessions by day' },
  state: 'running',
  queuedAt: '2026-03-12T09:30:00Z',
  startedAt: '2026-03-12T09:31:00Z',
  runner: 'build-box',
  lastAction: 'pnpm vitest run src/ui/sessions-api.test.ts',
});

export const longActionJob = job(4, {
  issue: { number: 44, reference: '44', title: 'Keep the filters in the URL' },
  state: 'running',
  queuedAt: '2026-03-12T08:30:00Z',
  startedAt: '2026-03-12T08:40:00Z',
  runner: 'ci-vm',
  lastAction:
    'Edit src/ui/components/FilterPills.tsx: keep the pressed pill in the URL search parameters so that a reload, a shared link and the project select all keep the chosen filter on every list page of the dashboard',
});

export const cancellingJob = job(5, {
  issue: { number: 45, reference: '45', title: 'Rename the period pills' },
  state: 'running',
  queuedAt: '2026-03-12T09:00:00Z',
  startedAt: '2026-03-12T09:02:00Z',
  runner: 'build-box',
  cancelRequested: true,
  lastAction: 'git rebase origin/main',
});

export const PAUSED_UNTIL = '2026-03-12T11:10:00Z';

export const pausedJob = job(21, {
  issue: { number: 61, reference: '61', title: 'Chart the queue length' },
  state: 'running',
  queuedAt: '2026-03-12T09:20:00Z',
  startedAt: '2026-03-12T09:21:00Z',
  runner: 'build-box',
  lastAction: 'pnpm check',
  pausedUntil: PAUSED_UNTIL,
});

export const pausedCancellingJob = job(22, {
  ...pausedJob,
  id: 22,
  issue: { number: 62, reference: '62', title: 'Sort runners by name' },
  cancelRequested: true,
});

export const finishedJob = job(6, {
  issue: { number: 46, reference: '46', title: 'Show the runner version' },
  state: 'succeeded',
  queuedAt: '2026-03-12T07:00:00Z',
  startedAt: '2026-03-12T07:01:00Z',
  finishedAt: '2026-03-12T08:21:00Z',
  runner: 'build-box',
  result: 'Opened the pull request.',
});

export const failedJob = job(7, {
  issue: { number: 47, reference: '47', title: null },
  state: 'failed',
  queuedAt: '2026-03-11T08:00:00Z',
  startedAt: '2026-03-11T08:00:30Z',
  finishedAt: '2026-03-11T08:04:00Z',
  runner: 'ci-vm',
  failure:
    'The agent exited with code 1: the check command failed on the lint step after three attempts to fix the import order in the new module',
});

export const cancelledJob = job(8, {
  issue: { number: 48, reference: '48', title: 'Sort the team by name' },
  state: 'cancelled',
  queuedAt: '2026-03-12T06:00:00Z',
  finishedAt: '2026-03-12T06:10:00Z',
  createdBy: null,
  failure: 'Cancelled by Grace',
});

export const otherProjectJob = job(9, {
  project: 'docs-site',
  projectName: 'Docs Site',
  issue: { number: 12, reference: '12', title: 'Add a search box' },
  state: 'running',
  queuedAt: '2026-03-12T09:40:00Z',
  startedAt: '2026-03-12T09:41:00Z',
  runner: 'ci-vm',
  createdBy: { id: 2, name: 'Grace' },
  lastAction: 'pnpm build',
});

export const someJobs: Job[] = [
  waitingJob,
  queuedJob,
  runningJob,
  cancellingJob,
  longActionJob,
  finishedJob,
  cancelledJob,
  failedJob,
];

export function countsOf(jobs: readonly Job[]): JobsView & { status: 'ok' } {
  const queued = jobs.filter(({ state }) => state === 'queued');
  const running = jobs.filter(({ state }) => state === 'running').length;
  const oldest = queued.map(({ queuedAt }) => queuedAt).sort()[0] ?? null;
  return {
    status: 'ok',
    refreshSeconds: 3600,
    jobs: [...jobs],
    queue: { queued: queued.length, oldestQueuedAt: oldest },
    counts: {
      all: jobs.length,
      queued: queued.length,
      running,
      ended: jobs.length - queued.length - running,
      succeeded: jobs.filter(({ state }) => state === 'succeeded').length,
      failed: jobs.filter(({ state }) => state === 'failed').length,
      cancelled: jobs.filter(({ state }) => state === 'cancelled').length,
    },
  };
}

export function jobsLoaderOf(view: JobsView | undefined): LoadJobs {
  return () => Promise.resolve(view);
}

export function filteringLoader(jobs: readonly Job[]): LoadJobs {
  const all = countsOf(jobs);
  return ({ state }) =>
    Promise.resolve({
      ...all,
      jobs: jobs.filter((item) => {
        if (state === undefined) return true;
        if (state === 'queued' || state === 'running') {
          return item.state === state;
        }
        return item.state !== 'queued' && item.state !== 'running';
      }),
    });
}

export function pendingJobs(): LoadJobs {
  return () => new Promise<undefined>(() => undefined);
}

export function manyJobs(count: number): Job[] {
  return Array.from({ length: count }, (_, index) =>
    job(100 + index, {
      issue: {
        number: 100 + index,
        reference: String(100 + index),
        title: null,
      },
      state: 'succeeded',
      queuedAt: '2026-03-10T07:00:00Z',
      startedAt: '2026-03-10T07:01:00Z',
      finishedAt: '2026-03-10T07:21:00Z',
      runner: 'build-box',
    }),
  );
}

const KIND_TITLE = { number: 50, reference: '50', title: 'Lost filter' };

export const buildKindJob = job(11, { issue: KIND_TITLE, kind: 'build' });

export const fixKindJob = job(12, {
  issue: KIND_TITLE,
  kind: 'fix',
  issueKind: 'bug',
});

export const answerBugKindJob = job(13, {
  issue: KIND_TITLE,
  kind: 'answer',
  issueKind: 'bug',
  commentUrl: 'https://example.test/issues/50#c1',
});

export const answerFeatureKindJob = job(14, {
  issue: KIND_TITLE,
  kind: 'answer',
  commentUrl: 'https://example.test/issues/50#c2',
});

export const changesKindJob = job(15, {
  issue: KIND_TITLE,
  kind: 'changes',
  commentUrl: 'https://example.test/pull/7#c3',
  pullRequest: 7,
});

export const kindJobs: Job[] = [
  buildKindJob,
  fixKindJob,
  answerBugKindJob,
  answerFeatureKindJob,
  changesKindJob,
];

export const untitledKindJobs: Job[] = kindJobs.map((item) => ({
  ...item,
  issue: {
    number: item.issue.number,
    reference: String(item.issue.number),
    title: null,
  },
  issueKind: item.issueKind === 'bug' ? 'bug' : null,
}));
