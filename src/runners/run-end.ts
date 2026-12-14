import { type SQL, and, inArray, sql } from 'drizzle-orm';
import { account, job, jobRun } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { queueJobFailed } from '../notifications/job-failed.ts';

export const LEASE_MS = 10 * 60 * 1000;
export const RUN_NOT_FOUND = 'Run not found';
export const RUN_ENDED = 'This run has ended';

export function leaseEnd(at: Date): Date {
  return new Date(at.getTime() + LEASE_MS);
}

export function cancelText(): SQL {
  const cancelledBy = sql`(select ${account.name} from ${account} where ${account.id} = ${job.cancelRequestedBy})`;
  return sql`coalesce(${job.cancelReason}, 'Cancelled by ' || ${cancelledBy}, 'Cancelled by a removed account')`;
}

export async function endJobsOfLostRuns(
  tx: Transaction,
  ended: { id: number; jobId: number; runnerName: string }[],
  failureOf: (runnerName: string) => string,
  at: Date,
): Promise<void> {
  const byRunner = new Map<string, number[]>();
  const runIds: number[] = [];
  for (const run of ended) {
    runIds.push(run.id);
    byRunner.set(run.runnerName, [
      ...(byRunner.get(run.runnerName) ?? []),
      run.jobId,
    ]);
  }
  const failedJobs = new Set<number>();
  for (const [runnerName, jobIds] of byRunner) {
    const updated = await tx
      .update(job)
      .set({
        state: sql`case when ${job.cancelRequestedAt} is null then 'failed' else 'cancelled' end`,
        finishedAt: at,
        failure: sql`case when ${job.cancelRequestedAt} is null then ${failureOf(runnerName)} else ${cancelText()} end`,
      })
      .where(
        and(inArray(job.id, jobIds), inArray(job.state, ['queued', 'running'])),
      )
      .returning({ id: job.id, state: job.state });
    for (const row of updated) {
      if (row.state === 'failed') failedJobs.add(row.id);
    }
  }
  if (runIds.length === 0) return;
  await tx
    .update(jobRun)
    .set({
      failure: sql`(select ${job.failure} from ${job} where ${job.id} = ${jobRun.jobId})`,
    })
    .where(inArray(jobRun.id, runIds));
  await queueJobFailed(
    tx,
    ended.filter((run) => failedJobs.has(run.jobId)).map((run) => run.id),
    at,
  );
}
