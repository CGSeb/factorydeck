import { isNumberReference } from '../issues/reference-sql.ts';
import { and, asc, eq, gt } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { job, jobEvent, jobRun } from '../db/schema.ts';
import type { RunEventsResult } from './job-types.ts';

export const EVENTS_PAGE = 500;
const MAX_SEQUENCE = 2_147_483_647;

export async function runEvents(
  db: Database,
  jobId: number,
  runId: number | undefined,
  after: number,
): Promise<RunEventsResult> {
  const [found] = await db
    .select({ id: job.id })
    .from(job)
    .where(and(eq(job.id, jobId), isNumberReference(job.issueRef)));
  if (found === undefined) return { status: 'no-job' };
  if (runId === undefined) return { status: 'no-run' };
  const [run] = await db
    .select({ endedAt: jobRun.endedAt })
    .from(jobRun)
    .where(and(eq(jobRun.id, runId), eq(jobRun.jobId, jobId)));
  if (run === undefined) return { status: 'no-run' };
  const rows = await db
    .select({
      sequence: jobEvent.sequence,
      time: jobEvent.time,
      kind: jobEvent.kind,
      message: jobEvent.message,
    })
    .from(jobEvent)
    .where(
      and(
        eq(jobEvent.runId, runId),
        gt(jobEvent.sequence, Math.min(after, MAX_SEQUENCE)),
      ),
    )
    .orderBy(asc(jobEvent.sequence))
    .limit(EVENTS_PAGE);
  return {
    status: 'ok',
    cursor: rows.at(-1)?.sequence ?? after,
    events: rows.map((row) => ({ ...row, time: row.time.toISOString() })),
    ended: run.endedAt !== null,
  };
}
