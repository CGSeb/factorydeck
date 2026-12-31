import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  gitHostIssue,
  gitHostMilestone,
  gitHostProject,
  gitHostRequest,
  job,
  project,
} from '../db/schema.ts';
import { kindOf } from '../git-host/kind.ts';
import { type RequestRow, outcomeOf } from '../git-host/query.ts';
import { storedRequestColumns } from '../git-host/request-texts.ts';
import type { IssueStage } from '../git-host/types.ts';
import type { Transaction } from '../db/transaction.ts';
import { hasEffectiveToken } from '../team/effective-token.ts';
import { PROJECT_LOCK } from '../team/remove-project.ts';
import { DEFAULT_AGENT } from './agent-name.ts';
import { jobFacts } from './dispatch-jobs.ts';
import {
  type DispatchIssue,
  dispatchCandidates,
  enteredReady,
  maxRunningOf,
} from './dispatch-candidates.ts';
import { OPEN_STATES } from './job-types.ts';

const NOT_WAITING_STAGES: ReadonlySet<IssueStage> = new Set<IssueStage>([
  'merged',
  'merged-by-person',
  'merged-after-person',
  'closed',
]);

type ProjectRow = { hasToken: boolean } & Pick<
  typeof project.$inferSelect,
  | 'id'
  | 'slug'
  | 'remote'
  | 'autoBuild'
  | 'autoFix'
  | 'autoMilestone'
  | 'maxRunning'
  | 'runnerLabels'
  | 'priorityLabels'
  | 'model'
  | 'effort'
>;

type HostRow = typeof gitHostProject.$inferSelect;

async function lockedProject(
  tx: Transaction,
  id: number,
): Promise<ProjectRow | undefined> {
  await tx.execute(sql`select pg_advisory_xact_lock_shared(${PROJECT_LOCK})`);
  const [row] = await tx
    .select({
      id: project.id,
      slug: project.slug,
      remote: project.remote,
      autoBuild: project.autoBuild,
      autoFix: project.autoFix,
      autoMilestone: project.autoMilestone,
      maxRunning: project.maxRunning,
      runnerLabels: project.runnerLabels,
      priorityLabels: project.priorityLabels,
      model: project.model,
      effort: project.effort,
      hasToken: hasEffectiveToken,
    })
    .from(project)
    .where(eq(project.id, id))
    // A stronger lock would block the foreign key check of a person's job insert, and deadlock with it.
    .for('no key update');
  return row;
}

async function collectedHost(
  tx: Transaction,
  remote: string,
): Promise<HostRow | undefined> {
  const [row] = await tx
    .select()
    .from(gitHostProject)
    .where(eq(gitHostProject.remote, remote));
  if (row === undefined || row.syncedFrom === null || row.error !== null) {
    return undefined;
  }
  return row;
}

async function autoJobsOpen(tx: Transaction, id: number): Promise<number> {
  const [row] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(job)
    .where(
      and(
        eq(job.projectId, id),
        eq(job.auto, true),
        inArray(job.state, [...OPEN_STATES]),
      ),
    );
  return row?.count ?? 0;
}

async function milestoneIds(
  tx: Transaction,
  remote: string,
  title: string | null,
): Promise<ReadonlySet<number> | null> {
  if (title === null) return null;
  const rows = await tx
    .select({ id: gitHostMilestone.id })
    .from(gitHostMilestone)
    .where(
      and(
        eq(gitHostMilestone.remote, remote),
        eq(gitHostMilestone.title, title),
      ),
    );
  return new Set(rows.map((row) => row.id));
}

async function storedRefs(
  tx: Transaction,
  remote: string,
  refs: readonly string[],
): Promise<ReadonlySet<string>> {
  if (refs.length === 0) return new Set();
  const rows = await tx
    .select({ ref: gitHostIssue.ref })
    .from(gitHostIssue)
    .where(
      and(
        eq(gitHostIssue.remote, remote),
        inArray(gitHostIssue.ref, [...refs]),
      ),
    );
  return new Set(rows.map((row) => row.ref));
}

async function openIssues(tx: Transaction, target: ProjectRow) {
  const [issues, requests] = await Promise.all([
    tx
      .select()
      .from(gitHostIssue)
      .where(
        and(
          eq(gitHostIssue.remote, target.remote),
          eq(gitHostIssue.state, 'open'),
        ),
      ),
    tx
      .select(storedRequestColumns)
      .from(gitHostRequest)
      .where(eq(gitHostRequest.remote, target.remote)),
  ]);
  const closing = new Map<string, RequestRow[]>();
  for (const request of requests) {
    for (const ref of request.closes) {
      const row: RequestRow = { ...request, project: target.slug };
      closing.set(ref, [...(closing.get(ref) ?? []), row]);
    }
  }
  return { issues, closing };
}

async function dispatchIssues(
  tx: Transaction,
  target: ProjectRow,
  host: HostRow,
): Promise<DispatchIssue[]> {
  const { issues, closing } = await openIssues(tx, target);
  const state = { stageLabels: host.stageLabels, autoMerge: host.autoMerge };
  const stages = new Map(
    issues.map((issue) => [
      issue.ref,
      outcomeOf(
        { ...issue, project: target.slug },
        closing.get(issue.ref) ?? [],
        state,
      ).stage,
    ]),
  );
  const blockers = [...new Set(issues.flatMap((issue) => issue.blockedBy))];
  const stored = await storedRefs(tx, target.remote, blockers);
  const waitsOn = (ref: string): boolean => {
    if (!stored.has(ref)) return true;
    const stage = stages.get(ref);
    return stage !== undefined && !NOT_WAITING_STAGES.has(stage);
  };
  const jobs = await jobFacts(tx, target.id);
  return issues.map((issue) => ({
    reference: issue.ref,
    title: issue.title,
    labels: issue.labels.map((label) => label.name),
    kind: kindOf(issue, host.bugLabel),
    ready: stages.get(issue.ref) === 'ready',
    waiting: issue.blockedBy.some(waitsOn),
    milestone: issue.milestone,
    enteredReady: enteredReady(issue.ready, issue.createdAt),
    hasOpenJob: jobs.open.has(issue.ref),
    lastEnded: jobs.lastEnded.get(issue.ref) ?? null,
  }));
}

async function queue(
  tx: Transaction,
  target: ProjectRow,
  host: HostRow,
  { slots, at }: { slots: number; at: Date },
): Promise<number> {
  const candidates = dispatchCandidates(
    await dispatchIssues(tx, target, host),
    {
      autoBuild: target.autoBuild,
      autoFix: target.autoFix,
      milestoneIds: await milestoneIds(tx, target.remote, target.autoMilestone),
      priorityLabels: target.priorityLabels,
    },
  );
  let queued = 0;
  for (const candidate of candidates) {
    if (queued >= slots) break;
    const created = await tx
      .insert(job)
      .values({
        projectId: target.id,
        issueRef: candidate.reference,
        agent: host.agent ?? DEFAULT_AGENT,
        roleAgents: host.roleAgents,
        kind: candidate.kind,
        runsOn: target.runnerLabels,
        model: target.model,
        effort: target.effort,
        auto: true,
        state: 'queued',
        createdBy: null,
        createdAt: at,
        queuedAt: at,
      })
      .onConflictDoNothing()
      .returning({ id: job.id });
    queued += created.length;
  }
  return queued;
}

function dispatched(target: ProjectRow): boolean {
  return (target.autoBuild || target.autoFix) && target.hasToken;
}

export async function dispatchProject(
  db: Database,
  id: number,
  at: Date = new Date(),
): Promise<number> {
  return db.transaction(async (tx) => {
    const target = await lockedProject(tx, id);
    if (target === undefined || !dispatched(target)) return 0;
    const host = await collectedHost(tx, target.remote);
    if (host === undefined) return 0;
    const limit = maxRunningOf(target.maxRunning, host.parallelWorkers);
    const slots = limit - (await autoJobsOpen(tx, target.id));
    if (slots <= 0) return 0;
    return queue(tx, target, host, { slots, at });
  });
}

export async function dispatchAll(
  db: Database,
  now: () => Date = () => new Date(),
): Promise<void> {
  const rows = await db
    .select({ id: project.id })
    .from(project)
    .where(or(eq(project.autoBuild, true), eq(project.autoFix, true)))
    .orderBy(project.id);
  const errors: Error[] = [];
  for (const row of rows) {
    await dispatchProject(db, row.id, now()).catch((error: unknown) => {
      errors.push(
        error instanceof Error ? error : new Error('Automatic dispatch failed'),
      );
    });
  }
  const [first] = errors;
  if (first !== undefined) throw first;
}
