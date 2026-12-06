import { and, count, eq, isNotNull, ne, sql } from 'drizzle-orm';
import type { FieldError } from '../auth/types.ts';
import type { Database } from '../db/client.ts';
import {
  account,
  defaultGitHostToken,
  project,
  projectSession,
} from '../db/schema.ts';
import type { Transaction } from '../ingest/store.ts';
import {
  type AutomationContext,
  automationContext,
  automationOf,
  milestonesOf,
  saveAutomation,
  storedAutomation,
} from './project-automation.ts';
import {
  type AddProjectResult,
  type AutomationSettings,
  type DefaultTokensSet,
  type NewProject,
  type ProjectChangeFields,
  type ProjectChanges,
  type ProjectAutomation,
  type ProjectFields,
  type RemoveProjectResult,
  type RemotesNotAdded,
  type SourcedProject,
  type TeamProject,
  type UpdateProjectResult,
  NAME_LENGTH_ERROR,
  NAME_REQUIRED,
  NAME_TYPE_ERROR,
  NOT_A_REMOTE,
} from './project-types.ts';
import {
  insertDefaultRoleRules,
  insertDefaultWorkItemRules,
} from '../roles/project-rules.ts';
import { cancelForRemoteChange } from '../runners/jobs.ts';
import { defaultTokenOfProject, effectiveToken } from './effective-token.ts';
import { gitHostOf, hostOf } from './git-host-token.ts';
import { remotesNotAdded } from './pending-remotes.ts';
import { byProjectOrder } from './project-order.ts';
import { freeSlug, parseRemote, slugBase } from './remote.ts';
import { PROJECT_LOCK, removeProject } from './remove-project.ts';

export const MAX_NAME_LENGTH = 80;

export interface ProjectStore {
  list: () => Promise<SourcedProject[]>;
  defaultTokens: () => Promise<DefaultTokensSet>;
  remotesNotAdded: () => Promise<RemotesNotAdded>;
  add: (fields: NewProject, by: number) => Promise<AddProjectResult>;
  update: (id: number, changes: ProjectChanges) => Promise<UpdateProjectResult>;
  remove: (id: number) => Promise<RemoveProjectResult>;
  automation: (id: number) => Promise<ProjectAutomation | undefined>;
  saveAutomation: (
    id: number,
    settings: AutomationSettings,
  ) => Promise<ProjectAutomation | undefined>;
}

export interface ProjectStoreOptions {
  removeLockTimeoutMs?: number;
}

type NameField = { ok: true; name: string } | ({ ok: false } & FieldError);

function nameOf(value: unknown, repository: string): NameField {
  if (value === undefined || value === null) {
    return { ok: true, name: repository.slice(0, MAX_NAME_LENGTH) };
  }
  if (typeof value !== 'string') {
    return { ok: false, error: NAME_TYPE_ERROR, field: 'name' };
  }
  const name = value.trim();
  if (name === '') {
    return { ok: true, name: repository.slice(0, MAX_NAME_LENGTH) };
  }
  if (name.length > MAX_NAME_LENGTH) {
    return { ok: false, error: NAME_LENGTH_ERROR, field: 'name' };
  }
  return { ok: true, name };
}

export function projectFields(body: Record<string, unknown>): ProjectFields {
  const remote = body['remote'];
  const parsed = typeof remote === 'string' ? parseRemote(remote) : undefined;
  if (parsed === undefined) {
    return { ok: false, error: NOT_A_REMOTE, field: 'remote' };
  }
  const name = nameOf(body['name'], parsed.repository);
  if (!name.ok) return name;
  return {
    ok: true,
    value: {
      name: name.name,
      remote: parsed.remote,
      slug: slugBase(parsed.repository),
    },
  };
}

export function projectChanges(
  body: Record<string, unknown>,
): ProjectChangeFields {
  const changes: ProjectChanges = {};
  if ('remote' in body) {
    const remote = body['remote'];
    const parsed = typeof remote === 'string' ? parseRemote(remote) : undefined;
    if (parsed === undefined) {
      return { ok: false, error: NOT_A_REMOTE, field: 'remote' };
    }
    changes.remote = parsed.remote;
  }
  if ('name' in body) {
    const value = body['name'];
    if (typeof value !== 'string') {
      return { ok: false, error: NAME_TYPE_ERROR, field: 'name' };
    }
    const name = value.trim();
    if (name === '') return { ok: false, error: NAME_REQUIRED, field: 'name' };
    if (name.length > MAX_NAME_LENGTH) {
      return { ok: false, error: NAME_LENGTH_ERROR, field: 'name' };
    }
    changes.name = name;
  }
  return { ok: true, value: changes };
}

function rowOf(row: typeof project.$inferSelect): TeamProject {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    remote: row.remote,
    createdAt: row.createdAt.toISOString(),
  };
}

async function sessionCounts(
  db: Database | Transaction,
): Promise<Map<string, number>> {
  const rows = await db
    .select({ project: projectSession.project, sessions: count() })
    .from(projectSession)
    .groupBy(projectSession.project);
  return new Map(rows.map((row) => [row.project, row.sessions]));
}

interface ProjectRow {
  row: typeof project.$inferSelect;
  setBy: string | null;
  defaultCiphertext: string | null;
}

function listedOf(
  { row, setBy, defaultCiphertext }: ProjectRow,
  counts: Map<string, number>,
  context: AutomationContext,
): SourcedProject {
  const tokenSet = row.tokenCiphertext !== null;
  const effective = effectiveToken({
    id: row.id,
    remote: row.remote,
    ciphertext: row.tokenCiphertext,
    defaultCiphertext,
    defaultRemovals: null,
  });
  return {
    ...rowOf(row),
    sessions: counts.get(row.slug) ?? 0,
    gitHost: gitHostOf(row.remote, row.gitHost),
    tokenSet,
    tokenSetAt: tokenSet ? (row.tokenSetAt?.toISOString() ?? null) : null,
    tokenSetBy: tokenSet && setBy !== null ? { name: setBy } : null,
    tokenSource: effective?.source ?? null,
    automation: automationOf(row, context),
    milestones: milestonesOf(row.remote, context),
  };
}

async function listedRows(
  db: Database | Transaction,
  rows: readonly ProjectRow[],
  at: Date,
): Promise<SourcedProject[]> {
  const counts = await sessionCounts(db);
  const remotes = rows.map(({ row }) => row.remote);
  const context = await automationContext(db, remotes, at);
  return rows.map((row) => listedOf(row, counts, context));
}

function projectRows(db: Database | Transaction) {
  return db
    .select({
      row: project,
      setBy: account.name,
      defaultCiphertext: defaultGitHostToken.tokenCiphertext,
    })
    .from(project)
    .leftJoin(account, eq(account.id, project.tokenSetBy))
    .leftJoin(defaultGitHostToken, defaultTokenOfProject);
}

function hostChanges(
  current: string,
  remote: string | undefined,
): Partial<typeof project.$inferInsert> {
  if (remote === undefined || hostOf(remote) === hostOf(current)) return {};
  return {
    gitHost: null,
    tokenCiphertext: null,
    tokenSetAt: null,
    tokenSetBy: null,
  };
}

async function updateProject(
  tx: Transaction,
  id: number,
  changes: ProjectChanges,
  at: Date,
): Promise<UpdateProjectResult> {
  await tx.execute(sql`select pg_advisory_xact_lock(${PROJECT_LOCK})`);
  const [current] = await tx
    .select({ id: project.id, remote: project.remote })
    .from(project)
    .where(eq(project.id, id))
    .limit(1);
  if (current === undefined) return { status: 'missing' };
  if (changes.remote !== undefined) {
    const [other] = await tx
      .select({ name: project.name })
      .from(project)
      .where(and(eq(project.remote, changes.remote), ne(project.id, id)))
      .limit(1);
    if (other !== undefined) return { status: 'exists', name: other.name };
  }
  if (changes.name !== undefined || changes.remote !== undefined) {
    await tx
      .update(project)
      .set({ ...changes, ...hostChanges(current.remote, changes.remote) })
      .where(eq(project.id, id));
  }
  if (changes.remote !== undefined && changes.remote !== current.remote) {
    await cancelForRemoteChange(tx, id, at);
  }
  const [row] = await projectRows(tx).where(eq(project.id, id));
  if (row === undefined) return { status: 'missing' };
  const [listed] = await listedRows(tx, [row], at);
  if (listed === undefined) return { status: 'missing' };
  return { status: 'updated', project: listed };
}

async function defaultTokensSet(db: Database): Promise<DefaultTokensSet> {
  const rows = await db
    .select({ host: defaultGitHostToken.host })
    .from(defaultGitHostToken)
    .where(isNotNull(defaultGitHostToken.tokenCiphertext));
  const stored = new Set(rows.map((row) => row.host));
  return {
    'github.com': stored.has('github.com'),
    'gitlab.com': stored.has('gitlab.com'),
  };
}

export function projectStore(
  db: Database,
  now: () => Date = () => new Date(),
  { removeLockTimeoutMs }: ProjectStoreOptions = {},
): ProjectStore {
  return {
    list: async () =>
      (await listedRows(db, await projectRows(db), now())).sort(byProjectOrder),
    defaultTokens: () => defaultTokensSet(db),
    automation: (id) => storedAutomation(db, id, now()),
    saveAutomation: (id, settings) =>
      db.transaction((tx) => saveAutomation(tx, id, settings, now())),
    update: (id, changes) =>
      db.transaction((tx) => updateProject(tx, id, changes, now())),
    remove: (id) => removeProject(db, id, now(), removeLockTimeoutMs),
    remotesNotAdded: () => remotesNotAdded(db),
    add: (fields, by) =>
      db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(${PROJECT_LOCK})`);
        const [existing] = await tx
          .select({ name: project.name })
          .from(project)
          .where(eq(project.remote, fields.remote))
          .limit(1);
        if (existing !== undefined) {
          return { status: 'exists', name: existing.name } as const;
        }
        const taken = await tx.select({ slug: project.slug }).from(project);
        const [row] = await tx
          .insert(project)
          .values({
            name: fields.name,
            slug: freeSlug(fields.slug, new Set(taken.map(({ slug }) => slug))),
            remote: fields.remote,
            createdAt: now(),
            createdBy: by,
          })
          .returning();
        if (row === undefined) throw new Error('Project not added');
        await insertDefaultRoleRules(tx, row.id);
        await insertDefaultWorkItemRules(tx, row.id);
        return { status: 'added', project: rowOf(row) } as const;
      }),
  };
}
