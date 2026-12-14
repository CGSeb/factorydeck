import type { MergeMethod } from '../git-host/pull-request-host.ts';
import type { ChecksSummary } from '../git-host/types.ts';
import type { IssueJob } from '../runners/job-types.ts';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  SERVER_UNREACHABLE,
  defaultFetch,
  failed,
  isRecord,
  send,
} from './api-client.ts';
import type { BuildKey } from './build-api.ts';
import { isJob } from './job-api.ts';
import { linkTarget } from './markdown.ts';

export interface LivePullRequestView {
  number: number;
  url: string;
  title: string;
  draft: boolean;
  mergeable: boolean | null;
  checks: ChecksSummary;
  headSha: string;
  mergeMethod: MergeMethod;
}

export type PullRequestOutcome =
  | { status: 'ok'; pullRequest: LivePullRequestView | null }
  | { status: 'missing' }
  | { status: 'failed'; message: string };

export type MergeOutcome =
  | { status: 'merged' }
  | { status: 'refused'; message: string; reload: boolean };

export type ChangesOutcome =
  | { status: 'posted'; jobId: number; job: IssueJob | null }
  | {
      status: 'refused';
      message: string;
      jobId?: number | undefined;
      commentUrl?: string | undefined;
    };

export type ReadPullRequest = (key: BuildKey) => Promise<PullRequestOutcome>;

export type MergePullRequest = (
  key: BuildKey,
  headSha: string,
) => Promise<MergeOutcome>;

export type AskForChanges = (
  key: BuildKey,
  comment: string,
) => Promise<ChangesOutcome>;

export interface PullRequestSources {
  readPullRequest: ReadPullRequest;
  mergePullRequest: MergePullRequest;
  askForChanges: AskForChanges;
}

export const POSTED_WITHOUT_JOB =
  'Your comment is posted, but no job was queued: the database did not answer.';

const MERGE_METHODS: readonly MergeMethod[] = ['squash', 'merge', 'rebase'];
const CHECKS: readonly ChecksSummary[] = [
  'passing',
  'failing',
  'pending',
  'none',
];

function issueUrl({ project, reference }: BuildKey, action: string): string {
  const query = new URLSearchParams({ project });
  return `/api/features/${encodeURIComponent(reference)}/${action}?${query.toString()}`;
}

function recordOf(body: unknown): Record<string, unknown> {
  return isRecord(body) ? body : {};
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function positive(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    ? value
    : undefined;
}

function pullRequestOf(value: unknown): LivePullRequestView | undefined {
  if (!isRecord(value)) return undefined;
  const number = positive(value['number']);
  const url = linkTarget(textOf(value['url']) ?? '');
  const { title, draft, mergeable, checks, headSha, mergeMethod } = value;
  const method = MERGE_METHODS.find((known) => known === mergeMethod);
  const summary = CHECKS.find((known) => known === checks);
  if (
    number === undefined ||
    url === null ||
    typeof title !== 'string' ||
    typeof draft !== 'boolean' ||
    !(mergeable === null || typeof mergeable === 'boolean') ||
    typeof headSha !== 'string' ||
    method === undefined ||
    summary === undefined
  ) {
    return undefined;
  }
  return {
    number,
    url,
    title,
    draft,
    mergeable,
    checks: summary,
    headSha,
    mergeMethod: method,
  };
}

function messageOf(status: number, body: Record<string, unknown>): string {
  if (status === 503) return DATABASE_UNREACHABLE;
  const error = textOf(body['error']);
  return status >= 400 && error !== undefined ? error : SERVER_UNREACHABLE;
}

export function pullRequestReader(
  fetchImpl: typeof fetch = defaultFetch,
): ReadPullRequest {
  return async (key) => {
    let response: Response;
    try {
      response = await fetchImpl(issueUrl(key, 'pull-request'), undefined);
    } catch {
      return failed();
    }
    if (response.status === 404) return { status: 'missing' };
    const body = recordOf(
      await response.json().catch((): unknown => undefined),
    );
    if (response.status !== 200)
      return failed(messageOf(response.status, body));
    const raw = body['pullRequest'];
    if (raw === null) return { status: 'ok', pullRequest: null };
    const pullRequest = pullRequestOf(raw);
    return pullRequest === undefined ? failed() : { status: 'ok', pullRequest };
  };
}

export function pullRequestMerger(
  fetchImpl: typeof fetch = defaultFetch,
): MergePullRequest {
  return async (key, headSha) => {
    const reply = await send(fetchImpl, issueUrl(key, 'merge'), {
      method: 'POST',
      json: { headSha },
    });
    if (reply === OFFLINE) {
      return { status: 'refused', message: SERVER_UNREACHABLE, reload: false };
    }
    const body = recordOf(reply.body);
    if (reply.status === 200 && body['merged'] === true) {
      return { status: 'merged' };
    }
    return {
      status: 'refused',
      message: messageOf(reply.status, body),
      reload: reply.status === 409,
    };
  };
}

function commentUrlOf(value: unknown): string | undefined {
  const url = textOf(value);
  return url === undefined ? undefined : (linkTarget(url) ?? undefined);
}

function changesRefusal(
  status: number,
  body: Record<string, unknown>,
): ChangesOutcome {
  const commentUrl = commentUrlOf(body['commentUrl']);
  const jobId = status === 409 ? positive(body['jobId']) : undefined;
  return {
    status: 'refused',
    message:
      status === 503 && commentUrl !== undefined
        ? POSTED_WITHOUT_JOB
        : messageOf(status, body),
    ...(jobId === undefined ? {} : { jobId }),
    ...(commentUrl === undefined ? {} : { commentUrl }),
  };
}

export function changesAsker(
  fetchImpl: typeof fetch = defaultFetch,
): AskForChanges {
  return async (key, comment) => {
    const reply = await send(fetchImpl, issueUrl(key, 'changes'), {
      method: 'POST',
      json: { comment },
    });
    if (reply === OFFLINE) {
      return { status: 'refused', message: SERVER_UNREACHABLE };
    }
    const body = recordOf(reply.body);
    if (reply.status !== 201) return changesRefusal(reply.status, body);
    if (!isJob(body)) return { status: 'refused', message: SERVER_UNREACHABLE };
    const { id, state, cancelRequested, kind, pausedUntil } = body;
    return {
      status: 'posted',
      jobId: id,
      job:
        state === 'queued' || state === 'running'
          ? { id, state, cancelRequested, kind, pausedUntil }
          : null,
    };
  };
}
