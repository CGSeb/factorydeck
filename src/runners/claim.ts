import {
  and,
  asc,
  count,
  eq,
  inArray,
  isNull,
  max,
  notInArray,
  Param,
  type SQL,
  sql,
} from 'drizzle-orm';
import {
  gitHostIssue,
  gitHostProject,
  job,
  jobRun,
  project,
  runner,
  trackerConnection,
} from '../db/schema.ts';
import { type IssueKind, kindOf } from '../git-host/kind.ts';
import type { Transaction } from '../db/transaction.ts';
import { numberOf } from '../issues/reference.ts';
import { INSTANCE_ERROR, agentNames, isInstance } from './heartbeat.ts';
import { HOLDABLE_KINDS, lookupHeld } from './held.ts';
import type { Projects } from './projects.ts';
import { runnerSelections } from './projects-store.ts';
import { leaseEnd } from './run-end.ts';
import { type RunnerOwner, ownedBy } from './runner-owner.ts';

const MAX_EXCLUDE = 16;

export interface Claim {
  instance: string;
  exclude: string[];
  skipAgents: string[];
}

export type CheckedClaim =
  { ok: true; claim: Claim } | { ok: false; error: string; field: keyof Claim };

export interface ClaimedTracker {
  kind: string;
  site: string;
  team: string;
}

export interface ClaimedRun {
  id: number;
  jobId: number;
  attempt: number;
  project: { slug: string; remote: string };
  issue?: number;
  reference: string;
  agent: string;
  kind: string;
  commentUrl: string | null;
  pullRequest: number | null;
  issueKind: IssueKind | null;
  model: string | null;
  effort: string | null;
  tracker: ClaimedTracker | null;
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
  const { instance, exclude = [], skipAgents = [] } = body;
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
  const skipped = agentNames(skipAgents);
  if (skipped === undefined) {
    return {
      ok: false,
      error: 'Skip agents must be a list of agent names',
      field: 'skipAgents',
    };
  }
  return { ok: true, claim: { instance, exclude, skipAgents: skipped } };
}

interface Taker {
  agents: string[];
  labels: string[];
  trackers: string[];
  projects: Projects;
}

function projectsFilter(projects: Projects): SQL | undefined {
  if (projects === 'all') return undefined;
  return sql`${job.projectId} = any(${new Param(projects)}::int[])`;
}

async function takerOf(
  tx: Transaction,
  stored: Omit<Taker, 'projects'> & {
    id: number;
    tokenId: number | null;
    ownProjects: string | null;
  },
): Promise<Taker> {
  const selection = await runnerSelections(tx, [stored]);
  return { ...stored, projects: selection.get(stored.id)?.allowed ?? 'all' };
}

function trackerFilter(trackers: string[]): SQL {
  return sql`(${project.trackerConnectionId} is null or exists (select 1 from ${trackerConnection} where ${trackerConnection.id} = ${project.trackerConnectionId} and ${trackerConnection.kind} = any(${new Param(trackers)}::text[])))`;
}

function takerFilter(taker: Taker, exclude: string[]): SQL | undefined {
  return and(
    eq(job.state, 'queued'),
    inArray(job.agent, taker.agents),
    sql`${job.runsOn} <@ ${new Param(taker.labels)}::text[]`,
    trackerFilter(taker.trackers),
    exclude.length === 0 ? undefined : notInArray(project.slug, exclude),
    projectsFilter(taker.projects),
  );
}

async function heldJobs(
  tx: Transaction,
  taker: Taker,
  exclude: string[],
): Promise<number[]> {
  const rows = await tx
    .select({
      id: job.id,
      project: project.slug,
      reference: job.issueRef,
    })
    .from(job)
    .innerJoin(project, eq(project.id, job.projectId))
    .innerJoin(
      gitHostIssue,
      and(
        eq(gitHostIssue.remote, project.remote),
        eq(gitHostIssue.ref, job.issueRef),
      ),
    )
    .where(
      and(
        takerFilter(taker, exclude),
        inArray(job.kind, [...HOLDABLE_KINDS]),
        sql`jsonb_array_length(${gitHostIssue.blockedBy}) > 0`,
      ),
    );
  const held = await lookupHeld(tx, rows);
  return rows.filter((row) => held(row).length > 0).map((row) => row.id);
}

async function nextJob(tx: Transaction, taker: Taker, exclude: string[]) {
  const held = await heldJobs(tx, taker, exclude);
  const [found] = await tx
    .select({
      id: job.id,
      reference: job.issueRef,
      queuedAt: job.queuedAt,
      agent: job.agent,
      kind: job.kind,
      commentUrl: job.commentUrl,
      pullRequest: job.pullRequest,
      model: job.model,
      effort: job.effort,
      slug: project.slug,
      remote: project.remote,
      labels: gitHostIssue.labels,
      bugLabel: gitHostProject.bugLabel,
      trackerKind: trackerConnection.kind,
      trackerSite: trackerConnection.site,
      trackerTeam: sql<
        string | null
      >`coalesce(${project.trackerTeam}, ${trackerConnection.defaultScope})`,
    })
    .from(job)
    .innerJoin(project, eq(project.id, job.projectId))
    .leftJoin(
      gitHostIssue,
      and(
        eq(gitHostIssue.remote, project.remote),
        eq(gitHostIssue.ref, job.issueRef),
      ),
    )
    .leftJoin(gitHostProject, eq(gitHostProject.remote, project.remote))
    .leftJoin(
      trackerConnection,
      eq(trackerConnection.id, project.trackerConnectionId),
    )
    .where(
      and(
        takerFilter(taker, exclude),
        held.length === 0 ? undefined : notInArray(job.id, held),
      ),
    )
    .orderBy(asc(job.queuedAt), asc(job.id))
    .limit(1)
    .for('update', { of: job, skipLocked: true });
  return found;
}

type FoundJob = NonNullable<Awaited<ReturnType<typeof nextJob>>>;

function numberField(reference: string): { issue?: number } {
  const number = numberOf(reference);
  return number === null ? {} : { issue: number };
}

function trackerOf(found: FoundJob): ClaimedTracker | null {
  const { trackerKind, trackerSite, trackerTeam } = found;
  if (trackerKind === null || trackerSite === null || trackerTeam === null) {
    return null;
  }
  return { kind: trackerKind, site: trackerSite, team: trackerTeam };
}

function claimedRun(
  created: { id: number; attempt: number },
  found: FoundJob,
): ClaimedRun {
  return {
    id: created.id,
    jobId: found.id,
    attempt: created.attempt,
    project: { slug: found.slug, remote: found.remote },
    ...numberField(found.reference),
    reference: found.reference,
    agent: found.agent,
    kind: found.kind,
    commentUrl: found.commentUrl,
    pullRequest: found.pullRequest,
    issueKind:
      found.labels === null
        ? null
        : kindOf({ labels: found.labels }, found.bugLabel),
    model: found.model,
    effort: found.effort,
    tracker: trackerOf(found),
  };
}

export async function claimJob(
  tx: Transaction,
  owner: RunnerOwner,
  { instance, exclude, skipAgents }: Claim,
  at: Date,
): Promise<ClaimResult> {
  const [stored] = await tx
    .select({
      id: runner.id,
      name: runner.name,
      instance: runner.instance,
      agents: runner.agents,
      labels: runner.labels,
      trackers: runner.trackers,
      slots: runner.slots,
      tokenId: runner.tokenId,
      ownProjects: runner.ownProjects,
    })
    .from(runner)
    .where(ownedBy(owner))
    .for('update');
  if (stored === undefined) return { status: 'no-runner' };
  if (stored.instance !== instance) return { status: 'restarted-elsewhere' };
  const [busy] = await tx
    .select({ runs: count() })
    .from(jobRun)
    .where(and(eq(jobRun.runnerId, stored.id), isNull(jobRun.endedAt)));
  const agents = stored.agents.filter((agent) => !skipAgents.includes(agent));
  if ((busy?.runs ?? 0) >= stored.slots || agents.length === 0) {
    return { status: 'nothing' };
  }
  const found = await nextJob(
    tx,
    await takerOf(tx, { ...stored, agents }),
    exclude,
  );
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
      queuedAt: found.queuedAt,
      startedAt: at,
      leaseExpiresAt: leaseEnd(at),
    })
    .returning({ id: jobRun.id, attempt: jobRun.attempt });
  if (created === undefined) throw new Error('No run created');
  return { status: 'claimed', run: claimedRun(created, found) };
}
