import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client.ts';
import { createScratchDatabase } from '../test/postgres.ts';
import { DEFAULT_CONFIG, roleOf, rulesFor, workItemOf } from './config.ts';
import { DEFAULT_ROLE_RULES } from './default-roles.ts';
import {
  DEFAULT_WORK_ITEM_RULES,
  GIT_HOST_PATTERN,
  threadPattern,
} from './default-work-items.ts';
import { withProjectRules } from './project-rules.ts';

const MIGRATIONS = join(import.meta.dirname, '..', '..', 'drizzle');
const BUILT_IN_RULES = '20261212173033_built-in-rules';
const MARKER = DEFAULT_WORK_ITEM_RULES[0]?.pattern ?? '';

let url: string;
let drop: () => Promise<void>;
let folder: string | undefined;

async function migrationsBefore(name: string): Promise<string> {
  const copy = await mkdtemp(join(tmpdir(), 'factorydeck-migrations-'));
  for (const entry of await readdir(MIGRATIONS)) {
    if (entry < name) {
      await cp(join(MIGRATIONS, entry), join(copy, entry), { recursive: true });
    }
  }
  folder = copy;
  return copy;
}

async function migrated(migrationsFolder: string): Promise<void> {
  const { db, close } = createDatabase(url);
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await close();
  }
}

async function query<T>(text: string, values: unknown[] = []): Promise<T[]> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(text, values)).rows as T[];
  } finally {
    await client.end();
  }
}

interface Rule {
  kind: 'role' | 'work_item';
  name?: string;
  description?: string | null;
  agentType?: string | null;
  source?: string;
  pattern?: string;
}

const role = (
  name: string,
  description: string | null,
  agentType: string | null = null,
): Rule => ({ kind: 'role', name, description, agentType });

const workItem = (source: string, pattern: string): Rule => ({
  kind: 'work_item',
  source,
  pattern,
});

const defaultRoles = DEFAULT_ROLE_RULES.map((rule) =>
  role(rule.name, rule.description),
);

function defaultWorkItems(pattern: string): Rule[] {
  return [
    workItem('marker', MARKER),
    workItem('description', pattern),
    workItem('title', pattern),
  ];
}

async function addProject(
  slug: string,
  rules: Rule[],
  tracker: { team: string | null } | null = null,
): Promise<void> {
  await query(
    `insert into project (name, slug, remote, created_at, tracker_connection_id, tracker_team)
      values ($1, $1, $2, now(), $3, $4)`,
    [
      slug,
      `github.com/example-org/${slug}`,
      tracker === null
        ? null
        : (
            await query<{ id: number }>(
              'select id from tracker_connection limit 1',
            )
          )[0]?.id,
      tracker?.team ?? null,
    ],
  );
  const positions = { role: 0, work_item: 0 };
  for (const rule of rules) {
    await query(
      `insert into project_rule (project_id, kind, position, name, description, agent_type, source, pattern)
        select id, $2, $3, $4, $5, $6, $7, $8 from project where slug = $1`,
      [
        slug,
        rule.kind,
        positions[rule.kind]++,
        rule.name ?? null,
        rule.description ?? null,
        rule.agentType ?? null,
        rule.source ?? null,
        rule.pattern ?? null,
      ],
    );
  }
}

async function rulesLeft(slug: string): Promise<unknown[]> {
  return query(
    `select r.kind, r.position, r.name, r.description, r.agent_type, r.source, r.pattern
      from project_rule r join project p on p.id = r.project_id
      where p.slug = $1
      order by r.kind, r.position`,
    [slug],
  );
}

function stored(rules: Rule[]): unknown[] {
  const positions = { role: 0, work_item: 0 };
  return [...rules]
    .sort((a, b) => a.kind.localeCompare(b.kind))
    .map((rule) => ({
      kind: rule.kind,
      position: positions[rule.kind]++,
      name: rule.name ?? null,
      description: rule.description ?? null,
      agent_type: rule.agentType ?? null,
      source: rule.source ?? null,
      pattern: rule.pattern ?? null,
    }));
}

beforeEach(async () => {
  ({ url, drop } = await createScratchDatabase({ migrate: false }));
  await migrated(await migrationsBefore(BUILT_IN_RULES));
  await query(
    `insert into tracker_connection (kind, name, site, default_scope, token_ciphertext, token_set_at, created_at)
      values ('linear', 'Example Linear', 'example', 'ENG', 'v1:unused', now(), now())`,
  );
});

afterEach(async () => {
  await drop();
  if (folder !== undefined) await rm(folder, { recursive: true, force: true });
  folder = undefined;
});

describe('the built-in rules migration', () => {
  it('leaves nothing of a project with untouched defaults', async () => {
    await addProject('shop', [
      ...defaultRoles,
      ...defaultWorkItems(GIT_HOST_PATTERN),
    ]);
    await migrated(MIGRATIONS);
    expect(await rulesLeft('shop')).toEqual([]);
  }, 30_000);

  it('keeps a renamed and an added role rule, in their order, without the removed and untouched defaults', async () => {
    const renamed = role('maker', '^(Build|Worker for) ');
    const added = role('docs-writer', null, 'docs-writer');
    const withType = role('reviewer', '^Review ', 'code-reviewer');
    await addProject('shop', [
      renamed,
      ...defaultRoles.slice(1, 3),
      added,
      ...defaultRoles.slice(4),
      withType,
      ...defaultWorkItems(GIT_HOST_PATTERN),
    ]);
    await migrated(MIGRATIONS);
    expect(await rulesLeft('shop')).toEqual(stored([renamed, added, withType]));
  }, 30_000);

  it('removes every marker rule, the default one and a custom one', async () => {
    const custom = workItem('marker', '^Issue: #(\\d+)$');
    const branch = workItem('branch', '^[a-z]+/(\\d+)-');
    await addProject('shop', [
      custom,
      branch,
      workItem('marker', MARKER),
      workItem('title', GIT_HOST_PATTERN),
    ]);
    await migrated(MIGRATIONS);
    expect(await rulesLeft('shop')).toEqual(stored([branch]));
  }, 30_000);

  it('removes the team defaults, whether or not the instance still knows the team, and keeps other patterns', async () => {
    const branch = workItem('branch', GIT_HOST_PATTERN);
    const otherTeam = workItem('description', `${threadPattern('OPS')}x`);
    await addProject(
      'store',
      [...defaultWorkItems(threadPattern('ENG')), branch],
      { team: null },
    );
    await addProject(
      'ops',
      [
        workItem('description', threadPattern('OPS')),
        otherTeam,
        workItem('title', threadPattern('GONE')),
      ],
      null,
    );
    await migrated(MIGRATIONS);
    expect(await rulesLeft('store')).toEqual(stored([branch]));
    expect(await rulesLeft('ops')).toEqual(stored([otherTeam]));
  }, 30_000);

  it('lets a kept rule that came after a default win over the built-in rule, past sessions included', async () => {
    const fixer = role('fixer', '^Review the fix');
    const ticket = workItem('title', 'Ticket (\\d+)');
    await addProject('shop', [
      ...defaultRoles,
      fixer,
      ...defaultWorkItems(GIT_HOST_PATTERN),
      ticket,
    ]);
    await migrated(MIGRATIONS);
    expect(await rulesLeft('shop')).toEqual(stored([fixer, ticket]));
    const { db, close } = createDatabase(url);
    try {
      const rules = rulesFor(
        await withProjectRules(db, DEFAULT_CONFIG),
        'shop',
      );
      expect(
        roleOf(rules, {
          agentType: 'general-purpose',
          description: 'Review the fix of #4',
        }),
      ).toBe('fixer');
      expect(
        roleOf(rules, {
          agentType: 'general-purpose',
          description: 'Review the branch',
        }),
      ).toBe('reviewer');
      expect(
        workItemOf(rules, { branch: 'main', title: 'Ticket 7 after #4' }),
      ).toBe('7');
    } finally {
      await close();
    }
  }, 30_000);
});
