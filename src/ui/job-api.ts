import {
  JOB_STATES,
  type Job,
  type JobRunItem,
  type JobState,
  type RunEventItem,
} from '../runners/job-types.ts';
import { type RunStep, STEP_KINDS } from '../runners/run-steps.ts';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  type Reply,
  SERVER_UNREACHABLE,
  defaultFetch,
  errorOf,
  fetchAdminView,
  isRecord,
  send,
} from './api-client.ts';
import {
  hasKindFields,
  isJobIssue,
  isWaitingFor,
  hasWaitingOn,
} from './job-shape.ts';
import { JOBS_URL } from './jobs-api.ts';

export type { Job, JobRunItem, RunEventItem, RunStep };

export const NOT_FOUND_RETRY_SECONDS = 60;

export type JobView =
  | { status: 'ok'; refreshSeconds: number; job: Job; runs: JobRunItem[] }
  | { status: 'not-found'; refreshSeconds: number }
  | { status: 'unreachable'; refreshSeconds: number };

export type LoadJob = (id: number) => Promise<JobView | undefined>;

export interface RunEventsPage {
  cursor: number;
  events: RunEventItem[];
  ended: boolean;
}

export type LoadRunEvents = (
  jobId: number,
  runId: number,
  after: number,
) => Promise<RunEventsPage | undefined>;

export type JobActionOutcome =
  | { status: 'done'; job: Job }
  | { status: 'refused'; message: string; jobId?: number | undefined };

export type JobAction = (id: number) => Promise<JobActionOutcome>;

function isText(value: unknown): value is string {
  return typeof value === 'string';
}

function isTextOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isWhole(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function isWholeOrNull(value: unknown): value is number | null {
  return value === null || isWhole(value);
}

function isState(value: unknown): value is JobState {
  return (JOB_STATES as readonly unknown[]).includes(value);
}

function hasIdentity(value: Record<string, unknown>): boolean {
  const { createdBy } = value;
  return (
    isWhole(value['id']) &&
    isText(value['project']) &&
    isText(value['projectName']) &&
    isJobIssue(value['issue']) &&
    isText(value['agent']) &&
    isState(value['state']) &&
    (createdBy === null ||
      (isRecord(createdBy) &&
        isWhole(createdBy['id']) &&
        isText(createdBy['name'])))
  );
}

function hasTimes(value: Record<string, unknown>): boolean {
  return (
    isText(value['createdAt']) &&
    isText(value['queuedAt']) &&
    isTextOrNull(value['startedAt']) &&
    isTextOrNull(value['finishedAt'])
  );
}

export function isJob(value: unknown): value is Job {
  if (!isRecord(value)) return false;
  return (
    hasIdentity(value) &&
    hasTimes(value) &&
    isTextOrNull(value['runner']) &&
    isTextOrNull(value['result']) &&
    isTextOrNull(value['failure']) &&
    typeof value['cancelRequested'] === 'boolean' &&
    isWaitingFor(value['waitingFor']) &&
    hasWaitingOn(value) &&
    hasKindFields(value) &&
    isTextOrNull(value['lastAction']) &&
    isTextOrNull(value['pausedUntil'])
  );
}

function isRun(value: unknown): value is JobRunItem {
  return (
    isRecord(value) &&
    isWhole(value['id']) &&
    isWhole(value['attempt']) &&
    isText(value['runner']) &&
    isText(value['startedAt']) &&
    isTextOrNull(value['endedAt']) &&
    isTextOrNull(value['outcome']) &&
    (value['exitCode'] === null || isWhole(value['exitCode'])) &&
    typeof value['recordingStopped'] === 'boolean' &&
    isWholeOrNull(value['waitedMs']) &&
    isWholeOrNull(value['tokens'])
  );
}

function isStep(value: unknown): value is RunStep | null {
  return (
    value === null ||
    (isRecord(value) &&
      (STEP_KINDS as readonly unknown[]).includes(value['kind']) &&
      isText(value['label']) &&
      isTextOrNull(value['role']) &&
      isTextOrNull(value['workItem']))
  );
}

function isEvent(value: unknown): value is RunEventItem {
  return (
    isRecord(value) &&
    isWhole(value['sequence']) &&
    isText(value['time']) &&
    isText(value['kind']) &&
    isText(value['message']) &&
    isStep(value['step'])
  );
}

function okView(
  body: Record<string, unknown>,
  refreshSeconds: number,
): JobView | undefined {
  const { job, runs } = body;
  if (
    body['status'] !== 'ok' ||
    !isJob(job) ||
    !Array.isArray(runs) ||
    !runs.every(isRun)
  ) {
    return undefined;
  }
  return { status: 'ok', refreshSeconds, job, runs };
}

export function jobUrl(id: number): string {
  return `${JOBS_URL}/${String(id)}`;
}

export function runEventsUrl(
  jobId: number,
  runId: number,
  after: number,
): string {
  return `${jobUrl(jobId)}/runs/${String(runId)}/events?after=${String(after)}`;
}

function notFoundOn404(status: number): JobView | undefined {
  return status === 404
    ? { status: 'not-found', refreshSeconds: NOT_FOUND_RETRY_SECONDS }
    : undefined;
}

export function jobLoader(fetchImpl: typeof fetch = defaultFetch): LoadJob {
  return (id) =>
    fetchAdminView(fetchImpl, jobUrl(id), okView, { early: notFoundOn404 });
}

export function runEventsLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadRunEvents {
  return async (jobId, runId, after) => {
    try {
      const response = await fetchImpl(runEventsUrl(jobId, runId, after));
      if (response.status !== 200) return undefined;
      const body: unknown = await response.json();
      if (
        !isRecord(body) ||
        !isWhole(body['cursor']) ||
        typeof body['ended'] !== 'boolean' ||
        !Array.isArray(body['events']) ||
        !body['events'].every(isEvent)
      ) {
        return undefined;
      }
      return {
        cursor: body['cursor'],
        events: body['events'],
        ended: body['ended'],
      };
    } catch {
      return undefined;
    }
  };
}

function refusalOf({ status, body }: Reply): JobActionOutcome {
  if (status === 503) {
    return { status: 'refused', message: DATABASE_UNREACHABLE };
  }
  const jobId = isRecord(body) ? body['jobId'] : undefined;
  return {
    status: 'refused',
    message: errorOf(body) ?? SERVER_UNREACHABLE,
    ...(isWhole(jobId) ? { jobId } : {}),
  };
}

function jobAction(
  fetchImpl: typeof fetch,
  action: 'cancel' | 'rerun',
): JobAction {
  return async (id) => {
    const reply = await send(fetchImpl, `${jobUrl(id)}/${action}`, {
      method: 'POST',
    });
    if (reply === OFFLINE) {
      return { status: 'refused', message: SERVER_UNREACHABLE };
    }
    if (reply.status !== 200) return refusalOf(reply);
    return isJob(reply.body)
      ? { status: 'done', job: reply.body }
      : { status: 'refused', message: SERVER_UNREACHABLE };
  };
}

export function jobCanceller(
  fetchImpl: typeof fetch = defaultFetch,
): JobAction {
  return jobAction(fetchImpl, 'cancel');
}

export function jobRerunner(fetchImpl: typeof fetch = defaultFetch): JobAction {
  return jobAction(fetchImpl, 'rerun');
}
