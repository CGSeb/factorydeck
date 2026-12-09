import { existsSync } from 'node:fs';
import { eq, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { project, rootRemote } from '../db/schema.ts';
import { fakeGitHostToken } from './fake-git-host.ts';
import { giveFakeToken } from './fake-git-host-token.ts';
import type { StoredRoleRule } from '../roles/default-roles.ts';
import type { StoredWorkItemRule } from '../roles/default-work-items.ts';
import {
  insertDefaultRoleRules,
  insertDefaultWorkItemRules,
  roleRuleStore,
  workItemRuleStore,
} from '../roles/project-rules.ts';
import {
  EXAMPLE_API,
  EXAMPLE_APP,
  EXAMPLE_APP_NAME,
  demoProjectRoot,
} from './sessions.ts';
import {
  EXAMPLE_TICKETS,
  EXAMPLE_TICKETS_NAME,
  linkDemoLinear,
} from './linear-demo.ts';
import { EXAMPLE_JIRA, EXAMPLE_JIRA_NAME, linkDemoJira } from './jira-demo.ts';

export const DEMO_PROJECTS = [
  {
    folder: EXAMPLE_APP,
    name: EXAMPLE_APP_NAME,
    slug: EXAMPLE_APP,
    remote: `github.com/example-org/${EXAMPLE_APP}`,
  },
  {
    folder: EXAMPLE_API,
    name: EXAMPLE_API,
    slug: EXAMPLE_API,
    remote: `gitlab.com/example-group/${EXAMPLE_API}`,
  },
  {
    folder: EXAMPLE_TICKETS,
    name: EXAMPLE_TICKETS_NAME,
    slug: EXAMPLE_TICKETS,
    remote: `github.com/example-org/${EXAMPLE_TICKETS}`,
  },
  {
    folder: EXAMPLE_JIRA,
    name: EXAMPLE_JIRA_NAME,
    slug: EXAMPLE_JIRA,
    remote: `github.com/example-org/${EXAMPLE_JIRA}`,
  },
] as const;

export async function recordDemoRemotes(
  db: Database,
  projects: string,
): Promise<void> {
  await db
    .insert(rootRemote)
    .values(
      DEMO_PROJECTS.map(({ folder, remote }) => ({
        root: demoProjectRoot(projects, folder),
        remote,
      })),
    )
    .onConflictDoUpdate({
      target: rootRemote.root,
      set: { remote: sql`excluded.remote` },
    });
}

const API_ROLE_RULES: StoredRoleRule[] = [
  { name: 'api-builder', description: '^Add ', agentType: null },
];

const API_WORK_ITEM_RULES: StoredWorkItemRule[] = [
  { from: 'branch', pattern: '^[a-z]+/(\\d+)-' },
];

export async function addDemoProjects(
  db: Database,
  now: Date,
  projects?: string,
): Promise<void> {
  const added = await db
    .insert(project)
    .values(
      DEMO_PROJECTS.map(({ name, slug, remote }) => ({
        name,
        slug,
        remote,
        createdAt: now,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: project.id, slug: project.slug });
  for (const { id, slug } of added) {
    if (slug === EXAMPLE_API) {
      await roleRuleStore(db).replace(id, API_ROLE_RULES);
      await workItemRuleStore(db).replace(id, API_WORK_ITEM_RULES);
    } else {
      await insertDefaultRoleRules(db, id);
      await insertDefaultWorkItemRules(db, id);
    }
    if (slug === EXAMPLE_TICKETS) await linkDemoLinear(db, now, slug);
    if (slug === EXAMPLE_JIRA) await linkDemoJira(db, now, slug);
  }
  if (projects !== undefined) await giveDemoTokens(db, projects);
}

async function hasProject(db: Database, root: string): Promise<boolean> {
  const [linked] = await db
    .select({ id: project.id })
    .from(rootRemote)
    .innerJoin(project, eq(project.remote, rootRemote.remote))
    .where(eq(rootRemote.root, root));
  return linked !== undefined;
}

export async function giveDemoTokens(
  db: Database,
  projects: string,
): Promise<void> {
  for (const name of [
    EXAMPLE_APP,
    EXAMPLE_API,
    EXAMPLE_TICKETS,
    EXAMPLE_JIRA,
  ]) {
    const root = demoProjectRoot(projects, name);
    if (existsSync(fakeGitHostToken(root)) && (await hasProject(db, root))) {
      await giveFakeToken(db, root);
    }
  }
}
