import { and, asc, eq, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { project, projectRule, trackerConnection } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import {
  type RoleRule,
  WORK_ITEM_SOURCES,
  type WorkItemRule,
  type WorkItemSource,
  type WorkflowConfig,
} from './config.ts';
import {
  DEFAULT_ROLE_RULES,
  type StoredRoleRule,
  compiledRoleRule,
} from './default-roles.ts';
import {
  type StoredWorkItemRule,
  compiledWorkItemRule,
  defaultWorkItemRules,
} from './default-work-items.ts';

export const ROLE_KIND = 'role';
export const WORK_ITEM_KIND = 'work_item';

export interface RuleStore<T> {
  rules: (projectId: number) => Promise<T[] | undefined>;
  replace: (projectId: number, rules: readonly T[]) => Promise<T[] | undefined>;
  builtIn: (projectId: number) => Promise<T[]>;
}

export type RoleRuleStore = RuleStore<StoredRoleRule>;
export type WorkItemRuleStore = RuleStore<StoredWorkItemRule>;

interface RuleRow {
  name: string | null;
  description: string | null;
  agentType: string | null;
  source: string | null;
  pattern: string | null;
}

interface RuleKind<T> {
  kind: string;
  columns: (rule: T) => Partial<RuleRow>;
  of: (row: RuleRow) => T;
}

const ruleColumns = {
  name: projectRule.name,
  description: projectRule.description,
  agentType: projectRule.agentType,
  source: projectRule.source,
  pattern: projectRule.pattern,
};

function isSource(value: string | null): value is WorkItemSource {
  return WORK_ITEM_SOURCES.some((source) => source === value);
}

const ROLE_RULES: RuleKind<StoredRoleRule> = {
  kind: ROLE_KIND,
  columns: ({ name, description, agentType }) => ({
    name,
    description,
    agentType,
  }),
  of: (row) => ({
    name: row.name ?? '',
    description: row.description,
    agentType: row.agentType,
  }),
};

const WORK_ITEM_RULES: RuleKind<StoredWorkItemRule> = {
  kind: WORK_ITEM_KIND,
  columns: ({ from, pattern }) => ({ source: from, pattern }),
  of: (row) => ({
    from: isSource(row.source) ? row.source : 'title',
    pattern: row.pattern ?? '',
  }),
};

async function insertRules<T>(
  tx: Database | Transaction,
  { kind, columns }: RuleKind<T>,
  projectId: number,
  rules: readonly T[],
): Promise<void> {
  if (rules.length === 0) return;
  await tx.insert(projectRule).values(
    rules.map((rule, position) => ({
      projectId,
      kind,
      position,
      ...columns(rule),
    })),
  );
}

async function rulesOf<T>(
  db: Database | Transaction,
  { kind, of }: RuleKind<T>,
  projectId: number,
): Promise<T[]> {
  const rows = await db
    .select(ruleColumns)
    .from(projectRule)
    .where(
      and(eq(projectRule.projectId, projectId), eq(projectRule.kind, kind)),
    )
    .orderBy(asc(projectRule.position));
  return rows.map(of);
}

function ruleStore<T>(
  db: Database,
  ruleKind: RuleKind<T>,
  builtIn: (projectId: number) => Promise<T[]>,
): RuleStore<T> {
  return {
    rules: async (projectId) => {
      const [found] = await db
        .select({ id: project.id })
        .from(project)
        .where(eq(project.id, projectId))
        .limit(1);
      return found === undefined ? undefined : rulesOf(db, ruleKind, projectId);
    },
    replace: (projectId, rules) =>
      db.transaction(async (tx) => {
        const [found] = await tx
          .select({ id: project.id })
          .from(project)
          .where(eq(project.id, projectId))
          .for('update');
        if (found === undefined) return undefined;
        await tx
          .delete(projectRule)
          .where(
            and(
              eq(projectRule.projectId, projectId),
              eq(projectRule.kind, ruleKind.kind),
            ),
          );
        await insertRules(tx, ruleKind, projectId, rules);
        return rulesOf(tx, ruleKind, projectId);
      }),
    builtIn,
  };
}

export function roleRuleStore(db: Database): RoleRuleStore {
  return ruleStore(db, ROLE_RULES, () =>
    Promise.resolve(DEFAULT_ROLE_RULES.map((rule) => ({ ...rule }))),
  );
}

export async function rulesWithBuiltIn<T>(
  store: RuleStore<T>,
  projectId: number,
): Promise<{ rules: T[]; builtIn: T[] } | undefined> {
  const rules = await store.rules(projectId);
  if (rules === undefined) return undefined;
  return { rules, builtIn: await store.builtIn(projectId) };
}

const teamColumns = {
  team: project.trackerTeam,
  defaultScope: trackerConnection.defaultScope,
};

function teamOf({
  team,
  defaultScope,
}: {
  team: string | null;
  defaultScope: string | null;
}): string | null {
  return defaultScope === null ? null : (team ?? defaultScope);
}

async function effectiveTeam(
  db: Database,
  projectId: number,
): Promise<string | null> {
  const [found] = await db
    .select(teamColumns)
    .from(project)
    .leftJoin(
      trackerConnection,
      eq(trackerConnection.id, project.trackerConnectionId),
    )
    .where(eq(project.id, projectId))
    .limit(1);
  return found === undefined ? null : teamOf(found);
}

export function workItemRuleStore(db: Database): WorkItemRuleStore {
  return ruleStore(db, WORK_ITEM_RULES, async (projectId) =>
    defaultWorkItemRules(await effectiveTeam(db, projectId)),
  );
}

export interface ProjectRules {
  roles: Map<string, RoleRule[]>;
  workItems: Map<string, WorkItemRule[]>;
}

const BUILT_IN_ROLES: readonly RoleRule[] =
  DEFAULT_ROLE_RULES.map(compiledRoleRule);

export async function rulesByProject(db: Database): Promise<ProjectRules> {
  const rows = await db
    .select({
      slug: project.slug,
      kind: projectRule.kind,
      ...ruleColumns,
      ...teamColumns,
    })
    .from(project)
    .leftJoin(
      trackerConnection,
      eq(trackerConnection.id, project.trackerConnectionId),
    )
    .leftJoin(projectRule, eq(projectRule.projectId, project.id))
    .orderBy(
      asc(project.slug),
      asc(projectRule.kind),
      asc(projectRule.position),
    );
  const roles = new Map<string, RoleRule[]>();
  const workItems = new Map<string, WorkItemRule[]>();
  const teams = new Map<string, string | null>();
  for (const row of rows) {
    const projectRoles = roles.get(row.slug) ?? [];
    const projectWorkItems = workItems.get(row.slug) ?? [];
    if (row.kind === ROLE_KIND) {
      projectRoles.push(compiledRoleRule(ROLE_RULES.of(row)));
    } else if (row.kind === WORK_ITEM_KIND && row.source !== 'marker') {
      projectWorkItems.push(compiledWorkItemRule(WORK_ITEM_RULES.of(row)));
    }
    roles.set(row.slug, projectRoles);
    workItems.set(row.slug, projectWorkItems);
    teams.set(row.slug, teamOf(row));
  }
  for (const added of roles.values()) added.push(...BUILT_IN_ROLES);
  for (const [slug, added] of workItems) {
    added.push(
      ...defaultWorkItemRules(teams.get(slug) ?? null).map(
        compiledWorkItemRule,
      ),
    );
  }
  return { roles, workItems };
}

export async function withProjectRules(
  db: Database,
  config: WorkflowConfig,
): Promise<WorkflowConfig> {
  const { roles, workItems } = await rulesByProject(db);
  return { ...config, projectRoles: roles, projectWorkItems: workItems };
}

export async function roleOrder(
  db: Database,
  slug: string | undefined,
): Promise<string[]> {
  const rows = await db
    .select({ name: projectRule.name })
    .from(projectRule)
    .innerJoin(project, eq(project.id, projectRule.projectId))
    .where(
      and(
        eq(projectRule.kind, ROLE_KIND),
        slug === undefined ? sql`true` : eq(project.slug, slug),
      ),
    )
    .orderBy(asc(project.name), asc(project.slug), asc(projectRule.position));
  return [
    ...new Set([
      ...DEFAULT_ROLE_RULES.map(({ name }) => name),
      ...rows.flatMap(({ name }) => (name === null ? [] : [name])),
    ]),
  ];
}
