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
import { job, jobRun, project } from '../db/schema.ts';
import type { WorkItemIssue } from '../git-host/types.ts';
import {
  type IssueJob,
  type IssueJobLine,
  OPEN_STATES,
  jobKindOf,
  jobStateOf,
} from './job-types.ts';

const latestPause =
  sql<Date | null>`(select ${jobRun.pausedUntil} from ${jobRun} where ${jobRun.jobId} = ${job.id} order by ${jobRun.attempt} desc limit 1)`.mapWith(
    jobRun.pausedUntil,
  );

function pausedUntilOf(row: {
  state: string;
  pausedUntil: Date | null;
}): string | null {
  return row.state === 'running'
    ? (row.pausedUntil?.toISOString() ?? null)
    : null;
}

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
  key: { project: string; reference: string },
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
      pausedUntil: latestPause,
    })
    .from(job)
    .innerJoin(project, eq(project.id, job.projectId))
    .where(
      and(
        eq(project.slug, key.project),
        eq(job.issueRef, key.reference),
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
    pausedUntil: pausedUntilOf(row),
  }));
}

export type IssueJobLookup = (key: {
  project: string;
  reference: string;
}) => IssueJob | null;

export async function lookupIssueJobs(
  db: Database,
  keys: readonly { project: string; reference: string }[],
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
      pausedUntil: latestPause,
    })
    .from(job)
    .innerJoin(project, eq(project.id, job.projectId))
    .where(
      and(
        inArray(job.state, [...OPEN_STATES]),
        sql`(${project.slug}, ${job.issueRef}) in (${sql.join(
          keys.map((key) => sql`(${key.project}, ${key.reference})`),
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
      pausedUntil: pausedUntilOf(row),
    });
  }
  return ({ project: slug, reference }) =>
    found.get(`${reference} ${slug}`) ?? null;
}

export function foundJob(
  lookup: IssueJobLookup,
  key: { project: string; reference: string },
  issue: WorkItemIssue,
): IssueJob | null {
  return issue.status === 'found' ? lookup(key) : null;
}

export type FailedJobsLookup = (key: {
  project: string;
  reference: string;
}) => number;

export async function lookupFailedJobs(
  db: Database,
  keys: readonly { project: string; reference: string }[],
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
          keys.map((key) => sql`(${key.project}, ${key.reference})`),
          sql`, `,
        )})`,
      ),
    )
    .groupBy(project.slug, job.issueRef);
  const found = new Map(
    rows.map((row) => [`${row.ref} ${row.project}`, row.failed]),
  );
  return ({ project: slug, reference }) =>
    found.get(`${reference} ${slug}`) ?? 0;
}
