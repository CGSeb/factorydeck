import type { RunnerListItem, RunningJob } from '../runners/types.ts';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import { isIssueKind } from '../git-host/kind.ts';
import { isJobIssue, isJobKind } from './job-shape.ts';
import { isProjectList } from './runner-projects-api.ts';

export type RunnerItem = RunnerListItem;
export type { RunningJob };

export const RUNNERS_URL = '/api/runners';

export type RunnersView =
  | { status: 'ok'; refreshSeconds: number; runners: RunnerItem[] }
  | { status: 'unreachable'; refreshSeconds: number };

export type LoadRunners = () => Promise<RunnersView | undefined>;

export type RemoveOutcome =
  { status: 'removed' } | { status: 'failed'; message: string };

export type RemoveRunner = (id: number) => Promise<RemoveOutcome>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTextList(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function isAccount(value: unknown): value is RunnerItem['account'] {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    typeof value['name'] === 'string'
  );
}

function isOwned(value: Record<string, unknown>): boolean {
  return (
    isAccount(value['account']) &&
    (value['runnerToken'] === null || isAccount(value['runnerToken']))
  );
}

function hasProjects(value: Record<string, unknown>): boolean {
  return (
    (value['ownProjects'] === null || isProjectList(value['ownProjects'])) &&
    isProjectList(value['allowedProjects'])
  );
}

function isWholeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function hasIssueAndPullRequest(value: Record<string, unknown>): boolean {
  const { issueKind, pullRequest } = value;
  return (
    (issueKind === null || isIssueKind(issueKind)) &&
    (pullRequest === null || isWholeNumber(pullRequest))
  );
}

function isRunningJob(value: unknown): value is RunningJob {
  if (!isRecord(value)) return false;
  const { pausedUntil } = value;
  return (
    isWholeNumber(value['id']) &&
    isWholeNumber(value['runId']) &&
    isJobKind(value['kind']) &&
    typeof value['project'] === 'string' &&
    typeof value['projectName'] === 'string' &&
    isJobIssue(value['issue']) &&
    hasIssueAndPullRequest(value) &&
    typeof value['startedAt'] === 'string' &&
    (pausedUntil === null || typeof pausedUntil === 'string') &&
    typeof value['cancelRequested'] === 'boolean'
  );
}

function hasLoad(value: Record<string, unknown>): boolean {
  const jobs = value['runningJobs'];
  return (
    typeof value['slots'] === 'number' &&
    typeof value['busy'] === 'number' &&
    Array.isArray(jobs) &&
    jobs.every(isRunningJob)
  );
}

function isRunner(value: unknown): value is RunnerItem {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    typeof value['name'] === 'string' &&
    isOwned(value) &&
    typeof value['online'] === 'boolean' &&
    typeof value['lastSeenAt'] === 'string' &&
    isTextList(value['agents']) &&
    isTextList(value['labels']) &&
    hasLoad(value) &&
    typeof value['version'] === 'string' &&
    typeof value['updateAvailable'] === 'boolean' &&
    hasProjects(value)
  );
}

function viewOf(body: unknown): RunnersView | undefined {
  if (!isRecord(body) || typeof body['refreshSeconds'] !== 'number') {
    return undefined;
  }
  const refreshSeconds = body['refreshSeconds'];
  if (body['status'] === 'unreachable') {
    return { status: 'unreachable', refreshSeconds };
  }
  const runners: unknown = body['runners'];
  if (
    body['status'] !== 'ok' ||
    !Array.isArray(runners) ||
    !runners.every(isRunner)
  ) {
    return undefined;
  }
  return { status: 'ok', refreshSeconds, runners };
}

export function runnersLoader(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): LoadRunners {
  return async () => {
    try {
      const response = await fetchImpl(RUNNERS_URL);
      if (response.status !== 200 && response.status !== 503) return undefined;
      return viewOf(await response.json());
    } catch {
      return undefined;
    }
  };
}

async function errorOf(response: Response): Promise<string | undefined> {
  const body: unknown = await response.json().catch(() => undefined);
  if (!isRecord(body)) return undefined;
  const error = body['error'];
  return typeof error === 'string' && error !== '' ? error : undefined;
}

export function runnerRemover(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): RemoveRunner {
  return async (id) => {
    let response: Response;
    try {
      response = await fetchImpl(`${RUNNERS_URL}/${String(id)}`, {
        method: 'DELETE',
      });
    } catch {
      return { status: 'failed', message: SERVER_UNREACHABLE };
    }
    if (response.status === 204 || response.status === 404) {
      return { status: 'removed' };
    }
    if (response.status === 503) {
      return { status: 'failed', message: DATABASE_UNREACHABLE };
    }
    return {
      status: 'failed',
      message: (await errorOf(response)) ?? SERVER_UNREACHABLE,
    };
  };
}
