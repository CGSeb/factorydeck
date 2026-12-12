import { sql } from 'drizzle-orm';
import { errorCode } from '../cli-ingest/store-batch.ts';
import type { Database } from '../db/client.ts';
import { job } from '../db/schema.ts';
import { type IssueCliFactory, issueCli } from '../git-host/issue-cli.ts';
import {
  type IssueComment,
  type IssueHost,
  questionsComment,
} from '../git-host/issue-host.ts';
import type { StageLabels } from '../git-host/outcome.ts';
import type { GithubAppTokens } from '../github-app/service.ts';
import type { Transaction } from '../ingest/store.ts';
import { oneJob } from '../runners/job-read.ts';
import type { Job } from '../runners/job-types.ts';
import { PROJECT_LOCK } from '../team/remove-project.ts';
import {
  HOST_CLI_TIMEOUT_MS,
  type GitHostKind,
  type HostCliOptions,
} from '../team/host-cli.ts';
import type { SecretKey } from '../team/token-cipher.ts';
import { type JiraTransport, fetchJira } from '../trackers/jira.ts';
import { type LinearTransport, fetchLinear } from '../trackers/linear.ts';
import {
  type AnswerTracker,
  type HostDeps,
  moveWarning,
  openHost,
  reachable,
} from './answer-host.ts';
import {
  type AnswerProject,
  answerIssue,
  answerProject,
  lockIssue,
  openJob,
} from './answer-target.ts';

const UNIQUE_VIOLATION = '23505';

export type QuestionsResult =
  | { status: 'no-project' }
  | { status: 'no-issue' }
  | { status: 'no-token'; error: string }
  | { status: 'refused'; error: string }
  | {
      status: 'ok';
      questions: IssueComment | null;
      gitHost: GitHostKind | null;
      tracker: AnswerTracker | null;
    };

export type AnswerResult =
  | { status: 'no-project' }
  | { status: 'no-issue' }
  | { status: 'not-waiting' }
  | { status: 'has-job'; jobId: number; commentUrl?: string }
  | { status: 'no-token'; error: string }
  | { status: 'refused'; error: string }
  | { status: 'created'; job: Job; warning?: string };

export interface AnswerRequest {
  project: string;
  reference: string | undefined;
  answer: string;
  by: { id: number; name: string };
}

export interface IssueKey {
  project: string;
  issue: number | undefined;
}

export interface AnswerKey {
  project: string;
  reference: string | undefined;
}

export interface AnswerSource {
  questions: (key: AnswerKey) => Promise<QuestionsResult>;
  answer: (
    request: AnswerRequest,
    posted: (commentUrl: string) => void,
  ) => Promise<AnswerResult>;
}

export interface AnswerOptions {
  secretKey: SecretKey;
  hostCli?: HostCliOptions;
  issueCli?: IssueCliFactory;
  linear?: LinearTransport;
  jira?: JiraTransport;
  githubApp?: GithubAppTokens | undefined;
  now?: () => Date;
}

interface Deps extends HostDeps {
  db: Database;
  now: () => Date;
}

async function questions(deps: Deps, key: AnswerKey): Promise<QuestionsResult> {
  const found = await answerProject(deps.db, key.project);
  if (found === undefined) return { status: 'no-project' };
  const { reference } = key;
  if (reference === undefined) return { status: 'no-issue' };
  const issue = await answerIssue(deps.db, key.project, reference);
  if (!reachable(found, issue)) return { status: 'no-issue' };
  const opened = await openHost(deps, deps.db, found, { reference, issue });
  if (!opened.ok) {
    return opened.missing
      ? { status: 'no-issue' }
      : { status: 'no-token', error: opened.error };
  }
  const { gitHost, tracker } = opened;
  if (!issue.waiting) {
    return { status: 'ok', questions: null, gitHost, tracker };
  }
  const comments = await opened.host.comments();
  if (!comments.ok) return { status: 'refused', error: comments.error };
  return {
    status: 'ok',
    questions: questionsComment(comments.value, issue.needsSpec) ?? null,
    gitHost,
    tracker,
  };
}

export function signedAnswer(answer: string, name: string): string {
  return `${answer}\n\n— ${name} on FactoryDeck`;
}

interface Checked {
  reference: string;
  found: AnswerProject;
  labels: StageLabels;
  host: IssueHost;
  tracker: AnswerTracker | null;
}

async function checks(
  deps: Deps,
  tx: Transaction,
  request: AnswerRequest,
): Promise<Checked | Exclude<AnswerResult, { status: 'created' }>> {
  const found = await answerProject(tx, request.project);
  if (found === undefined) return { status: 'no-project' };
  const { reference } = request;
  if (reference === undefined) return { status: 'no-issue' };
  await lockIssue(tx, found.id, reference);
  const issue = await answerIssue(tx, request.project, reference);
  if (!reachable(found, issue)) return { status: 'no-issue' };
  const labels = issue.stageLabels;
  if (!issue.waiting || labels === null) return { status: 'not-waiting' };
  const jobId = await openJob(tx, found.id, reference);
  if (jobId !== undefined) return { status: 'has-job', jobId };
  const opened = await openHost(deps, tx, found, { reference, issue });
  if (!opened.ok) {
    return opened.missing
      ? { status: 'no-issue' }
      : { status: 'no-token', error: opened.error };
  }
  return {
    reference,
    found,
    labels,
    host: opened.host,
    tracker: opened.tracker,
  };
}

export async function insertJob(
  now: () => Date,
  tx: Transaction,
  {
    ref,
    found,
    by,
    commentUrl,
    kind = 'answer',
    pullRequest = null,
  }: {
    ref: string;
    found: AnswerProject;
    by: number;
    commentUrl: string;
    kind?: 'answer' | 'changes';
    pullRequest?: number | null;
  },
): Promise<{ id: number } | { jobId: number }> {
  const at = now();
  try {
    return await tx.transaction(async (savepoint) => {
      const [created] = await savepoint
        .insert(job)
        .values({
          projectId: found.id,
          issueRef: ref,
          agent: found.agent,
          kind,
          commentUrl,
          pullRequest,
          runsOn: found.runnerLabels,
          model: found.model,
          effort: found.effort,
          auto: false,
          state: 'queued',
          createdBy: by,
          createdAt: at,
          queuedAt: at,
        })
        .returning({ id: job.id });
      if (created === undefined) throw new Error('Job insert returned no row');
      return created;
    });
  } catch (error) {
    if (errorCode(error) !== UNIQUE_VIOLATION) throw error;
    const jobId = await openJob(tx, found.id, ref);
    if (jobId === undefined) throw error;
    return { jobId };
  }
}

type Written =
  | Exclude<AnswerResult, { status: 'created' }>
  | { status: 'written'; id: number; warning?: string };

async function answer(
  deps: Deps,
  request: AnswerRequest,
  posted: (commentUrl: string) => void,
): Promise<AnswerResult> {
  const written = await deps.db.transaction(async (tx): Promise<Written> => {
    await tx.execute(sql`select pg_advisory_xact_lock_shared(${PROJECT_LOCK})`);
    const checked = await checks(deps, tx, request);
    if ('status' in checked) return checked;
    const { reference, found, labels, host, tracker } = checked;
    const comment = await host.post(
      signedAnswer(request.answer, request.by.name),
    );
    if (!comment.ok) return { status: 'refused', error: comment.error };
    const commentUrl = comment.value;
    posted(commentUrl);
    const moved = await host.moveLabels(labels.needs_spec, labels.ready);
    const inserted = await insertJob(deps.now, tx, {
      ref: reference,
      found,
      by: request.by.id,
      commentUrl,
    });
    if ('jobId' in inserted) {
      return { status: 'has-job', jobId: inserted.jobId, commentUrl };
    }
    return moved.ok
      ? { status: 'written', id: inserted.id }
      : {
          status: 'written',
          id: inserted.id,
          warning: moveWarning(tracker, moved.error),
        };
  });
  if (written.status !== 'written') return written;
  const created = await oneJob(deps.db, written.id, deps.now());
  if (created === undefined) return { status: 'no-project' };
  return written.warning === undefined
    ? { status: 'created', job: created }
    : { status: 'created', job: created, warning: written.warning };
}

export function answerSource(
  db: Database,
  {
    secretKey,
    hostCli = {},
    issueCli: cliOf = (target) => issueCli(target, hostCli),
    linear = fetchLinear(),
    jira = fetchJira(),
    now = () => new Date(),
    githubApp,
  }: AnswerOptions,
): AnswerSource {
  const deps: Deps = {
    db,
    secretKey,
    cliOf,
    linear,
    jira,
    timeoutMs: hostCli.timeoutMs ?? HOST_CLI_TIMEOUT_MS,
    githubApp,
    now,
  };
  return {
    questions: (key) => questions(deps, key),
    answer: (request, posted) => answer(deps, request, posted),
  };
}
