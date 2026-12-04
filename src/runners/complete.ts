import { eq, sql } from 'drizzle-orm';
import { job, jobRun } from '../db/schema.ts';
import type { Transaction } from '../ingest/store.ts';
import { lockOwnedRun } from './events.ts';
import type { RunnerOwner } from './runner-owner.ts';
import { cancelText, cutText } from './run-end.ts';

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

export interface Completion {
  outcome: CompletionOutcome;
  exitCode: number | null;
  result: string | null;
  failure: string | null;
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

export function checkCompletion(
  body: Record<string, unknown>,
): Completion | undefined {
  const { outcome, exitCode = null, result = null, failure = null } = body;
  if (
    !isOutcome(outcome) ||
    !isExitCode(exitCode) ||
    !isText(result) ||
    !isText(failure)
  ) {
    return undefined;
  }
  return { outcome, exitCode, result, failure };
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
    })
    .where(eq(jobRun.id, owned.id))
    .returning({ jobId: jobRun.jobId });
  if (ended === undefined) throw new Error('No run ended');
  await tx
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
    .where(eq(job.id, ended.jobId));
  return { status: 'completed' };
}
