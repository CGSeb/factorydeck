import { referenceOf } from '../issues/reference.ts';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { projectIssue, projectRequest } from '../db/schema.ts';
import { type IssueCliFactory, issueCli } from '../git-host/issue-cli.ts';
import {
  type LivePullRequest,
  MERGE_METHODS,
  type MergeMethod,
  type PullRequestHost,
  pullRequestHost,
} from '../git-host/pull-request-host.ts';
import type { Transaction } from '../ingest/store.ts';
import { oneJob } from '../runners/job-read.ts';
import type { Job } from '../runners/job-types.ts';
import { HOST_CLI_TIMEOUT_MS } from '../team/host-cli.ts';
import { PROJECT_LOCK } from '../team/remove-project.ts';
import {
  type AnswerProject,
  answerProject,
  hostAccess,
  lockIssue,
  openJob,
} from './answer-target.ts';
import {
  type AnswerOptions,
  type IssueKey,
  insertJob,
  signedAnswer,
} from './answers.ts';

type Reader = Database | Transaction;

export type PullRequestView = Omit<LivePullRequest, 'branch' | 'fork'> & {
  mergeMethod: MergeMethod;
};

type Refusal =
  | { status: 'no-project' }
  | { status: 'no-issue' }
  | { status: 'no-request' }
  | { status: 'has-job'; jobId: number; commentUrl?: string }
  | { status: 'no-token'; error: string }
  | { status: 'refused'; error: string };

export type PullRequestResult =
  | Exclude<Refusal, { status: 'no-request' | 'has-job' }>
  | { status: 'ok'; pullRequest: PullRequestView | null };

export type MergeResult =
  | Refusal
  | { status: 'changed' }
  | { status: 'draft' }
  | { status: 'checks' }
  | { status: 'conflicts' }
  | { status: 'merged' };

export type ChangesResult = Refusal | { status: 'created'; job: Job };

export interface MergeRequest extends IssueKey {
  headSha: string;
}

export interface ChangesRequest extends IssueKey {
  comment: string;
  by: { id: number; name: string };
}

export interface PullRequestSource {
  pullRequest: (key: IssueKey) => Promise<PullRequestResult>;
  merge: (request: MergeRequest) => Promise<MergeResult>;
  changes: (
    request: ChangesRequest,
    posted: (commentUrl: string) => void,
  ) => Promise<ChangesResult>;
}

interface Deps {
  db: Database;
  options: AnswerOptions;
  cliOf: IssueCliFactory;
  timeoutMs: number;
  now: () => Date;
}

interface StoredRequest {
  number: number;
  url: string;
}

function mergeMethodOf(stored: string | null): MergeMethod {
  return MERGE_METHODS.find((method) => method === stored) ?? 'squash';
}

async function issueExists(
  db: Reader,
  slug: string,
  number: number,
): Promise<boolean> {
  const [row] = await db
    .select({ number: projectIssue.number })
    .from(projectIssue)
    .where(
      and(
        eq(projectIssue.project, slug),
        eq(projectIssue.ref, referenceOf(number)),
      ),
    );
  return row !== undefined;
}

async function storedRequest(
  db: Reader,
  slug: string,
  issue: number,
): Promise<StoredRequest | undefined> {
  const [row] = await db
    .select({ number: projectRequest.number, url: projectRequest.url })
    .from(projectRequest)
    .where(
      and(
        eq(projectRequest.project, slug),
        eq(projectRequest.state, 'open'),
        sql`${projectRequest.closes} @> ${JSON.stringify([referenceOf(issue)])}::jsonb`,
      ),
    )
    .orderBy(desc(projectRequest.createdAt), desc(projectRequest.number))
    .limit(1);
  return row;
}

type Opened =
  { ok: true; host: PullRequestHost } | { ok: false; error: string };

async function openHost(
  deps: Deps,
  db: Reader,
  found: AnswerProject,
): Promise<Opened> {
  const access = await hostAccess(
    db,
    found,
    deps.options.secretKey,
    deps.options.githubApp,
  );
  if (!access.ok) return access;
  const { target, token } = access;
  const cli = deps.cliOf({ gitHost: target.gitHost, host: target.host, token });
  return { ok: true, host: pullRequestHost(cli, target, deps.timeoutMs) };
}

function view(live: LivePullRequest, found: AnswerProject): PullRequestView {
  return {
    number: live.number,
    url: live.url,
    title: live.title,
    state: live.state,
    draft: live.draft,
    mergeable: live.mergeable,
    checks: live.checks,
    headSha: live.headSha,
    mergeMethod: mergeMethodOf(found.mergeMethod),
  };
}

async function pullRequest(
  deps: Deps,
  key: IssueKey,
): Promise<PullRequestResult> {
  const found = await answerProject(deps.db, key.project);
  if (found === undefined) return { status: 'no-project' };
  const number = key.issue;
  if (number === undefined) return { status: 'no-issue' };
  if (!(await issueExists(deps.db, key.project, number))) {
    return { status: 'no-issue' };
  }
  const opened = await openHost(deps, deps.db, found);
  if (!opened.ok) return { status: 'no-token', error: opened.error };
  const stored = await storedRequest(deps.db, key.project, number);
  if (stored === undefined) return { status: 'ok', pullRequest: null };
  const read = await opened.host.read(stored.number);
  if (!read.ok) return { status: 'refused', error: read.error };
  return {
    status: 'ok',
    pullRequest: read.value === null ? null : view(read.value, found),
  };
}

interface Checked {
  number: number;
  found: AnswerProject;
  stored: StoredRequest;
  host: PullRequestHost;
}

async function checks(
  deps: Deps,
  tx: Transaction,
  key: IssueKey,
): Promise<Checked | Refusal> {
  const found = await answerProject(tx, key.project);
  if (found === undefined) return { status: 'no-project' };
  const number = key.issue;
  if (number === undefined) return { status: 'no-issue' };
  await lockIssue(tx, found.id, referenceOf(number));
  if (!(await issueExists(tx, key.project, number))) {
    return { status: 'no-issue' };
  }
  const stored = await storedRequest(tx, key.project, number);
  if (stored === undefined) return { status: 'no-request' };
  const jobId = await openJob(tx, found.id, referenceOf(number));
  if (jobId !== undefined) return { status: 'has-job', jobId };
  const opened = await openHost(deps, tx, found);
  if (!opened.ok) return { status: 'no-token', error: opened.error };
  return { number, found, stored, host: opened.host };
}

function lockedProject<T>(
  deps: Deps,
  work: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return deps.db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock_shared(${PROJECT_LOCK})`);
    return work(tx);
  });
}

function mergeRefusal(
  live: LivePullRequest,
  headSha: string,
): MergeResult | undefined {
  if (live.headSha !== headSha) return { status: 'changed' };
  if (live.draft) return { status: 'draft' };
  if (live.checks !== 'passing' && live.checks !== 'none') {
    return { status: 'checks' };
  }
  if (live.mergeable === false) return { status: 'conflicts' };
  return undefined;
}

function merge(deps: Deps, request: MergeRequest): Promise<MergeResult> {
  return lockedProject(deps, async (tx): Promise<MergeResult> => {
    const checked = await checks(deps, tx, request);
    if ('status' in checked) return checked;
    const { found, stored, host } = checked;
    const read = await host.read(stored.number);
    if (!read.ok) return { status: 'refused', error: read.error };
    if (read.value === null) return { status: 'no-request' };
    const refusal = mergeRefusal(read.value, request.headSha);
    if (refusal !== undefined) return refusal;
    const merged = await host.merge(
      read.value,
      mergeMethodOf(found.mergeMethod),
    );
    if (merged.ok) return { status: 'merged' };
    return merged.changed
      ? { status: 'changed' }
      : { status: 'refused', error: merged.error };
  });
}

async function changes(
  deps: Deps,
  request: ChangesRequest,
  posted: (commentUrl: string) => void,
): Promise<ChangesResult> {
  const written = await lockedProject(
    deps,
    async (tx): Promise<Refusal | { status: 'written'; id: number }> => {
      const checked = await checks(deps, tx, request);
      if ('status' in checked) return checked;
      const { number, found, stored, host } = checked;
      const comment = await host.comment(
        stored,
        signedAnswer(request.comment, request.by.name),
      );
      if (!comment.ok) return { status: 'refused', error: comment.error };
      const commentUrl = comment.value;
      posted(commentUrl);
      const inserted = await insertJob(deps.now, tx, {
        ref: referenceOf(number),
        found,
        by: request.by.id,
        commentUrl,
        kind: 'changes',
        pullRequest: stored.number,
      });
      return 'jobId' in inserted
        ? { status: 'has-job', jobId: inserted.jobId, commentUrl }
        : { status: 'written', id: inserted.id };
    },
  );
  if (written.status !== 'written') return written;
  const created = await oneJob(deps.db, written.id, deps.now());
  if (created === undefined) return { status: 'no-project' };
  return { status: 'created', job: created };
}

export function pullRequestSource(
  db: Database,
  options: AnswerOptions,
): PullRequestSource {
  const hostCli = options.hostCli ?? {};
  const deps: Deps = {
    db,
    options,
    cliOf: options.issueCli ?? ((target) => issueCli(target, hostCli)),
    timeoutMs: hostCli.timeoutMs ?? HOST_CLI_TIMEOUT_MS,
    now: options.now ?? (() => new Date()),
  };
  return {
    pullRequest: (key) => pullRequest(deps, key),
    merge: (request) => merge(deps, request),
    changes: (request, posted) => changes(deps, request, posted),
  };
}
