import { cp, mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client.ts';
import { createScratchDatabase } from '../test/postgres.ts';
import { DEFAULT_ROLE_RULES } from './default-roles.ts';
import { DEFAULT_WORK_ITEM_RULES } from './default-work-items.ts';

const MIGRATIONS = join(import.meta.dirname, '..', '..', 'drizzle');
const FIRST_RULE_MIGRATION = '20261128122041_project_rules';
const WORK_ITEM_RULE_MIGRATION = '20261129102246_default_work_item_rules';

let url: string;
let drop: () => Promise<void>;

async function scratch(): Promise<void> {
  await drop();
  ({ url, drop } = await createScratchDatabase({ migrate: false }));
}

async function migrationsBefore(name: string): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'factorydeck-migrations-'));
  for (const entry of await readdir(MIGRATIONS)) {
    if (entry < name)
      await cp(join(MIGRATIONS, entry), join(folder, entry), {
        recursive: true,
      });
  }
  return folder;
}

async function migrated(folder: string): Promise<void> {
  const { db, close } = createDatabase(url);
  try {
    await migrate(db, { migrationsFolder: folder });
  } finally {
    await close();
  }
}

async function query<T>(text: string): Promise<T[]> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(text)).rows as T[];
  } finally {
    await client.end();
  }
}

beforeEach(async () => {
  ({ url, drop } = await createScratchDatabase({ migrate: false }));
});

afterEach(async () => {
  await drop();
});

describe('the role rules migration', () => {
  it('gives every existing project the default role rules, in their order', async () => {
    await migrated(await migrationsBefore(FIRST_RULE_MIGRATION));
    await query(
      `insert into project (name, slug, remote, created_at) values
        ('Shop', 'shop', 'github.com/owner/shop', now()),
        ('Store', 'store', 'github.com/owner/store', now())`,
    );
    await migrated(MIGRATIONS);
    const rows = await query<{
      slug: string;
      kind: string;
      position: number;
      name: string;
      description: string | null;
      agent_type: string | null;
    }>(
      `select p.slug, r.kind, r.position, r.name, r.description, r.agent_type
        from project_rule r join project p on p.id = r.project_id
        where r.kind = 'role'
        order by p.slug, r.position`,
    );
    const expected = (slug: string) =>
      DEFAULT_ROLE_RULES.map((rule, position) => ({
        slug,
        kind: 'role',
        position,
        name: rule.name,
        description: rule.description,
        agent_type: rule.agentType,
      }));
    expect(rows).toEqual([...expected('shop'), ...expected('store')]);
  });
});

describe('the work item rules migration', () => {
  it('gives every existing project the default work item rules, in their order, beside its role rules', async () => {
    await scratch();
    await migrated(await migrationsBefore(WORK_ITEM_RULE_MIGRATION));
    await query(
      `insert into project (name, slug, remote, created_at) values
        ('Shop', 'shop', 'github.com/owner/shop', now()),
        ('Store', 'store', 'github.com/owner/store', now())`,
    );
    await query(
      `insert into project_rule (project_id, kind, position, name, description)
        select id, 'role', 0, 'maker', '^Make ' from project where slug = 'store'`,
    );
    await migrated(MIGRATIONS);
    const rows = await query<{
      slug: string;
      kind: string;
      position: number;
      source: string;
      pattern: string;
    }>(
      `select p.slug, r.kind, r.position, r.source, r.pattern
        from project_rule r join project p on p.id = r.project_id
        where r.kind = 'work_item'
        order by p.slug, r.position`,
    );
    const expected = (slug: string) =>
      DEFAULT_WORK_ITEM_RULES.map((rule, position) => ({
        slug,
        kind: 'work_item',
        position,
        source: rule.from,
        pattern: rule.pattern,
      }));
    expect(rows).toEqual([...expected('shop'), ...expected('store')]);
    const roles = await query<{ name: string }>(
      `select r.name from project_rule r join project p on p.id = r.project_id
        where r.kind = 'role' and p.slug = 'store'`,
    );
    expect(roles).toEqual([{ name: 'maker' }]);
  }, 30_000);
});
