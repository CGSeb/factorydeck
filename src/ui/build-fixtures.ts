import type { FeatureRow } from '../features/types.ts';
import type { IssueJob } from '../runners/job-types.ts';
import { openBlocker } from './blocker-fixtures.ts';
import type { BuildIssue, BuildKey, BuildOutcome } from './build-api.ts';
import { APP, asBug, found, withoutCall } from './feature-fixtures.ts';

export const QUEUED_JOB: IssueJob = {
  id: 31,
  state: 'queued',
  cancelRequested: false,
  kind: 'build',
  pausedUntil: null,
};

export const RUNNING_JOB: IssueJob = {
  id: 32,
  state: 'running',
  cancelRequested: false,
  kind: 'build',
  pausedUntil: null,
};

export const CANCELLING_JOB: IssueJob = {
  id: 33,
  state: 'running',
  cancelRequested: true,
  kind: 'build',
  pausedUntil: null,
};

export const PAUSED_JOB: IssueJob = {
  ...RUNNING_JOB,
  id: 37,
  pausedUntil: '2026-01-07T10:30:00.000Z',
};

export const FIXING_JOB: IssueJob = { ...RUNNING_JOB, id: 34, kind: 'fix' };

export const ANSWERING_JOB: IssueJob = {
  ...RUNNING_JOB,
  id: 35,
  kind: 'answer',
};

export const REVISING_JOB: IssueJob = {
  ...RUNNING_JOB,
  id: 36,
  kind: 'changes',
};

export function boardRow(
  number: number,
  title: string,
  stage: Parameters<typeof withoutCall>[1],
  extra: Partial<FeatureRow> = {},
): FeatureRow {
  return {
    ...withoutCall(found(APP, number, title), stage, {
      sessions: 1,
      lastAt: `2026-01-0${String(Math.min(9, number % 10))}T10:00:00.000Z`,
    }),
    ...extra,
  };
}

export const readyRow = boardRow(60, 'Export the board', 'ready');
export const secondReadyRow = boardRow(61, 'Sort the jobs', 'ready');
export const needsSpecRow = boardRow(62, 'Show the queue', 'needs-spec');
export const readyBugRow = asBug(boardRow(63, 'Lost filter', 'ready'));
export const waitingRow = boardRow(64, 'Group by day', 'ready', {
  blockedBy: [openBlocker(12), openBlocker(14)],
});
export const buildingRow = boardRow(65, 'Pick a runner', 'working', {
  job: RUNNING_JOB,
});

export const pausedRow = boardRow(68, 'Retry the runner', 'working', {
  job: PAUSED_JOB,
});

export const fixingBugRow = asBug(
  boardRow(66, 'Wrong total', 'working', { job: FIXING_JOB }),
);

export interface BuildCalls {
  build: BuildIssue;
  calls: BuildKey[];
}

export function building(answer: (key: BuildKey) => BuildOutcome): BuildCalls {
  const calls: BuildKey[] = [];
  return {
    calls,
    build: (key) => {
      calls.push(key);
      return Promise.resolve(answer(key));
    },
  };
}

export function queuing(): BuildCalls {
  const calls: BuildKey[] = [];
  return {
    calls,
    build: (key) => {
      calls.push(key);
      return new Promise<BuildOutcome>(() => undefined);
    },
  };
}

export function queuedAnswer(key: BuildKey): BuildOutcome {
  return {
    status: 'queued',
    job: { ...QUEUED_JOB, id: Number(key.reference) + 100 },
  };
}

export const HAS_JOB: BuildOutcome = {
  status: 'refused',
  message: 'Issue #60 already has a job',
  jobId: 31,
};

export function sentBody(init: RequestInit | undefined): unknown {
  return typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
}

export const queuedWaitingRow = boardRow(67, 'Sum by stage', 'ready', {
  blockedBy: [openBlocker(12), openBlocker(14)],
  job: QUEUED_JOB,
});
