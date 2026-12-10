import { and, isNull, lt, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { jobRun } from '../db/schema.ts';
import { endJobsOfLostRuns, leaseEnd } from './run-end.ts';
import { deleteStaleTokenRunners } from './runner-owner.ts';

export const SWEEP_INTERVAL_MS = 60_000;

export async function pushLeases(db: Database, at: Date): Promise<void> {
  await db
    .update(jobRun)
    .set({
      leaseExpiresAt: sql`greatest(${jobRun.leaseExpiresAt}, ${leaseEnd(at)})`,
    })
    .where(isNull(jobRun.endedAt));
}

export async function endExpiredRuns(db: Database, at: Date): Promise<void> {
  await db.transaction(async (tx) => {
    const ended = await tx
      .update(jobRun)
      .set({ endedAt: at, outcome: 'lost', pausedUntil: null })
      .where(and(isNull(jobRun.endedAt), lt(jobRun.leaseExpiresAt, at)))
      .returning({
        id: jobRun.id,
        jobId: jobRun.jobId,
        runnerName: jobRun.runnerName,
      });
    await endJobsOfLostRuns(
      tx,
      ended,
      (name) => `Runner ${name} stopped responding`,
      at,
    );
  });
}

export function leaseSweep(
  db: Database,
  databaseAnswers: () => Promise<boolean>,
  now: () => Date = () => new Date(),
): () => Promise<void> {
  let pushFirst = true;
  return async () => {
    if (!(await databaseAnswers())) {
      pushFirst = true;
      return;
    }
    try {
      if (pushFirst) {
        await pushLeases(db, now());
        pushFirst = false;
      }
      await endExpiredRuns(db, now());
      await deleteStaleTokenRunners(db, now());
    } catch (error) {
      if (await databaseAnswers()) throw error;
      pushFirst = true;
    }
  };
}
