import { isNumberReference, referenceNumber } from '../issues/reference-sql.ts';
import { and, eq, gte, inArray, isNotNull, min } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { job, jobRun, project } from '../db/schema.ts';
import { type JobKind, JOB_KINDS } from '../runners/job-types.ts';
import {
  type AutonomyQuery,
  type Window,
  factoryProjects,
  inside,
  issueFacts,
  loadIssues,
} from './autonomy.ts';
import { median, percentile } from './quantiles.ts';
import { type StatsBounds, statsBounds } from './bounds.ts';
import { RUN_CAUSES, causeOf } from './job-causes.ts';
import {
  type JobFacts,
  deliveredCounts,
  jobFacts,
  oneRunCounts,
} from './job-delivery.ts';
import { runnerRows } from './runners.ts';
import { loadRuns, ownSessions } from './job-runs.ts';
import { waitOf } from './run-wait.ts';
import type {
  JobStats,
  QueueTime,
  RunBucket,
  RunCauseCount,
  RunCounts,
  RunKindCounts,
  TokensPerRun,
} from './types.ts';

export type JobQuery = Omit<AutonomyQuery, 'kind'>;

type Group = 'finished' | 'failed' | 'cancelled';

export interface RunStart {
  startedAt: number;
  waitMs: number | null;
}

export interface RunFacts extends RunStart {
  kind: JobKind | null;
  group: Group;
  cause: string | null;
  endedAt: number;
  durationMs: number | null;
  runnerName: string;
  tokens: number | null;
}

export interface RunRow {
  id: number;
  kind: string;
  runnerName: string;
  outcome: string;
  failure: string | null;
  queuedAt: Date | null;
  startedAt: Date;
  endedAt: Date;
  cancelRequested: boolean;
  sessionId: string | null;
  sessionTokens: number | null;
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
    startedAt: row.startedAt.getTime(),
    waitMs: waitOf(row.queuedAt, row.startedAt),
    tokens: row.sessionTokens,
    endedAt: row.endedAt.getTime(),
    runnerName: row.runnerName,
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

function waitsOf(runs: readonly RunStart[]): number[] {
  return runs.flatMap((run) => (run.waitMs === null ? [] : [run.waitMs]));
}

function tokensOf(runs: readonly RunFacts[]): number[] {
  return runs.flatMap((run) => (run.tokens === null ? [] : [run.tokens]));
}

export function queueTime(
  starts: readonly RunStart[],
  window: Window,
): QueueTime {
  const waits = waitsOf(starts.filter((run) => inside(run.startedAt, window)));
  return { value: median(waits), p90: percentile(waits, 90), n: waits.length };
}

export function tokensPerRun(runs: readonly RunFacts[]): TokensPerRun {
  const tokens = tokensOf(runs);
  return {
    value: median(tokens),
    total: tokens.reduce((sum, count) => sum + count, 0),
    n: tokens.length,
  };
}

function kindCounts(runs: readonly RunFacts[]): RunKindCounts[] {
  return JOB_KINDS.flatMap((kind) => {
    const ofKind = runs.filter((run) => run.kind === kind);
    if (ofKind.length === 0) return [];
    const waits = waitsOf(ofKind);
    const tokens = tokensOf(ofKind);
    return [
      {
        kind,
        counts: runCounts(ofKind),
        medianWaitMs: median(waits),
        waitRuns: waits.length,
        medianTokens: median(tokens),
        tokenRuns: tokens.length,
      },
    ];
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
  jobs: readonly JobFacts[] = [],
  running: readonly RunStart[] = [],
): JobStats {
  const current = within(runs, { from: bounds.start, to: null });
  const starts = [...runs, ...running];
  const now: Window = { from: bounds.start, to: null };
  const before: Window | undefined =
    bounds.start === null || bounds.previousStart === null
      ? undefined
      : { from: bounds.previousStart, to: bounds.start };
  const previous = before === undefined ? undefined : within(runs, before);
  return {
    delivered: {
      current: deliveredCounts(jobs, now),
      ...(before === undefined
        ? {}
        : { previous: deliveredCounts(jobs, before) }),
    },
    oneRun: {
      current: oneRunCounts(jobs, now),
      ...(before === undefined ? {} : { previous: oneRunCounts(jobs, before) }),
    },
    runners: runnerRows(current),
    current: runCounts(current),
    ...(previous === undefined ? {} : { previous: runCounts(previous) }),
    queueTime: {
      ...queueTime(starts, now),
      ...(before === undefined ? {} : { previous: queueTime(starts, before) }),
    },
    tokensPerRun: {
      ...tokensPerRun(current),
      ...(previous === undefined ? {} : { previous: tokensPerRun(previous) }),
    },
    causes: causeCounts(current),
    kinds: kindCounts(current),
    unit: bounds.unit,
    buckets: runBuckets(runs, bounds.buckets),
  };
}

async function loadJobFacts(
  db: Database,
  query: JobQuery,
  slugs: string[],
  bounds: StatsBounds,
): Promise<JobFacts[]> {
  const [merges, rows] = await Promise.all([
    loadIssues(db, query.project, (issue, requests, state) => ({
      key: `${issue.project} ${String(issue.number)}`,
      mergedAt: issueFacts(issue, requests, state).mergedAt,
    })),
    db
      .select({
        id: job.id,
        slug: project.slug,
        issue: referenceNumber(job.issueRef),
        kind: job.kind,
        finishedAt: job.finishedAt,
        attempt: jobRun.attempt,
        startedAt: jobRun.startedAt,
        outcome: jobRun.outcome,
      })
      .from(job)
      .innerJoin(jobRun, eq(jobRun.jobId, job.id))
      .innerJoin(project, eq(project.id, job.projectId))
      .where(
        and(
          inArray(project.slug, slugs),
          isNumberReference(job.issueRef),
          isNotNull(job.finishedAt),
          bounds.previousStart === null
            ? undefined
            : gte(job.finishedAt, new Date(bounds.previousStart)),
        ),
      ),
  ]);
  return jobFacts(
    rows,
    new Map(merges.map(({ key, mergedAt }) => [key, mergedAt])),
  );
}

export async function jobStats(
  db: Database,
  query: JobQuery,
): Promise<JobStats> {
  const projects = await factoryProjects(db, query.project);
  const slugs = projects.map((row) => row.project);
  const where = and(
    isNotNull(jobRun.endedAt),
    inArray(project.slug, slugs),
    isNumberReference(job.issueRef),
  );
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
  const [jobs, { ended, running }] = await Promise.all([
    loadJobFacts(db, query, slugs, bounds),
    loadRuns(db, slugs, bounds),
  ]);
  return summarizeJobs(ownSessions(ended).map(runFacts), bounds, jobs, running);
}
