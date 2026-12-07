import { referenceOf } from '../issues/reference.ts';
import { sql } from 'drizzle-orm';
import { errorCode } from '../cli-ingest/store-batch.ts';
import type { Database } from '../db/client.ts';
import { job } from '../db/schema.ts';
import { type IssueCliFactory, issueCli } from '../git-host/issue-cli.ts';
import {
  type IssueComment,
  type IssueHost,
  issueHost,
  questionsComment,
} from '../git-host/issue-host.ts';
import type { StageLabels } from '../git-host/outcome.ts';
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
import {
  type AnswerProject,
  answerIssue,
  answerProject,
  hostAccess,
  lockIssue,
  openJob,
} from './answer-target.ts';

const UNIQUE_VIOLATION = '23505';

export const LINEAR_ANSWERS_UNAVAILABLE =
  'Answers on Linear tickets are not available yet';

export type QuestionsResult =
  | { status: 'no-project' }
  | { status: 'tracker' }
  | { status: 'no-issue' }
  | { status: 'no-token'; error: string }
  | { status: 'refused'; error: string }
  | { status: 'ok'; questions: IssueComment | null; gitHost: GitHostKind };

export type AnswerResult =
  | { status: 'no-project' }
  | { status: 'tracker' }
  | { status: 'no-issue' }
  | { status: 'not-waiting' }
  | { status: 'has-job'; jobId: number; commentUrl?: string }
  | { status: 'no-token'; error: string }
  | { status: 'refused'; error: string }
  | { status: 'created'; job: Job; warning?: string };

export interface AnswerRequest {
  project: string;
  issue: number | undefined;
  answer: string;
  by: { id: number; name: string };
}

export interface IssueKey {
  project: string;
  issue: number | undefined;
}

export interface AnswerSource {
  questions: (key: IssueKey) => Promise<QuestionsResult>;
  answer: (
    request: AnswerRequest,
    posted: (commentUrl: string) => void,
  ) => Promise<AnswerResult>;
}

export interface AnswerOptions {
  secretKey: SecretKey;
  hostCli?: HostCliOptions;
  issueCli?: IssueCliFactory;
  now?: () => Date;
}

interface Deps {
  db: Database;
  secretKey: SecretKey;
  cliOf: IssueCliFactory;
  timeoutMs: number;
  now: () => Date;
}

type Opened =
  | { ok: true; host: IssueHost; gitHost: GitHostKind }
  | { ok: false; error: string };

async function openHost(
  deps: Deps,
  db: Database | Transaction,
  found: AnswerProject,
  issue: { number: number; url: string },
): Promise<Opened> {
  const access = await hostAccess(db, found, deps.secretKey);
  if (!access.ok) return access;
  const { target, token } = access;
  const cli = deps.cliOf({ gitHost: target.gitHost, host: target.host, token });
  return {
    ok: true,
    gitHost: target.gitHost,
    host: issueHost(
      cli,
      { ...target, issue: issue.number, issueUrl: issue.url },
      deps.timeoutMs,
    ),
  };
}

async function questions(deps: Deps, key: IssueKey): Promise<QuestionsResult> {
  const found = await answerProject(deps.db, key.project);
  if (found === undefined) return { status: 'no-project' };
  if (found.tracked) return { status: 'tracker' };
  if (key.issue === undefined) return { status: 'no-issue' };
  const issue = await answerIssue(deps.db, key.project, key.issue);
  if (issue === undefined) return { status: 'no-issue' };
  const opened = await openHost(deps, deps.db, found, {
    number: key.issue,
    url: issue.url,
  });
  if (!opened.ok) return { status: 'no-token', error: opened.error };
  if (!issue.waiting) {
    return { status: 'ok', questions: null, gitHost: opened.gitHost };
  }
  const comments = await opened.host.comments();
  if (!comments.ok) return { status: 'refused', error: comments.error };
  return {
    status: 'ok',
    questions: questionsComment(comments.value, issue.needsSpec) ?? null,
    gitHost: opened.gitHost,
  };
}

export function signedAnswer(answer: string, name: string): string {
  return `${answer}\n\n— ${name} on FactoryDeck`;
}

interface Checked {
  number: number;
  found: AnswerProject;
  labels: StageLabels;
  host: IssueHost;
}

async function checks(
  deps: Deps,
  tx: Transaction,
  request: AnswerRequest,
): Promise<Checked | Exclude<AnswerResult, { status: 'created' }>> {
  const found = await answerProject(tx, request.project);
  if (found === undefined) return { status: 'no-project' };
  if (found.tracked) return { status: 'tracker' };
  const number = request.issue;
  if (number === undefined) return { status: 'no-issue' };
  await lockIssue(tx, found.id, number);
  const issue = await answerIssue(tx, request.project, number);
  if (issue === undefined) return { status: 'no-issue' };
  const labels = issue.stageLabels;
  if (!issue.waiting || labels === null) return { status: 'not-waiting' };
  const jobId = await openJob(tx, found.id, number);
  if (jobId !== undefined) return { status: 'has-job', jobId };
  const opened = await openHost(deps, tx, found, { number, url: issue.url });
  if (!opened.ok) return { status: 'no-token', error: opened.error };
  return { number, found, labels, host: opened.host };
}

export async function insertJob(
  now: () => Date,
  tx: Transaction,
  {
    number,
    found,
    by,
    commentUrl,
    kind = 'answer',
    pullRequest = null,
  }: {
    number: number;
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
          issueRef: referenceOf(number),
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
    const jobId = await openJob(tx, found.id, number);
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
    const { number, found, labels, host } = checked;
    const comment = await host.post(
      signedAnswer(request.answer, request.by.name),
    );
    if (!comment.ok) return { status: 'refused', error: comment.error };
    const commentUrl = comment.value;
    posted(commentUrl);
    const moved = await host.moveLabels(labels.needs_spec, labels.ready);
    const inserted = await insertJob(deps.now, tx, {
      number,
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
          warning: `Your answer is posted, but the labels could not be changed: ${moved.error}`,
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
    now = () => new Date(),
  }: AnswerOptions,
): AnswerSource {
  const deps: Deps = {
    db,
    secretKey,
    cliOf,
    timeoutMs: hostCli.timeoutMs ?? HOST_CLI_TIMEOUT_MS,
    now,
  };
  return {
    questions: (key) => questions(deps, key),
    answer: (request, posted) => answer(deps, request, posted),
  };
}
