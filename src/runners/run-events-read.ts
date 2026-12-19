import { and, asc, eq, gt } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { job, jobEvent, jobRun } from '../db/schema.ts';
import type { WorkflowRules } from '../roles/config.ts';
import { projectWorkflowRules } from '../roles/project-workflow-rules.ts';
import type { RunEventItem, RunEventsResult } from './job-types.ts';
import { isSubagentStart, stepOf } from './run-steps.ts';

export const EVENTS_PAGE = 500;
const MAX_SEQUENCE = 2_147_483_647;
const NO_RULES: WorkflowRules = { roles: [], workItems: [] };

interface EventRow {
  sequence: number;
  time: Date;
  kind: string;
  message: string;
}

async function withSteps(
  db: Database,
  { projectId, issueRef }: { projectId: number; issueRef: string },
  rows: readonly EventRow[],
): Promise<RunEventItem[]> {
  const rules = rows.some(isSubagentStart)
    ? await projectWorkflowRules(db, projectId)
    : NO_RULES;
  return rows.map((row) => ({
    ...row,
    time: row.time.toISOString(),
    step: stepOf(row, rules, issueRef),
  }));
}

export async function runEvents(
  db: Database,
  jobId: number,
  runId: number | undefined,
  after: number,
): Promise<RunEventsResult> {
  const [found] = await db
    .select({ projectId: job.projectId, issueRef: job.issueRef })
    .from(job)
    .where(eq(job.id, jobId));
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
    events: await withSteps(db, found, rows),
    ended: run.endedAt !== null,
  };
}
