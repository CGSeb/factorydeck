import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { errorCode } from '../cli-ingest/store-batch.ts';
import type { Database } from '../db/client.ts';
import {
  gitHostIssue,
  gitHostMilestone,
  gitHostProject,
  project,
  projectRule,
  trackerConnection,
} from '../db/schema.ts';
import { LOCK_KEY } from '../ingest/lock.ts';
import type { Transaction } from '../ingest/store.ts';
import { threadPattern } from '../roles/default-work-items.ts';
import { WORK_ITEM_KIND } from '../roles/project-rules.ts';
import { PROJECT_LOCK } from '../team/remove-project.ts';
import type { ProjectRef } from './connection-types.ts';
import {
  type StoredProjectTracker,
  type TrackerSetting,
  findTracker,
  hasOpenJobs,
  settingOf,
  trackerChanged,
} from './project-tracker-read.ts';

const FOREIGN_KEY_VIOLATION = '23503';

export type NewProjectTracker =
  | { connection: null }
  | {
      connection: number;
      team: string | null;
      project: { id: string; name: string } | null;
      label: string | null;
      token: { ciphertext: string; by: number } | null | 'keep';
    };

export type SaveTrackerResult =
  'saved' | 'missing' | 'jobs-running' | 'connection-missing';

export interface ProjectTrackerStore {
  find: (id: number) => Promise<StoredProjectTracker | undefined>;
  hasOpenJobs: (id: number) => Promise<boolean>;
  save: (id: number, tracker: NewProjectTracker) => Promise<SaveTrackerResult>;
  using: (connection: number) => Promise<ProjectRef[]>;
  onDefaultTeam: (connection: number) => Promise<ProjectRef[]>;
}

async function defaultScopeOf(
  tx: Transaction,
  connection: number,
): Promise<string | undefined> {
  const [found] = await tx
    .select({ defaultScope: trackerConnection.defaultScope })
    .from(trackerConnection)
    .where(eq(trackerConnection.id, connection))
    .limit(1);
  return found?.defaultScope;
}

function columnsOf(tracker: NewProjectTracker, at: Date) {
  if (tracker.connection === null) {
    return {
      trackerConnectionId: null,
      trackerTeam: null,
      trackerProjectId: null,
      trackerProjectName: null,
      trackerLabel: null,
      trackerTokenCiphertext: null,
      trackerTokenSetAt: null,
      trackerTokenSetBy: null,
    };
  }
  const { token } = tracker;
  return {
    trackerConnectionId: tracker.connection,
    trackerTeam: tracker.team,
    trackerProjectId: tracker.project?.id ?? null,
    trackerProjectName: tracker.project?.name ?? null,
    trackerLabel: tracker.label,
    ...(token === 'keep'
      ? {}
      : token === null
        ? {
            trackerTokenCiphertext: null,
            trackerTokenSetAt: null,
            trackerTokenSetBy: null,
          }
        : {
            trackerTokenCiphertext: token.ciphertext,
            trackerTokenSetAt: at,
            trackerTokenSetBy: token.by,
          }),
  };
}

async function forgetTrackerData(tx: Transaction, remote: string) {
  await tx.delete(gitHostIssue).where(eq(gitHostIssue.remote, remote));
  await tx.delete(gitHostMilestone).where(eq(gitHostMilestone.remote, remote));
  await tx
    .update(gitHostProject)
    .set({ syncedFrom: null, trackerUnclosed: [] })
    .where(eq(gitHostProject.remote, remote));
}

async function settingTo(
  tx: Transaction,
  tracker: NewProjectTracker,
): Promise<TrackerSetting | undefined> {
  if (tracker.connection === null) {
    return {
      connection: null,
      effectiveTeam: null,
      project: null,
      label: null,
    };
  }
  const defaultScope = await defaultScopeOf(tx, tracker.connection);
  if (defaultScope === undefined) return undefined;
  return {
    connection: tracker.connection,
    effectiveTeam: tracker.team ?? defaultScope,
    project: tracker.project?.id ?? null,
    label: tracker.label,
  };
}

async function followTeam(
  tx: Transaction,
  id: number,
  from: string | null,
  to: string | null,
): Promise<void> {
  if (from === to) return;
  await tx
    .update(projectRule)
    .set({ pattern: threadPattern(to) })
    .where(
      and(
        eq(projectRule.projectId, id),
        eq(projectRule.kind, WORK_ITEM_KIND),
        inArray(projectRule.source, ['description', 'title']),
        eq(projectRule.pattern, threadPattern(from)),
      ),
    );
}

const CHANGED = {
  trackerChanges: sql`${project.trackerChanges} + 1`,
  autoMilestone: null,
};

async function saveTracker(
  tx: Transaction,
  id: number,
  tracker: NewProjectTracker,
  at: Date,
): Promise<SaveTrackerResult> {
  await tx.execute(sql`select pg_advisory_xact_lock(${PROJECT_LOCK})`);
  await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`);
  const stored = await findTracker(tx, id);
  if (stored === undefined) return 'missing';
  const next = await settingTo(tx, tracker);
  if (next === undefined) return 'connection-missing';
  const before = settingOf(stored);
  const changed = trackerChanged(before, next);
  if (changed && (await hasOpenJobs(tx, id))) return 'jobs-running';
  await tx
    .update(project)
    .set({ ...columnsOf(tracker, at), ...(changed ? CHANGED : {}) })
    .where(eq(project.id, id));
  await followTeam(tx, id, before.effectiveTeam, next.effectiveTeam);
  if (changed) await forgetTrackerData(tx, stored.remote);
  return 'saved';
}

async function projectsWhere(
  db: Database,
  connection: number,
  ownTeamOnly: boolean,
): Promise<ProjectRef[]> {
  return db
    .select({ slug: project.slug, name: project.name })
    .from(project)
    .where(
      and(
        eq(project.trackerConnectionId, connection),
        ownTeamOnly ? isNull(project.trackerTeam) : undefined,
      ),
    );
}

export function projectTrackerStore(
  db: Database,
  now: () => Date = () => new Date(),
): ProjectTrackerStore {
  return {
    find: (id) => findTracker(db, id),
    hasOpenJobs: (id) => hasOpenJobs(db, id),
    save: async (id, tracker) => {
      try {
        return await db.transaction((tx) =>
          saveTracker(tx, id, tracker, now()),
        );
      } catch (error) {
        if (errorCode(error) === FOREIGN_KEY_VIOLATION) {
          return 'connection-missing';
        }
        throw error;
      }
    },
    using: (connection) => projectsWhere(db, connection, false),
    onDefaultTeam: (connection) => projectsWhere(db, connection, true),
  };
}
