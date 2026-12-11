import {
  JOB_FILTERS,
  JOB_STATES,
  type Job,
  type JobCounts,
  type JobFilter,
  type JobList,
  type JobState,
} from '../runners/job-types.ts';
import {
  hasKindFields,
  isJobIssue,
  isWaitingFor,
  hasWaitingOn,
} from './job-shape.ts';
import { PROJECT_PARAM } from './project-param.ts';

export type { Job, JobCounts, JobFilter, JobState };

export const JOBS_URL = '/api/jobs';
export const STATE_PARAM = 'state';

export type JobsView =
  | ({ status: 'ok'; refreshSeconds: number } & JobList)
  | { status: 'unreachable'; refreshSeconds: number };

export interface JobsQuery {
  project: string | undefined;
  state: JobFilter | undefined;
}

export type LoadJobs = (query: JobsQuery) => Promise<JobsView | undefined>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string';
}

function isTextOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isState(value: unknown): value is JobState {
  return (JOB_STATES as readonly unknown[]).includes(value);
}

function isCreator(value: unknown): value is Job['createdBy'] {
  return (
    value === null ||
    (isRecord(value) &&
      typeof value['id'] === 'number' &&
      isText(value['name']))
  );
}

function hasJobIdentity(value: Record<string, unknown>): boolean {
  return (
    typeof value['id'] === 'number' &&
    isText(value['project']) &&
    isText(value['projectName']) &&
    isJobIssue(value['issue']) &&
    isText(value['agent']) &&
    isState(value['state']) &&
    isCreator(value['createdBy'])
  );
}

function hasRunFields(value: Record<string, unknown>): boolean {
  return (
    isTextOrNull(value['lastAction']) && isTextOrNull(value['pausedUntil'])
  );
}

function isJob(value: unknown): value is Job {
  return (
    isRecord(value) &&
    hasJobIdentity(value) &&
    isText(value['queuedAt']) &&
    isTextOrNull(value['startedAt']) &&
    isTextOrNull(value['finishedAt']) &&
    isTextOrNull(value['runner']) &&
    isTextOrNull(value['failure']) &&
    typeof value['cancelRequested'] === 'boolean' &&
    isWaitingFor(value['waitingFor']) &&
    hasWaitingOn(value) &&
    hasKindFields(value) &&
    hasRunFields(value)
  );
}

function isQueue(value: unknown): value is JobList['queue'] {
  return (
    isRecord(value) &&
    isCount(value['queued']) &&
    isTextOrNull(value['oldestQueuedAt'])
  );
}

function isCounts(value: unknown): value is JobCounts {
  return (
    isRecord(value) &&
    isCount(value['all']) &&
    isCount(value['queued']) &&
    isCount(value['running']) &&
    isCount(value['ended']) &&
    isCount(value['succeeded']) &&
    isCount(value['failed']) &&
    isCount(value['cancelled'])
  );
}

function viewOf(body: unknown): JobsView | undefined {
  if (!isRecord(body) || typeof body['refreshSeconds'] !== 'number') {
    return undefined;
  }
  const refreshSeconds = body['refreshSeconds'];
  if (body['status'] === 'unreachable') {
    return { status: 'unreachable', refreshSeconds };
  }
  const { jobs, queue, counts } = body;
  if (
    body['status'] !== 'ok' ||
    !Array.isArray(jobs) ||
    !jobs.every(isJob) ||
    !isQueue(queue) ||
    !isCounts(counts)
  ) {
    return undefined;
  }
  return { status: 'ok', refreshSeconds, jobs, queue, counts };
}

export function jobsUrl({ project, state }: JobsQuery): string {
  const params = new URLSearchParams();
  if (project !== undefined) params.set(PROJECT_PARAM, project);
  if (state !== undefined) params.set(STATE_PARAM, state);
  const query = params.toString();
  return query === '' ? JOBS_URL : `${JOBS_URL}?${query}`;
}

export function stateOf(params: URLSearchParams): JobFilter | undefined {
  const value = params.get(STATE_PARAM);
  return JOB_FILTERS.find((filter) => filter === value);
}

export function jobsLoader(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): LoadJobs {
  return async (query) => {
    try {
      const response = await fetchImpl(jobsUrl(query));
      if (response.status !== 200 && response.status !== 503) return undefined;
      return viewOf(await response.json());
    } catch {
      return undefined;
    }
  };
}
