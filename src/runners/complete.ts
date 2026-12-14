import { eq, sql } from 'drizzle-orm';
import { job, jobRun } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { lockOwnedRun } from './events.ts';
import type { RunnerOwner } from './runner-owner.ts';
import { queueJobFailed } from '../notifications/job-failed.ts';
import { cutText } from './cut-text.ts';
import { cancelText } from './run-end.ts';

export const COMPLETION_OUTCOMES = [
  'succeeded',
  'failed',
  'cancelled',
  'idle',
] as const;

export type CompletionOutcome = (typeof COMPLETION_OUTCOMES)[number];

export const IDLE_FAILURE = 'No output for 30 minutes';
export const CANCELLED_ON_RUNNER = 'Cancelled on the runner';
const MAX_RESULT = 4000;
const MAX_FAILURE = 500;
const MAX_EXIT_CODE = 2_147_483_647;
const MAX_SESSION_ID = 200;

export interface Completion {
  outcome: CompletionOutcome;
  exitCode: number | null;
  result: string | null;
  failure: string | null;
  sessionId: string | null;
}

export type CompleteResult =
  | { status: 'completed' }
  | { status: 'not-found' }
  | { status: 'invalid' }
  | { status: 'ended' };

function isOutcome(value: unknown): value is CompletionOutcome {
  return (COMPLETION_OUTCOMES as readonly unknown[]).includes(value);
}

function isExitCode(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === 'number' &&
      Number.isInteger(value) &&
      Math.abs(value) <= MAX_EXIT_CODE)
  );
}

function isText(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && !value.includes('\0'));
}

function isSessionId(value: unknown): value is string | null {
  return (
    value === null ||
    (typeof value === 'string' &&
      !value.includes('\0') &&
      Array.from(value).length >= 1 &&
      Array.from(value).length <= MAX_SESSION_ID)
  );
}

export function checkCompletion(
  body: Record<string, unknown>,
): Completion | undefined {
  const {
    outcome,
    exitCode = null,
    result = null,
    failure = null,
    sessionId = null,
  } = body;
  if (
    !isOutcome(outcome) ||
    !isExitCode(exitCode) ||
    !isText(result) ||
    !isText(failure) ||
    !isSessionId(sessionId)
  ) {
    return undefined;
  }
  return { outcome, exitCode, result, failure, sessionId };
}

const JOB_STATE: Record<CompletionOutcome, string> = {
  succeeded: 'succeeded',
  failed: 'failed',
  idle: 'failed',
  cancelled: 'cancelled',
};

function failureOf({ outcome, failure }: Completion) {
  switch (outcome) {
    case 'succeeded':
      return null;
    case 'failed':
      return failure === null ? null : cutText(failure, MAX_FAILURE);
    case 'idle':
      return IDLE_FAILURE;
    case 'cancelled':
      return sql`case when ${job.cancelRequestedAt} is null then ${CANCELLED_ON_RUNNER} else ${cancelText()} end`;
  }
}

export async function completeRun(
  tx: Transaction,
  run: { owner: RunnerOwner; runId: number | undefined },
  completion: Completion | undefined,
  at: Date,
): Promise<CompleteResult> {
  const owned = await lockOwnedRun(tx, run.owner, run.runId);
  if (owned.status === 'not-found') return owned;
  if (completion === undefined) return { status: 'invalid' };
  if (owned.status === 'ended') {
    return owned.outcome === completion.outcome &&
      owned.exitCode === completion.exitCode
      ? { status: 'completed' }
      : { status: 'ended' };
  }
  const [ended] = await tx
    .update(jobRun)
    .set({
      endedAt: at,
      outcome: completion.outcome,
      exitCode: completion.exitCode,
      sessionId: completion.sessionId,
      pausedUntil: null,
    })
    .where(eq(jobRun.id, owned.id))
    .returning({ jobId: jobRun.jobId });
  if (ended === undefined) throw new Error('No run ended');
  const [updated] = await tx
    .update(job)
    .set({
      state: JOB_STATE[completion.outcome],
      finishedAt: at,
      result:
        completion.result === null
          ? null
          : cutText(completion.result, MAX_RESULT),
      failure: failureOf(completion),
    })
    .where(eq(job.id, ended.jobId))
    .returning({ failure: job.failure });
  await tx
    .update(jobRun)
    .set({ failure: updated?.failure ?? null })
    .where(eq(jobRun.id, owned.id));
  if (JOB_STATE[completion.outcome] === 'failed') {
    await queueJobFailed(tx, [owned.id], at);
  }
  return { status: 'completed' };
}
