import { and, desc, eq, inArray } from 'drizzle-orm';
import { jobEvent, jobRun } from '../db/schema.ts';
import type { Reader } from './job-read.ts';

export interface LatestRun {
  id: number;
  runner: string;
  startedAt: Date;
  pausedUntil: Date | null;
}

export async function latestRuns(
  db: Reader,
  ids: number[],
): Promise<Map<number, LatestRun>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([jobRun.jobId], {
      jobId: jobRun.jobId,
      id: jobRun.id,
      runner: jobRun.runnerName,
      startedAt: jobRun.startedAt,
      pausedUntil: jobRun.pausedUntil,
    })
    .from(jobRun)
    .where(inArray(jobRun.jobId, ids))
    .orderBy(jobRun.jobId, desc(jobRun.attempt));
  return new Map(rows.map(({ jobId, ...run }) => [jobId, run]));
}

export async function lastActions(
  db: Reader,
  runIds: number[],
): Promise<Map<number, string>> {
  if (runIds.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([jobEvent.runId], {
      runId: jobEvent.runId,
      message: jobEvent.message,
    })
    .from(jobEvent)
    .where(and(inArray(jobEvent.runId, runIds), eq(jobEvent.kind, 'action')))
    .orderBy(jobEvent.runId, desc(jobEvent.sequence));
  return new Map(rows.map((row) => [row.runId, row.message]));
}
