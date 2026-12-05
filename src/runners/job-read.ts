import { type SQL, and, count, desc, eq, inArray, min } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  account,
  gitHostIssue,
  gitHostProject,
  job,
  jobEvent,
  jobRun,
  project,
} from '../db/schema.ts';
import { kindOf } from '../git-host/kind.ts';
import type { Transaction } from '../ingest/store.ts';
import { projectNames } from '../projects/names.ts';
import { waitOf } from '../stats/run-wait.ts';
import { sessionTokens } from '../stats/run-tokens.ts';
import {
  ENDED_STATES,
  JOB_LIST_LIMIT,
  JOB_STATES,
  type Job,
  type JobCounts,
  type JobDetail,
  type JobFilter,
  type JobList,
  type JobQuery,
  type JobState,
  jobKindOf,
} from './job-types.ts';
import { type OnlineRunner, waitingFor } from './waiting-for.ts';
import { onlineRunners } from './online-runners.ts';

export const ONLINE_MS = 90_000;

export type Reader = Database | Transaction;

const jobColumns = {
  id: job.id,
  project: project.slug,
  issueNumber: job.issueNumber,
  title: gitHostIssue.title,
  collected: gitHostIssue.number,
  labels: gitHostIssue.labels,
  bugLabel: gitHostProject.bugLabel,
  projectId: job.projectId,
  agent: job.agent,
  kind: job.kind,
  runsOn: job.runsOn,
  auto: job.auto,
  commentUrl: job.commentUrl,
  pullRequest: job.pullRequest,
  state: job.state,
  createdById: job.createdBy,
  createdByName: account.name,
  createdAt: job.createdAt,
  queuedAt: job.queuedAt,
  finishedAt: job.finishedAt,
  result: job.result,
  failure: job.failure,
  cancelRequestedAt: job.cancelRequestedAt,
};

function jobRows(db: Reader) {
  return db
    .select(jobColumns)
    .from(job)
    .innerJoin(project, eq(project.id, job.projectId))
    .leftJoin(account, eq(account.id, job.createdBy))
    .leftJoin(
      gitHostIssue,
      and(
        eq(gitHostIssue.remote, project.remote),
        eq(gitHostIssue.number, job.issueNumber),
      ),
    )
    .leftJoin(gitHostProject, eq(gitHostProject.remote, project.remote));
}

function stateFilter(state: JobFilter | undefined): SQL | undefined {
  if (state === undefined) return undefined;
  return state === 'ended'
    ? inArray(job.state, [...ENDED_STATES])
    : eq(job.state, state);
}

function projectFilter(slug: string | undefined): SQL | undefined {
  return slug === undefined ? undefined : eq(project.slug, slug);
}

async function latestRuns(
  db: Reader,
  ids: number[],
): Promise<Map<number, { id: number; runner: string; startedAt: Date }>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([jobRun.jobId], {
      jobId: jobRun.jobId,
      id: jobRun.id,
      runner: jobRun.runnerName,
      startedAt: jobRun.startedAt,
    })
    .from(jobRun)
    .where(inArray(jobRun.jobId, ids))
    .orderBy(jobRun.jobId, desc(jobRun.attempt));
  return new Map(rows.map(({ jobId, ...run }) => [jobId, run]));
}

async function lastActions(
  db: Reader,
  runIds: number[],
): Promise<Map<number, string>> {
  if (runIds.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([jobEvent.runId], {
      runId: jobEvent.runId,
      message: jobEvent.message,
    })
    .from(jobEvent)
    .where(and(inArray(jobEvent.runId, runIds), eq(jobEvent.kind, 'action')))
    .orderBy(jobEvent.runId, desc(jobEvent.sequence));
  return new Map(rows.map((row) => [row.runId, row.message]));
}

type JobRow = Awaited<ReturnType<typeof jobRows>>[number];

function jobStateOf(value: string): JobState {
  const state = JOB_STATES.find((known) => known === value);
  if (state === undefined) throw new Error(`Unknown job state ${value}`);
  return state;
}

interface JobContext {
  projectName: string;
  run: { runner: string; startedAt: Date } | undefined;
  online: readonly OnlineRunner[];
  lastAction: string | undefined;
}

function createdByOf(row: JobRow): Job['createdBy'] {
  return row.createdById === null || row.createdByName === null
    ? null
    : { id: row.createdById, name: row.createdByName };
}

function liveFields(
  row: JobRow,
  context: JobContext,
): Pick<Job, 'cancelRequested' | 'waitingFor' | 'lastAction'> {
  const running = row.state === 'running';
  return {
    cancelRequested: running && row.cancelRequestedAt !== null,
    waitingFor: row.state === 'queued' ? waitingFor(row, context.online) : null,
    lastAction: running ? (context.lastAction ?? null) : null,
  };
}

function jobOf(row: JobRow, context: JobContext): Job {
  const { run } = context;
  return {
    id: row.id,
    project: row.project,
    projectName: context.projectName,
    issue: { number: row.issueNumber, title: row.title },
    issueKind:
      row.collected === null || row.labels === null
        ? null
        : kindOf({ labels: row.labels }, row.bugLabel),
    agent: row.agent,
    kind: jobKindOf(row.kind),
    runsOn: row.runsOn,
    auto: row.auto,
    commentUrl: row.commentUrl,
    pullRequest: row.pullRequest,
    state: jobStateOf(row.state),
    createdBy: createdByOf(row),
    createdAt: row.createdAt.toISOString(),
    queuedAt: row.queuedAt.toISOString(),
    startedAt: run?.startedAt.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
    runner: run?.runner ?? null,
    result: row.result,
    failure: row.failure,
    ...liveFields(row, context),
  };
}

async function jobsOf(db: Reader, rows: JobRow[], at: Date): Promise<Job[]> {
  if (rows.length === 0) return [];
  const [names, runs, online] = await Promise.all([
    projectNames(db),
    latestRuns(
      db,
      rows.filter((row) => row.state !== 'queued').map((row) => row.id),
    ),
    rows.some((row) => row.state === 'queued') ? onlineRunners(db, at) : [],
  ]);
  const runningRuns = rows.flatMap((row) => {
    const run = runs.get(row.id);
    return row.state === 'running' && run !== undefined ? [run.id] : [];
  });
  const actions = await lastActions(db, runningRuns);
  return rows.map((row) => {
    const run = runs.get(row.id);
    return jobOf(row, {
      projectName: names.label(row.project),
      run,
      online,
      lastAction: run === undefined ? undefined : actions.get(run.id),
    });
  });
}

export async function oneJob(
  db: Reader,
  id: number,
  at: Date,
): Promise<Job | undefined> {
  const rows = await jobRows(db).where(eq(job.id, id));
  const [found] = await jobsOf(db, rows, at);
  return found;
}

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
  const ended = ENDED_STATES.reduce((sum, state) => sum + of(state), 0);
  const queued = of('queued');
  const running = of('running');
  return {
    counts: { all: queued + running + ended, queued, running, ended },
    oldestQueuedAt: rows.find((row) => row.state === 'queued')?.oldest ?? null,
  };
}

export async function listJobs(
  db: Database,
  query: JobQuery,
  at: Date,
): Promise<JobList> {
  const rows = await jobRows(db)
    .where(and(projectFilter(query.project), stateFilter(query.state)))
    .orderBy(desc(job.queuedAt), desc(job.id))
    .limit(JOB_LIST_LIMIT);
  const [jobs, totals] = await Promise.all([
    jobsOf(db, rows, at),
    counts(db, query.project),
  ]);
  return {
    jobs,
    queue: {
      queued: totals.counts.queued,
      oldestQueuedAt: totals.oldestQueuedAt?.toISOString() ?? null,
    },
    counts: totals.counts,
  };
}

export async function jobDetail(
  db: Database,
  id: number,
  at: Date,
): Promise<JobDetail | undefined> {
  const rows = await jobRows(db).where(eq(job.id, id));
  const [found] = await jobsOf(db, rows, at);
  if (found === undefined) return undefined;
  const runs = await db
    .select({
      id: jobRun.id,
      attempt: jobRun.attempt,
      runner: jobRun.runnerName,
      startedAt: jobRun.startedAt,
      endedAt: jobRun.endedAt,
      outcome: jobRun.outcome,
      exitCode: jobRun.exitCode,
      recordingStopped: jobRun.recordingStopped,
      queuedAt: jobRun.queuedAt,
      sessionId: jobRun.sessionId,
      failure: jobRun.failure,
    })
    .from(jobRun)
    .where(eq(jobRun.jobId, id))
    .orderBy(jobRun.attempt);
  const tokens = await sessionTokens(
    db,
    runs.flatMap((run) => (run.sessionId === null ? [] : [run.sessionId])),
  );
  return {
    job: found,
    runs: runs.map((run) => ({
      ...run,
      startedAt: run.startedAt.toISOString(),
      endedAt: run.endedAt?.toISOString() ?? null,
      queuedAt: run.queuedAt?.toISOString() ?? null,
      waitedMs: waitOf(run.queuedAt, run.startedAt),
      tokens:
        run.sessionId === null ? null : (tokens.get(run.sessionId) ?? null),
    })),
  };
}
