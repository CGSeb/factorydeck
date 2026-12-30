import { and, count, eq, inArray, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  gitHostIssue,
  gitHostMilestone,
  gitHostProject,
  gitHostRequest,
  gitHostRun,
  project,
} from '../db/schema.ts';
import { LOCK_KEY } from '../db/locks.ts';
import { compareReferences, referenceOf } from '../issues/reference.ts';
import { queueCollectedFacts } from '../notifications/collected.ts';
import { saveBlockers } from './blocker-store.ts';
import type { ReadBlockers } from './blockers.ts';
import type { Transaction } from '../db/transaction.ts';
import { replaceMilestones } from './milestone-store.ts';
import type { ProjectOutcomeSettings } from './outcome-settings.ts';
import { saveChanges } from './changes-store.ts';
import type { Changes } from './parse.ts';
import type { StageLabels } from './outcome.ts';
import type { CollectedIssue, GitHostName, MilestoneRecord } from './types.ts';

const RUN_ID = 'git-host';

export interface ProjectState {
  gitHost: GitHostName | null;
  repository: string | null;
  syncedFrom: Date | null;
  outcomeSettings: boolean;
  historyRead: boolean;
  fixRead: boolean;
  stateEventsRead: boolean;
  bodyClosesRead: boolean;
  milestonesRead: boolean;
  assigneesRead: boolean;
  blockersRead: boolean;
  readyRead: boolean;
  reportTextsRead: boolean;
  flowHistoryRead: boolean;
  stageLabels: StageLabels | null;
}

function isGitHost(value: string | null): value is GitHostName {
  return value === 'github' || value === 'gitlab';
}

export async function projectState(
  db: Database,
  remote: string,
): Promise<ProjectState | undefined> {
  const [row] = await db
    .select()
    .from(gitHostProject)
    .where(eq(gitHostProject.remote, remote));
  if (row === undefined) return undefined;
  return {
    gitHost: isGitHost(row.gitHost) ? row.gitHost : null,
    repository: row.repository,
    syncedFrom: row.syncedFrom,
    outcomeSettings: row.stageLabels !== null,
    historyRead: row.historyRead,
    fixRead: row.fixRead,
    stateEventsRead: row.stateEventsRead,
    bodyClosesRead: row.bodyClosesRead,
    milestonesRead: row.milestonesRead,
    assigneesRead: row.assigneesRead,
    blockersRead: row.blockersRead,
    readyRead: row.readyRead,
    reportTextsRead: row.reportTextsRead,
    flowHistoryRead: row.flowHistoryRead,
    stageLabels: row.stageLabels,
  };
}

export function issueRef(issue: CollectedIssue): string {
  return issue.number === null ? issue.ref : referenceOf(issue.number);
}

export async function openIssueRefs(
  db: Database,
  remote: string,
): Promise<string[]> {
  const rows = await db
    .select({ ref: gitHostIssue.ref })
    .from(gitHostIssue)
    .where(
      and(eq(gitHostIssue.remote, remote), eq(gitHostIssue.state, 'open')),
    );
  return rows.map((row) => row.ref).sort(compareReferences);
}

export async function pendingRequests(
  db: Database,
  remote: string,
): Promise<number[]> {
  const rows = await db
    .select({ number: gitHostRequest.number })
    .from(gitHostRequest)
    .where(
      and(
        eq(gitHostRequest.remote, remote),
        eq(gitHostRequest.state, 'open'),
        eq(gitHostRequest.checks, 'pending'),
      ),
    );
  return rows.map((row) => row.number).sort((a, b) => a - b);
}

export async function lockedRemote(
  tx: Transaction,
  remote: string,
  tokenRemovals?: number,
  trackerChanges?: number,
): Promise<boolean> {
  await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`);
  const [found] = await tx
    .select({ projects: count() })
    .from(project)
    .where(
      and(
        eq(project.remote, remote),
        tokenRemovals === undefined
          ? undefined
          : eq(project.tokenRemovals, tokenRemovals),
        trackerChanges === undefined
          ? undefined
          : eq(project.trackerChanges, trackerChanges),
      ),
    );
  return (found?.projects ?? 0) > 0;
}

export async function forgetGitHostData(
  tx: Transaction,
  remotes: string[],
): Promise<void> {
  if (remotes.length === 0) return;
  await tx.delete(gitHostIssue).where(inArray(gitHostIssue.remote, remotes));
  await tx
    .delete(gitHostRequest)
    .where(inArray(gitHostRequest.remote, remotes));
  await tx
    .delete(gitHostMilestone)
    .where(inArray(gitHostMilestone.remote, remotes));
  await tx
    .delete(gitHostProject)
    .where(inArray(gitHostProject.remote, remotes));
}

export interface Success {
  gitHost: GitHostName;
  repository: string;
  startedAt: Date;
  replace: boolean;
  changes: Changes;
  milestones: MilestoneRecord[];
  blockers: ReadBlockers | null;
  settings: ProjectOutcomeSettings;
  trackerChanges?: number;
  now?: Date;
}

async function previousSyncedFrom(
  tx: Transaction,
  remote: string,
): Promise<Date | null> {
  const [row] = await tx
    .select({ syncedFrom: gitHostProject.syncedFrom })
    .from(gitHostProject)
    .where(eq(gitHostProject.remote, remote));
  return row?.syncedFrom ?? null;
}

function savedState(
  gitHost: GitHostName,
  repository: string,
  startedAt: Date,
  settings: ProjectOutcomeSettings,
) {
  return {
    gitHost,
    repository,
    syncedFrom: startedAt,
    error: null,
    errorGitHost: null,
    errorTracker: null,
    stageLabels: settings.labels,
    autoMerge: settings.autoMerge,
    bugLabel: settings.bugLabel,
    agent: settings.agent,
    roleAgents: settings.roleAgents,
    parallelWorkers: settings.parallelWorkers,
    mergeMethod: settings.mergeMethod,
    trackerKind: settings.tracker.kind,
    trackerTeam: settings.tracker.team,
    trackerProject: settings.tracker.project,
    trackerLabel: settings.tracker.label,
    trackerDone: settings.tracker.done,
    historyRead: true,
    fixRead: true,
    stateEventsRead: true,
    bodyClosesRead: true,
    milestonesRead: true,
    assigneesRead: true,
    blockersRead: true,
    readyRead: true,
    reportTextsRead: true,
    flowHistoryRead: true,
  };
}

export async function saveSuccess(
  db: Database,
  remote: string,
  {
    gitHost,
    repository,
    startedAt,
    replace,
    changes,
    milestones,
    blockers,
    settings,
    trackerChanges,
    now = new Date(),
  }: Success,
): Promise<void> {
  await db.transaction(async (tx) => {
    if (!(await lockedRemote(tx, remote, undefined, trackerChanges))) return;
    const syncedFrom = await previousSyncedFrom(tx, remote);
    if (replace) await forgetGitHostData(tx, [remote]);
    await saveChanges(tx, remote, changes, settings.labels);
    await replaceMilestones(tx, remote, milestones);
    await saveBlockers(tx, remote, blockers);
    const state = savedState(gitHost, repository, startedAt, settings);
    await tx
      .insert(gitHostProject)
      .values({ remote, ...state })
      .onConflictDoUpdate({ target: gitHostProject.remote, set: state });
    await queueCollectedFacts(tx, {
      remote,
      gitHost,
      replace,
      startedAt,
      previousSyncedFrom: syncedFrom,
      now,
      autoMerge: settings.autoMerge,
      bugLabel: settings.bugLabel,
      labels: settings.labels,
    });
  });
}

export async function forgetFailure(
  tx: Transaction,
  remote: string,
): Promise<void> {
  await tx
    .update(gitHostProject)
    .set({ error: null, errorGitHost: null, errorTracker: null })
    .where(eq(gitHostProject.remote, remote));
}

export async function saveRunFinished(db: Database, at: Date): Promise<void> {
  await db
    .insert(gitHostRun)
    .values({ id: RUN_ID, finishedAt: at })
    .onConflictDoUpdate({ target: gitHostRun.id, set: { finishedAt: at } });
}

export async function runFinishedAt(db: Database): Promise<Date | null> {
  const [row] = await db
    .select()
    .from(gitHostRun)
    .where(eq(gitHostRun.id, RUN_ID));
  return row?.finishedAt ?? null;
}
