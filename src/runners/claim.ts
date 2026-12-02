import {
  and,
  asc,
  count,
  eq,
  inArray,
  isNull,
  max,
  notInArray,
} from 'drizzle-orm';
import { job, jobRun, project, runner } from '../db/schema.ts';
import type { Transaction } from '../ingest/store.ts';
import { INSTANCE_ERROR, isInstance } from './heartbeat.ts';
import { leaseEnd } from './run-end.ts';

const MAX_EXCLUDE = 16;

export interface Claim {
  instance: string;
  exclude: string[];
}

export type CheckedClaim =
  { ok: true; claim: Claim } | { ok: false; error: string; field: keyof Claim };

export interface ClaimedRun {
  id: number;
  jobId: number;
  attempt: number;
  project: { slug: string; remote: string };
  issue: number;
  agent: string;
}

export type ClaimResult =
  | { status: 'claimed'; run: ClaimedRun }
  | { status: 'nothing' }
  | { status: 'no-runner' }
  | { status: 'restarted-elsewhere' };

function isSlugList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_EXCLUDE &&
    (value as unknown[]).every((slug) => typeof slug === 'string')
  );
}

export function checkClaim(body: Record<string, unknown>): CheckedClaim {
  const { instance, exclude = [] } = body;
  if (!isInstance(instance)) {
    return { ok: false, error: INSTANCE_ERROR, field: 'instance' };
  }
  if (!isSlugList(exclude)) {
    return {
      ok: false,
      error: 'Exclude must be a list of project slugs',
      field: 'exclude',
    };
  }
  return { ok: true, claim: { instance, exclude } };
}

async function nextJob(tx: Transaction, agents: string[], exclude: string[]) {
  const [found] = await tx
    .select({
      id: job.id,
      issue: job.issueNumber,
      agent: job.agent,
      slug: project.slug,
      remote: project.remote,
    })
    .from(job)
    .innerJoin(project, eq(project.id, job.projectId))
    .where(
      and(
        eq(job.state, 'queued'),
        inArray(job.agent, agents),
        exclude.length === 0 ? undefined : notInArray(project.slug, exclude),
      ),
    )
    .orderBy(asc(job.queuedAt), asc(job.id))
    .limit(1)
    .for('update', { of: job, skipLocked: true });
  return found;
}

export async function claimJob(
  tx: Transaction,
  connectionId: number,
  { instance, exclude }: Claim,
  at: Date,
): Promise<ClaimResult> {
  const [stored] = await tx
    .select({
      id: runner.id,
      name: runner.name,
      instance: runner.instance,
      agents: runner.agents,
      slots: runner.slots,
    })
    .from(runner)
    .where(eq(runner.connectionId, connectionId))
    .for('update');
  if (stored === undefined) return { status: 'no-runner' };
  if (stored.instance !== instance) return { status: 'restarted-elsewhere' };
  const [busy] = await tx
    .select({ runs: count() })
    .from(jobRun)
    .where(and(eq(jobRun.runnerId, stored.id), isNull(jobRun.endedAt)));
  if ((busy?.runs ?? 0) >= stored.slots || stored.agents.length === 0) {
    return { status: 'nothing' };
  }
  const found = await nextJob(tx, stored.agents, exclude);
  if (found === undefined) return { status: 'nothing' };
  const [previous] = await tx
    .select({ attempt: max(jobRun.attempt) })
    .from(jobRun)
    .where(eq(jobRun.jobId, found.id));
  await tx.update(job).set({ state: 'running' }).where(eq(job.id, found.id));
  const [created] = await tx
    .insert(jobRun)
    .values({
      jobId: found.id,
      attempt: (previous?.attempt ?? 0) + 1,
      runnerId: stored.id,
      runnerName: stored.name,
      startedAt: at,
      leaseExpiresAt: leaseEnd(at),
    })
    .returning({ id: jobRun.id, attempt: jobRun.attempt });
  if (created === undefined) throw new Error('No run created');
  return {
    status: 'claimed',
    run: {
      id: created.id,
      jobId: found.id,
      attempt: created.attempt,
      project: { slug: found.slug, remote: found.remote },
      issue: found.issue,
      agent: found.agent,
    },
  };
}
