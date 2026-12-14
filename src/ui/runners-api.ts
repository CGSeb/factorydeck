import type { RunnerListItem, RunningJob } from '../runners/types.ts';
import {
  OFFLINE,
  defaultFetch,
  failed,
  failureOf,
  fetchAdminView,
  isRecord,
  send,
} from './api-client.ts';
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

function okView(
  body: Record<string, unknown>,
  refreshSeconds: number,
): RunnersView | undefined {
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
  fetchImpl: typeof fetch = defaultFetch,
): LoadRunners {
  return () => fetchAdminView(fetchImpl, RUNNERS_URL, okView);
}

export function runnerRemover(
  fetchImpl: typeof fetch = defaultFetch,
): RemoveRunner {
  return async (id) => {
    const reply = await send(fetchImpl, `${RUNNERS_URL}/${String(id)}`, {
      method: 'DELETE',
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 204 || reply.status === 404) {
      return { status: 'removed' };
    }
    return failureOf(reply);
  };
}
