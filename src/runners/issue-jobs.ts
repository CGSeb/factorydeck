import { referenceOf } from '../issues/reference.ts';
import {
  type SQL,
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  lt,
  sql,
} from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { job, project } from '../db/schema.ts';
import type { WorkItemIssue } from '../git-host/types.ts';
import {
  type IssueJob,
  type IssueJobLine,
  OPEN_STATES,
  jobKindOf,
  jobStateOf,
} from './job-types.ts';

export interface JobWindow {
  startAt: string;
  endAt: string | null;
}

function windowFilters(window: JobWindow | undefined): SQL[] {
  if (window === undefined) return [];
  const filters = [gte(job.queuedAt, new Date(window.startAt))];
  if (window.endAt !== null) {
    filters.push(lt(job.queuedAt, new Date(window.endAt)));
  }
  return filters;
}

export async function issueJobLines(
  db: Database,
  key: { project: string; number: number },
  window?: JobWindow,
): Promise<IssueJobLine[]> {
  const rows = await db
    .select({
      id: job.id,
      kind: job.kind,
      state: job.state,
      cancelRequestedAt: job.cancelRequestedAt,
      pullRequest: job.pullRequest,
      queuedAt: job.queuedAt,
      finishedAt: job.finishedAt,
    })
    .from(job)
    .innerJoin(project, eq(project.id, job.projectId))
    .where(
      and(
        eq(project.slug, key.project),
        eq(job.issueRef, referenceOf(key.number)),
        ...windowFilters(window),
      ),
    )
    .orderBy(desc(job.queuedAt), desc(job.id));
  return rows.map((row) => ({
    id: row.id,
    kind: jobKindOf(row.kind),
    state: jobStateOf(row.state),
    cancelRequested: row.cancelRequestedAt !== null,
    pullRequest: row.pullRequest,
    queuedAt: row.queuedAt.toISOString(),
    endedAt: row.finishedAt?.toISOString() ?? null,
  }));
}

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
      ref: job.issueRef,
      state: job.state,
      kind: job.kind,
      cancelRequestedAt: job.cancelRequestedAt,
    })
    .from(job)
    .innerJoin(project, eq(project.id, job.projectId))
    .where(
      and(
        inArray(job.state, [...OPEN_STATES]),
        sql`(${project.slug}, ${job.issueRef}) in (${sql.join(
          keys.map((key) => sql`(${key.project}, ${referenceOf(key.number)})`),
          sql`, `,
        )})`,
      ),
    );
  const found = new Map<string, IssueJob>();
  for (const row of rows) {
    if (row.state !== 'queued' && row.state !== 'running') continue;
    found.set(`${row.ref} ${row.project}`, {
      id: row.id,
      state: row.state,
      cancelRequested: row.cancelRequestedAt !== null,
      kind: jobKindOf(row.kind),
    });
  }
  return ({ project: slug, number }) =>
    found.get(`${referenceOf(number)} ${slug}`) ?? null;
}

export function foundJob(
  lookup: IssueJobLookup,
  key: { project: string; number: number },
  issue: WorkItemIssue,
): IssueJob | null {
  return issue.status === 'found' ? lookup(key) : null;
}

export type FailedJobsLookup = (key: {
  project: string;
  number: number;
}) => number;

export async function lookupFailedJobs(
  db: Database,
  keys: readonly { project: string; number: number }[],
): Promise<FailedJobsLookup> {
  if (keys.length === 0) return () => 0;
  const rows = await db
    .select({
      project: project.slug,
      ref: job.issueRef,
      failed: count(),
    })
    .from(job)
    .innerJoin(project, eq(project.id, job.projectId))
    .where(
      and(
        eq(job.state, 'failed'),
        sql`(${project.slug}, ${job.issueRef}) in (${sql.join(
          keys.map((key) => sql`(${key.project}, ${referenceOf(key.number)})`),
          sql`, `,
        )})`,
      ),
    )
    .groupBy(project.slug, job.issueRef);
  const found = new Map(
    rows.map((row) => [`${row.ref} ${row.project}`, row.failed]),
  );
  return ({ project: slug, number }) =>
    found.get(`${referenceOf(number)} ${slug}`) ?? 0;
}
