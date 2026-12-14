import { and, eq, inArray } from 'drizzle-orm';
import {
  gitHostIssue,
  gitHostProject,
  job,
  jobRun,
  project,
} from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { issueKindOfRow, jobIssueJoin } from '../runners/job-read.ts';
import { jobKindOf } from '../runners/job-types.ts';
import { jobFailedMessage } from './job-failed-message.ts';
import { queueNotification } from './queue.ts';

export const JOB_FAILED = 'job-failed';

function failedRuns(tx: Transaction, runIds: readonly number[]) {
  return tx
    .select({
      projectId: job.projectId,
      project: project.slug,
      jobId: job.id,
      runId: jobRun.id,
      run: jobRun.attempt,
      kind: job.kind,
      reference: job.issueRef,
      issueTitle: gitHostIssue.title,
      collected: gitHostIssue.number,
      labels: gitHostIssue.labels,
      bugLabel: gitHostProject.bugLabel,
      failure: job.failure,
      runner: jobRun.runnerName,
      automatic: job.auto,
      finishedAt: job.finishedAt,
    })
    .from(jobRun)
    .innerJoin(job, eq(job.id, jobRun.jobId))
    .innerJoin(project, eq(project.id, job.projectId))
    .leftJoin(gitHostIssue, jobIssueJoin)
    .leftJoin(gitHostProject, eq(gitHostProject.remote, project.remote))
    .where(and(inArray(jobRun.id, [...runIds]), eq(job.state, 'failed')))
    .orderBy(jobRun.id);
}

export async function queueJobFailed(
  tx: Transaction,
  runIds: readonly number[],
  now: Date,
): Promise<void> {
  if (runIds.length === 0) return;
  for (const row of await failedRuns(tx, runIds)) {
    await queueNotification(
      tx,
      {
        projectId: row.projectId,
        event: JOB_FAILED,
        key: `${JOB_FAILED}:${String(row.runId)}`,
        message: jobFailedMessage({
          ...row,
          kind: jobKindOf(row.kind),
          issueKind: issueKindOfRow(row),
        }),
        at: row.finishedAt ?? now,
      },
      now,
    );
  }
}
