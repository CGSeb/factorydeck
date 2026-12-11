import { and, asc, eq, isNotNull, isNull } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  gitHostIssue,
  gitHostProject,
  job,
  jobRun,
  project,
} from '../db/schema.ts';
import { projectNames } from '../projects/names.ts';
import { issueKindOfRow, jobIssueJoin, jobIssueOf } from './job-read.ts';
import { jobKindOf } from './job-types.ts';
import type { RunningJob } from './types.ts';

function openRunRows(db: Database) {
  return db
    .select({
      runnerId: jobRun.runnerId,
      runId: jobRun.id,
      startedAt: jobRun.startedAt,
      pausedUntil: jobRun.pausedUntil,
      id: job.id,
      kind: job.kind,
      project: project.slug,
      issueRef: job.issueRef,
      title: gitHostIssue.title,
      collected: gitHostIssue.number,
      labels: gitHostIssue.labels,
      bugLabel: gitHostProject.bugLabel,
      pullRequest: job.pullRequest,
      cancelRequestedAt: job.cancelRequestedAt,
    })
    .from(jobRun)
    .innerJoin(job, eq(job.id, jobRun.jobId))
    .innerJoin(project, eq(project.id, job.projectId))
    .leftJoin(gitHostIssue, jobIssueJoin)
    .leftJoin(gitHostProject, eq(gitHostProject.remote, project.remote))
    .where(and(isNull(jobRun.endedAt), isNotNull(jobRun.runnerId)))
    .orderBy(asc(jobRun.startedAt), asc(jobRun.id));
}

export async function runningJobsByRunner(
  db: Database,
): Promise<Map<number, RunningJob[]>> {
  const [rows, names] = await Promise.all([openRunRows(db), projectNames(db)]);
  const byRunner = new Map<number, RunningJob[]>();
  for (const { runnerId, ...row } of rows) {
    if (runnerId === null) continue;
    const jobs = byRunner.get(runnerId) ?? [];
    jobs.push({
      id: row.id,
      runId: row.runId,
      kind: jobKindOf(row.kind),
      project: row.project,
      projectName: names.label(row.project),
      issue: jobIssueOf(row.issueRef, row.title),
      issueKind: issueKindOfRow(row),
      pullRequest: row.pullRequest,
      startedAt: row.startedAt.toISOString(),
      pausedUntil: row.pausedUntil?.toISOString() ?? null,
      cancelRequested: row.cancelRequestedAt !== null,
    });
    byRunner.set(runnerId, jobs);
  }
  return byRunner;
}
