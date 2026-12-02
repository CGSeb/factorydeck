import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { job, project } from '../db/schema.ts';
import type { WorkItemIssue } from '../git-host/types.ts';
import { type IssueJob, OPEN_STATES, jobKindOf } from './job-types.ts';

export type IssueJobLookup = (key: {
  project: string;
  number: number;
}) => IssueJob | null;

export async function lookupIssueJobs(
  db: Database,
  keys: readonly { project: string; number: number }[],
): Promise<IssueJobLookup> {
  if (keys.length === 0) return () => null;
  const rows = await db
    .select({
      id: job.id,
      project: project.slug,
      number: job.issueNumber,
      state: job.state,
      kind: job.kind,
      cancelRequestedAt: job.cancelRequestedAt,
    })
    .from(job)
    .innerJoin(project, eq(project.id, job.projectId))
    .where(
      and(
        inArray(job.state, [...OPEN_STATES]),
        sql`(${project.slug}, ${job.issueNumber}) in (${sql.join(
          keys.map((key) => sql`(${key.project}, ${key.number})`),
          sql`, `,
        )})`,
      ),
    );
  const found = new Map<string, IssueJob>();
  for (const row of rows) {
    if (row.state !== 'queued' && row.state !== 'running') continue;
    found.set(`${String(row.number)} ${row.project}`, {
      id: row.id,
      state: row.state,
      cancelRequested: row.cancelRequestedAt !== null,
      kind: jobKindOf(row.kind),
    });
  }
  return ({ project: slug, number }) =>
    found.get(`${String(number)} ${slug}`) ?? null;
}

export function foundJob(
  lookup: IssueJobLookup,
  key: { project: string; number: number },
  issue: WorkItemIssue,
): IssueJob | null {
  return issue.status === 'found' ? lookup(key) : null;
}
