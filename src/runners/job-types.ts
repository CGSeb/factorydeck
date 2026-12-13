import type { IssueKind } from '../git-host/kind.ts';
import type { Effort } from '../team/project-types.ts';
import type { TrackerKind } from '../trackers/connection-types.ts';
import type { RunStep } from './run-steps.ts';

export const JOB_STATES = [
  'queued',
  'running',
  'succeeded',
  'failed',
  'cancelled',
] as const;

export type JobState = (typeof JOB_STATES)[number];

export function jobStateOf(value: string): JobState {
  const state = JOB_STATES.find((known) => known === value);
  if (state === undefined) throw new Error(`Unknown job state ${value}`);
  return state;
}

export const JOB_KINDS = ['build', 'fix', 'answer', 'changes'] as const;

export type JobKind = (typeof JOB_KINDS)[number];

export function jobKindOf(value: string): JobKind {
  const kind = JOB_KINDS.find((known) => known === value);
  if (kind === undefined) throw new Error(`Unknown job kind ${value}`);
  return kind;
}

export interface WaitingFor {
  agent: string | null;
  labels: string[];
  project: boolean;
  tracker: TrackerKind | null;
}

export const JOB_FILTERS = ['queued', 'running', 'ended'] as const;

export type JobFilter = (typeof JOB_FILTERS)[number];

export const ENDED_STATES: readonly JobState[] = [
  'succeeded',
  'failed',
  'cancelled',
];

export const OPEN_STATES: readonly JobState[] = ['queued', 'running'];

export const JOB_LIST_LIMIT = 200;

export interface IssueJob {
  id: number;
  state: 'queued' | 'running';
  cancelRequested: boolean;
  kind: JobKind;
  pausedUntil: string | null;
}

export interface IssueJobLine {
  id: number;
  kind: JobKind;
  state: JobState;
  cancelRequested: boolean;
  pullRequest: number | null;
  queuedAt: string;
  endedAt: string | null;
  pausedUntil: string | null;
}

export const REMOTE_CHANGED = "The project's remote changed";

export interface Job {
  id: number;
  project: string;
  projectName: string;
  issue: { number: number | null; reference: string; title: string | null };
  issueKind: IssueKind | null;
  agent: string;
  model: string | null;
  effort: Effort | null;
  kind: JobKind;
  runsOn: string[];
  auto: boolean;
  commentUrl: string | null;
  pullRequest: number | null;
  state: JobState;
  createdBy: { id: number; name: string } | null;
  createdAt: string;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  runner: string | null;
  result: string | null;
  failure: string | null;
  cancelRequested: boolean;
  waitingFor: WaitingFor | null;
  waitingOn: number[];
  waitingOnReferences: string[];
  lastAction: string | null;
  pausedUntil: string | null;
}

export interface JobRunItem {
  id: number;
  attempt: number;
  runner: string;
  startedAt: string;
  endedAt: string | null;
  outcome: string | null;
  exitCode: number | null;
  recordingStopped: boolean;
  queuedAt: string | null;
  sessionId: string | null;
  failure: string | null;
  waitedMs: number | null;
  tokens: number | null;
}

export interface JobQuery {
  project: string | undefined;
  state: JobFilter | undefined;
}

export interface JobCounts {
  all: number;
  queued: number;
  running: number;
  ended: number;
  succeeded: number;
  failed: number;
  cancelled: number;
}

export interface JobList {
  jobs: Job[];
  queue: { queued: number; oldestQueuedAt: string | null };
  counts: JobCounts;
}

export interface JobDetail {
  job: Job;
  runs: JobRunItem[];
}

export type IssueRefusal = { issue: string } & (
  | { status: 'not-collected' }
  | { status: 'closed' }
  | { status: 'has-job'; jobId: number }
);

export type CreateJobResult =
  { status: 'created'; job: Job } | { status: 'no-project' } | IssueRefusal;

export type RerunJobResult =
  | { status: 'queued'; job: Job }
  | { status: 'missing' }
  | { status: 'not-ended' }
  | { status: 'no-project' }
  | IssueRefusal;

export type CancelJobResult =
  | { status: 'cancelled'; job: Job }
  | { status: 'missing' }
  | { status: 'ended' }
  | { status: 'no-project' };

export interface RunEventItem {
  sequence: number;
  time: string;
  kind: string;
  message: string;
  step: RunStep | null;
}

export type RunEventsResult =
  | { status: 'ok'; cursor: number; events: RunEventItem[]; ended: boolean }
  | { status: 'no-job' }
  | { status: 'no-run' };

export interface JobStore {
  list: (query: JobQuery) => Promise<JobList>;
  detail: (id: number) => Promise<JobDetail | undefined>;
  create: (request: {
    project: string;
    issue: string;
    by: number;
  }) => Promise<CreateJobResult>;
  cancel: (
    id: number,
    by: { id: number; name: string },
  ) => Promise<CancelJobResult>;
  rerun: (id: number) => Promise<RerunJobResult>;
  events: (
    jobId: number,
    runId: number | undefined,
    after: number,
  ) => Promise<RunEventsResult>;
}
