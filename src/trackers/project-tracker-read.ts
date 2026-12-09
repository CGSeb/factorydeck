import { and, eq, inArray } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  account,
  gitHostProject,
  job,
  project,
  trackerConnection,
} from '../db/schema.ts';
import type { StageLabels } from '../git-host/outcome.ts';
import { OPEN_STATES } from '../runners/job-types.ts';
import { NO_FACTORY_TRACKER } from './factory-tracker.ts';
import { type TrackerKind, trackerKindOf } from './connection-types.ts';
import type {
  ProjectTracker,
  ProjectTrackerFactory,
} from './project-tracker-types.ts';

export interface StoredProjectTracker {
  id: number;
  remote: string;
  connection: {
    id: number;
    name: string;
    kind: TrackerKind;
    site: string;
    email: string | null;
    defaultScope: string;
    tokenCiphertext: string;
    tokenSetAt: Date;
  } | null;
  team: string | null;
  project: { id: string; name: string } | null;
  label: string | null;
  ownToken: {
    ciphertext: string;
    setAt: Date;
    setBy: { id: number; name: string } | null;
  } | null;
  factory: ProjectTrackerFactory | null;
  unclosed: string[];
}

export interface TrackerSetting {
  connection: number | null;
  effectiveTeam: string | null;
  project: string | null;
  label: string | null;
}

export function settingOf(stored: StoredProjectTracker): TrackerSetting {
  const { connection } = stored;
  return {
    connection: connection?.id ?? null,
    effectiveTeam:
      connection === null ? null : (stored.team ?? connection.defaultScope),
    project: stored.project?.id ?? null,
    label: stored.label,
  };
}

export function trackerChanged(
  stored: TrackerSetting,
  next: TrackerSetting,
): boolean {
  return (
    stored.connection !== next.connection ||
    stored.effectiveTeam !== next.effectiveTeam ||
    stored.project !== next.project ||
    stored.label !== next.label
  );
}

export function projectTrackerOf(
  stored: StoredProjectTracker,
  refreshSeconds: number,
): ProjectTracker {
  const { connection, ownToken } = stored;
  return {
    status: 'ok',
    refreshSeconds,
    connection:
      connection === null
        ? null
        : {
            id: connection.id,
            name: connection.name,
            kind: connection.kind,
            site: connection.site,
          },
    team: stored.team,
    effectiveTeam: settingOf(stored).effectiveTeam,
    project: stored.project,
    label: stored.label,
    ownToken:
      ownToken === null
        ? null
        : { setAt: ownToken.setAt.toISOString(), setBy: ownToken.setBy },
    factory: stored.factory,
    unclosed: connection?.kind === 'jira' ? stored.unclosed : [],
  };
}

const COLUMNS = {
  id: project.id,
  remote: project.remote,
  team: project.trackerTeam,
  projectId: project.trackerProjectId,
  projectName: project.trackerProjectName,
  label: project.trackerLabel,
  tokenCiphertext: project.trackerTokenCiphertext,
  tokenSetAt: project.trackerTokenSetAt,
  setById: account.id,
  setByName: account.name,
  connection: {
    id: trackerConnection.id,
    name: trackerConnection.name,
    kind: trackerConnection.kind,
    site: trackerConnection.site,
    email: trackerConnection.email,
    defaultScope: trackerConnection.defaultScope,
    tokenCiphertext: trackerConnection.tokenCiphertext,
    tokenSetAt: trackerConnection.tokenSetAt,
  },
  stageLabels: gitHostProject.stageLabels,
  unclosed: gitHostProject.trackerUnclosed,
  factory: {
    kind: gitHostProject.trackerKind,
    team: gitHostProject.trackerTeam,
    project: gitHostProject.trackerProject,
    label: gitHostProject.trackerLabel,
    done: gitHostProject.trackerDone,
  },
};

interface Row {
  tokenCiphertext: string | null;
  tokenSetAt: Date | null;
  setById: number | null;
  setByName: string | null;
  stageLabels: StageLabels | null;
  factory: Omit<ProjectTrackerFactory, 'states'> | null;
}

function ownTokenOf(row: Row): StoredProjectTracker['ownToken'] {
  if (row.tokenCiphertext === null || row.tokenSetAt === null) return null;
  return {
    ciphertext: row.tokenCiphertext,
    setAt: row.tokenSetAt,
    setBy:
      row.setById === null || row.setByName === null
        ? null
        : { id: row.setById, name: row.setByName },
  };
}

function factoryOf({
  stageLabels,
  factory,
}: Row): ProjectTrackerFactory | null {
  if (stageLabels === null) return null;
  const state = (key: keyof StageLabels): string | null =>
    typeof stageLabels[key] === 'string' ? stageLabels[key] : null;
  return {
    ...(factory ?? NO_FACTORY_TRACKER),
    states: {
      ready: state('ready'),
      working: state('working'),
      needs_spec: state('needs_spec'),
      review: state('review'),
      blocked: state('blocked'),
    },
  };
}

export async function findTracker(
  db: Pick<Database, 'select'>,
  id: number,
): Promise<StoredProjectTracker | undefined> {
  const [row] = await db
    .select(COLUMNS)
    .from(project)
    .leftJoin(
      trackerConnection,
      eq(trackerConnection.id, project.trackerConnectionId),
    )
    .leftJoin(account, eq(account.id, project.trackerTokenSetBy))
    .leftJoin(gitHostProject, eq(gitHostProject.remote, project.remote))
    .where(eq(project.id, id))
    .limit(1);
  if (row === undefined) return undefined;
  const { connection } = row;
  return {
    id: row.id,
    remote: row.remote,
    connection:
      connection === null
        ? null
        : { ...connection, kind: trackerKindOf(connection.kind) },
    team: row.team,
    project:
      row.projectId === null || row.projectName === null
        ? null
        : { id: row.projectId, name: row.projectName },
    label: row.label,
    ownToken: ownTokenOf(row),
    factory: factoryOf(row),
    unclosed: row.unclosed ?? [],
  };
}

export async function hasOpenJobs(
  db: Pick<Database, 'select'>,
  id: number,
): Promise<boolean> {
  const [found] = await db
    .select({ id: job.id })
    .from(job)
    .where(and(eq(job.projectId, id), inArray(job.state, [...OPEN_STATES])))
    .limit(1);
  return found !== undefined;
}
