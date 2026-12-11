import { count, eq, min } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { job, project } from '../db/schema.ts';
import {
  type Reader,
  endedRows,
  jobsOf,
  openRows,
  projectFilter,
} from './job-read.ts';
import {
  ENDED_STATES,
  type Job,
  type JobCounts,
  type JobList,
  type JobQuery,
} from './job-types.ts';

async function counts(
  db: Reader,
  slug: string | undefined,
): Promise<{ counts: JobCounts; oldestQueuedAt: Date | null }> {
  const rows = await db
    .select({ state: job.state, jobs: count(), oldest: min(job.queuedAt) })
    .from(job)
    .innerJoin(project, eq(project.id, job.projectId))
    .where(projectFilter(slug))
    .groupBy(job.state);
  const of = (state: string): number =>
    rows.find((row) => row.state === state)?.jobs ?? 0;
  const succeeded = of('succeeded');
  const failed = of('failed');
  const cancelled = of('cancelled');
  const ended = succeeded + failed + cancelled;
  const queued = of('queued');
  const running = of('running');
  return {
    counts: {
      all: queued + running + ended,
      queued,
      running,
      ended,
      succeeded,
      failed,
      cancelled,
    },
    oldestQueuedAt: rows.find((row) => row.state === 'queued')?.oldest ?? null,
  };
}

function timeOf(value: string): number {
  return new Date(value).getTime();
}

function byLatestStart(left: Job, right: Job): number {
  return (
    timeOf(right.startedAt ?? right.queuedAt) -
      timeOf(left.startedAt ?? left.queuedAt) || right.id - left.id
  );
}

function byQueueTime(left: Job, right: Job): number {
  return timeOf(left.queuedAt) - timeOf(right.queuedAt) || right.id - left.id;
}

function listOrder(jobs: readonly Job[]): Job[] {
  return [
    ...jobs.filter(({ state }) => state === 'running').sort(byLatestStart),
    ...jobs.filter(({ state }) => state === 'queued').sort(byQueueTime),
    ...jobs.filter(({ state }) => ENDED_STATES.includes(state)),
  ];
}

export async function listJobs(
  db: Database,
  query: JobQuery,
  at: Date,
): Promise<JobList> {
  const [open, ended] = await Promise.all([
    openRows(db, query),
    endedRows(db, query),
  ]);
  const [jobs, totals] = await Promise.all([
    jobsOf(db, [...open, ...ended], at),
    counts(db, query.project),
  ]);
  return {
    jobs: listOrder(jobs),
    queue: {
      queued: totals.counts.queued,
      oldestQueuedAt: totals.oldestQueuedAt?.toISOString() ?? null,
    },
    counts: totals.counts,
  };
}
