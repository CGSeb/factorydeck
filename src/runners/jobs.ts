import { isNumberReference, referenceNumber } from '../issues/reference-sql.ts';
import { referenceOf } from '../issues/reference.ts';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { errorCode } from '../cli-ingest/store-batch.ts';
import type { Database } from '../db/client.ts';
import { gitHostIssue, gitHostProject, job, project } from '../db/schema.ts';
import type { Transaction } from '../ingest/store.ts';
import { kindOf } from '../git-host/kind.ts';
import { PROJECT_LOCK } from '../team/remove-project.ts';
import { DEFAULT_AGENT } from './agent-name.ts';
import { listJobs } from './job-list.ts';
import { jobDetail, oneJob } from './job-read.ts';
import { runEvents } from './run-events-read.ts';
import {
  ENDED_STATES,
  OPEN_STATES,
  REMOTE_CHANGED,
  type CancelJobResult,
  type CreateJobResult,
  type IssueRefusal,
  type JobKind,
  type JobStore,
  type RerunJobResult,
} from './job-types.ts';

const UNIQUE_VIOLATION = '23505';
const WRITE_ATTEMPTS = 5;

interface Target {
  projectId: number;
  remote: string;
  agent: string | null;
}

async function kindAtCreation(
  db: Transaction,
  target: Target & { bugLabel: string | null },
  issue: number,
): Promise<JobKind> {
  const [collected] = await db
    .select({ labels: gitHostIssue.labels })
    .from(gitHostIssue)
    .where(
      and(
        eq(gitHostIssue.remote, target.remote),
        eq(gitHostIssue.ref, referenceOf(issue)),
      ),
    );
  const labels = collected?.labels ?? [];
  return kindOf({ labels }, target.bugLabel) === 'bug' ? 'fix' : 'build';
}

async function issueRefusal(
  db: Transaction,
  target: Target,
  issue: number,
): Promise<IssueRefusal | undefined> {
  const [collected] = await db
    .select({ state: gitHostIssue.state })
    .from(gitHostIssue)
    .where(
      and(
        eq(gitHostIssue.remote, target.remote),
        eq(gitHostIssue.ref, referenceOf(issue)),
      ),
    );
  if (collected === undefined) return { status: 'not-collected', issue };
  if (collected.state !== 'open') return { status: 'closed', issue };
  const [open] = await db
    .select({ id: job.id })
    .from(job)
    .where(
      and(
        eq(job.projectId, target.projectId),
        eq(job.issueRef, referenceOf(issue)),
        inArray(job.state, [...OPEN_STATES]),
      ),
    );
  return open === undefined
    ? undefined
    : { status: 'has-job', issue, jobId: open.id };
}

async function lockedWrite<T>(
  db: Database,
  write: (tx: Transaction) => Promise<T | 'raced'>,
): Promise<T> {
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
    try {
      const result = await db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock_shared(${PROJECT_LOCK})`,
        );
        return write(tx);
      });
      if (result !== 'raced') return result;
    } catch (error) {
      if (errorCode(error) !== UNIQUE_VIOLATION) throw error;
    }
  }
  throw new Error('Job write kept racing');
}

function targetRows(db: Transaction) {
  return db
    .select({
      projectId: project.id,
      remote: project.remote,
      agent: gitHostProject.agent,
      bugLabel: gitHostProject.bugLabel,
      runnerLabels: project.runnerLabels,
      model: project.model,
      effort: project.effort,
    })
    .from(project)
    .leftJoin(gitHostProject, eq(gitHostProject.remote, project.remote));
}

type Written<T> =
  Exclude<T, { job: unknown }> | { status: 'written'; id: number };

async function create(
  db: Database,
  request: { project: string; issue: number; by: number },
  at: Date,
): Promise<CreateJobResult> {
  const result = await lockedWrite(
    db,
    async (tx): Promise<Written<CreateJobResult> | 'raced'> => {
      const [target] = await targetRows(tx).where(
        eq(project.slug, request.project),
      );
      if (target === undefined) return { status: 'no-project' };
      const refusal = await issueRefusal(tx, target, request.issue);
      if (refusal !== undefined) return refusal;
      const [created] = await tx
        .insert(job)
        .values({
          projectId: target.projectId,
          issueRef: referenceOf(request.issue),
          agent: target.agent ?? DEFAULT_AGENT,
          kind: await kindAtCreation(tx, target, request.issue),
          runsOn: target.runnerLabels,
          model: target.model,
          effort: target.effort,
          auto: false,
          state: 'queued',
          createdBy: request.by,
          createdAt: at,
          queuedAt: at,
        })
        .returning({ id: job.id });
      if (created === undefined) return 'raced';
      return { status: 'written', id: created.id };
    },
  );
  if (result.status !== 'written') return result;
  const created = await oneJob(db, result.id, at);
  return created === undefined
    ? { status: 'no-project' }
    : { status: 'created', job: created };
}

async function rerun(
  db: Database,
  id: number,
  at: Date,
): Promise<RerunJobResult> {
  const result = await lockedWrite(
    db,
    async (tx): Promise<Written<RerunJobResult> | 'raced'> => {
      const [found] = await tx
        .select({
          state: job.state,
          issue: referenceNumber(job.issueRef),
          projectId: project.id,
          remote: project.remote,
          agent: gitHostProject.agent,
          runnerLabels: project.runnerLabels,
          model: project.model,
          effort: project.effort,
        })
        .from(job)
        .innerJoin(project, eq(project.id, job.projectId))
        .leftJoin(gitHostProject, eq(gitHostProject.remote, project.remote))
        .where(and(eq(job.id, id), isNumberReference(job.issueRef)));
      if (found === undefined) return { status: 'missing' };
      if (OPEN_STATES.some((state) => state === found.state)) {
        return { status: 'not-ended' };
      }
      const refusal = await issueRefusal(tx, found, found.issue);
      if (refusal !== undefined) return refusal;
      const [queued] = await tx
        .update(job)
        .set({
          state: 'queued',
          queuedAt: at,
          agent: found.agent ?? DEFAULT_AGENT,
          runsOn: found.runnerLabels,
          model: found.model,
          effort: found.effort,
          cancelRequestedAt: null,
          cancelRequestedBy: null,
          cancelReason: null,
          finishedAt: null,
          result: null,
          failure: null,
        })
        .where(and(eq(job.id, id), inArray(job.state, [...ENDED_STATES])))
        .returning({ id: job.id });
      if (queued === undefined) return 'raced';
      return { status: 'written', id: queued.id };
    },
  );
  if (result.status !== 'written') return result;
  const queued = await oneJob(db, result.id, at);
  return queued === undefined
    ? { status: 'no-project' }
    : { status: 'queued', job: queued };
}

async function cancel(
  db: Database,
  id: number,
  by: { id: number; name: string },
  at: Date,
): Promise<CancelJobResult> {
  const queued = sql`${job.state} = 'queued'`;
  const [updated] = await db
    .update(job)
    .set({
      state: sql`case when ${queued} then 'cancelled' else ${job.state} end`,
      finishedAt: sql`case when ${queued} then ${at} else ${job.finishedAt} end`,
      failure: sql`case when ${queued} then ${`Cancelled by ${by.name}`} else ${job.failure} end`,
      cancelRequestedBy: sql`case when ${job.cancelRequestedAt} is null then ${by.id} else ${job.cancelRequestedBy} end`,
      cancelRequestedAt: sql`coalesce(${job.cancelRequestedAt}, ${at})`,
    })
    .where(
      and(
        eq(job.id, id),
        isNumberReference(job.issueRef),
        inArray(job.state, [...OPEN_STATES]),
      ),
    )
    .returning({ id: job.id });
  if (updated !== undefined) {
    const cancelled = await oneJob(db, updated.id, at);
    return cancelled === undefined
      ? { status: 'no-project' }
      : { status: 'cancelled', job: cancelled };
  }
  const [found] = await db
    .select({ id: job.id })
    .from(job)
    .where(and(eq(job.id, id), isNumberReference(job.issueRef)));
  return found === undefined ? { status: 'missing' } : { status: 'ended' };
}

export async function cancelForRemoteChange(
  tx: Transaction,
  projectId: number,
  at: Date,
): Promise<void> {
  await tx
    .update(job)
    .set({ state: 'cancelled', finishedAt: at, failure: REMOTE_CHANGED })
    .where(and(eq(job.projectId, projectId), eq(job.state, 'queued')));
  await tx
    .update(job)
    .set({
      cancelRequestedAt: at,
      cancelRequestedBy: null,
      cancelReason: REMOTE_CHANGED,
    })
    .where(and(eq(job.projectId, projectId), eq(job.state, 'running')));
}

export function jobStore(
  db: Database,
  now: () => Date = () => new Date(),
): JobStore {
  return {
    list: (query) => listJobs(db, query, now()),
    detail: (id) => jobDetail(db, id, now()),
    create: (request) => create(db, request, now()),
    cancel: (id, by) => cancel(db, id, by, now()),
    rerun: (id) => rerun(db, id, now()),
    events: (jobId, runId, after) => runEvents(db, jobId, runId, after),
  };
}
