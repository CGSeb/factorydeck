import { numberOf } from '../issues/reference.ts';
import { type SQL, and, desc, eq, inArray, sql } from 'drizzle-orm';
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
  type Job,
  type JobDetail,
  type JobFilter,
  type JobQuery,
  OPEN_STATES,
  jobKindOf,
  jobStateOf,
} from './job-types.ts';
import { type OnlineRunner, waitingFor } from './waiting-for.ts';
import { onlineRunners } from './online-runners.ts';
import { storedEffort } from '../team/project-model.ts';
import { type HeldLookup, holdable, lookupHeld } from './held.ts';

export const ONLINE_MS = 90_000;

export type Reader = Database | Transaction;

const jobColumns = {
  id: job.id,
  project: project.slug,
  issueRef: job.issueRef,
  title: gitHostIssue.title,
  collected: gitHostIssue.number,
  labels: gitHostIssue.labels,
  bugLabel: gitHostProject.bugLabel,
  projectId: job.projectId,
  agent: job.agent,
  model: job.model,
  effort: job.effort,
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

function jobRows(db: Reader, where: SQL | undefined) {
  return db
    .select(jobColumns)
    .from(job)
    .innerJoin(project, eq(project.id, job.projectId))
    .leftJoin(account, eq(account.id, job.createdBy))
    .leftJoin(
      gitHostIssue,
      and(
        eq(gitHostIssue.remote, project.remote),
        eq(gitHostIssue.ref, job.issueRef),
      ),
    )
    .leftJoin(gitHostProject, eq(gitHostProject.remote, project.remote))
    .where(where);
}

export function projectFilter(slug: string | undefined): SQL | undefined {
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

export type JobRow = Awaited<ReturnType<typeof jobRows>>[number];

interface JobContext {
  projectName: string;
  run: { runner: string; startedAt: Date } | undefined;
  online: readonly OnlineRunner[];
  lastAction: string | undefined;
  held: HeldLookup;
}

function createdByOf(row: JobRow): Job['createdBy'] {
  return row.createdById === null || row.createdByName === null
    ? null
    : { id: row.createdById, name: row.createdByName };
}

function heldKeys(rows: readonly JobRow[]) {
  return rows
    .filter((row) => row.state === 'queued' && holdable(row.kind))
    .map((row) => ({ project: row.project, reference: row.issueRef }));
}

function waitingOnOf(row: JobRow, held: HeldLookup): string[] {
  if (row.state !== 'queued' || !holdable(row.kind)) return [];
  return held({ project: row.project, reference: row.issueRef });
}

function liveFields(
  row: JobRow,
  context: JobContext,
): Pick<
  Job,
  | 'cancelRequested'
  | 'waitingFor'
  | 'waitingOn'
  | 'waitingOnReferences'
  | 'lastAction'
> {
  const running = row.state === 'running';
  const waitingOn = waitingOnOf(row, context.held);
  return {
    cancelRequested: running && row.cancelRequestedAt !== null,
    waitingFor: row.state === 'queued' ? waitingFor(row, context.online) : null,
    waitingOn: waitingOn.flatMap((reference) => numberOf(reference) ?? []),
    waitingOnReferences: waitingOn,
    lastAction: running ? (context.lastAction ?? null) : null,
  };
}

function jobOf(row: JobRow, context: JobContext): Job {
  const { run } = context;
  return {
    id: row.id,
    project: row.project,
    projectName: context.projectName,
    issue: {
      number: numberOf(row.issueRef),
      reference: row.issueRef,
      title: row.title,
    },
    issueKind:
      row.collected === null || row.labels === null
        ? null
        : kindOf({ labels: row.labels }, row.bugLabel),
    agent: row.agent,
    model: row.model,
    effort: storedEffort(row.effort),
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

export async function jobsOf(
  db: Reader,
  rows: JobRow[],
  at: Date,
): Promise<Job[]> {
  if (rows.length === 0) return [];
  const [names, runs, online, held] = await Promise.all([
    projectNames(db),
    latestRuns(
      db,
      rows.filter((row) => row.state !== 'queued').map((row) => row.id),
    ),
    rows.some((row) => row.state === 'queued') ? onlineRunners(db, at) : [],
    lookupHeld(db, heldKeys(rows)),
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
      held,
      lastAction: run === undefined ? undefined : actions.get(run.id),
    });
  });
}

export async function oneJob(
  db: Reader,
  id: number,
  at: Date,
): Promise<Job | undefined> {
  const rows = await jobRows(db, eq(job.id, id));
  const [found] = await jobsOf(db, rows, at);
  return found;
}

function openStates(state: JobFilter | undefined): string[] {
  if (state === undefined) return [...OPEN_STATES];
  return state === 'ended' ? [] : [state];
}

export async function openRows(db: Reader, query: JobQuery): Promise<JobRow[]> {
  const states = openStates(query.state);
  if (states.length === 0) return [];
  return jobRows(
    db,
    and(projectFilter(query.project), inArray(job.state, states)),
  );
}

export async function endedRows(
  db: Reader,
  query: JobQuery,
): Promise<JobRow[]> {
  if (query.state !== undefined && query.state !== 'ended') return [];
  return jobRows(
    db,
    and(projectFilter(query.project), inArray(job.state, [...ENDED_STATES])),
  )
    .orderBy(sql`${job.finishedAt} desc nulls last`, desc(job.id))
    .limit(JOB_LIST_LIMIT);
}

export async function jobDetail(
  db: Database,
  id: number,
  at: Date,
): Promise<JobDetail | undefined> {
  const rows = await jobRows(db, eq(job.id, id));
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
