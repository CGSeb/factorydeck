import { and, eq, gte, inArray, isNotNull, min } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { job, jobRun, project } from '../db/schema.ts';
import { type JobKind, JOB_KINDS } from '../runners/job-types.ts';
import {
  type AutonomyQuery,
  type Window,
  factoryProjects,
  inside,
} from './autonomy.ts';
import { type StatsBounds, statsBounds } from './bounds.ts';
import { RUN_CAUSES, causeOf } from './job-causes.ts';
import type {
  JobStats,
  RunBucket,
  RunCauseCount,
  RunCounts,
  RunKindCounts,
} from './types.ts';

export type JobQuery = Omit<AutonomyQuery, 'kind'>;

type Group = 'finished' | 'failed' | 'cancelled';

export interface RunFacts {
  kind: JobKind | null;
  group: Group;
  cause: string | null;
  endedAt: number;
  durationMs: number | null;
}

export interface RunRow {
  kind: string;
  outcome: string;
  failure: string | null;
  startedAt: Date;
  endedAt: Date;
  cancelRequested: boolean;
}

function groupOf(outcome: string, cancelRequested: boolean): Group {
  if (outcome === 'cancelled') return 'cancelled';
  if (outcome === 'succeeded') return 'finished';
  return outcome === 'lost' && cancelRequested ? 'cancelled' : 'failed';
}

export function runFacts(row: RunRow): RunFacts {
  const group = groupOf(row.outcome, row.cancelRequested);
  const lost = row.outcome === 'lost' && group === 'failed';
  return {
    kind: JOB_KINDS.find((known) => known === row.kind) ?? null,
    group,
    cause: group === 'failed' ? causeOf(row.outcome, row.failure) : null,
    endedAt: row.endedAt.getTime(),
    durationMs: lost
      ? null
      : Math.max(0, row.endedAt.getTime() - row.startedAt.getTime()),
  };
}

function within(runs: readonly RunFacts[], window: Window): RunFacts[] {
  return runs.filter((run) => inside(run.endedAt, window));
}

export function runCounts(runs: readonly RunFacts[]): RunCounts {
  const durations = runs.flatMap((run) =>
    run.durationMs === null ? [] : [run.durationMs],
  );
  return {
    succeeded: runs.filter((run) => run.group === 'finished').length,
    failed: runs.filter((run) => run.group === 'failed').length,
    cancelled: runs.filter((run) => run.group === 'cancelled').length,
    durationsMs: durations.sort((a, b) => a - b),
  };
}

export function causeCounts(runs: readonly RunFacts[]): RunCauseCount[] {
  return RUN_CAUSES.map((cause) => ({
    cause,
    count: runs.filter((run) => run.cause === cause).length,
  }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count);
}

function kindCounts(runs: readonly RunFacts[]): RunKindCounts[] {
  return JOB_KINDS.flatMap((kind) => {
    const ofKind = runs.filter((run) => run.kind === kind);
    return ofKind.length === 0 ? [] : [{ kind, counts: runCounts(ofKind) }];
  });
}

export function runBuckets(
  runs: readonly RunFacts[],
  buckets: StatsBounds['buckets'],
): RunBucket[] {
  return buckets.map((bucket, index) => {
    const ended = within(runs, {
      from: bucket.start,
      to: buckets[index + 1]?.start ?? null,
    });
    const counts = runCounts(ended);
    return {
      start: bucket.key,
      finished: counts.succeeded,
      failed: counts.failed,
      cancelled: counts.cancelled,
    };
  });
}

export function summarizeJobs(
  runs: readonly RunFacts[],
  bounds: StatsBounds,
): JobStats {
  const current = within(runs, { from: bounds.start, to: null });
  return {
    current: runCounts(current),
    ...(bounds.start === null || bounds.previousStart === null
      ? {}
      : {
          previous: runCounts(
            within(runs, { from: bounds.previousStart, to: bounds.start }),
          ),
        }),
    causes: causeCounts(current),
    kinds: kindCounts(current),
    unit: bounds.unit,
    buckets: runBuckets(runs, bounds.buckets),
  };
}

export async function jobStats(
  db: Database,
  query: JobQuery,
): Promise<JobStats> {
  const projects = await factoryProjects(db, query.project);
  const slugs = projects.map((row) => row.project);
  const where = and(isNotNull(jobRun.endedAt), inArray(project.slug, slugs));
  const [earliest] =
    query.period === 'all' && slugs.length > 0
      ? await db
          .select({ at: min(jobRun.endedAt) })
          .from(jobRun)
          .innerJoin(job, eq(job.id, jobRun.jobId))
          .innerJoin(project, eq(project.id, job.projectId))
          .where(where)
      : [undefined];
  const bounds = await statsBounds(db, {
    ...query,
    earliestMerge: earliest?.at?.getTime() ?? null,
  });
  if (slugs.length === 0) return summarizeJobs([], bounds);
  const rows = await db
    .select({
      kind: job.kind,
      outcome: jobRun.outcome,
      failure: jobRun.failure,
      startedAt: jobRun.startedAt,
      endedAt: jobRun.endedAt,
      cancelRequestedAt: job.cancelRequestedAt,
    })
    .from(jobRun)
    .innerJoin(job, eq(job.id, jobRun.jobId))
    .innerJoin(project, eq(project.id, job.projectId))
    .where(
      and(
        where,
        bounds.previousStart === null
          ? undefined
          : gte(jobRun.endedAt, new Date(bounds.previousStart)),
      ),
    );
  return summarizeJobs(
    rows.flatMap((row) =>
      row.outcome === null || row.endedAt === null
        ? []
        : [
            runFacts({
              kind: row.kind,
              outcome: row.outcome,
              failure: row.failure,
              startedAt: row.startedAt,
              endedAt: row.endedAt,
              cancelRequested: row.cancelRequestedAt !== null,
            }),
          ],
    ),
    bounds,
  );
}
