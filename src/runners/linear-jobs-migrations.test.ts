import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client.ts';
import { threadPattern } from '../roles/default-work-items.ts';
import { createScratchDatabase } from '../test/postgres.ts';

const MIGRATIONS = join(import.meta.dirname, '..', '..', 'drizzle');
const RUNNER_TRACKERS = '20261208153421_runner-trackers';
const LINEAR_WORK_ITEMS = '20261208153642_linear-work-items';
const BUILT_IN_RULES = '20261212173033_built-in-rules';
const CUSTOM = 'Ticket (\\d+)';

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
  if (folder !== undefined) await rm(folder, { recursive: true, force: true });
  folder = undefined;
});

describe('the runner trackers migration', () => {
  it('gives every existing runner no trackers', async () => {
    await migrated(await migrationsBefore(RUNNER_TRACKERS));
    const [connection] = await query<{ id: number }>(
      `with a as (
         insert into account (email, name, role, password_hash, created_at)
         values ('ada@example.test', 'Ada', 'manager', 'x', now()) returning id
       )
       insert into cli_connection (account_id, machine, token_hash, created_at, last_used_at)
       select id, 'laptop', 'hash', now(), now() from a returning id`,
    );
    await query(
      `insert into runner (connection_id, name, instance, version, agents, labels, slots, started_at, last_seen_at)
        values (${String(connection?.id)}, 'laptop', 'instance-0000000001', '2.2.0', '{claude-code}', '{}', 1, now(), now())`,
    );
    await migrated(MIGRATIONS);
    expect(await query('select trackers from runner')).toEqual([
      { trackers: [] },
    ]);
  }, 30_000);
});

describe('the Linear work items migration', () => {
  it('gives the description and title rules of each Linear project the default of its team, keeping changed rules', async () => {
    await migrated(await migrationsBefore(LINEAR_WORK_ITEMS));
    await query(
      `insert into tracker_connection (kind, name, site, default_scope, token_ciphertext, token_set_at, created_at)
        values ('linear', 'Example Linear', 'example', 'ENG', 'v1:unused', now(), now())`,
    );
    await query(
      `insert into project (name, slug, remote, created_at, tracker_connection_id, tracker_team) values
        ('Shop', 'shop', 'github.com/example-org/shop', now(), null, null),
        ('Store', 'store', 'github.com/example-org/store', now(), (select id from tracker_connection), null),
        ('Ops', 'ops', 'github.com/example-org/ops', now(), (select id from tracker_connection), 'OPS')`,
    );
    await query(
      `insert into project_rule (project_id, kind, position, source, pattern)
        select id, 'work_item', 0, 'description', '#(\\d+)' from project
        union all
        select id, 'work_item', 1, 'title', '#(\\d+)' from project
        union all
        select id, 'work_item', 2, 'branch', '#(\\d+)' from project
        union all
        select id, 'work_item', 3, 'title', '${CUSTOM}' from project`,
    );
    await migrated(await migrationsBefore(BUILT_IN_RULES));
    const rows = await query<{ slug: string; pattern: string }>(
      `select p.slug, r.pattern
        from project_rule r join project p on p.id = r.project_id
        order by p.slug, r.position`,
    );
    const of = (pattern: string, slug: string) => [
      { slug, pattern },
      { slug, pattern },
      { slug, pattern: '#(\\d+)' },
      { slug, pattern: CUSTOM },
    ];
    expect(rows).toEqual([
      ...of(threadPattern('OPS'), 'ops'),
      ...of('#(\\d+)', 'shop'),
      ...of(threadPattern('ENG'), 'store'),
    ]);
  }, 30_000);
});
